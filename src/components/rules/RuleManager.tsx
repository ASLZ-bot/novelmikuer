import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  Text,
  Button,
  Switch,
  Input,
  Menu,
  MenuTrigger,
  MenuPopover,
  MenuList,
  MenuItem,
  MenuItemRadio,
  MenuDivider,
  MessageBar,
  MessageBarBody,
  makeStyles,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import {
  ArrowSortRegular,
  ClipboardPasteRegular,
  DocumentArrowUpRegular,
  FolderOpenRegular,
  GlobeRegular,
  MoreVerticalRegular,
  SearchRegular,
  DismissRegular,
  CheckmarkCircleRegular,
  DismissCircleRegular,
} from "@fluentui/react-icons";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { match as pinyinMatch, pinyin } from "pinyin-pro";
import { useI18n } from "../../i18n";
import type { ReplaceRule } from "../../types";
import { LiveTrialTester } from "./LiveTrialTester";
import { UrlImportModal } from "./UrlImportModal";

export type RuleSortMode = "order" | "alpha" | "status";

const getInitialSortMode = (): RuleSortMode => {
  if (typeof window !== "undefined" && window.localStorage) {
    const saved = localStorage.getItem("novelmikuer_rule_sort_mode") as RuleSortMode;
    if (saved === "order" || saved === "alpha" || saved === "status") {
      return saved;
    }
  }
  return "order";
};

interface RuleManagerProps {
  rules: ReplaceRule[];
  onRulesChange: (rules: ReplaceRule[]) => void;
}

const useStyles = makeStyles({
  container: {
    display: "flex",
    flexDirection: "column",
    flex: 1,
    height: "100%",
    minHeight: 0,
    ...shorthands.gap("12px"),
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    ...shorthands.gap("6px"),
    height: "26px",
    minHeight: "26px",
  },
  searchInput: {
    ...shorthands.borderRadius("0px"),
    width: "180px",
    height: "26px",
    minHeight: "26px",
    boxSizing: "border-box",
  },
  ruleList: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("6px"),
    flexGrow: 1,
    minHeight: "160px",
    overflowY: "auto",
    paddingRight: "4px",
    transform: "translateZ(0)",
    willChange: "scroll-position",
    contain: "content",
  },
  emptyList: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "120px",
    color: tokens.colorNeutralForeground3,
  },
  ruleRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    ...shorthands.padding("8px", "14px"),
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.borderRadius("0px"),
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    transitionProperty: "background-color, border-color, opacity",
    transitionDuration: "0.15s",
    contain: "layout style",
    contentVisibility: "auto",
    containIntrinsicSize: "42px",
  },
  ruleLeft: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("8px"),
    flexGrow: 1,
    overflow: "hidden",
    minWidth: 0,
  },
  ruleRight: {
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
  },
  ruleTitle: {
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground1,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    cursor: "pointer",
  },
});

export const RuleManager: React.FC<RuleManagerProps> = ({ rules, onRulesChange }) => {
  const styles = useStyles();
  const { t } = useI18n();

  const [isUrlModalOpen, setIsUrlModalOpen] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [sortMode, setSortMode] = useState<RuleSortMode>(getInitialSortMode);
  const [banner, setBanner] = useState<{ intent: "success" | "error" | "info"; text: string } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent | PointerEvent) => {
      const inputEl = searchInputRef.current;
      if (!inputEl) return;

      const inputWrapper = inputEl.closest(".fui-Input") || inputEl;
      if (!inputWrapper.contains(e.target as Node)) {
        if (document.activeElement === inputEl || inputWrapper.contains(document.activeElement)) {
          inputEl.blur();
        }
      }
    };

    window.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, []);

  const showBanner = (intent: "success" | "error" | "info", text: string) => {
    setBanner({ intent, text });
    setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const handleSortChange = (mode: RuleSortMode) => {
    setSortMode(mode);
    if (typeof window !== "undefined" && window.localStorage) {
      localStorage.setItem("novelmikuer_rule_sort_mode", mode);
    }
  };

  const getSortLabel = (mode: RuleSortMode) => {
    switch (mode) {
      case "order":
        return t("rules.sortOrder");
      case "alpha":
        return t("rules.sortAlpha");
      case "status":
        return t("rules.sortStatus");
      default:
        return "";
    }
  };

  const filteredRulesWithIndex = useMemo(() => {
    const query = searchKeyword.trim().toLowerCase();
    const filtered = rules
      .map((rule, originalIndex) => ({ rule, originalIndex }))
      .filter(({ rule }) => {
        if (query) {
          const title = rule.name || "";
          if (!title) return false;
          if (title.toLowerCase().includes(query)) {
            return true;
          }
          if (query.length >= 2) {
            try {
              const res = pinyinMatch(title, query);
              return Boolean(res && res.length > 0);
            } catch {
              return false;
            }
          }
          return false;
        }
        return true;
      });

    if (sortMode === "order") {
      filtered.sort((a, b) => a.originalIndex - b.originalIndex);
      return filtered;
    }

    if (sortMode === "alpha") {
      const withKey = filtered.map((item) => ({
        item,
        key: pinyin(item.rule.name || "", { toneType: "none", nonZh: "consecutive" }).trim().toLowerCase(),
      }));
      withKey.sort((a, b) => {
        const cmp = a.key.localeCompare(b.key, "zh-Hans-CN", { numeric: true });
        return cmp !== 0 ? cmp : a.item.originalIndex - b.item.originalIndex;
      });
      return withKey.map((x) => x.item);
    }

    if (sortMode === "status") {
      filtered.sort((a, b) => {
        const enabledA = Boolean(a.rule.isEnabled);
        const enabledB = Boolean(b.rule.isEnabled);
        if (enabledA !== enabledB) {
          return enabledA ? -1 : 1;
        }
        return a.originalIndex - b.originalIndex;
      });
      return filtered;
    }

    return filtered;
  }, [rules, searchKeyword, sortMode]);

  const handleToggleAll = (enable: boolean) => {
    const updated = rules.map((rule) => ({ ...rule, isEnabled: enable }));
    onRulesChange(updated);
  };

  const toggleRule = (index: number) => {
    const updated = rules.map((rule, idx) => {
      if (idx === index) {
        return { ...rule, isEnabled: !rule.isEnabled };
      }
      return rule;
    });
    onRulesChange(updated);
  };

  const handleImportFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) return;

      const parsed = await invoke<ReplaceRule[]>("parse_rules_command", {
        jsonStr: text,
      });

      if (parsed && parsed.length > 0) {
        onRulesChange(parsed);
        showBanner("success", t("rules.msgImportSuccess", { count: parsed.length }));
      }
    } catch {
      // 未识别到有效规则时静默忽略
    }
  };

  const handleImportFromFile = async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: "Rule JSON", extensions: ["json", "txt"] }],
      });
      if (!selected) return;

      const filePaths = Array.isArray(selected) ? selected : [selected];
      if (filePaths.length === 0) return;

      const parsed = await invoke<ReplaceRule[]>("import_rules_from_files_command", {
        paths: filePaths,
      });

      if (!parsed || parsed.length === 0) {
        showBanner("error", t("rules.errInvalidJson"));
        return;
      }

      onRulesChange(parsed);
      if (filePaths.length > 1) {
        showBanner("success", t("rules.msgBatchImportSuccess", { count: parsed.length, files: filePaths.length }));
      } else {
        showBanner("success", t("rules.msgImportSuccess", { count: parsed.length }));
      }
    } catch (err: unknown) {
      showBanner("error", t("rules.errImportFailed", { error: String(err) }));
    }
  };

  const handleOpenFolder = async () => {
    try {
      await invoke("open_rules_folder_command");
    } catch (err: unknown) {
      showBanner("error", t("rules.errOpenDirFailed", { error: String(err) }));
    }
  };

  return (
    <div className={styles.container}>
      {banner && (
        <MessageBar intent={banner.intent}>
          <MessageBarBody>{banner.text}</MessageBarBody>
        </MessageBar>
      )}

      <div className={styles.toolbar}>
        <Input
          ref={searchInputRef}
          size="small"
          className={`search-clean-input ${styles.searchInput}`}
          value={searchKeyword}
          onChange={(_, data) => setSearchKeyword(data.value)}
          contentBefore={
            <SearchRegular
              style={{
                color: tokens.colorBrandForeground1,
                marginLeft: "-4px",
                fontSize: "14px",
                pointerEvents: "none",
              }}
            />
          }
          contentAfter={
            searchKeyword ? (
              <DismissRegular
                style={{ cursor: "pointer", color: tokens.colorNeutralForeground3, fontSize: "14px" }}
                onClick={() => {
                  setSearchKeyword("");
                  searchInputRef.current?.focus();
                }}
              />
            ) : undefined
          }
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setSearchKeyword("");
              searchInputRef.current?.blur();
            }
          }}
          aria-label={t("rules.btnSearch")}
        />
        <Menu positioning="below-end" surfaceMotion={null}>
          <MenuTrigger disableButtonEnhancement>
            <Button
              size="small"
              icon={<MoreVerticalRegular style={{ fontSize: "16px" }} />}
              appearance="subtle"
              style={{ height: "26px", minHeight: "26px", width: "28px", minWidth: "28px", padding: 0 }}
              aria-label={t("rules.btnMore")}
            />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <Menu
                surfaceMotion={null}
                checkedValues={{ sort: [sortMode] }}
                onCheckedValueChange={(_, { name, checkedItems }) => {
                  if (name === "sort" && checkedItems[0]) {
                    handleSortChange(checkedItems[0] as RuleSortMode);
                  }
                }}
              >
                <MenuTrigger disableButtonEnhancement>
                  <MenuItem icon={<ArrowSortRegular />} secondaryContent={getSortLabel(sortMode)}>
                    {t("rules.sortTitle")}
                  </MenuItem>
                </MenuTrigger>
                <MenuPopover className="submenu-popover">
                  <MenuList hasCheckmarks>
                    <MenuItemRadio name="sort" value="order" onClick={() => handleSortChange("order")}>
                      {t("rules.sortOrder")}
                    </MenuItemRadio>
                    <MenuItemRadio name="sort" value="alpha" onClick={() => handleSortChange("alpha")}>
                      {t("rules.sortAlpha")}
                    </MenuItemRadio>
                    <MenuItemRadio name="sort" value="status" onClick={() => handleSortChange("status")}>
                      {t("rules.sortStatus")}
                    </MenuItemRadio>
                  </MenuList>
                </MenuPopover>
              </Menu>

              <MenuDivider />

              <MenuItem icon={<CheckmarkCircleRegular />} onClick={() => handleToggleAll(true)}>
                {t("rules.btnEnableAll")}
              </MenuItem>
              <MenuItem icon={<DismissCircleRegular />} onClick={() => handleToggleAll(false)}>
                {t("rules.btnDisableAll")}
              </MenuItem>

              <MenuDivider />

              <MenuItem icon={<FolderOpenRegular />} onClick={handleOpenFolder}>
                {t("rules.btnOpenFolder")}
              </MenuItem>
              <MenuItem icon={<GlobeRegular />} onClick={() => setIsUrlModalOpen(true)}>
                {t("rules.btnImportUrl")}
              </MenuItem>
              <MenuItem icon={<ClipboardPasteRegular />} onClick={handleImportFromClipboard}>
                {t("rules.btnImportClipboard")}
              </MenuItem>
              <MenuItem icon={<DocumentArrowUpRegular />} onClick={handleImportFromFile}>
                {t("rules.btnImportFile")}
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>

      <div className={styles.ruleList}>
        {filteredRulesWithIndex.length === 0 ? (
          <div className={styles.emptyList}>
            <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
              {t("rules.noMatchRules")}
            </Text>
          </div>
        ) : (
          filteredRulesWithIndex.map(({ rule, originalIndex }) => (
            <div
              key={originalIndex}
              className={styles.ruleRow}
              style={{ opacity: rule.isEnabled ? 1 : 0.55 }}
            >
              <div className={styles.ruleLeft}>
                <span
                  className={styles.ruleTitle}
                  onClick={() => toggleRule(originalIndex)}
                  title={rule.name}
                >
                  {rule.name || t("rules.ruleFallback", { id: originalIndex + 1 })}
                </span>
              </div>

              <div className={styles.ruleRight}>
                <Switch
                  checked={rule.isEnabled}
                  onChange={() => toggleRule(originalIndex)}
                  aria-label={`Toggle rule ${rule.name}`}
                />
              </div>
            </div>
          ))
        )}
      </div>

      <LiveTrialTester rules={rules} />

      <UrlImportModal
        open={isUrlModalOpen}
        onOpenChange={setIsUrlModalOpen}
        onImportRules={(newRules) => {
          onRulesChange(newRules);
          showBanner("success", t("rules.msgUrlImportSuccess", { count: newRules.length }));
        }}
      />
    </div>
  );
};

export default RuleManager;
