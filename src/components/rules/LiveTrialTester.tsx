import React, { useState, useEffect } from "react";
import {
  Text,
  Button,
  Input,
  MessageBar,
  MessageBarBody,
  makeStyles,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import {
  PlayRegular,
  FlashRegular,
  DismissCircleRegular,
} from "@fluentui/react-icons";
import { invoke } from "@tauri-apps/api/core";
import { useI18n } from "../../i18n";
import type { ReplaceRule } from "../types";

interface LiveTrialTesterProps {
  rules: ReplaceRule[];
}

const useStyles = makeStyles({
  trialSection: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("8px"),
    flexShrink: 0,
    paddingTop: "8px",
  },
  titleCluster: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("8px"),
  },
  trialInputRow: {
    display: "flex",
    ...shorthands.gap("8px"),
    alignItems: "stretch",
  },
  trialResultCard: {
    ...shorthands.padding("8px", "14px"),
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.borderRadius("0px"),
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    borderLeftWidth: "3px",
    borderLeftStyle: "solid",
    borderLeftColor: tokens.colorBrandForeground1,
    minHeight: "38px",
    display: "flex",
    alignItems: "center",
  },
});

export const LiveTrialTester: React.FC<LiveTrialTesterProps> = ({ rules }) => {
  const styles = useStyles();
  const { t } = useI18n();

  const [sampleInput, setSampleInput] = useState("西尔莎压根就没理她，只镏八（九）屋扒澪肆零伍是打量着手掌心的羽毛。");
  const [sampleOutput, setSampleOutput] = useState("");
  const [testError, setTestError] = useState("");
  const [isTesting, setIsTesting] = useState(false);

  const handleTestSample = async () => {
    if (!sampleInput) return;

    setIsTesting(true);
    setTestError("");
    try {
      const res = await invoke<string>("test_rules_command", {
        rules,
        sampleText: sampleInput,
      });
      setSampleOutput(res);
    } catch (err: unknown) {
      setTestError(String(err));
    } finally {
      setIsTesting(false);
    }
  };

  useEffect(() => {
    handleTestSample();
  }, [rules]);

  return (
    <div className={styles.trialSection}>
      <div className={styles.titleCluster}>
        <FlashRegular style={{ color: tokens.colorBrandForeground1 }} />
        <Text size={300}>{t("rules.trialHeadline")}</Text>
      </div>

      <div className={styles.trialInputRow}>
        <Input
          style={{ flexGrow: 1 }}
          value={sampleInput}
          onChange={(_, data) => setSampleInput(data.value)}
          placeholder={t("rules.trialPlaceholder")}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleTestSample();
          }}
        />
        <Button
          appearance="primary"
          icon={<PlayRegular style={{ color: "#ffffff" }} />}
          disabled={isTesting}
          onClick={handleTestSample}
          style={{
            borderRadius: 0,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#ffffff",
          }}
        >
          {isTesting ? t("rules.btnAuditing") : t("rules.btnRunTrial")}
        </Button>
      </div>

      <div className={styles.trialResultCard}>
        <div style={{ display: "flex", alignItems: "baseline", gap: "8px", width: "100%" }}>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3, flexShrink: 0 }}>
            {t("rules.trialOutputLabel")}
          </Text>
          <Text
            size={300}
            style={{
              wordBreak: "break-all",
              lineHeight: "1.5",
              color: sampleOutput ? tokens.colorNeutralForeground1 : tokens.colorNeutralForeground4,
            }}
          >
            {sampleOutput || sampleInput}
          </Text>
        </div>
      </div>

      {testError && (
        <MessageBar intent="error" icon={<DismissCircleRegular />}>
          <MessageBarBody>{testError}</MessageBarBody>
        </MessageBar>
      )}
    </div>
  );
};
