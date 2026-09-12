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
import { useI18n } from "../i18n";
import { getSavedSettings, type AppSettings, type LogPayload } from "./types";
import { logStore } from "../logStore";

type LogFilterLevel = "ALL" | "ERROR" | "WARN" | "INFO" | "DEBUG";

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
    backgroundColor: tokens.colorNeutralBackground2,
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
    backgroundColor: tokens.colorNeutralBackground2,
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
    let all = 0;
    let error = 0;
    let warn = 0;
    let info = 0;
    let debug = 0;

    for (const log of logs) {
      all++;
      const lvl = log.level.toUpperCase();
      if (lvl === "ERROR") error++;
      else if (lvl === "WARN") warn++;
      else if (lvl === "DEBUG") debug++;
      else info++;
    }
    return { ALL: all, ERROR: error, WARN: warn, INFO: info, DEBUG: debug };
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
      {/* Settings List */}
      <div className={styles.section}>
        {/* Row 1: Theme */}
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

        {/* Row 2: Language */}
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
              }}
              style={{ width: "100%", minWidth: "unset", borderRadius: 0 }}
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

        {/* Row 3: Rayon Worker Threads */}
        <div className={styles.settingRow}>
          <div className={styles.settingLead}>
            <div className={styles.iconAnchor}>
              <FlashRegular style={{ color: tokens.colorBrandForeground1, fontSize: "20px" }} />
            </div>
            <div className={styles.settingLabelGroup}>
              <Text weight="semibold" size={300}>
                {t("settings.threadsLabel")}
              </Text>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                {t("settings.threadsDesc")}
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
              style={{ width: "100%", borderRadius: 0 }}
            />
          </div>
        </div>

        <Divider />

        {/* Row 4: Runtime Logs */}
        <div className={styles.settingRow}>
          <div className={styles.settingLead}>
            <div className={styles.iconAnchor}>
              <DocumentTextRegular style={{ color: tokens.colorBrandForeground1, fontSize: "20px" }} />
            </div>
            <div className={styles.settingLabelGroup}>
              <Text weight="semibold" size={300}>
                {t("settings.logViewerTitle")}
              </Text>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                {t("settings.logViewerDesc")}
              </Text>
            </div>
          </div>

          <Button
            appearance="secondary"
            icon={<DocumentTextRegular />}
            onClick={() => setIsLogDialogOpen(true)}
            style={{ borderRadius: 0 }}
          >
            {t("settings.btnOpenLogViewer")}
          </Button>
        </div>
      </div>

      {/* Section 4: About & Architecture */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <InfoRegular style={{ color: tokens.colorBrandForeground1 }} />
          <Text weight="semibold" size={400}>
            {t("settings.sectionAbout")}
          </Text>
        </div>

        <div className={styles.aboutInfoBox}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Text weight="bold" size={400}>
              NovelMikuer
            </Text>
            <Badge appearance="filled" color="brand" style={{ borderRadius: 0 }}>
              v0.1.0
            </Badge>
          </div>

          <Text size={300} style={{ color: tokens.colorNeutralForeground2, marginTop: "2px" }}>
            {t("settings.aboutDesc")}
          </Text>

          <Text size={200} style={{ color: tokens.colorNeutralForeground3, marginTop: "4px" }}>
            {t("settings.license")}
          </Text>
        </div>
      </div>

      {/* Real-Time Log Viewer Dialog */}
      <Dialog open={isLogDialogOpen} onOpenChange={(_, data) => setIsLogDialogOpen(data.open)}>
        <DialogSurface style={{ maxWidth: "720px", width: "90%", borderRadius: 0, padding: "20px" }}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label={t("settings.btnCloseLog")}
                  icon={<DismissRegular />}
                  onClick={() => setIsLogDialogOpen(false)}
                  style={{ borderRadius: 0 }}
                />
              }
            >
              {t("settings.logModalTitle")}
            </DialogTitle>
            <DialogContent style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* Filter Chips Bar (between Title and Console) */}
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
                          borderRadius: 0,
                          backgroundColor: isActive ? "rgba(255, 255, 255, 0.22)" : "rgba(128, 128, 128, 0.15)",
                        }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* High-Performance Virtualized Log Body */}
              <div
                ref={logContainerRef}
                onScroll={handleConsoleScroll}
                className={`log-console-body ${isDarkMode ? "log-console-dark" : "log-console-light"}`}
                style={{
                  height: "360px",
                  maxHeight: "360px",
                  padding: "8px 10px",
                  borderRadius: 0,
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
                      let tagClass = "log-tag-info";
                      if (log.level === "SUCCESS") tagClass = "log-tag-success";
                      else if (log.level === "WARN") tagClass = "log-tag-warn";
                      else if (log.level === "ERROR") tagClass = "log-tag-error";
                      else if (log.level === "DEBUG") tagClass = "log-tag-debug";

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
                style={{ borderRadius: 0 }}
              >
                {t("settings.btnClearLog")}
              </Button>
              <Button
                appearance="primary"
                onClick={() => setIsLogDialogOpen(false)}
                style={{ borderRadius: 0 }}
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
