import React, { useMemo } from "react";
import {
  Button,
  Text,
  Dropdown,
  Option,
  Table,
  TableHeader,
  TableRow,
  TableHeaderCell,
  TableBody,
  TableCell,
  makeStyles,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import {
  DocumentRegular,
  CheckmarkCircleRegular,
  DismissRegular,
} from "@fluentui/react-icons";
import { useI18n } from "../i18n";
import type { CleaningResponse } from "./types";

interface DiffViewerProps {
  result: CleaningResponse;
  allResults?: CleaningResponse[];
  onSelectResult?: (res: CleaningResponse) => void;
  onClose?: () => void;
}

const useStyles = makeStyles({
  container: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("14px"),
    ...shorthands.borderRadius("0px"),
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  titleCluster: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("8px"),
  },
  metricsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
    ...shorthands.gap("10px"),
  },
  metricCard: {
    ...shorthands.padding("10px", "14px"),
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderRadius("0px"),
  },
  tableContainer: {
    maxHeight: "360px",
    overflowY: "auto",
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderRadius("0px"),
    transform: "translateZ(0)",
    willChange: "scroll-position",
    contain: "content",
  },
  diffRow: {
    contain: "layout style",
    contentVisibility: "auto",
    containIntrinsicSize: "32px",
  },
  lineCol: {
    width: "70px",
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  originalCell: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorPaletteRedForeground1,
    backgroundColor: tokens.colorPaletteRedBackground1,
  },
  cleanedCell: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorPaletteGreenForeground1,
    backgroundColor: tokens.colorPaletteGreenBackground1,
  },
  emptyNotice: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    ...shorthands.gap("8px"),
    ...shorthands.padding("24px"),
  },
});

export const DiffViewer: React.FC<DiffViewerProps> = ({
  result,
  allResults,
  onSelectResult,
  onClose,
}) => {
  const styles = useStyles();
  const { t } = useI18n();

  const summary = result.summary;
  const diffs = result.diffs;
  const detectedEncoding = useMemo(
    () => result.detected_encoding.toUpperCase(),
    [result.detected_encoding]
  );

  const getFileName = (pathStr: string) => {
    const parts = pathStr.replace(/\\/g, "/").split("/");
    return parts[parts.length - 1] || pathStr;
  };

  return (
    <div className={styles.container}>
      {/* Header with Title and Output Path */}
      <div className={styles.header}>
        <div className={styles.titleCluster}>
          <DocumentRegular style={{ color: tokens.colorBrandForeground1 }} />
          <Text weight="semibold" size={400}>
            {t("diff.headline")}
          </Text>
          {allResults && allResults.length > 1 && (
            <div style={{ marginLeft: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                {t("diff.selectFile")}
              </Text>
              <Dropdown
                size="small"
                value={getFileName(result.input_path)}
                selectedOptions={[result.input_path]}
                onOptionSelect={(_, data) => {
                  const target = allResults.find((r) => r.input_path === data.optionValue);
                  if (target && onSelectResult) {
                    onSelectResult(target);
                  }
                }}
                style={{ minWidth: "160px", maxWidth: "280px", height: "26px" }}
              >
                {allResults.map((r) => (
                  <Option key={r.input_path} value={r.input_path} text={getFileName(r.input_path)}>
                    {getFileName(r.input_path)} ({r.summary.modified_lines})
                  </Option>
                ))}
              </Dropdown>
            </div>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3, fontFamily: tokens.fontFamilyMonospace }}>
            {t("diff.archiveDest", { path: result.output_path })}
          </Text>
          {onClose && (
            <Button
              appearance="subtle"
              size="small"
              icon={<DismissRegular />}
              onClick={onClose}
              style={{ borderRadius: 0, height: "24px", minWidth: "24px", padding: 0 }}
              title={t("window.close")}
              aria-label={t("window.close")}
            />
          )}
        </div>
      </div>

      {/* Galley Diff Grid - Positioned at Top */}
      {diffs.length > 0 ? (
        <div className={styles.tableContainer}>
          <Table aria-label="Text Difference Table" size="small">
            <TableHeader>
              <TableRow>
                <TableHeaderCell style={{ width: "70px" }}>
                  {t("diff.thLine")}
                </TableHeaderCell>
                <TableHeaderCell>{t("diff.thOriginal")}</TableHeaderCell>
                <TableHeaderCell>{t("diff.thCleaned")}</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {diffs.map((item) => (
                <TableRow key={item.line_number} className={styles.diffRow}>
                  <TableCell className={styles.lineCol}>
                    {item.line_number}
                  </TableCell>
                  <TableCell className={styles.originalCell}>
                    {item.original}
                  </TableCell>
                  <TableCell className={styles.cleanedCell}>
                    {item.cleaned ? (
                      item.cleaned
                    ) : (
                      <span style={{ color: tokens.colorNeutralForeground4 }}>
                        {t("diff.tagOmitted")}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className={styles.emptyNotice}>
          <CheckmarkCircleRegular style={{ color: tokens.colorBrandForeground1 }} />
          <Text size={300}>{t("diff.emptyNotice")}</Text>
        </div>
      )}

      {summary.modified_lines > diffs.length && (
        <Text size={200} align="center" style={{ color: tokens.colorNeutralForeground3 }}>
          {t("diff.sampleNote", { count: diffs.length, total: summary.modified_lines })}
        </Text>
      )}

      {/* 5 Metric Summary Cards - Positioned Below Diff Table */}
      <div className={styles.metricsGrid}>
        <div className={styles.metricCard}>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            {t("diff.statCharset")}
          </Text>
          <Text size={500} font="numeric" weight="semibold">
            {detectedEncoding}
          </Text>
        </div>

        <div className={styles.metricCard}>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            {t("diff.statRemoved")}
          </Text>
          <Text size={500} font="numeric" weight="semibold" style={{ color: tokens.colorBrandForeground1 }}>
            {summary.removed_chars.toLocaleString()}
          </Text>
        </div>

        <div className={styles.metricCard}>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            {t("diff.statModified")}
          </Text>
          <Text size={500} font="numeric" weight="semibold">
            {summary.modified_lines.toLocaleString()}
          </Text>
        </div>

        <div className={styles.metricCard}>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            {t("diff.statTotal")}
          </Text>
          <Text size={500} font="numeric" weight="semibold">
            {summary.total_lines.toLocaleString()}
          </Text>
        </div>

        <div className={styles.metricCard}>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            {t("diff.statDuration")}
          </Text>
          <Text size={500} font="numeric" weight="semibold">
            {summary.elapsed_ms} ms
          </Text>
        </div>
      </div>
    </div>
  );
};

export default DiffViewer;
