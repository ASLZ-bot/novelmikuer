import React, { useState, useMemo, useRef } from "react";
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
  TagRegular,
  ChevronDownRegular,
} from "@fluentui/react-icons";
import {
  Overflow,
  OverflowItem,
  useIsOverflowItemVisible,
  useOverflowMenu,
} from "@fluentui/react-overflow";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { match as pinyinMatch, pinyin } from "pinyin-pro";
import { useI18n } from "../i18n";
import type { ReplaceRule } from "./types";
import { LiveTrialTester } from "./rules/LiveTrialTester";
import { UrlImportModal } from "./rules/UrlImportModal";
import { GroupManageModal } from "./rules/GroupManageModal";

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
    justifyContent: "space-between",
    ...shorthands.gap("12px"),
    height: "26px",
    minHeight: "26px",
  },
  groupChips: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("6px"),
    overflowX: "hidden",
    minWidth: 0,
    flexGrow: 1,
    flexShrink: 1,
    height: "26px",
    flexWrap: "nowrap",
  },
  toolbarActions: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("4px"),
    flexShrink: 0,
    height: "26px",
  },
  searchInput: {
    ...shorthands.borderRadius("0px"),
    width: "180px",
    height: "26px",
    minHeight: "26px",
    boxSizing: "border-box",
  },
  groupChip: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    height: "26px",
    paddingTop: 0,
    paddingBottom: 0,
    paddingLeft: "10px",
    paddingRight: "10px",
    boxSizing: "border-box",
    fontSize: tokens.fontSizeBase200,
    lineHeight: "18px",
    cursor: "pointer",
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground2,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderRadius("0px"),
    whiteSpace: "nowrap",
    userSelect: "none",
    transitionProperty: "background-color, color, border-color",
    transitionDuration: "0.12s",
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground3Hover,
      color: tokens.colorNeutralForeground1,
    },
  },
  groupChipActive: {
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    ...shorthands.border("1px", "solid", tokens.colorBrandBackground),
    fontWeight: tokens.fontWeightSemibold,
    "&:hover": {
      backgroundColor: tokens.colorBrandBackgroundHover,
      color: tokens.colorNeutralForegroundOnBrand,
    },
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
    backgroundColor: tokens.colorNeutralBackground2,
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

const UNGROUPED_KEY = "__ungrouped__";

interface OverflowMenuItemProps {
  id: string;
  name: string;
  total: number;
  isSelected: boolean;
  onSelect: (name: string) => void;
  t: (key: string, ...args: any[]) => string;
}

const OverflowMenuItem: React.FC<OverflowMenuItemProps> = ({
  id,
  name,
  total,
  isSelected,
  onSelect,
  t,
}) => {
  const isVisible = useIsOverflowItemVisible(id);

  if (isVisible) {
    return null;
  }

  return (
    <MenuItem
      key={id}
      onClick={() => onSelect(name)}
      style={{
        borderRadius: 0,
        fontWeight: isSelected ? 600 : 500,
        backgroundColor: isSelected ? tokens.colorNeutralBackground1Selected : undefined,
        color: isSelected ? tokens.colorBrandForeground1 : undefined,
        fontSize: "12px",
        height: "28px",
      }}
    >
      <span>{name === UNGROUPED_KEY ? t("rules.groupUngrouped") : name}</span>
      <span
        style={{
          marginLeft: "auto",
          paddingLeft: "12px",
          color: tokens.colorNeutralForeground3,
          fontSize: "11px",
        }}
      >
        ({total})
      </span>
    </MenuItem>
  );
};

interface OverflowMenuProps {
  groups: { name: string; total: number; enabled: number }[];
  selectedGroup: string;
  onSelectGroup: (name: string) => void;
  t: (key: string, ...args: any[]) => string;
  chipClass: string;
  chipActiveClass: string;
}

const OverflowMenu: React.FC<OverflowMenuProps> = ({
  groups,
  selectedGroup,
  onSelectGroup,
  t,
  chipClass,
  chipActiveClass,
}) => {
  const { ref, isOverflowing, overflowCount } = useOverflowMenu<HTMLButtonElement>();

  if (!isOverflowing) {
    return null;
  }

  const isSelectedInOverflow = selectedGroup !== "ALL" && !useIsOverflowItemVisible(selectedGroup);

  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <button
          ref={ref}
          type="button"
          className={`${chipClass} ${isSelectedInOverflow ? chipActiveClass : ""}`}
          style={{ gap: "4px", flexShrink: 0 }}
        >
          <span>
            {isSelectedInOverflow
              ? `${selectedGroup === UNGROUPED_KEY ? t("rules.groupUngrouped") : selectedGroup}`
              : t("rules.groupMore")}{" "}
            ({overflowCount})
          </span>
          <ChevronDownRegular style={{ fontSize: "12px" }} />
        </button>
      </MenuTrigger>
      <MenuPopover
        style={{
          borderRadius: 0,
          maxHeight: "300px",
          minWidth: "150px",
          overflowY: "auto",
          border: `1px solid ${tokens.colorNeutralStroke1}`,
          boxShadow: tokens.shadow8,
        }}
      >
        <MenuList>
          {groups.map((g) => (
            <OverflowMenuItem
              key={g.name}
              id={g.name}
              name={g.name}
              total={g.total}
              isSelected={selectedGroup === g.name}
              onSelect={onSelectGroup}
              t={t}
            />
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
};

export const RuleManager: React.FC<RuleManagerProps> = ({ rules, onRulesChange }) => {
  const styles = useStyles();
  const { t } = useI18n();

  const [isUrlModalOpen, setIsUrlModalOpen] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string>("ALL");
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [isGroupModalOpen, setIsGroupModalOpen] = useState<boolean>(false);
  const [sortMode, setSortMode] = useState<RuleSortMode>(getInitialSortMode);
  const [banner, setBanner] = useState<{ intent: "success" | "error" | "info"; text: string } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  const groups = useMemo(() => {
    const map = new Map<string, { total: number; enabled: number }>();
    let hasUngrouped = false;
    let ungroupedTotal = 0;
    let ungroupedEnabled = 0;

    for (const rule of rules) {
      const g = rule.group?.trim();
      if (g) {
        const entry = map.get(g) || { total: 0, enabled: 0 };
        entry.total += 1;
        if (rule.isEnabled) entry.enabled += 1;
        map.set(g, entry);
      } else {
        hasUngrouped = true;
        ungroupedTotal += 1;
        if (rule.isEnabled) ungroupedEnabled += 1;
      }
    }

    const list: { name: string; total: number; enabled: number }[] = [];
    for (const [name, stats] of map.entries()) {
      list.push({ name, total: stats.total, enabled: stats.enabled });
    }
    if (hasUngrouped) {
      list.push({ name: UNGROUPED_KEY, total: ungroupedTotal, enabled: ungroupedEnabled });
    }
    return list;
  }, [rules]);

  const filteredRulesWithIndex = useMemo(() => {
    const query = searchKeyword.trim().toLowerCase();
    const filtered = rules
      .map((rule, originalIndex) => ({ rule, originalIndex }))
      .filter(({ rule }) => {
        if (selectedGroup !== "ALL") {
          if (selectedGroup === UNGROUPED_KEY) {
            if (rule.group && rule.group.trim()) return false;
          } else {
            if (rule.group?.trim() !== selectedGroup) return false;
          }
        }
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
  }, [rules, selectedGroup, searchKeyword, sortMode]);

  const handleToggleGroup = (groupName: string, enable: boolean) => {
    const updated = rules.map((rule) => {
      const isTarget =
        groupName === UNGROUPED_KEY
          ? !rule.group || !rule.group.trim()
          : rule.group?.trim() === groupName;
      if (isTarget) {
        return { ...rule, isEnabled: enable };
      }
      return rule;
    });
    onRulesChange(updated);
  };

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
      const text = await invoke<string>("read_clipboard_text_command");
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

  const enabledCount = rules.filter((r) => r.isEnabled).length;

  return (
    <div className={styles.container}>
      {banner && (
        <MessageBar intent={banner.intent} style={{ borderRadius: 0 }}>
          <MessageBarBody>{banner.text}</MessageBarBody>
        </MessageBar>
      )}

      {/* Unified Toolbar: Group Chips with Fluent Overflow (Left) + Search & Actions (Right) in One Row */}
      <div className={styles.toolbar}>
        <Overflow minimumVisible={1}>
          <div className={styles.groupChips}>
            <OverflowItem id="ALL" priority={selectedGroup === "ALL" ? 1000 : 900}>
              <button
                type="button"
                className={`${styles.groupChip} ${selectedGroup === "ALL" ? styles.groupChipActive : ""}`}
                onClick={() => setSelectedGroup("ALL")}
              >
                {t("rules.groupAll")} ({rules.length})
              </button>
            </OverflowItem>
            {groups.map((g, idx) => (
              <OverflowItem
                key={g.name}
                id={g.name}
                priority={selectedGroup === g.name ? 1000 : groups.length - idx}
              >
                <button
                  type="button"
                  className={`${styles.groupChip} ${selectedGroup === g.name ? styles.groupChipActive : ""}`}
                  onClick={() => setSelectedGroup(g.name)}
                >
                  {g.name === UNGROUPED_KEY ? t("rules.groupUngrouped") : g.name} ({g.total})
                </button>
              </OverflowItem>
            ))}
            <OverflowMenu
              groups={groups}
              selectedGroup={selectedGroup}
              onSelectGroup={setSelectedGroup}
              t={t}
              chipClass={styles.groupChip}
              chipActiveClass={styles.groupChipActive}
            />
          </div>
        </Overflow>

        <div className={styles.toolbarActions}>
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
              }
            }}
            aria-label={t("rules.btnSearch")}
          />
          <Menu positioning="below-end">
            <MenuTrigger disableButtonEnhancement>
              <Button
                size="small"
                icon={<MoreVerticalRegular style={{ fontSize: "16px" }} />}
                appearance="subtle"
                style={{
                  borderRadius: 0,
                  height: "26px",
                  minHeight: "26px",
                  width: "28px",
                  minWidth: "28px",
                  padding: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                aria-label={t("rules.btnMore")}
              />
            </MenuTrigger>
            <MenuPopover style={{ borderRadius: 0, boxShadow: "none" }}>
              <MenuList>
                {/* 排序方式子菜单 */}
                <Menu
                  checkedValues={{ sort: [sortMode] }}
                  onCheckedValueChange={(_, { name, checkedItems }) => {
                    if (name === "sort" && checkedItems[0]) {
                      handleSortChange(checkedItems[0] as RuleSortMode);
                    }
                  }}
                >
                  <MenuTrigger disableButtonEnhancement>
                    <MenuItem
                      icon={<ArrowSortRegular />}
                      secondaryContent={getSortLabel(sortMode)}
                      style={{ borderRadius: 0 }}
                    >
                      {t("rules.sortTitle")}
                    </MenuItem>
                  </MenuTrigger>
                  <MenuPopover className="submenu-popover" style={{ borderRadius: 0, boxShadow: "none" }}>
                    <MenuList hasCheckmarks>
                      <MenuItemRadio
                        name="sort"
                        value="order"
                        onClick={() => handleSortChange("order")}
                        style={{ borderRadius: 0 }}
                      >
                        {t("rules.sortOrder")}
                      </MenuItemRadio>
                      <MenuItemRadio
                        name="sort"
                        value="alpha"
                        onClick={() => handleSortChange("alpha")}
                        style={{ borderRadius: 0 }}
                      >
                        {t("rules.sortAlpha")}
                      </MenuItemRadio>
                      <MenuItemRadio
                        name="sort"
                        value="status"
                        onClick={() => handleSortChange("status")}
                        style={{ borderRadius: 0 }}
                      >
                        {t("rules.sortStatus")}
                      </MenuItemRadio>
                    </MenuList>
                  </MenuPopover>
                </Menu>

                <MenuItem
                  icon={<TagRegular />}
                  onClick={() => setIsGroupModalOpen(true)}
                  style={{ borderRadius: 0 }}
                >
                  {t("rules.btnGroupManage")}
                </MenuItem>

                <MenuDivider />

                <MenuItem
                  icon={<FolderOpenRegular />}
                  onClick={handleOpenFolder}
                  style={{ borderRadius: 0 }}
                >
                  {t("rules.btnOpenFolder")}
                </MenuItem>
                <MenuItem
                  icon={<GlobeRegular />}
                  onClick={() => setIsUrlModalOpen(true)}
                  style={{ borderRadius: 0 }}
                >
                  {t("rules.btnImportUrl")}
                </MenuItem>
                <MenuItem
                  icon={<ClipboardPasteRegular />}
                  onClick={handleImportFromClipboard}
                  style={{ borderRadius: 0 }}
                >
                  {t("rules.btnImportClipboard")}
                </MenuItem>
                <MenuItem
                  icon={<DocumentArrowUpRegular />}
                  onClick={handleImportFromFile}
                  style={{ borderRadius: 0 }}
                >
                  {t("rules.btnImportFile")}
                </MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        </div>
      </div>

      {/* Rule List */}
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

      {/* Live Testing Console */}
      <LiveTrialTester rules={rules} />

      {/* Network URL Import Modal */}
      <UrlImportModal
        open={isUrlModalOpen}
        onOpenChange={setIsUrlModalOpen}
        onImportRules={(newRules) => {
          onRulesChange(newRules);
          showBanner("success", t("rules.msgUrlImportSuccess", { count: newRules.length }));
        }}
      />

      {/* Group Management Dialog */}
      <GroupManageModal
        open={isGroupModalOpen}
        onOpenChange={setIsGroupModalOpen}
        groups={groups}
        rulesCount={rules.length}
        enabledCount={enabledCount}
        ungroupedKey={UNGROUPED_KEY}
        onToggleAll={handleToggleAll}
        onToggleGroup={handleToggleGroup}
      />
    </div>
  );
};

export default RuleManager;
