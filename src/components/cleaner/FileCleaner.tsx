import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Text,
  Button,
  SplitButton,
  Menu,
  MenuTrigger,
  MenuPopover,
  MenuList,
  MenuItem,
  Checkbox,
  Spinner,
  Badge,
  Table,
  TableHeader,
  TableRow,
  TableHeaderCell,
  TableBody,
  TableCell,
  MessageBar,
  MessageBarBody,
  tokens,
  type MenuButtonProps,
} from "@fluentui/react-components";
import {
  DeleteRegular,
  PlayRegular,
  DismissCircleRegular,
  DocumentTextRegular,
  DocumentAddRegular,
  FolderRegular,
} from "@fluentui/react-icons";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useI18n } from "../../i18n";
import {
  getSavedSettings,
  type CleaningResponse,
  type ReplaceRule,
  type ResolvedFileInfo,
  type BatchFileProgress,
  type LogPayload,
} from "../../types";
import { logStore } from "../../stores/logStore";

interface FileCleanerProps {
  rules: ReplaceRule[];
  onSuccess: (result: CleaningResponse, allResults?: CleaningResponse[]) => void;
}

interface TaskQueueItem extends ResolvedFileInfo {
  status: "waiting" | "cleaning" | "completed" | "error" | "aborted";
  errorMsg?: string;
  resultSummary?: string;
}

const STATUS_CONFIG: Record<
  TaskQueueItem["status"],
  { color: "brand" | "success" | "danger" | "warning" | "subtle"; appearance: "filled" | "outline"; key: string }
> = {
  cleaning: { color: "brand", appearance: "filled", key: "cleaner.statusCleaning" },
  completed: { color: "success", appearance: "filled", key: "cleaner.statusCompleted" },
  error: { color: "danger", appearance: "filled", key: "cleaner.statusError" },
  aborted: { color: "warning", appearance: "filled", key: "cleaner.statusAborted" },
  waiting: { color: "subtle", appearance: "outline", key: "cleaner.statusWaiting" },
};

const getStatusBadge = (status: TaskQueueItem["status"], t: (key: string) => string) => {
  const conf = STATUS_CONFIG[status] || STATUS_CONFIG.waiting;
  return <Badge appearance={conf.appearance} color={conf.color}>{t(conf.key)}</Badge>;
};

interface QueueRowProps {
  item: TaskQueueItem;
  index: number;
  isCleaning: boolean;
  onRemove: (index: number) => void;
  onViewDiff?: (item: TaskQueueItem) => void;
  t: (key: string, values?: Record<string, any>) => string;
}

const QueueRow: React.FC<QueueRowProps> = React.memo(
  ({ item, index, isCleaning, onRemove, onViewDiff, t }) => (
    <TableRow
      className="batch-table-row"
      style={{ cursor: item.status === "completed" ? "pointer" : "default" }}
      onClick={() => item.status === "completed" && onViewDiff?.(item)}
    >
      <TableCell style={{ width: "36%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <DocumentTextRegular style={{ color: tokens.colorNeutralForeground3, flexShrink: 0 }} />
          <span title={item.path} style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</span>
        </div>
      </TableCell>
      <TableCell style={{ width: "16%", fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200 }}>
        {item.size_display}
      </TableCell>
      <TableCell style={{ width: "16%", fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200 }}>
        <Badge appearance="outline" color="informative" style={{ padding: "0 6px" }}>
          {item.encoding || "UTF-8"}
        </Badge>
      </TableCell>
      <TableCell style={{ width: "20%" }}>{getStatusBadge(item.status, t)}</TableCell>
      <TableCell style={{ width: "12%", textAlign: "center" }}>
        <Button
          size="small"
          appearance="subtle"
          icon={<DeleteRegular />}
          disabled={isCleaning}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(index);
          }}
          title={t("cleaner.btnDeleteFile")}
          aria-label={t("cleaner.btnDeleteFile")}
          style={{ height: "24px", minWidth: "24px", padding: 0 }}
        />
      </TableCell>
    </TableRow>
  )
);

interface CleaningIndicatorProps {
  isCleaning: boolean;
  currentProgress: { current: number; total: number; currentFileName?: string };
  fallbackFileName?: string;
  t: (key: string, values?: Record<string, any>) => string;
}

const CleaningIndicator: React.FC<CleaningIndicatorProps> = React.memo(
  ({ isCleaning, currentProgress, fallbackFileName, t }) => {
    const [elapsed, setElapsed] = useState<number>(0);

    useEffect(() => {
      if (!isCleaning) {
        setElapsed(0);
        return;
      }
      const start = Date.now();
      const timer = setInterval(() => {
        setElapsed((Date.now() - start) / 1000);
      }, 250);

      return () => clearInterval(timer);
    }, [isCleaning]);

    if (!isCleaning) return null;

    const fileName =
      currentProgress.currentFileName ||
      fallbackFileName ||
      "...";

    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "8px 12px",
          backgroundColor: tokens.colorNeutralBackground1,
          border: `1px solid ${tokens.colorNeutralStroke2}`,
          transform: "translateZ(0)",
          contain: "content",
        }}
      >
        <Spinner size="tiny" appearance="primary" />
        <Text size={200} weight="semibold" style={{ color: tokens.colorNeutralForeground1 }}>
          {t("cleaner.progressProcessing", {
            file: fileName,
            current: Math.max(1, currentProgress.current),
            total: Math.max(1, currentProgress.total),
          })}
        </Text>
        <Text
          size={200}
          style={{
            marginLeft: "auto",
            fontFamily: tokens.fontFamilyMonospace,
            color: tokens.colorNeutralForeground3,
          }}
        >
          {elapsed.toFixed(1)}s
        </Text>
      </div>
    );
  }
);

export const FileCleaner: React.FC<FileCleanerProps> = ({ rules, onSuccess }) => {
  const { t } = useI18n();

  const [queue, setQueue] = useState<TaskQueueItem[]>([]);
  const [overwrite, setOverwrite] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [currentProgress, setCurrentProgress] = useState<{
    current: number;
    total: number;
    currentFileName?: string;
  }>({ current: 0, total: 0 });
  const resultsMapRef = useRef<Map<string, CleaningResponse>>(new Map());

  useEffect(() => {
    const s = getSavedSettings();
    setOverwrite(s.overwriteDefault);
  }, []);

  useEffect(() => {
    let unlistenDragDrop: (() => void) | undefined;
    let unlistenBatchProgress: UnlistenFn | undefined;
    let unlistenCleanLog: UnlistenFn | undefined;

    getCurrentWindow()
      .onDragDropEvent(async (event) => {
        if (event.payload.type === "over") {
          setIsDragOver(true);
        } else if (event.payload.type === "leave") {
          setIsDragOver(false);
        } else if (event.payload.type === "drop") {
          setIsDragOver(false);
          if (event.payload.paths && event.payload.paths.length > 0) {
            await handleResolvePaths(event.payload.paths);
          }
        }
      })
      .then((fn) => {
        unlistenDragDrop = fn;
      })
      .catch(() => {});

    listen<BatchFileProgress>("batch_file_progress", (event) => {
      const p = event.payload;
      setCurrentProgress({
        current: p.index + 1,
        total: p.total,
        currentFileName: p.file_name,
      });

      setQueue((prev) => {
        if (!prev[p.index]) return prev;
        const next = [...prev];
        let res = "-";
        if (p.summary) {
          res = t("cleaner.resultSummary", {
            lines: p.summary.modified_lines,
            chars: p.summary.removed_chars,
          });
        }
        next[p.index] = {
          ...next[p.index],
          status: p.status as TaskQueueItem["status"],
          errorMsg: p.error_msg || undefined,
          resultSummary: res,
        };
        return next;
      });
    }).then((fn) => {
      unlistenBatchProgress = fn;
    });

    listen<LogPayload>("clean_log", (event) => {
      logStore.addLog(event.payload);
    }).then((fn) => {
      unlistenCleanLog = fn;
    });

    return () => {
      if (unlistenDragDrop) unlistenDragDrop();
      if (unlistenBatchProgress) unlistenBatchProgress();
      if (unlistenCleanLog) unlistenCleanLog();
    };
  }, []);

  const handleResolvePaths = async (paths: string[]) => {
    setErrorMessage("");
    try {
      const resolved = await invoke<ResolvedFileInfo[]>("resolve_paths_command", { paths });
      if (!resolved || resolved.length === 0) {
        setErrorMessage(t("cleaner.errNoValidTxtFiles"));
        return;
      }

      setQueue((prev) => {
        const existingPaths = new Set(prev.map((i) => i.path));
        const newItems: TaskQueueItem[] = resolved
          .filter((f) => !existingPaths.has(f.path))
          .map((f) => ({
            ...f,
            status: "waiting",
          }));
        return [...prev, ...newItems];
      });

      const now = new Date().toTimeString().split(" ")[0];
      logStore.addLog({
        timestamp: now,
        level: "INFO",
        message: t("cleaner.logFilesImported", { count: resolved.length }),
      });
    } catch (err) {
      setErrorMessage(String(err));
    }
  };

  const handlePickFiles = async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: "Novel Text Archives", extensions: ["txt", "text", "raw"] }],
      });
      if (selected) {
        const paths = Array.isArray(selected) ? selected : [selected];
        await handleResolvePaths(paths);
      }
    } catch (err) {
      setErrorMessage(String(err));
    }
  };

  const handlePickFolder = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
      });
      if (selected) {
        const paths = Array.isArray(selected) ? selected : [selected];
        await handleResolvePaths(paths);
      }
    } catch (err) {
      setErrorMessage(String(err));
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      const paths = Array.from(files)
        .map((f) => (f as File & { path?: string }).path)
        .filter((p): p is string => Boolean(p));
      if (paths.length > 0) await handleResolvePaths(paths);
    }
  };

  const handleRemoveFile = useCallback(
    (index: number) => {
      if (isCleaning) return;
      setQueue((prev) => prev.filter((_, i) => i !== index));
    },
    [isCleaning]
  );

  const handleClearQueue = useCallback(() => {
    if (isCleaning) return;
    setQueue([]);
    setCurrentProgress({ current: 0, total: 0 });
  }, [isCleaning]);

  const handleViewItemDiff = useCallback(
    (item: TaskQueueItem) => {
      const res = resultsMapRef.current.get(item.path);
      if (res) {
        onSuccess(res, Array.from(resultsMapRef.current.values()));
      }
    },
    [onSuccess]
  );

  const handleStartCleaning = async () => {
    if (queue.length === 0) {
      setErrorMessage(t("cleaner.errNoFile"));
      return;
    }

    const activeRules = rules.filter((r) => r.isEnabled);
    if (activeRules.length === 0) {
      setErrorMessage(t("cleaner.errNoRules"));
      return;
    }

    setIsCleaning(true);
    setErrorMessage("");
    setCurrentProgress({
      current: 0,
      total: queue.length,
      currentFileName: queue[0]?.name || "",
    });

    setQueue((prev) =>
      prev.map((item) => ({
        ...item,
        status: "waiting",
        resultSummary: undefined,
        errorMsg: undefined,
      }))
    );

    const settings = getSavedSettings();

    try {
      const results = await invoke<CleaningResponse[]>("clean_batch_command", {
        files: queue.map((f) => f.path),
        rules: activeRules,
        overwrite,
        maxThreads: settings.maxThreads,
      });

      if (results && results.length > 0) {
        results.forEach((r) => resultsMapRef.current.set(r.input_path, r));
        onSuccess(results[0], results);
      }
    } catch (err) {
      setErrorMessage(String(err));
    } finally {
      setIsCleaning(false);
    }
  };

  const handleAbortCleaning = async () => {
    try {
      await invoke("abort_cleaning_command");
      const now = new Date().toTimeString().split(" ")[0];
      logStore.addLog({
        timestamp: now,
        level: "WARN",
        message: t("cleaner.logAborting"),
      });
    } catch (err) {
      console.error("Failed to abort cleaning:", err);
    }
  };

  const formatBytes = (bytes: number): string => {
    if (!bytes || bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const totalBytes = useMemo(() => queue.reduce((sum, item) => sum + (item.size || 0), 0), [queue]);

  return (
    <div className="cleaner-container">
      {queue.length === 0 ? (
        <div className="cleaner-empty-view">
          <div
            className={`cleaner-hero-dropzone ${isDragOver ? "is-drag-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            onClick={handlePickFiles}
          >
            <div
              className="cleaner-hero-btn-wrap"
              onClick={(e) => e.stopPropagation()}
            >
              <Menu positioning="below-end" surfaceMotion={null}>
                <MenuTrigger disableButtonEnhancement>
                  {(triggerProps: MenuButtonProps) => (
                    <SplitButton
                      appearance="primary"
                      size="large"
                      icon={<DocumentAddRegular style={{ color: "#ffffff", fontSize: "20px" }} />}
                      menuButton={triggerProps}
                      primaryActionButton={{ onClick: handlePickFiles }}
                      className="cleaner-hero-split-btn"
                      style={{ fontWeight: 600, fontSize: "15px" }}
                    >
                      {t("cleaner.selectFiles")}
                    </SplitButton>
                  )}
                </MenuTrigger>
                <MenuPopover>
                  <MenuList>
                    <MenuItem icon={<DocumentTextRegular />} onClick={handlePickFiles}>
                      {t("cleaner.btnBrowseFiles")}
                    </MenuItem>
                    <MenuItem icon={<FolderRegular />} onClick={handlePickFolder}>
                      {t("cleaner.btnBrowseFolder")}
                    </MenuItem>
                  </MenuList>
                </MenuPopover>
              </Menu>
            </div>

            <div className="cleaner-hero-hint">
              {isDragOver ? t("cleaner.dragDropRelease") : t("cleaner.heroDropHint")}
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`cleaner-table-wrapper ${isDragOver ? "is-drag-over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
        >
          <Table aria-label="Cleaning Task Queue" size="extra-small" style={{ tableLayout: "fixed", width: "100%" }}>
            <TableHeader>
              <TableRow className="batch-table-row">
                <TableHeaderCell style={{ width: "36%" }}>{t("cleaner.thFilename")}</TableHeaderCell>
                <TableHeaderCell style={{ width: "16%" }}>{t("cleaner.thSize")}</TableHeaderCell>
                <TableHeaderCell style={{ width: "16%" }}>{t("cleaner.thEncoding")}</TableHeaderCell>
                <TableHeaderCell style={{ width: "20%" }}>{t("cleaner.thStatus")}</TableHeaderCell>
                <TableHeaderCell style={{ width: "12%", textAlign: "center" }}>
                  {t("cleaner.thAction")}
                </TableHeaderCell>
              </TableRow>
            </TableHeader>
          </Table>

          <div className="cleaner-table-body-container">
            <Table
              aria-label="Cleaning Task Queue Items"
              size="extra-small"
              style={{ tableLayout: "fixed", width: "100%" }}
            >
              <TableBody>
                {queue.map((item, idx) => (
                  <QueueRow
                    key={item.path || idx}
                    item={item}
                    index={idx}
                    isCleaning={isCleaning}
                    onRemove={handleRemoveFile}
                    onViewDiff={handleViewItemDiff}
                    t={t}
                  />
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="cleaner-summary-bar">
            <Text size={200} style={{ color: tokens.colorNeutralForeground2 }}>
              {t("cleaner.queueSummary", {
                count: queue.length,
                size: formatBytes(totalBytes),
              })}
            </Text>

            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <Button
                size="small"
                appearance="subtle"
                icon={<DocumentAddRegular />}
                disabled={isCleaning}
                onClick={handlePickFiles}
                style={{ height: "22px", padding: "0 8px", fontSize: "12px" }}
              >
                {t("cleaner.btnBrowseFiles")}
              </Button>
              <Button
                size="small"
                appearance="subtle"
                icon={<FolderRegular />}
                disabled={isCleaning}
                onClick={handlePickFolder}
                style={{ height: "22px", padding: "0 8px", fontSize: "12px" }}
              >
                {t("cleaner.btnBrowseFolder")}
              </Button>
              <Button
                size="small"
                appearance="subtle"
                disabled={isCleaning || queue.length === 0}
                onClick={handleClearQueue}
                style={{ height: "22px", padding: "0 8px", fontSize: "12px" }}
              >
                {t("cleaner.btnClearQueue")}
              </Button>
            </div>
          </div>
        </div>
      )}

      <CleaningIndicator
        isCleaning={isCleaning}
        currentProgress={currentProgress}
        fallbackFileName={
          (currentProgress.current > 0 && queue[currentProgress.current - 1]?.name) ||
          queue[0]?.name
        }
        t={t}
      />

      {errorMessage && (
        <MessageBar intent="error" icon={<DismissCircleRegular />}>
          <MessageBarBody>{errorMessage}</MessageBarBody>
        </MessageBar>
      )}

      <div className="cleaner-action-bar">
        <Checkbox
          checked={overwrite}
          disabled={isCleaning}
          onChange={(_, data) => setOverwrite(Boolean(data.checked))}
          label={t("cleaner.overwriteLabel")}
        />

        <div>
          {isCleaning ? (
            <Button
              className="btn-terminate"
              size="medium"
              icon={<DismissCircleRegular />}
              onClick={handleAbortCleaning}
            >
              {t("cleaner.btnAbort")}
            </Button>
          ) : (
            <Button
              appearance="primary"
              size="medium"
              className="btn-start-cleaning"
              icon={<PlayRegular style={{ color: "#ffffff" }} />}
              disabled={queue.length === 0}
              onClick={handleStartCleaning}
              title={queue.length === 0 ? t("cleaner.errNoFile") : undefined}
            >
              {t("cleaner.btnStart")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

export default FileCleaner;
