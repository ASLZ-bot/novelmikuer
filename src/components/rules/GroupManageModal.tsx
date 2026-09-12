import React from "react";
import {
  Text,
  Badge,
  Button,
  Dialog,
  DialogSurface,
  DialogTitle,
  DialogBody,
  DialogActions,
  DialogContent,
  tokens,
} from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";
import { useI18n } from "../../i18n";

export interface GroupStat {
  name: string;
  total: number;
  enabled: number;
}

interface GroupManageModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: GroupStat[];
  rulesCount: number;
  enabledCount: number;
  ungroupedKey: string;
  onToggleAll: (enable: boolean) => void;
  onToggleGroup: (groupName: string, enable: boolean) => void;
}

export const GroupManageModal: React.FC<GroupManageModalProps> = ({
  open,
  onOpenChange,
  groups,
  rulesCount,
  enabledCount,
  ungroupedKey,
  onToggleAll,
  onToggleGroup,
}) => {
  const { t } = useI18n();

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface style={{ borderRadius: 0, maxWidth: "560px", width: "100%" }}>
        <DialogBody>
          <DialogTitle
            action={
              <Button
                appearance="subtle"
                aria-label="Close"
                icon={<DismissRegular />}
                onClick={() => onOpenChange(false)}
              />
            }
          >
            {t("rules.dialogGroupTitle")}
          </DialogTitle>
          <DialogContent
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              paddingTop: "12px",
              maxHeight: "420px",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "8px 12px",
                backgroundColor: tokens.colorNeutralBackground3,
                border: `1px solid ${tokens.colorNeutralStroke2}`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Text size={300} weight="semibold" style={{ minWidth: "72px" }}>
                  {t("rules.groupAll")}
                </Text>
                <Badge
                  appearance="tint"
                  color={enabledCount > 0 ? "brand" : "subtle"}
                  style={{ borderRadius: 0 }}
                >
                  {enabledCount} / {rulesCount}
                </Badge>
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <Button
                  size="small"
                  appearance="secondary"
                  style={{ borderRadius: 0 }}
                  onClick={() => onToggleAll(true)}
                >
                  {t("rules.btnEnableAll")}
                </Button>
                <Button
                  size="small"
                  appearance="secondary"
                  style={{ borderRadius: 0 }}
                  onClick={() => onToggleAll(false)}
                >
                  {t("rules.btnDisableAll")}
                </Button>
              </div>
            </div>

            {groups.map((g) => {
              const displayName =
                g.name === ungroupedKey ? t("rules.groupUngrouped") : g.name;
              return (
                <div
                  key={g.name}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 12px",
                    backgroundColor: tokens.colorNeutralBackground2,
                    border: `1px solid ${tokens.colorNeutralStroke2}`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <Text weight="medium" size={300} style={{ minWidth: "72px" }}>
                      {displayName}
                    </Text>
                    <Badge
                      appearance="tint"
                      color={g.enabled > 0 ? "brand" : "subtle"}
                      style={{ borderRadius: 0 }}
                    >
                      {g.enabled} / {g.total}
                    </Badge>
                  </div>

                  <div style={{ display: "flex", gap: "6px" }}>
                    <Button
                      size="small"
                      appearance="secondary"
                      style={{ borderRadius: 0 }}
                      onClick={() => onToggleGroup(g.name, true)}
                    >
                      {t("rules.btnEnableAll")}
                    </Button>
                    <Button
                      size="small"
                      appearance="secondary"
                      style={{ borderRadius: 0 }}
                      onClick={() => onToggleGroup(g.name, false)}
                    >
                      {t("rules.btnDisableAll")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </DialogContent>
          <DialogActions style={{ marginTop: "16px" }}>
            <Button
              appearance="primary"
              onClick={() => onOpenChange(false)}
              style={{ borderRadius: 0 }}
            >
              {t("rules.btnClose")}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
