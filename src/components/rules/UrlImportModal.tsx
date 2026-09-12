import React, { useState } from "react";
import {
  Text,
  Button,
  Input,
  Spinner,
  Dialog,
  DialogSurface,
  DialogTitle,
  DialogBody,
  DialogActions,
  DialogContent,
  MessageBar,
  MessageBarBody,
  tokens,
} from "@fluentui/react-components";
import { invoke } from "@tauri-apps/api/core";
import { useI18n } from "../../i18n";
import type { ReplaceRule } from "../types";

interface UrlImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImportRules: (rules: ReplaceRule[]) => void;
}

export const UrlImportModal: React.FC<UrlImportModalProps> = ({
  open,
  onOpenChange,
  onImportRules,
}) => {
  const { t } = useI18n();
  const [urlInput, setUrlInput] = useState("");
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [urlError, setUrlError] = useState("");

  const handleImportFromUrl = async () => {
    let trimmed = urlInput.trim();
    trimmed = trimmed.replace(/^["']|["']$/g, "").trim();
    if (!trimmed) {
      setUrlError(t("rules.errUrlEmpty"));
      return;
    }

    try {
      trimmed = encodeURI(decodeURI(trimmed));
    } catch {
      trimmed = encodeURI(trimmed);
    }

    setIsFetchingUrl(true);
    setUrlError("");

    try {
      const parsed = await invoke<ReplaceRule[]>("import_rules_from_url_command", {
        url: trimmed,
      });

      if (!parsed || parsed.length === 0) {
        setUrlError(t("rules.errInvalidJson"));
        return;
      }

      onImportRules(parsed);
      onOpenChange(false);
      setUrlInput("");
    } catch (err: unknown) {
      setUrlError(String(err));
    } finally {
      setIsFetchingUrl(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!isFetchingUrl) {
          if (!data.open) {
            setUrlError("");
          }
          onOpenChange(data.open);
        }
      }}
    >
      <DialogSurface style={{ borderRadius: 0, maxWidth: "520px" }}>
        <DialogBody>
          <DialogTitle>{t("rules.dialogUrlTitle")}</DialogTitle>
          <DialogContent
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              paddingTop: "8px",
            }}
          >
            <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
              {t("rules.dialogUrlDesc")}
            </Text>
            <Input
              placeholder={t("rules.dialogUrlPlaceholder")}
              value={urlInput}
              onChange={(_, data) => {
                setUrlInput(data.value);
                if (urlError) setUrlError("");
              }}
              disabled={isFetchingUrl}
              style={{ borderRadius: 0, width: "100%" }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !isFetchingUrl) {
                  handleImportFromUrl();
                }
              }}
            />
            {urlError && (
              <MessageBar intent="error" style={{ borderRadius: 0 }}>
                <MessageBarBody>{urlError}</MessageBarBody>
              </MessageBar>
            )}
          </DialogContent>
          <DialogActions style={{ marginTop: "16px" }}>
            <Button
              appearance="secondary"
              onClick={() => {
                setUrlError("");
                onOpenChange(false);
              }}
              disabled={isFetchingUrl}
              style={{ borderRadius: 0 }}
            >
              {t("rules.btnCancel")}
            </Button>
            <Button
              appearance="primary"
              onClick={handleImportFromUrl}
              disabled={isFetchingUrl || !urlInput.trim()}
              icon={isFetchingUrl ? <Spinner size="tiny" /> : undefined}
              style={{ borderRadius: 0 }}
            >
              {isFetchingUrl ? t("rules.btnAuditing") : t("rules.btnConfirmImport")}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
