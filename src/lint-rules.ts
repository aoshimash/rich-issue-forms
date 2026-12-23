// The linter's finding identifiers and their severity. docs/lint-rules.md lists
// each with the rule of the format references it reports; an identifier, once
// published, keeps its meaning.
//
// A rule that a format reference states with MUST is an error; one stated with
// SHOULD is a warning.
export const rules = {
  // Any file
  "yaml-syntax": "error",
  "invalid-type": "error",
  "missing-key": "error",
  "empty-sequence": "error",
  "localizable-missing-default": "error",
  "invalid-locale": "error",
  "invalid-identifier": "error",

  // Site definition
  "outdated-layout": "error",
  "missing-site-definition": "error",
  "missing-page-file": "error",
  "invalid-site-file": "error",
  "unknown-key": "error",
  "choice-target": "error",
  "duplicate-page-id": "error",
  "reserved-page-id": "error",
  "missing-page": "error",
  "unlisted-page": "error",
  "missing-form": "error",
  "unlisted-form": "error",
  "untargeted-form": "warning",

  // Form definitions
  "duplicate-form-id": "error",
  "missing-form-title": "warning",
  "unsupported-property": "error",
  "unsupported-field-type": "error",
  "unsupported-validator-type": "error",
  "unsupported-function": "error",
  "expression-syntax": "error",
  "unknown-reference": "error",
  "unknown-choice-value": "warning",
  "misplaced-item-reference": "error",
  "invalid-regex": "error",
  "duplicate-page-name": "error",
  "duplicate-field-name": "error",
  "duplicate-field-label": "error",
  "label-line-break": "error",
  "choices-or-reference-data": "error",
  "reserved-choice-value": "error",
  "missing-reference-data": "error",
  "reference-data-locale": "error",
  "unknown-attribute": "error",
  "duplicate-choice-value": "error",
  "duplicate-choice-label": "error",
  "choice-label-separator": "error",
  "choice-label-none": "error",
  "invalid-name": "error",
  "non-ascii-value": "error",
  "duplicate-fixed-value": "error",
  "invalid-issue-metadata": "error",
  "invalid-code-language": "error",
  "invalid-input-type": "error",
  "invalid-bound": "error",
  "issue-title-line-break": "error",
  "issue-title-brace": "error",
  "issue-title-reference": "error",
  "issue-title-empty": "error",
  "issue-title-unbounded": "warning",
  "reserved-field-label": "error",
  "issue-form-field-id": "error",
  "issue-form-blank-text": "error",
  "duplicate-issue-form-name": "error",
  "issue-form-reserved-option": "error",
  "check-own-field": "error",
  "duplicate-check-field": "error",
  "missing-check": "error",
  "dependent-field-not-hidden": "warning",
  "dependency-on-later-page": "warning",
  "missing-schema": "error",
  "schema-property-without-field": "error",
  "field-not-in-schema": "error",
  "schema-field-mismatch": "error",
  "schema-loosened": "error",
  "invalid-record-field": "error",
  "unused-record-field": "error",
  "misplaced-current-value": "error",
  "invalid-current-value": "error",
  "issue-form-record-field": "error",
  "pattern-text-without-pattern": "error",

  // Custom check files
  "invalid-check-file": "error",
  "check-load-failure": "error",
  "check-not-a-function": "error",
  "unused-check": "warning",

  // Emitted issue forms and metadata templates (the linter's command only)
  "issue-form-missing": "error",
  "issue-form-outdated": "error",
  "issue-form-not-emitted": "error",
  "issue-form-orphaned": "error",

  // JSON Schema files
  "invalid-json": "error",
  "unsupported-schema-keyword": "error",

  // Reference data files
  "invalid-attribute-name": "error",
  "inconsistent-attributes": "error",
  "unreferenced-reference-data": "warning",
} as const;

export type RuleId = keyof typeof rules;
export type Severity = (typeof rules)[RuleId];

// A segment of the path to a value within a document: a mapping key or a
// sequence index.
export type Path = (string | number)[];

// A finding within one document, before it is placed in its file. `on: "key"`
// points at the mapping key at the end of `path` rather than at its value.
export interface Issue {
  rule: RuleId;
  path: Path;
  message: string;
  on?: "key";
}

export function formatPath(path: Path): string {
  let text = "";
  for (const segment of path) {
    if (typeof segment === "number") text += `[${segment}]`;
    else {
      // A null key is read as "", which would otherwise vanish.
      const key = segment === "" ? '""' : segment;
      text += text === "" ? key : `.${key}`;
    }
  }
  return text === "" ? "(root)" : text;
}

// Collects issues for one document.
export class Reporter {
  readonly issues: Issue[] = [];

  report(rule: RuleId, path: Path, message: string, on?: "key"): void {
    this.issues.push(
      on === undefined ? { rule, path, message } : { rule, path, message, on },
    );
  }
}
