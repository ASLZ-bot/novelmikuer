import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { CleaningResponse, ProgressPayload, ReplaceRule } from "./types";

interface Props {
  rules: ReplaceRule[];
  onSuccess: (res: CleaningResponse) => void;
}

export const FileCleaner: React.FC<Props> = ({ rules, onSuccess }) => {
  const [inputPath, setInputPath] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [progress, setProgress] = useState<ProgressPayload | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    // 监听来自后端的进度通知事件
    let unlistenFn: (() => void) | undefined;
    listen<ProgressPayload>("progress", (event) => {
      setProgress(event.payload);
    }).then((unlisten) => {
      unlistenFn = unlisten;
    });

    return () => {
      if (unlistenFn) unlistenFn();
    };
  }, []);

  const handleSelectFile = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [
          {
            name: "小说文本文件",
            extensions: ["txt", "text", "raw"],
          },
        ],
      });

      if (selected && typeof selected === "string") {
        setInputPath(selected);
        // 自动计算默认输出路径
        const lastDot = selected.lastIndexOf(".");
        if (lastDot !== -1) {
          setOutputPath(`${selected.substring(0, lastDot)}_cleaned${selected.substring(lastDot)}`);
        } else {
          setOutputPath(`${selected}_cleaned.txt`);
        }
      }
    } catch (err: unknown) {
      setErrorMessage(`选择文件失败: ${String(err)}`);
    }
  };

  const handleStartClean = async () => {
    if (!inputPath) {
      alert("请先选择待清洗的小说 TXT 文件！");
      return;
    }

    const activeRules = rules.filter((r) => r.isEnabled);
    if (activeRules.length === 0) {
      alert("请至少启用一条清洗规则！");
      return;
    }

    setIsCleaning(true);
    setErrorMessage("");
    setProgress({ stage: "start", message: "准备启动多核并行流水线...", percent: 5 });

    try {
      const result: CleaningResponse = await invoke("clean_file_command", {
        inputPath,
        rules: activeRules,
        customOutputPath: outputPath ? outputPath : null,
        overwrite,
      });

      onSuccess(result);
    } catch (err: unknown) {
      setErrorMessage(String(err));
    } finally {
      setIsCleaning(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h3>文件多核批量清洗</h3>
      </div>

      <div className="file-selection-group">
        <div className="form-item">
          <label className="field-label">源文件路径：</label>
          <div className="path-row">
            <input
              type="text"
              className="input-text flex-1"
              value={inputPath}
              readOnly
              placeholder="请点击右侧选择或拖入 TXT 小说文件..."
            />
            <button className="btn-primary" onClick={handleSelectFile} disabled={isCleaning}>
              浏览文件...
            </button>
          </div>
        </div>

        <div className="form-item">
          <label className="field-label">输出目标路径（默认自动生成）：</label>
          <input
            type="text"
            className="input-text"
            value={outputPath}
            onChange={(e) => setOutputPath(e.target.value)}
            disabled={isCleaning}
            placeholder="[源路径]_cleaned.txt"
          />
        </div>

        <div className="form-item overwrite-box">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={overwrite}
              onChange={(e) => setOverwrite(e.target.checked)}
              disabled={isCleaning}
            />
            <span className="text-sm text-warning">
              允许就地覆写源文件（谨慎勾选，默认保存至独立 _cleaned 文件）
            </span>
          </label>
        </div>

        <div className="action-row">
          <button
            className="btn-action-large"
            onClick={handleStartClean}
            disabled={isCleaning || !inputPath}
          >
            {isCleaning ? "正在并行清洗中..." : "⚡ 开始高精度多核清洗"}
          </button>
        </div>

        {isCleaning && progress && (
          <div className="progress-container">
            <div className="progress-bar-bg">
              <div
                className="progress-bar-fill"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <div className="progress-text">
              <span>{progress.message}</span>
              <span>{progress.percent}%</span>
            </div>
          </div>
        )}

        {errorMessage && <div className="error-box mt-3">{errorMessage}</div>}
      </div>
    </div>
  );
};
