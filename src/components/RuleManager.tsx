import React, { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ReplaceRule } from "./types";

interface Props {
  rules: ReplaceRule[];
  onRulesChange: (rules: ReplaceRule[]) => void;
}

export const RuleManager: React.FC<Props> = ({ rules, onRulesChange }) => {
  const [jsonInput, setJsonInput] = useState("");
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [sampleInput, setSampleInput] = useState("西尔莎压根就没理她，只镏八（九）屋扒澪肆零伍是打量着手掌心的羽毛。");
  const [sampleOutput, setSampleOutput] = useState("");
  const [testError, setTestError] = useState("");
  const [isTesting, setIsTesting] = useState(false);

  const toggleRule = (index: number) => {
    const updated = [...rules];
    updated[index].isEnabled = !updated[index].isEnabled;
    onRulesChange(updated);
  };

  const handleImportJson = async () => {
    try {
      const parsed: ReplaceRule[] = await invoke("parse_rules_command", {
        jsonStr: jsonInput,
      });
      if (parsed.length === 0) {
        alert("未解析到有效规则");
        return;
      }
      onRulesChange(parsed);
      setShowJsonModal(false);
      setJsonInput("");
    } catch (err: unknown) {
      alert(`导入规则失败: ${String(err)}`);
    }
  };

  const handleTestSample = async () => {
    setIsTesting(true);
    setTestError("");
    try {
      const res: string = await invoke("test_rules_command", {
        rules,
        sampleText: sampleInput,
      });
      setSampleOutput(res);
    } catch (err: unknown) {
      setTestError(String(err));
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h3>替换净化规则 ({rules.length})</h3>
        <div className="button-group">
          <button className="btn-secondary" onClick={() => setShowJsonModal(true)}>
            导入阅读 3.0 规则 (JSON)
          </button>
        </div>
      </div>

      <div className="rule-list">
        {rules.map((rule, idx) => (
          <div key={idx} className={`rule-item ${rule.isEnabled ? "enabled" : "disabled"}`}>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={rule.isEnabled}
                onChange={() => toggleRule(idx)}
              />
              <span className="rule-name">{rule.name || `规则 #${idx + 1}`}</span>
            </label>
            <div className="rule-badges">
              {rule.group && <span className="badge badge-group">{rule.group}</span>}
              <span className={`badge ${rule.isRegex ? "badge-regex" : "badge-text"}`}>
                {rule.isRegex ? "正则" : "文本"}
              </span>
              {rule.replacement.includes("@js:") && (
                <span className="badge badge-js">QuickJS</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="sample-test-section">
        <h4>单句实时试运行</h4>
        <div className="sample-inputs">
          <input
            type="text"
            className="input-text"
            value={sampleInput}
            onChange={(e) => setSampleInput(e.target.value)}
            placeholder="输入待测试的单行文本..."
          />
          <button className="btn-primary" onClick={handleTestSample} disabled={isTesting}>
            {isTesting ? "测试中..." : "测试清洗"}
          </button>
        </div>

        {sampleOutput && (
          <div className="test-result-box">
            <span className="label">试运行结果：</span>
            <span className="content">{sampleOutput}</span>
          </div>
        )}

        {testError && <div className="error-box">{testError}</div>}
      </div>

      {showJsonModal && (
        <div className="modal-backdrop">
          <div className="modal-dialog">
            <h4>导入阅读 3.0 替换净化 JSON</h4>
            <p className="hint">
              直接粘贴从「阅读 3.0 (Legado)」中导出的替换净化 JSON 数组或单条规则对象。
            </p>
            <textarea
              className="textarea-json"
              rows={10}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='[ { "name": "防盗清洗", "pattern": "...", "replacement": "@js:..." } ]'
            />
            <div className="modal-actions">
              <button className="btn-secondary" onClick={() => setShowJsonModal(false)}>
                取消
              </button>
              <button className="btn-primary" onClick={handleImportJson}>
                确认导入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
