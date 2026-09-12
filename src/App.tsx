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

const fontStack = "system-ui, sans-serif";

const appDarkTheme: Theme = {
  ...webDarkTheme,
  fontFamilyBase: fontStack,
  fontWeightRegular: 500,
  fontWeightMedium: 500,
  fontWeightSemibold: 500,
  fontWeightBold: 500,
};

const appLightTheme: Theme = {
  ...webLightTheme,
  fontFamilyBase: fontStack,
  fontWeightRegular: 500,
  fontWeightMedium: 500,
  fontWeightSemibold: 500,
  fontWeightBold: 500,
};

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
import FileCleaner from "./components/FileCleaner";
import DiffViewer from "./components/DiffViewer";
import RuleManager from "./components/RuleManager";
import SettingsView from "./components/SettingsView";
import type { CleaningResponse, ReplaceRule } from "./components/types";
import { DEFAULT_RULES } from "./defaultRules";

const useStyles = makeStyles({
  sidebarTop: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("8px"),
  },
  sidebarBottom: {
    display: "flex",
    flexDirection: "column",
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: tokens.colorNeutralStroke2,
    paddingTop: "6px",
  },
});

const getAppWindow = () => {
  try {
    if (typeof window !== "undefined" && (window as any).__TAURI_INTERNALS__) {
      return getCurrentWindow();
    }
  } catch (e) {
    console.warn("[Window] Tauri window API unavailable:", e);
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
  const [rules, setRules] = useState<ReplaceRule[]>(DEFAULT_RULES);
  const [cleaningResult, setCleaningResult] = useState<CleaningResponse | null>(null);
  const [batchCleaningResults, setBatchCleaningResults] = useState<CleaningResponse[]>([]);
  const [selectedTab, setSelectedTab] = useState<"cleaner" | "rules" | "settings">("cleaner");
  const [settingsBounceKey, setSettingsBounceKey] = useState<number>(0);
  const [topBounceKey, setTopBounceKey] = useState<number>(0);
  const [navDirection, setNavDirection] = useState<"none" | "from-settings">("none");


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
        if (stored && stored.length > 0) {
          setRules(applySavedEnabledState(stored));
        }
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

  const dragStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastClickRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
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
        .catch((err) => console.error("[Window] Toggle maximize failed:", err));
    }
  };

  const handleTitlebarMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;

    const now = Date.now();
    const isDoubleClick =
      e.detail === 2 ||
      (lastClickRef.current.time > 0 &&
        now - lastClickRef.current.time < 450 &&
        Math.hypot(e.screenX - lastClickRef.current.x, e.screenY - lastClickRef.current.y) < 12);

    if (isDoubleClick) {
      dragStartPosRef.current = null;
      lastClickRef.current = { time: 0, x: 0, y: 0 };
      handleToggleMaximize(e);
      return;
    }

    lastClickRef.current = { time: now, x: e.screenX, y: e.screenY };
    dragStartPosRef.current = { x: e.screenX, y: e.screenY };
  };

  const handleTitlebarMouseMove = (e: React.MouseEvent) => {
    if (isMaximized || !dragStartPosRef.current || e.buttons !== 1) {
      dragStartPosRef.current = null;
      return;
    }

    const dx = e.screenX - dragStartPosRef.current.x;
    const dy = e.screenY - dragStartPosRef.current.y;
    if (dx * dx + dy * dy >= 25) {
      dragStartPosRef.current = null;
      const win = getAppWindow();
      if (win) {
        win.startDragging().catch((err) => {
          console.warn("[Window] Start dragging failed:", err);
        });
      }
    }
  };

  const handleTitlebarMouseUp = () => {
    dragStartPosRef.current = null;
  };

  const handleMinimize = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const win = getAppWindow();
    if (win) {
      win.minimize().catch((err) => console.error("[Window] Minimize failed:", err));
    }
  };

  const handleClose = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const win = getAppWindow();
    if (win) {
      win.close().catch((err) => {
        console.warn("[Window] Close failed, trying destroy:", err);
        win.destroy().catch((err2) => console.error("[Window] Destroy failed:", err2));
      });
    }
  };

  return (
    <FluentProvider
      theme={isDarkMode ? appDarkTheme : appLightTheme}
      style={{ height: "100%", width: "100%", overflow: "hidden" }}
    >
      <div className="app-shell">
        {/* Custom Windows 10 Titlebar */}
        <header
          className="app-titlebar"
          onMouseDown={handleTitlebarMouseDown}
          onMouseMove={handleTitlebarMouseMove}
          onMouseUp={handleTitlebarMouseUp}
          onDoubleClick={handleToggleMaximize}
        >
          {/* Draggable Title and App Branding Area */}
          <div className="app-titlebar-drag">
            <DocumentBulletListRegular style={{ color: tokens.colorBrandForeground1 }} />
            <Text size={300} weight="semibold" style={{ color: tokens.colorNeutralForeground1 }}>
              {t("app.name")}
            </Text>
          </div>

          {/* Interactive Window Caption Controls (Non-Draggable) */}
          <div
            className="app-titlebar-right"
            onMouseDown={(e) => e.stopPropagation()}
            onMouseMove={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {/* Fluent Window Caption Controls with Win10 Instant Hover Jumping */}
            <Button
              appearance="subtle"
              icon={<Subtract16Regular />}
              onClick={handleMinimize}
              onMouseDown={(e) => e.stopPropagation()}
              title={t("window.minimize")}
              className="caption-button"
              aria-label={t("window.minimize")}
            />
            <Button
              appearance="subtle"
              icon={isMaximized ? <SquareMultiple16Regular /> : <Square16Regular />}
              onClick={handleToggleMaximize}
              onMouseDown={(e) => e.stopPropagation()}
              title={isMaximized ? t("window.restore") : t("window.maximize")}
              className="caption-button"
              aria-label={isMaximized ? t("window.restore") : t("window.maximize")}
            />
            <Button
              appearance="subtle"
              icon={<Dismiss16Regular />}
              onClick={handleClose}
              onMouseDown={(e) => e.stopPropagation()}
              title={t("window.close")}
              className="caption-button caption-button-close"
              aria-label={t("window.close")}
            />
          </div>
        </header>

        {/* Dual-Column Layout */}
        <div className="app-body">
          {/* Left Navigation Sidebar */}
          <aside className="app-sidebar">
            <TabList
              selectedValue={selectedTab === "settings" ? "" : selectedTab}
              onTabSelect={(_, data) => {
                const nextTab = data.value as "cleaner" | "rules";
                if (selectedTab === "settings") {
                  setNavDirection("from-settings");
                  setTopBounceKey((prev) => prev + 1);
                } else {
                  setNavDirection("none");
                }
                setSelectedTab(nextTab);
              }}
              vertical
              className={styles.sidebarTop}
            >
              <Tab
                key={navDirection === "from-settings" && selectedTab === "cleaner" ? `cleaner-${topBounceKey}` : "cleaner"}
                value="cleaner"
                icon={<BroomRegular />}
                className={selectedTab === "cleaner" && navDirection === "from-settings" ? "app-tab-bounce-up" : ""}
              >
                {t("app.navCleaner")}
              </Tab>

              <Tab
                key={navDirection === "from-settings" && selectedTab === "rules" ? `rules-${topBounceKey}` : "rules"}
                value="rules"
                icon={<DocumentBulletListRegular />}
                className={selectedTab === "rules" && navDirection === "from-settings" ? "app-tab-bounce-up" : ""}
              >
                {t("app.navRules")}
              </Tab>
            </TabList>

            {/* Bottom-Pinned Settings Tab */}
            <TabList
              selectedValue={selectedTab === "settings" ? "settings" : ""}
              onTabSelect={(_, data) => {
                setSettingsBounceKey((prev) => prev + 1);
                setNavDirection("none");
                setSelectedTab(data.value as "settings");
              }}
              vertical
              className={styles.sidebarBottom}
            >
              <Tab
                key={settingsBounceKey}
                value="settings"
                icon={<SettingsRegular />}
                className="app-tab-settings"
              >
                {t("app.navSettings")}
              </Tab>
            </TabList>
          </aside>

          {/* Right Main Content Canvas */}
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
