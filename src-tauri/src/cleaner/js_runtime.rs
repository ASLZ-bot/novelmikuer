use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;

use rquickjs::{Context, Runtime, Value};

use crate::error::{AppError, AppResult};

const JS_PRELUDE: &str = r#"
if (typeof console === 'undefined') {
    globalThis.console = {
        log: function() {},
        warn: function() {},
        error: function() {}
    };
}
if (typeof java === 'undefined') {
    globalThis.java = {
        _store: {},
        log: function(msg) {},
        get: function(k) {
            return this._store[k] !== undefined ? this._store[k] : null;
        },
        put: function(k, v) {
            this._store[k] = v;
            return v;
        },
        base64Decode: function(str) {
            try {
                return atob(str);
            } catch(e) {
                return str;
            }
        },
        base64Encode: function(str) {
            try {
                return btoa(str);
            } catch(e) {
                return str;
            }
        },
        t2s: function(s) { return s; },
        s2t: function(s) { return s; }
    };
}
"#;

/// 沙箱化 JavaScript 规则执行器（单线程内独立运行，无任何系统 I/O 绑定）
pub struct JsRuleExecutor {
    runtime: Runtime,
    context: Context,
}

impl JsRuleExecutor {
    /// 初始化纯净沙箱环境，设定内存上限与垫片对象
    pub fn new() -> AppResult<Self> {
        let runtime = Runtime::new()
            .map_err(|e| AppError::Js(format!("初始化 QuickJS Runtime 失败: {}", e)))?;

        // 限制单个 Runtime 最大内存使用（32MB），防止恶意大分配
        runtime.set_memory_limit(32 * 1024 * 1024);

        // 使用 Context::full 加载全部标准 ECMAScript 原生对象（String, Array, RegExp 等）
        let context = Context::full(&runtime)
            .map_err(|e| AppError::Js(format!("初始化 QuickJS Context 失败: {}", e)))?;

        // 注入内置兼容垫片
        context.with(|ctx| {
            let _: Result<Value, _> = ctx.eval(JS_PRELUDE);
        });

        Ok(Self { runtime, context })
    }

    /// 执行阅读 3.0 替换规则的 JS 脚本
    ///
    /// - 注入 `result = input_text` 全局变量
    /// - 遵守 rule 指定的执行超时控制
    /// - 获取表达式返回值作为清洗后的文本
    pub fn execute(&self, js_code: &str, input_text: &str, timeout_ms: u64) -> AppResult<String> {
        let start_time = Instant::now();
        let timeout_limit = timeout_ms.max(500);
        let timed_out = Arc::new(AtomicBool::new(false));
        let timed_out_clone = timed_out.clone();

        // 注册运行时中断处理器（当执行时长超过超时保护阈值时熔断）
        self.runtime.set_interrupt_handler(Some(Box::new(move || {
            if start_time.elapsed().as_millis() > timeout_limit as u128 {
                timed_out_clone.store(true, Ordering::Relaxed);
                true // 返回 true 表示请求终止执行
            } else {
                false
            }
        })));

        let result = self.context.with(|ctx| -> AppResult<String> {
            let globals = ctx.globals();
            // 注入 Legado 阅读标准环境变量 result
            globals
                .set("result", input_text)
                .map_err(|e| AppError::Js(format!("注入全局变量 result 失败: {}", e)))?;

            // 执行 JavaScript 代码（Legado 规范为非严格模式，允许作者省略 var/let 直接声明全局变量如 xx = ...）
            let mut options = rquickjs::context::EvalOptions::default();
            options.strict = false;
            options.global = true;
            let eval_res: Result<Value, _> = ctx.eval_with_options(js_code, options);

            if timed_out.load(Ordering::Relaxed) {
                let _ = ctx.catch(); // 清理上下文异常
                return Err(AppError::ExecutionTimeout(format!(
                    "JS 脚本执行超时（超过 {}ms 熔断保护阈值）",
                    timeout_limit
                )));
            }

            let val = match eval_res {
                Ok(v) => v,
                Err(e) => {
                    let detail = if let Some(exc) = ctx.catch().as_exception() {
                        let msg = exc.message().unwrap_or_default();
                        let stack = exc.stack().unwrap_or_default();
                        if !stack.is_empty() {
                            format!("{}: {}\nStack: {}", msg, e, stack)
                        } else {
                            format!("{}: {}", msg, e)
                        }
                    } else {
                        format!("{}", e)
                    };
                    return Err(AppError::Js(format!("JS 脚本执行抛出异常: {}", detail)));
                }
            };

            // 优先取 eval 表达式的直接返回值
            if val.is_string() {
                let js_str: rquickjs::String = val.into_string().unwrap();
                let rust_str = js_str
                    .to_string()
                    .map_err(|e| AppError::Js(format!("转换返回值失败: {}", e)))?;
                Ok(rust_str)
            } else if val.is_int() {
                Ok(val.as_int().unwrap().to_string())
            } else if val.is_bool() {
                Ok(val.as_bool().unwrap().to_string())
            } else {
                // 若代码未显式 return（如仅修改了 result），回退检查全局 result
                if let Ok(new_result) = globals.get::<_, rquickjs::String>("result") {
                    let rust_str = new_result
                        .to_string()
                        .map_err(|e| AppError::Js(format!("读取全局 result 失败: {}", e)))?;
                    Ok(rust_str)
                } else {
                    // 若无有效字符串返回，保持原文
                    Ok(input_text.to_string())
                }
            }
        });

        // 重置中断检查器
        self.runtime.set_interrupt_handler(None);

        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_js_simple_execution() {
        let executor = JsRuleExecutor::new().unwrap();
        let js = r#"result.replace("【广告】", "")"#;
        let out = executor.execute(js, "正文【广告】结束", 3000).unwrap();
        assert_eq!(out, "正文结束");
    }

    #[test]
    fn test_js_java_helpers() {
        let executor = JsRuleExecutor::new().unwrap();
        let js = r#"
            java.log("测试日志");
            java.put("k", "v");
            var v = java.get("k");
            result + "_" + v
        "#;
        let out = executor.execute(js, "前缀", 3000).unwrap();
        assert_eq!(out, "前缀_v");
    }

    #[test]
    fn test_js_iife_function() {
        let executor = JsRuleExecutor::new().unwrap();
        let js = r#"
            (function(text) {
                return text.split("").reverse().join("");
            })(result)
        "#;
        let out = executor.execute(js, "12345", 3000).unwrap();
        assert_eq!(out, "54321");
    }

    #[test]
    fn test_js_timeout_protection() {
        let executor = JsRuleExecutor::new().unwrap();
        let infinite_loop = "while(true){}";
        let res = executor.execute(infinite_loop, "test", 500);
        assert!(res.is_err());
        let err_msg = res.unwrap_err().to_string();
        assert!(
            err_msg.contains("超时") || err_msg.contains("中断") || err_msg.contains("interrupted")
        );
    }

    #[test]
    fn test_undeclared_variable_assignment() {
        let mut options = rquickjs::context::EvalOptions::default();
        options.strict = false;
        options.global = true;
        let executor = JsRuleExecutor::new().unwrap();
        let res = executor.context.with(|ctx| {
            let res: Result<Value, _> = ctx.eval_with_options("xx = 123; xx", options);
            res.map(|v| v.as_int().unwrap())
        });
        println!("res: {:?}", res);
        assert_eq!(res.unwrap(), 123);
    }
}
