import { useState } from "react";
import { RuleManager } from "./components/RuleManager";
import { FileCleaner } from "./components/FileCleaner";
import { DiffViewer } from "./components/DiffViewer";
import { CleaningResponse, ReplaceRule } from "./components/types";
import { DEFAULT_RULES } from "./defaultRules";
import "./App.css";

export function App() {
  const [rules, setRules] = useState<ReplaceRule[]>(DEFAULT_RULES);
  const [cleaningResult, setCleaningResult] = useState<CleaningResponse | null>(null);
  const [activeTab, setActiveTab] = useState<"cleaner" | "rules">("cleaner");

  return (
    <div className="app-layout">
      <header className="app-header">
        <div className="header-brand">
          <span className="brand-logo">📖</span>
          <div>
            <h1 className="brand-title">NovelMikuer</h1>
            <p className="brand-subtitle">开源小说文本多核高精度清洗与脱敏工具（兼容阅读 3.0 净化规则）</p>
          </div>
        </div>

        <nav className="tab-nav">
          <button
            className={`tab-btn ${activeTab === "cleaner" ? "active" : ""}`}
            onClick={() => setActiveTab("cleaner")}
          >
            🚀 小说清洗
          </button>
          <button
            className={`tab-btn ${activeTab === "rules" ? "active" : ""}`}
            onClick={() => setActiveTab("rules")}
          >
            ⚙️ 净化规则 ({rules.filter((r) => r.isEnabled).length}/{rules.length})
          </button>
        </nav>
      </header>

      <main className="app-main">
        {activeTab === "cleaner" ? (
          <div className="view-container">
            <FileCleaner
              rules={rules}
              onSuccess={(result) => setCleaningResult(result)}
            />
            {cleaningResult && <DiffViewer result={cleaningResult} />}
          </div>
        ) : (
          <div className="view-container">
            <RuleManager rules={rules} onRulesChange={(newRules) => setRules(newRules)} />
          </div>
        )}
      </main>

      <footer className="app-footer">
        <span>基于 Rust 2021 + Tauri v2 + QuickJS + fancy-regex + rayon 驱动</span>
        <span>•</span>
        <span>原生支持 GBK / GB18030 / UTF-8 自动识别</span>
      </footer>
    </div>
  );
}

export default App;
