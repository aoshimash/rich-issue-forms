// The checks of a form definition's `issueTitle` (docs/form-definition.md,
// Issue title).
import type { OutlinedFields } from "./form-outline";
import { parseIssueTitle } from "./issue-title";
import type { Reporter } from "./lint-rules";

const ISSUE_TITLE = ["issueTitle"];

export function checkIssueTitle(
  title: string,
  fields: OutlinedFields,
  reporter: Reporter,
): void {
  if (/[\r\n]/.test(title)) {
    reporter.report(
      "issue-title-line-break",
      ISSUE_TITLE,
      "the issue title must not contain a line break",
    );
  }
  const brace = (message: string) =>
    reporter.report("issue-title-brace", ISSUE_TITLE, message);
  let outside = "";
  for (const part of parseIssueTitle(title)) {
    switch (part.kind) {
      case "text":
        outside += part.text;
        break;
      case "reference":
        checkTitleReference(part.name, fields, reporter);
        break;
      case "stray-close":
        brace(
          `"}" at character ${part.at + 1} does not end a reference; braces cannot be written as text`,
        );
        break;
      case "unclosed":
        brace(
          `"{" at character ${part.at + 1} starts a reference that has no "}"`,
        );
        break;
      case "nested":
        brace(
          `"{" in the reference "{${part.name}}"; braces cannot be written as text`,
        );
        break;
    }
  }
  if (outside.trim() === "") {
    reporter.report(
      "issue-title-empty",
      ISSUE_TITLE,
      "the issue title must contain text outside its references, so that it is never empty",
    );
  }
}

function checkTitleReference(
  name: string,
  fields: OutlinedFields,
  reporter: Reporter,
): void {
  const field = fields.get(name);
  if (field === undefined) {
    reporter.report(
      "issue-title-reference",
      ISSUE_TITLE,
      `{${name}} does not refer to a field of this form`,
    );
    return;
  }
  if (field.type === "comment") {
    reporter.report(
      "issue-title-reference",
      ISSUE_TITLE,
      `{${name}} refers to a comment field; the issue title may refer only to text, dropdown, radiogroup, checkbox, and tagbox fields`,
    );
    return;
  }
  if ((field.type === "text" || field.custom) && !field.bounded) {
    reporter.report(
      "issue-title-unbounded",
      ISSUE_TITLE,
      `{${name}} refers to a ${field.type} field${field.custom ? " with allowCustomChoices" : ""} without a regex validator, or a pattern or maxLength in the form's JSON Schema; one should bound the length of its value`,
    );
  }
}
