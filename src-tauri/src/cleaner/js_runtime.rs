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
        error: function() {},
        info: function() {},
        debug: function() {}
    };
}

function _md5(str) {
    var k = [], i = 0;
    for (; i < 64;) k[i] = 0 | Math.abs(Math.sin(++i)) * 4294967296;
    function rol(v, s) { return (v << s) | (v >>> (32 - s)); }
    var bytes = [], s = unescape(encodeURIComponent(String(str)));
    for (i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    var n = bytes.length, words = [];
    for (i = 0; i < n; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
    words[n >> 2] |= 0x80 << ((n % 4) * 8);
    words[(((n + 8) >> 6) + 1) * 16 - 2] = n * 8;
    var a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
    var shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (i = 0; i < words.length; i += 16) {
        var a0 = a, b0 = b, c0 = c, d0 = d;
        for (var j = 0; j < 64; j++) {
            var f, g;
            if (j < 16) { f = (b & c) | (~b & d); g = j; }
            else if (j < 32) { f = (d & b) | (~d & c); g = (5 * j + 1) % 16; }
            else if (j < 48) { f = b ^ c ^ d; g = (3 * j + 5) % 16; }
            else { f = c ^ (b | ~d); g = (7 * j) % 16; }
            var temp = d; d = c; c = b;
            b = 0 | (b + rol(a + f + k[j] + (words[i + g] || 0), shifts[(j >> 4) * 4 + (j % 4)]));
            a = temp;
        }
        a = (a + a0) | 0; b = (b + b0) | 0; c = (c + c0) | 0; d = (d + d0) | 0;
    }
    return [a, b, c, d].map(function(v) {
        var hex = "";
        for (var b = 0; b < 4; b++) hex += ("0" + ((v >>> (b * 8)) & 0xff).toString(16)).slice(-2);
        return hex;
    }).join("");
}

if (typeof java === 'undefined') {
    globalThis.java = {
        _store: {},
        log: function(msg) {},
        toast: function(msg) {},
        longToast: function(msg) {},
        get: function(k) {
            return this._store[k] !== undefined ? this._store[k] : null;
        },
        put: function(k, v) {
            this._store[k] = v;
            return v;
        },
        md5Encode: function(str) {
            return _md5(String(str));
        },
        md5Encode16: function(str) {
            return _md5(String(str)).substring(8, 24);
        },
        digestHex: function(data, algorithm) {
            return _md5(String(data));
        },
        base64Decode: function(str) {
            try {
                return decodeURIComponent(escape(atob(String(str))));
            } catch(e) {
                try {
                    return atob(String(str));
                } catch(e2) {
                    return String(str);
                }
            }
        },
        base64Encode: function(str) {
            try {
                return btoa(unescape(encodeURIComponent(String(str))));
            } catch(e) {
                try {
                    return btoa(String(str));
                } catch(e2) {
                    return String(str);
                }
            }
        },
        base64DecodeToByteArray: function(str) {
            var bin = atob(String(str));
            var arr = [];
            for (var i = 0; i < bin.length; i++) {
                arr.push(bin.charCodeAt(i));
            }
            return arr;
        },
        strToBytes: function(str) {
            var s = unescape(encodeURIComponent(String(str)));
            var arr = [];
            for (var i = 0; i < s.length; i++) {
                arr.push(s.charCodeAt(i));
            }
            return arr;
        },
        bytesToStr: function(bytes) {
            if (!bytes || !bytes.length) return "";
            var bin = "";
            for (var i = 0; i < bytes.length; i++) {
                bin += String.fromCharCode(bytes[i]);
            }
            try {
                return decodeURIComponent(escape(bin));
            } catch(e) {
                return bin;
            }
        },
        hexDecodeToString: function(hex) {
            var h = String(hex).replace(/\s+/g, '');
            var bin = '';
            for (var i = 0; i < h.length; i += 2) {
                bin += String.fromCharCode(parseInt(h.substr(i, 2), 16));
            }
            try {
                return decodeURIComponent(escape(bin));
            } catch(e) {
                return bin;
            }
        },
        hexEncodeToString: function(str) {
            var s = unescape(encodeURIComponent(String(str)));
            var hex = '';
            for (var i = 0; i < s.length; i++) {
                var c = s.charCodeAt(i);
                hex += (c < 16 ? '0' : '') + c.toString(16);
            }
            return hex;
        },
        encodeURI: function(str, enc) {
            try {
                return encodeURIComponent(String(str));
            } catch(e) {
                return String(str);
            }
        },
        randomUUID: function() {
            return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
                var r = Math.random() * 16 | 0;
                var v = c === 'x' ? r : (r & 0x3 | 0x8);
                return v.toString(16);
            });
        },
        timeFormat: function(time) {
            var d = time ? new Date(Number(time)) : new Date();
            var pad = function(n) { return n < 10 ? '0' + n : '' + n; };
            return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
                   pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
        },
        timeFormatUTC: function(time, format, sh) {
            return this.timeFormat(time);
        },
        htmlFormat: function(str) {
            if (!str) return "";
            return String(str)
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<\/p>/gi, '\n')
                .replace(/<[^>]+>/g, '')
                .replace(/&nbsp;/g, ' ')
                .replace(/&amp;/g, '&')
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>')
                .replace(/&quot;/g, '"');
        },
        getString: function(ruleStr, mContent, isUrl) {
            var c = (mContent !== undefined && mContent !== null) ? String(mContent) : (typeof result !== 'undefined' ? result : "");
            if (!ruleStr) return c;
            try {
                var reg = new RegExp(ruleStr);
                var match = reg.exec(c);
                if (match) {
                    return match[1] !== undefined ? match[1] : match[0];
                }
                return "";
            } catch(e) {
                return "";
            }
        },
        t2s: function(s) { return s; },
        s2t: function(s) { return s; }
    };
}

if (typeof cache === 'undefined') {
    globalThis.cache = {
        _store: {},
        get: function(k) { return this._store[k] !== undefined ? this._store[k] : null; },
        put: function(k, v) { this._store[k] = String(v); return v; },
        delete: function(k) { delete this._store[k]; },
        getFromMemory: function(k) { return this.get(k); },
        putMemory: function(k, v) { return this.put(k, v); },
        deleteMemory: function(k) { this.delete(k); }
    };
}

if (typeof cookie === 'undefined') {
    globalThis.cookie = {
        getCookie: function() { return ""; },
        setCookie: function() {},
        replaceCookie: function() {},
        removeCookie: function() {}
    };
}

if (typeof source === 'undefined') {
    globalThis.source = {
        _var: "",
        getKey: function() { return "local"; },
        getVariable: function() { return this._var; },
        setVariable: function(v) { this._var = String(v); }
    };
}

if (typeof book === 'undefined') {
    globalThis.book = {
        name: "",
        author: "",
        origin: "local",
        originName: "",
        kind: "",
        intro: "",
        charset: "utf-8"
    };
}

if (typeof chapter === 'undefined') {
    globalThis.chapter = { title: "", index: 0, url: "", baseUrl: "" };
}

if (typeof baseUrl === 'undefined') globalThis.baseUrl = "";
if (typeof title === 'undefined') globalThis.title = "";
"#;

/// 注入到脚本上下文的书籍与环境元数据
#[derive(Debug, Clone, Default)]
pub struct ScriptMetadata {
    pub book_name: String,
    pub book_author: String,
    pub book_origin_name: String,
}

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

    /// 执行阅读 3.0 替换规则的 JS 脚本（向后兼容重载）
    pub fn execute(&self, js_code: &str, input_text: &str, timeout_ms: u64) -> AppResult<String> {
        self.execute_with_context(js_code, input_text, timeout_ms, None)
    }

    /// 执行阅读 3.0 替换规则的 JS 脚本（支持注入书籍与上下文元数据）
    ///
    /// - 注入 `result = input_text` 全局变量
    /// - 动态更新 `book` 元数据（name, author, originName）
    /// - 遵守 rule 指定的执行超时控制
    /// - 获取表达式返回值作为清洗后的文本
    pub fn execute_with_context(
        &self,
        js_code: &str,
        input_text: &str,
        timeout_ms: u64,
        metadata: Option<&ScriptMetadata>,
    ) -> AppResult<String> {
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

            // 动态更新 book 对象属性
            if let Some(meta) = metadata {
                if let Ok(book_val) = globals.get::<_, rquickjs::Object>("book") {
                    let _ = book_val.set("name", meta.book_name.as_str());
                    let _ = book_val.set("author", meta.book_author.as_str());
                    let _ = book_val.set("originName", meta.book_origin_name.as_str());
                }
            }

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

    #[test]
    fn test_js_md5_functions() {
        let executor = JsRuleExecutor::new().unwrap();
        let js = r#"java.md5Encode("123456")"#;
        let out = executor.execute(js, "", 3000).unwrap();
        assert_eq!(out, "e10adc3949ba59abbe56e057f20f883e");

        let js16 = r#"java.md5Encode16("123456")"#;
        let out16 = executor.execute(js16, "", 3000).unwrap();
        assert_eq!(out16, "49ba59abbe56e057");
    }

    #[test]
    fn test_js_base64_and_hex() {
        let executor = JsRuleExecutor::new().unwrap();
        let js_b64 = r#"
            var encoded = java.base64Encode("小说清洗");
            var decoded = java.base64Decode(encoded);
            decoded
        "#;
        let out_b64 = executor.execute(js_b64, "", 3000).unwrap();
        assert_eq!(out_b64, "小说清洗");

        let js_hex = r#"
            var hex = java.hexEncodeToString("测试");
            var str = java.hexDecodeToString(hex);
            str
        "#;
        let out_hex = executor.execute(js_hex, "", 3000).unwrap();
        assert_eq!(out_hex, "测试");
    }

    #[test]
    fn test_js_cache_and_helpers() {
        let executor = JsRuleExecutor::new().unwrap();
        let js = r#"
            cache.put("my_key", "cached_val");
            var val = cache.get("my_key");
            var uuid = java.randomUUID();
            var uri = java.encodeURI("修仙 & 凡人");
            var extracted = java.getString("第(\\d+)章", "这是第128章内容");
            val + "_" + (uuid.length === 36) + "_" + uri + "_" + extracted
        "#;
        let out = executor.execute(js, "", 3000).unwrap();
        assert_eq!(
            out,
            "cached_val_true_%E4%BF%AE%E4%BB%99%20%26%20%E5%87%A1%E4%BA%BA_128"
        );
    }

    #[test]
    fn test_js_book_metadata_injection() {
        let executor = JsRuleExecutor::new().unwrap();
        let meta = ScriptMetadata {
            book_name: "凡人修仙传".into(),
            book_author: "忘语".into(),
            book_origin_name: "凡人修仙传.txt".into(),
        };
        let js = r#"book.name + " - " + book.author"#;
        let out = executor
            .execute_with_context(js, "正文", 3000, Some(&meta))
            .unwrap();
        assert_eq!(out, "凡人修仙传 - 忘语");
    }
}
