import React from "react";
import { CleaningResponse } from "./types";

interface Props {
  result: CleaningResponse;
}

export const DiffViewer: React.FC<Props> = ({ result }) => {
  const { summary, diffs, detected_encoding, output_path } = result;

  return (
    <div className="card mt-4">
      <div className="card-header">
        <h3>清洗报告与剔除差异 ({diffs.length} 处样本)</h3>
        <span className="badge badge-success">落地文件: {output_path}</span>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-value">{detected_encoding.toUpperCase()}</div>
          <div className="stat-label">自动识别编码</div>
        </div>
        <div className="stat-card">
          <div className="stat-value text-accent">{summary.removed_chars.toLocaleString()}</div>
          <div className="stat-label">剔除广告字符数</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{summary.modified_lines.toLocaleString()}</div>
          <div className="stat-label">清洗命中行数</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{summary.total_lines.toLocaleString()}</div>
          <div className="stat-label">小说总行数</div>
        </div>
        <div className="stat-card">
          <div className="stat-value text-success">{summary.elapsed_ms} ms</div>
          <div className="stat-label">多核清洗耗时</div>
        </div>
      </div>

      {diffs.length > 0 ? (
        <div className="diff-table-container">
          <table className="diff-table">
            <thead>
              <tr>
                <th style={{ width: "80px" }}>行号</th>
                <th>原始文本</th>
                <th>清洗后正文</th>
              </tr>
            </thead>
            <tbody>
              {diffs.map((d) => (
                <tr key={d.line_number}>
                  <td className="text-muted font-mono">{d.line_number}</td>
                  <td className="diff-orig">{d.original}</td>
                  <td className="diff-cleaned">{d.cleaned || <span className="text-muted">[整行剔除]</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {summary.modified_lines > diffs.length && (
            <p className="hint text-center mt-2">
              为保证界面流畅度，上表展示前 {diffs.length} 处典型清洗对比记录。其余 {summary.modified_lines - diffs.length} 处已全量写入目标文件。
            </p>
          )}
        </div>
      ) : (
        <div className="empty-state">
          全文未发现匹配任何规则的广告内容，正文保持原样无损。
        </div>
      )}
    </div>
  );
};
