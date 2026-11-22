// The issue check's result as Markdown for a GitHub Actions job summary
// (docs/issue-check.md, "Job summary"). Every string that can come from the
// issue body, such as a form ID or a field name, is written as character
// references, so that it renders as the text itself and cannot form Markdown
// or HTML: CommonMark does not read character references as structure.
import type { CheckResult, Finding } from "./issue-check";

export type SummaryInput =
  | CheckResult
  | { result: "could-not-run"; message: string };

// At most this many findings are listed; the rest are counted. GitHub refuses
// a body longer than 65,536 characters, and each character becomes at most 10
// bytes, so the summary stays below the job summary's limit of 1 MiB per step.
export const MAX_LISTED_FINDINGS = 1000;

// Letters, digits, and spaces stand for themselves; every other character is
// written as a numeric character reference.
export function escapeText(text: string): string {
  let escaped = "";
  for (const char of text) {
    escaped += /[A-Za-z0-9 ]/.test(char)
      ? char
      : `&#${char.codePointAt(0) as number};`;
  }
  return escaped;
}

// A value as JSON, escaped: quotes show where a name starts and ends, and a
// line break or other control character appears as its JSON escape.
function quoted(value: unknown): string {
  return escapeText(JSON.stringify(value) ?? "null");
}

function describeFinding(finding: Finding): string {
  if (finding.type === "unread-text") {
    return "Text before the first section, which belongs to no field";
  }
  const { type: _, ...rest } = finding;
  return Object.entries(rest)
    .map(([key, value]) => `${escapeText(key)} ${quoted(value)}`)
    .join(", ");
}

// `lintErrors` are the lines of the command's summary before the result:
// lint errors of the definitions, which come from the repository.
export function formatJobSummary(
  output: SummaryInput,
  lintErrors: string[] = [],
): string {
  const lines = ["## Issue check", ""];
  const form =
    output.result === "could-not-run" || output.form === null
      ? ""
      : ` Form: ${quoted(output.form)}.`;
  switch (output.result) {
    case "pass":
      lines.push(`**Pass.**${form} The issue satisfies its form's rules.`);
      break;
    case "unidentified-form":
      lines.push(
        {
          "no-data-block":
            "**Unidentified form** (`no-data-block`). The body has neither a data block nor a `### Form ID` section, so no form is identified. It was not checked, and it is not a pass.",
          "invalid-form-id-section":
            "**Unidentified form** (`invalid-form-id-section`). The body has no data block, and the text after its last `### Form ID` line is not a form ID, so no form is identified. It was not checked, and it is not a pass.",
          "unknown-form": `**Unidentified form** (\`unknown-form\`).${form} No form definition declares this form ID. The issue was not checked, and it is not a pass.`,
        }[output.reason],
      );
      break;
    case "fail": {
      lines.push(
        `**Fail.**${form} ${output.findings.length} finding(s).`,
        "",
        "| Finding | Details |",
        "| --- | --- |",
      );
      for (const finding of output.findings.slice(0, MAX_LISTED_FINDINGS)) {
        lines.push(
          `| ${escapeText(finding.type)} | ${describeFinding(finding)} |`,
        );
      }
      const unlisted = output.findings.length - MAX_LISTED_FINDINGS;
      if (unlisted > 0) {
        lines.push(
          "",
          `${unlisted} more finding(s) are not listed here; the run's log has every one.`,
        );
      }
      break;
    }
    case "could-not-run":
      lines.push(
        `**Could not run.** ${escapeText(output.message)}`,
        ...(lintErrors.length > 0
          ? ["", ...lintErrors.map((line) => `- ${escapeText(line)}`)]
          : []),
      );
      break;
  }
  lines.push("");
  return lines.join("\n");
}
