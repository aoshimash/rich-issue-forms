// The checks of a form that changes a record (docs/form-definition.md, Record
// forms).
import { isSingleChoice } from "./definition";
import type { FormOutline, OutlinedField } from "./form-outline";
import { isDate, parseNumber } from "./input-type";
import type { ReferenceDataLookup } from "./lint-reference-data";
import type { Reporter } from "./lint-rules";
import { normalizeText } from "./text";

export function checkRecordForm(
  outline: FormOutline,
  referenceData: ReferenceDataLookup,
  reporter: Reporter,
): void {
  if (outline.recordField !== undefined) {
    checkRecordField(outline.recordField, outline, reporter);
  }
  for (const field of outline.fields.values()) {
    if (hasCurrentValue(field)) {
      checkCurrentValue(field, outline, referenceData, reporter);
    }
  }
}

function hasCurrentValue(
  field: OutlinedField,
): field is OutlinedField & { currentValue: string } {
  return field.currentValue !== undefined;
}

function checkRecordField(
  name: string,
  outline: FormOutline,
  reporter: Reporter,
): void {
  const path = ["recordField"];
  const field = outline.fields.get(name);
  let problem: string | undefined;
  if (field === undefined) {
    problem = "is not the name of a field of the form";
  } else if (!isSingleChoice(field.type) || field.referenceData === undefined) {
    problem = "is not a dropdown or radiogroup with referenceData";
  } else if (field.custom) {
    problem =
      "has allowCustomChoices, and an entry of its own selects no record";
  } else if (!field.required) {
    problem = "does not have isRequired: true";
  }
  if (problem !== undefined) {
    reporter.report("invalid-record-field", path, `"${name}" ${problem}`);
  }
  if (![...outline.fields.values()].some(hasCurrentValue)) {
    reporter.report(
      "unused-record-field",
      path,
      "no field has a currentValue, so the form changes no record",
    );
  }
  if (outline.emitsIssueForm) {
    reporter.report(
      "issue-form-record-field",
      path,
      "a form with emitIssueForm: true cannot have a recordField; a GitHub issue form cannot show the current values of a record",
    );
  }
}

// Whether the field can hold a current value.
function holds(field: OutlinedField, value: string): boolean {
  if (isSingleChoice(field.type) && !field.custom) {
    return field.choiceValues?.has(value) ?? true;
  }
  if (field.inputType === "date") return isDate(value);
  if (field.inputType === "number") return parseNumber(value) !== undefined;
  return field.type === "comment" || !value.includes("\n");
}

function checkCurrentValue(
  field: OutlinedField & { currentValue: string },
  { fields, recordField }: FormOutline,
  referenceData: ReferenceDataLookup,
  reporter: Reporter,
): void {
  const attribute = field.currentValue;
  const path = [...field.path, "currentValue"];
  if (recordField === undefined) {
    reporter.report(
      "misplaced-current-value",
      path,
      "the form has no recordField, which selects the record that current values come from",
    );
    return;
  }
  if (field.name === recordField) {
    reporter.report(
      "misplaced-current-value",
      path,
      `"${field.name}" is the record field, which selects the record and has no current value itself`,
    );
    return;
  }
  const data = fields.get(recordField)?.referenceData;
  const file = data === undefined ? undefined : referenceData.get(data);
  if (file?.attributes === undefined || file.rows === undefined) return;
  if (!file.attributes.has(attribute)) {
    reporter.report(
      "unknown-attribute",
      path,
      `"${attribute}" is not an attribute of the reference data "${data}"`,
    );
    return;
  }
  // Normalized as the form site compares it (SPEC 6.3).
  const invalid = file.rows.flatMap((row) => {
    const raw = row[attribute];
    if (typeof raw !== "string") return [];
    const value = normalizeText(raw);
    if (value === "") return [];
    return holds(field, value) ? [] : [{ record: row.value, value }];
  });
  const [first] = invalid;
  if (first === undefined) return;
  const others =
    invalid.length === 1 ? "" : ` (and ${invalid.length - 1} more rows)`;
  reporter.report(
    "invalid-current-value",
    path,
    (isSingleChoice(field.type) && !field.custom) ||
      field.inputType !== undefined
      ? `the row "${String(first.record)}" of "${data}"${others} has the ${attribute} "${first.value}", which ${field.inputType === undefined ? `is not a choice of "${field.name}"` : `the ${field.inputType} field "${field.name}" cannot hold`}`
      : `the row "${String(first.record)}" of "${data}"${others} has a line break in ${attribute}, which the ${field.type} field "${field.name}" cannot hold; use a comment field`,
  );
}
