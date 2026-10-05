import React, { useState, useEffect, useRef } from "react";
import {
  FluentProvider,
  webDarkTheme,
  webLightTheme,
  type Theme,
  TabList,
  Tab,
  Text,
  Button,
  tokens,
  makeStyles,
  shorthands,
} from "@fluentui/react-components";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  DocumentBulletListRegular,
  BroomRegular,
  SettingsRegular,
  Subtract16Regular,
  Square16Regular,
  SquareMultiple16Regular,
  Dismiss16Regular,
} from "@fluentui/react-icons";
import { useI18n } from "./i18n";
import FileCleaner from "./components/cleaner/FileCleaner";
import DiffViewer from "./components/cleaner/DiffViewer";
import RuleManager from "./components/rules/RuleManager";
import SettingsView from "./components/settings/SettingsView";
import logoSvg from "./assets/logo.svg";
import type { CleaningResponse, ReplaceRule } from "./types";

type ResizeDirection = "East" | "North" | "NorthEast" | "NorthWest" | "South" | "SouthEast" | "SouthWest" | "West";

export const isMac =
  typeof navigator !== "undefined" &&
  (/Macintosh|Mac OS X|macOS/i.test(navigator.userAgent) ||
    (typeof navigator.platform === "string" && /Mac/i.test(navigator.platform)));

const fontTheme = {
  fontFamilyBase: isMac
    ? '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Helvetica Neue", sans-serif'
    : "system-ui, sans-serif",
  fontWeightRegular: 500 as const,
  fontWeightMedium: 500 as const,
  fontWeightSemibold: 500 as const,
  fontWeightBold: 500 as const,
};
const appDarkTheme: Theme = { ...webDarkTheme, ...fontTheme };
const appLightTheme: Theme = { ...webLightTheme, ...fontTheme };

const useStyles = makeStyles({
  sidebarTop: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("8px"),
  },
  sidebarBottom: {
    display: "flex",
    flexDirection: "column",
  },
});

const getAppWindow = () => {
  try {
    if (typeof window !== "undefined" && (window as any).__TAURI_INTERNALS__) {
      return getCurrentWindow();
    }
  } catch {
    // ignore
  }
  return null;
};

export const App: React.FC = () => {
  const styles = useStyles();
  const { locale, setLocale, t } = useI18n();

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("novelmikuer_theme");
    return saved ? saved === "dark" : true;
  });

  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [rules, setRules] = useState<ReplaceRule[]>([]);
  const [cleaningResult, setCleaningResult] = useState<CleaningResponse | null>(null);
  const [batchCleaningResults, setBatchCleaningResults] = useState<CleaningResponse[]>([]);
  const [selectedTab, setSelectedTab] = useState<"cleaner" | "rules" | "settings">("cleaner");


  useEffect(() => {
    localStorage.setItem("novelmikuer_theme", isDarkMode ? "dark" : "light");
  }, [isDarkMode]);

  const applySavedEnabledState = (loadedRules: ReplaceRule[]): ReplaceRule[] => {
    try {
      const saved = localStorage.getItem("novelmikuer_rules_enabled");
      if (!saved) return loadedRules;
      const enabledMap: Record<string, boolean> = JSON.parse(saved);
      return loadedRules.map((r, idx) => {
        const key = String(r.id ?? r.name ?? idx);
        if (key in enabledMap) {
          return { ...r, isEnabled: enabledMap[key] };
        }
        return r;
      });
    } catch {
      return loadedRules;
    }
  };

  const handleRulesChange = (updated: ReplaceRule[]) => {
    setRules(updated);
    try {
      const enabledMap: Record<string, boolean> = {};
      updated.forEach((r, idx) => {
        const key = String(r.id ?? r.name ?? idx);
        enabledMap[key] = r.isEnabled;
      });
      localStorage.setItem("novelmikuer_rules_enabled", JSON.stringify(enabledMap));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    invoke<ReplaceRule[]>("get_stored_rules_command")
      .then((stored) => {
        setRules(applySavedEnabledState(stored || []));
      })
      .catch((err) => console.error("[Storage] 读取规则失败:", err));

    let unlisten: (() => void) | undefined;
    listen<ReplaceRule[]>("rules_updated", (event) => {
      if (event.payload && Array.isArray(event.payload)) {
        setRules(applySavedEnabledState(event.payload));
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    const win = getAppWindow();
    if (win) {
      win.isMaximized().then(setIsMaximized).catch(() => {});
      win.onResized(async () => {
        setIsMaximized(await win.isMaximized());
      }).then((fn) => {
        unlisten = fn;
      }).catch(() => {});
    }

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const lastToggleTimeRef = useRef<number>(0);

  const handleToggleMaximize = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const now = Date.now();
    if (now - lastToggleTimeRef.current < 400) return;
    lastToggleTimeRef.current = now;

    const win = getAppWindow();
    if (win) {
      win.toggleMaximize()
        .then(() => win.isMaximized())
        .then(setIsMaximized)
        .catch(() => {});
    }
  };

  const handleStartResize = (direction: ResizeDirection) => (e: React.MouseEvent) => {
    if (e.button !== 0 || isMaximized) return;
    e.preventDefault();
    e.stopPropagation();
    const win = getAppWindow();
    if (win) {
      win.startResizeDragging(direction).catch(() => {});
    }
  };

  const handleTitlebarMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (
      target.closest("button") ||
      target.closest(".caption-button") ||
      target.closest(".macos-traffic-lights") ||
      target.closest(".app-titlebar-right")
    ) {
      return;
    }
    if (e.detail === 2) {
      handleToggleMaximize(e);
      return;
    }
    const win = getAppWindow();
    if (win) {
      win.startDragging().catch((err) => {
        console.warn("[Window] startDragging failed:", err);
      });
    }
  };

  const handleMinimize = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const win = getAppWindow();
    if (win) {
      win.minimize().catch(() => {});
    }
  };

  const handleClose = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const win = getAppWindow();
    if (win) {
      win.close().catch(() => {});
    }
  };

  return (
    <FluentProvider
      theme={isDarkMode ? appDarkTheme : appLightTheme}
      style={{ height: "100%", width: "100%", overflow: "hidden" }}
    >
      <div className={`app-shell ${isMac ? "is-macos" : ""}`}>
        {!isMaximized && !isMac && (
          <div className="window-resize-edges" aria-hidden="true">
            <div className="resize-edge resize-edge-top" onMouseDown={handleStartResize("North")} />
            <div className="resize-edge resize-edge-bottom" onMouseDown={handleStartResize("South")} />
            <div className="resize-edge resize-edge-left" onMouseDown={handleStartResize("West")} />
            <div className="resize-edge resize-edge-right" onMouseDown={handleStartResize("East")} />
            <div className="resize-corner resize-corner-top-left" onMouseDown={handleStartResize("NorthWest")} />
            <div className="resize-corner resize-corner-top-right" onMouseDown={handleStartResize("NorthEast")} />
            <div className="resize-corner resize-corner-bottom-left" onMouseDown={handleStartResize("SouthWest")} />
            <div className="resize-corner resize-corner-bottom-right" onMouseDown={handleStartResize("SouthEast")} />
          </div>
        )}

        <header
          className={`app-titlebar ${isMac ? "app-titlebar-mac" : ""}`}
          data-tauri-drag-region="deep"
          onMouseDown={handleTitlebarMouseDown}
          onDoubleClick={handleToggleMaximize}
        >
          {isMac ? (
            <>
              <div
                className="macos-traffic-lights"
                onMouseDown={(e) => e.stopPropagation()}
                onMouseMove={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="traffic-light traffic-light-close"
                  onClick={handleClose}
                  title={t("window.close")}
                  aria-label={t("window.close")}
                >
                  <svg className="traffic-light-icon" viewBox="0 0 12 12">
                    <path d="M3.5 3.5l5 5M8.5 3.5l-5 5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="traffic-light traffic-light-minimize"
                  onClick={handleMinimize}
                  title={t("window.minimize")}
                  aria-label={t("window.minimize")}
                >
                  <svg className="traffic-light-icon" viewBox="0 0 12 12">
                    <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="traffic-light traffic-light-maximize"
                  onClick={handleToggleMaximize}
                  title={isMaximized ? t("window.restore") : t("window.maximize")}
                  aria-label={isMaximized ? t("window.restore") : t("window.maximize")}
                >
                  <svg className="traffic-light-icon" viewBox="0 0 12 12">
                    {isMaximized ? (
                      <path d="M3.5 5.5l2.5-2.5m0 0H3m3 0V6M8.5 6.5L6 9m0 0h3m-3 0V6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
                    ) : (
                      <path d="M3.5 8.5l5-5M4 3.5h4.5V8" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
                    )}
                  </svg>
                </button>
              </div>

              <div className="app-titlebar-mac-center" data-tauri-drag-region="deep">
                <img src={logoSvg} alt="" style={{ width: 15, height: 15, flexShrink: 0 }} />
                <Text size={300} weight="semibold" style={{ color: tokens.colorNeutralForeground1 }}>
                  {t("app.name")}
                </Text>
              </div>

              <div className="macos-traffic-lights-spacer" aria-hidden="true" />
            </>
          ) : (
            <>
              <div className="app-titlebar-drag" data-tauri-drag-region="deep">
                <img src={logoSvg} alt="" style={{ width: 16, height: 16, flexShrink: 0 }} />
                <Text size={300} weight="semibold" style={{ color: tokens.colorNeutralForeground1 }}>
                  {t("app.name")}
                </Text>
              </div>

              <div
                className="app-titlebar-right"
                onMouseDown={(e) => e.stopPropagation()}
                onMouseMove={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <Button
                  appearance="subtle"
                  icon={<Subtract16Regular />}
                  onClick={handleMinimize}
                  title={t("window.minimize")}
                  className="caption-button"
                  aria-label={t("window.minimize")}
                />
                <Button
                  appearance="subtle"
                  icon={isMaximized ? <SquareMultiple16Regular /> : <Square16Regular />}
                  onClick={handleToggleMaximize}
                  title={isMaximized ? t("window.restore") : t("window.maximize")}
                  className="caption-button"
                  aria-label={isMaximized ? t("window.restore") : t("window.maximize")}
                />
                <Button
                  appearance="subtle"
                  icon={<Dismiss16Regular />}
                  onClick={handleClose}
                  title={t("window.close")}
                  className="caption-button caption-button-close"
                  aria-label={t("window.close")}
                />
              </div>
            </>
          )}
        </header>

        <div className="app-body">
          <aside className="app-sidebar">
            <TabList
              selectedValue={selectedTab === "settings" ? "" : selectedTab}
              onTabSelect={(_, data) => setSelectedTab(data.value as "cleaner" | "rules")}
              vertical
              className={styles.sidebarTop}
            >
              <Tab value="cleaner" icon={<BroomRegular />}>
                {t("app.navCleaner")}
              </Tab>
              <Tab value="rules" icon={<DocumentBulletListRegular />}>
                {t("app.navRules")}
              </Tab>
            </TabList>

            <TabList
              selectedValue={selectedTab === "settings" ? "settings" : ""}
              onTabSelect={(_, data) => setSelectedTab(data.value as "settings")}
              vertical
              className={styles.sidebarBottom}
            >
              <Tab value="settings" icon={<SettingsRegular />}>
                {t("app.navSettings")}
              </Tab>
            </TabList>
          </aside>

          <main className="app-main">
            {selectedTab === "cleaner" && (
              <>
                {cleaningResult && (
                  <DiffViewer
                    result={cleaningResult}
                    allResults={batchCleaningResults}
                    onSelectResult={setCleaningResult}
                    onClose={() => setCleaningResult(null)}
                  />
                )}
                <FileCleaner
                  rules={rules}
                  onSuccess={(res, all) => {
                    setCleaningResult(res);
                    if (all) setBatchCleaningResults(all);
                  }}
                />
              </>
            )}

            {selectedTab === "rules" && (
              <RuleManager
                rules={rules}
                onRulesChange={handleRulesChange}
              />
            )}

            {selectedTab === "settings" && (
              <SettingsView
                isDarkMode={isDarkMode}
                onToggleTheme={setIsDarkMode}
                locale={locale}
                onLocaleChange={setLocale}
              />
            )}
          </main>
        </div>
      </div>
    </FluentProvider>
  );
};

export default App;
