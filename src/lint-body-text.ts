// The checks of what a definition writes into the issue body: the names and
// values of the data block, and the labels of the human-readable part. Form
// definitions and reference data files share them.
import { ELEMENT_ID } from "./issue-form";
import type { Path, Reporter } from "./lint-rules";

// A line break in a label would end its heading line or split a rendered
// value in the human-readable part, and the body writer refuses it.
export function checkLabelLineBreak(
  label: string,
  path: Path,
  of: "field" | "choice",
  reporter: Reporter,
): void {
  if (/[\n\r]/.test(label)) {
    reporter.report(
      "label-line-break",
      path,
      `the ${of} label in the default locale contains a line break (LF or CR)`,
    );
  }
}

// Names written into the data block as keys: a field's name and a fixed
// value's name (docs/form-definition.md, decision 43). The characters are those
// of an issue form element's id, so that a form can emit an issue form without
// renaming a field.
export function checkDataName(
  name: string,
  path: Path,
  what: "field" | "fixed value",
  reporter: Reporter,
): void {
  if (ELEMENT_ID.test(name)) return;
  reporter.report(
    "invalid-name",
    path,
    `the ${what} name "${name}" is a key of the data block, which may contain only ASCII letters, digits, "-", and "_"`,
  );
}

const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

// Values a definition writes into the data block: a choice value, the value of
// a row of reference data, and a fixed value (docs/form-definition.md,
// decision 43).
export function checkDataValue(
  value: string,
  path: Path,
  what: "choice" | "row" | "fixed value",
  reporter: Reporter,
): void {
  if (PRINTABLE_ASCII.test(value)) return;
  reporter.report(
    "non-ascii-value",
    path,
    what === "fixed value"
      ? `the fixed value "${value}" is written into the data block, which allows only printable ASCII characters (U+0020 to U+007E) in it`
      : `the ${what} value "${value}" is written into the data block, which allows only printable ASCII characters (U+0020 to U+007E) in it; keep the text as the ${what}'s "text" and choose an ASCII "value"`,
  );
}

// The label rules of a choice (docs/form-definition.md, Choices), among the
// choices of a field or the rows of a reference data file.
export function checkChoiceLabel(
  label: string,
  path: Path,
  labels: Set<string>,
  among: "field" | "file",
  reporter: Reporter,
): void {
  if (labels.has(label)) {
    reporter.report(
      "duplicate-choice-label",
      path,
      `another ${among === "field" ? "choice of this field" : "row of this file"} has the label "${label}" in the default locale`,
    );
  }
  labels.add(label);
  checkLabelLineBreak(label, path, "choice", reporter);
  if (label.includes(", ")) {
    reporter.report(
      "choice-label-separator",
      path,
      `the label "${label}" contains ", ", which separates the labels of a multiple choice`,
    );
  }
  if (label === "None") {
    reporter.report(
      "choice-label-none",
      path,
      'a choice label must not be "None", which is how an empty single choice is written',
    );
  }
}
