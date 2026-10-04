import React, { useState, useEffect, useRef, useMemo } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Text,
  Input,
  Switch,
  Dropdown,
  Option,
  Badge,
  Divider,
  Button,
  Dialog,
  DialogSurface,
  DialogTitle,
  DialogBody,
  DialogActions,
  DialogContent,
  makeStyles,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import {
  ColorRegular,
  LocalLanguageRegular,
  FlashRegular,
  InfoRegular,
  DocumentTextRegular,
  ClearFormattingRegular,
  DismissRegular,
} from "@fluentui/react-icons";
import { useI18n } from "../../i18n";
import logoSvg from "../../assets/logo.svg";
import { getSavedSettings, type AppSettings, type LogPayload } from "../../types";
import { logStore } from "../../stores/logStore";

type LogFilterLevel = "ALL" | "ERROR" | "WARN" | "INFO" | "DEBUG";
const TAG_CLASS: Record<string, string> = {
  SUCCESS: "log-tag-success",
  WARN: "log-tag-warn",
  ERROR: "log-tag-error",
  DEBUG: "log-tag-debug",
};

interface SettingsViewProps {
  isDarkMode: boolean;
  onToggleTheme: (dark: boolean) => void;
  locale: string;
  onLocaleChange: (locale: "zh-CN" | "en-US") => void;
}

const useStyles = makeStyles({
  container: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("16px"),
  },
  section: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("14px"),
    ...shorthands.padding("14px", "16px"),
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderRadius("0px"),
  },
  sectionHeader: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("8px"),
  },
  settingRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    ...shorthands.gap("16px"),
    flexWrap: "wrap",
    minHeight: "36px",
  },
  settingLead: {
    display: "flex",
    alignItems: "flex-start",
    ...shorthands.gap("12px"),
    flex: 1,
    minWidth: "220px",
  },
  iconAnchor: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "24px",
    height: "24px",
    flexShrink: 0,
    marginTop: "0px",
  },
  settingLabelGroup: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("2px"),
    flex: 1,
  },
  aboutInfoBox: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("6px"),
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.padding("12px"),
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderRadius("0px"),
  },
});

export const SettingsView: React.FC<SettingsViewProps> = ({
  isDarkMode,
  onToggleTheme,
  locale,
  onLocaleChange,
}) => {
  const styles = useStyles();
  const { t } = useI18n();

  const [settings, setSettings] = useState<AppSettings>(getSavedSettings);
  const [isLogDialogOpen, setIsLogDialogOpen] = useState(false);
  const [logs, setLogs] = useState<LogPayload[]>(() => logStore.getLogs());
  const [selectedLevel, setSelectedLevel] = useState<LogFilterLevel>("ALL");
  const logContainerRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);

  useEffect(() => {
    setSettings(getSavedSettings());
  }, []);

  useEffect(() => {
    if (!isLogDialogOpen) return;
    setLogs([...logStore.getLogs()]);
    return logStore.subscribe(() => {
      setLogs([...logStore.getLogs()]);
    });
  }, [isLogDialogOpen]);

  const logCounts = useMemo(() => {
    const counts: Record<LogFilterLevel, number> = { ALL: logs.length, ERROR: 0, WARN: 0, INFO: 0, DEBUG: 0 };
    for (const log of logs) {
      const lvl = log.level.toUpperCase() as LogFilterLevel;
      if (counts[lvl] !== undefined) counts[lvl]++;
    }
    return counts;
  }, [logs]);

  const filteredLogs = useMemo(() => {
    if (selectedLevel === "ALL") return logs;
    return logs.filter((log) => {
      const lvl = log.level.toUpperCase();
      if (selectedLevel === "ERROR") return lvl === "ERROR";
      if (selectedLevel === "WARN") return lvl === "WARN";
      if (selectedLevel === "DEBUG") return lvl === "DEBUG";
      if (selectedLevel === "INFO") return lvl === "INFO" || lvl === "SUCCESS";
      return true;
    });
  }, [logs, selectedLevel]);

  const rowVirtualizer = useVirtualizer({
    count: filteredLogs.length,
    getScrollElement: () => logContainerRef.current,
    estimateSize: () => 22,
    overscan: 10,
  });

  const handleConsoleScroll = () => {
    if (!logContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = logContainerRef.current;
    isAtBottomRef.current = scrollHeight - scrollTop - clientHeight <= 30;
  };

  useEffect(() => {
    if (isLogDialogOpen && isAtBottomRef.current && filteredLogs.length > 0) {
      rowVirtualizer.scrollToIndex(filteredLogs.length - 1, { align: "end" });
    }
  }, [filteredLogs.length, isLogDialogOpen, rowVirtualizer]);

  const handleFilterChange = (lvl: LogFilterLevel) => {
    setSelectedLevel(lvl);
    isAtBottomRef.current = true;
    requestAnimationFrame(() => {
      if (filteredLogs.length > 0) {
        rowVirtualizer.scrollToIndex(filteredLogs.length - 1, { align: "end" });
      }
    });
  };

  const handleUpdateThreads = (val: string) => {
    const num = parseInt(val, 10);
    const updated = {
      ...settings,
      maxThreads: isNaN(num) ? 1 : Math.max(1, Math.min(32, num)),
    };
    setSettings(updated);
    localStorage.setItem("novelmikuer_settings", JSON.stringify(updated));
  };

  return (
    <div className={styles.container}>
      <div className={styles.section}>
        <div className={styles.settingRow}>
          <div className={styles.settingLead}>
            <div className={styles.iconAnchor}>
              <ColorRegular style={{ color: tokens.colorBrandForeground1, fontSize: "20px" }} />
            </div>
            <div className={styles.settingLabelGroup}>
              <Text weight="semibold" size={300}>
                {t("settings.themeTitle")}
              </Text>
            </div>
          </div>

          <Switch
            checked={isDarkMode}
            onChange={(_, data) => onToggleTheme(Boolean(data.checked))}
            label={isDarkMode ? t("settings.themeDark") : t("settings.themeLight")}
          />
        </div>

        <Divider />

        <div className={styles.settingRow}>
          <div className={styles.settingLead}>
            <div className={styles.iconAnchor}>
              <LocalLanguageRegular style={{ color: tokens.colorBrandForeground1, fontSize: "20px" }} />
            </div>
            <div className={styles.settingLabelGroup}>
              <Text weight="semibold" size={300}>
                {t("settings.languageTitle")}
              </Text>
            </div>
          </div>

          <div style={{ width: "120px" }}>
            <Dropdown
              value={locale === "zh-CN" ? t("settings.langZh") : t("settings.langEn")}
              selectedOptions={[locale]}
              onOptionSelect={(_, data) => {
                if (data.optionValue) {
                  onLocaleChange(data.optionValue as "zh-CN" | "en-US");
                }
                setTimeout(() => {
                  if (document.activeElement instanceof HTMLElement) {
                    document.activeElement.blur();
                  }
                }, 40);
              }}
              onOpenChange={(_, data) => {
                if (!data.open) {
                  setTimeout(() => {
                    if (document.activeElement instanceof HTMLElement) {
                      document.activeElement.blur();
                    }
                  }, 40);
                }
              }}
              style={{ width: "100%", minWidth: "unset" }}
            >
              <Option value="zh-CN" text={t("settings.langZh")}>
                {t("settings.langZh")}
              </Option>
              <Option value="en-US" text={t("settings.langEn")}>
                {t("settings.langEn")}
              </Option>
            </Dropdown>
          </div>
        </div>

        <Divider />

        <div className={styles.settingRow}>
          <div className={styles.settingLead}>
            <div className={styles.iconAnchor}>
              <FlashRegular style={{ color: tokens.colorBrandForeground1, fontSize: "20px" }} />
            </div>
            <div className={styles.settingLabelGroup}>
              <Text weight="semibold" size={300}>
                {t("settings.threadsLabel")}
              </Text>
            </div>
          </div>

          <div style={{ width: "120px" }}>
            <Input
              type="number"
              min={1}
              max={32}
              value={String(settings.maxThreads)}
              onChange={(_, data) => handleUpdateThreads(data.value)}
              style={{ width: "100%" }}
            />
          </div>
        </div>

        <Divider />

        <div className={styles.settingRow}>
          <div className={styles.settingLead}>
            <div className={styles.iconAnchor}>
              <DocumentTextRegular style={{ color: tokens.colorBrandForeground1, fontSize: "20px" }} />
            </div>
            <div className={styles.settingLabelGroup}>
              <Text weight="semibold" size={300}>
                {t("settings.logViewerTitle")}
              </Text>
            </div>
          </div>

          <Button
            appearance="secondary"
            icon={<DocumentTextRegular />}
            onClick={() => setIsLogDialogOpen(true)}
          >
            {t("settings.btnOpenLogViewer")}
          </Button>
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <InfoRegular style={{ color: tokens.colorBrandForeground1 }} />
          <Text weight="semibold" size={400}>
            {t("settings.sectionAbout")}
          </Text>
        </div>

        <div className={styles.aboutInfoBox}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <img src={logoSvg} alt="NovelMikuer" style={{ width: 40, height: 40, flexShrink: 0 }} />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Text weight="bold" size={400}>
                  NovelMikuer
                </Text>
                <Badge appearance="filled" color="brand">
                  v0.1.0
                </Badge>
              </div>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3, display: "block", marginTop: "2px" }}>
                {t("settings.license")}
              </Text>
            </div>
          </div>

          <Text size={300} style={{ color: tokens.colorNeutralForeground2, marginTop: "8px" }}>
            {t("settings.aboutDesc")}
          </Text>
        </div>
      </div>

      <Dialog open={isLogDialogOpen} onOpenChange={(_, data) => setIsLogDialogOpen(data.open)}>
        <DialogSurface style={{ maxWidth: "720px", width: "90%", padding: "20px" }}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label={t("settings.btnCloseLog")}
                  icon={<DismissRegular />}
                  onClick={() => setIsLogDialogOpen(false)}
                />
              }
            >
              {t("settings.logModalTitle")}
            </DialogTitle>
            <DialogContent style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  flexWrap: "wrap",
                }}
              >
                {(
                  [
                    { key: "ALL" as const, label: t("settings.logFilterAll"), chipClass: "" },
                    { key: "ERROR" as const, label: "ERROR", chipClass: "chip-error" },
                    { key: "WARN" as const, label: "WARN", chipClass: "chip-warn" },
                    { key: "INFO" as const, label: "INFO", chipClass: "chip-info" },
                    { key: "DEBUG" as const, label: "DEBUG", chipClass: "chip-debug" },
                  ]
                ).map((item) => {
                  const isActive = selectedLevel === item.key;
                  const count = logCounts[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`log-filter-chip ${item.chipClass} ${isActive ? "active" : ""}`}
                      onClick={() => handleFilterChange(item.key)}
                    >
                      <span>{item.label}</span>
                      <span
                        style={{
                          marginLeft: "6px",
                          padding: "0 5px",
                          fontSize: "11px",
                          lineHeight: "16px",
                          backgroundColor: isActive ? "rgba(255, 255, 255, 0.22)" : "rgba(128, 128, 128, 0.15)",
                        }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                ref={logContainerRef}
                onScroll={handleConsoleScroll}
                className={`log-console-body ${isDarkMode ? "log-console-dark" : "log-console-light"}`}
                style={{
                  height: "360px",
                  maxHeight: "360px",
                  padding: "8px 10px",
                  position: "relative",
                  overflowY: "auto",
                }}
              >
                {filteredLogs.length === 0 ? (
                  <div className="log-empty" style={{ paddingTop: "8px" }}>
                    {t("settings.noLogs")}
                  </div>
                ) : (
                  <div
                    style={{
                      height: `${rowVirtualizer.getTotalSize()}px`,
                      width: "100%",
                      position: "relative",
                    }}
                  >
                    {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                      const log = filteredLogs[virtualRow.index];
                      if (!log) return null;
                      const tagClass = TAG_CLASS[log.level] || "log-tag-info";

                      return (
                        <div
                          key={virtualRow.key}
                          data-index={virtualRow.index}
                          ref={rowVirtualizer.measureElement}
                          className="log-line"
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            transform: `translateY(${virtualRow.start}px)`,
                          }}
                        >
                          <span className="log-time">[{log.timestamp}]</span>
                          <span className={tagClass}>[{log.level}]</span>
                          <span>{log.message}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </DialogContent>
            <DialogActions style={{ marginTop: "16px", display: "flex", justifyContent: "space-between" }}>
              <Button
                appearance="subtle"
                icon={<ClearFormattingRegular />}
                onClick={() => logStore.clear()}
                disabled={logs.length === 0}
              >
                {t("settings.btnClearLog")}
              </Button>
              <Button
                appearance="primary"
                onClick={() => setIsLogDialogOpen(false)}
              >
                {t("settings.btnCloseLog")}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
};

export default SettingsView;
