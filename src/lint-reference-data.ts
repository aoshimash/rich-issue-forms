// The checks of one reference data file (docs/reference-data.md). The checks
// of a field that refers to one are in lint-form.ts.
import { Serializer } from "survey-core";
import { registeredAttributes } from "./form";
import { checkChoiceLabel, checkDataValue } from "./lint-body-text";
import { type Path, Reporter } from "./lint-rules";
import {
  checkLocale,
  checkLocalizable,
  describe,
  expectKey,
  expectRecord,
  expectSequence,
  expectString,
  has,
  isRecord,
  type UnknownRecord,
} from "./lint-values";
import { defaultText } from "./locale";

const ROOT_KEYS = ["defaultLocale", "choices"];
// The choice properties of a form definition that a row must not have.
const CONDITIONS = ["visibleIf", "enableIf", "isExclusive"];
const ATTRIBUTE_NAME = /^[a-z][A-Za-z0-9]*$/;

// What a form definition that refers to the file needs to know about it.
export interface ReferenceDataInfo {
  // Set when the file declares a valid locale code.
  defaultLocale?: string;
  // Every attribute name of the file's rows; absent when the rows cannot be
  // read, so that a reference to an attribute is not reported against it.
  attributes?: Set<string>;
  // The rows that are mappings, as written.
  rows?: UnknownRecord[];
}

// The reference data files of the input directory, by reference data name.
export type ReferenceDataLookup = ReadonlyMap<string, ReferenceDataInfo>;

export interface ReferenceDataCheck {
  reporter: Reporter;
  info: ReferenceDataInfo;
}

// Whether `name` is a property or member of the form library's choice object.
// `checkboxitem` is the class with the most of them. A name that
// src/form.ts registered as an attribute earlier in this process is not the
// library's own.
function isLibraryMember(name: string): boolean {
  if (registeredAttributes.has(name)) return false;
  if (Serializer.findProperty("checkboxitem", name)) return true;
  return name in Serializer.createClass("checkboxitem");
}

// Checks one parsed reference data file.
export function checkReferenceDataFile(value: unknown): ReferenceDataCheck {
  const reporter = new Reporter();
  const info: ReferenceDataInfo = {};
  const result = { reporter, info };
  if (!expectRecord(value, [], reporter)) return result;
  for (const key of Object.keys(value)) {
    if (!ROOT_KEYS.includes(key)) {
      reporter.report(
        "unknown-key",
        [key],
        `"${key}" is not a key of a reference data file; allowed: ${ROOT_KEYS.join(", ")}`,
        "key",
      );
    }
  }
  if (
    expectKey(value, "defaultLocale", [], reporter) &&
    checkLocale(value.defaultLocale, ["defaultLocale"], reporter)
  ) {
    info.defaultLocale = value.defaultLocale;
  }
  if (!expectKey(value, "choices", [], reporter)) return result;
  const rows = expectSequence(value.choices, ["choices"], reporter);
  if (rows === undefined) return result;

  const attributes = new Set<string>();
  // Attribute names already checked, so that a name is reported once.
  const checkedNames = new Set<string>();
  const values = new Set<string>();
  const labels = new Set<string>();
  // The attribute names of the first row that is a mapping.
  let expected: { names: string[]; index: number } | undefined;
  rows.forEach((row, index) => {
    const path: Path = ["choices", index];
    if (!expectRecord(row, path, reporter)) return;
    let rowValue: string | undefined;
    if (
      expectKey(row, "value", path, reporter) &&
      expectString(row.value, [...path, "value"], reporter)
    ) {
      rowValue = row.value;
      checkDataValue(rowValue, [...path, "value"], "row", reporter);
      if (values.has(rowValue)) {
        reporter.report(
          "duplicate-choice-value",
          [...path, "value"],
          `another row of this file has the value "${rowValue}"`,
        );
      }
      values.add(rowValue);
    }
    let label = rowValue;
    let labelPath: Path = [...path, "value"];
    if (has(row, "text")) {
      checkLocalizable(row.text, [...path, "text"], reporter);
      label = defaultText(row.text);
      labelPath = [...path, "text"];
    }
    if (label !== undefined)
      checkChoiceLabel(label, labelPath, labels, "file", reporter);

    const names: string[] = [];
    for (const key of Object.keys(row)) {
      if (key === "value" || key === "text") continue;
      if (CONDITIONS.includes(key)) {
        reporter.report(
          "unsupported-property",
          [...path, key],
          `a row must not have "${key}"; conditions on choices belong to the field's choicesVisibleIf`,
          "key",
        );
        continue;
      }
      names.push(key);
      attributes.add(key);
      checkAttributeName(key, [...path, key], checkedNames, reporter);
      const attribute = row[key];
      if (typeof attribute !== "string") {
        reporter.report(
          "invalid-type",
          [...path, key],
          `expected a string, found ${describe(attribute)}${attribute === null || typeof attribute === "boolean" || typeof attribute === "number" ? "; quote the value" : ""}`,
        );
      }
    }
    if (expected === undefined) {
      expected = { names, index };
    } else {
      checkSameAttributes(names, expected, path, reporter);
    }
  });
  info.attributes = attributes;
  info.rows = rows.filter(isRecord);
  return result;
}

function checkAttributeName(
  name: string,
  path: Path,
  checked: Set<string>,
  reporter: Reporter,
): void {
  if (checked.has(name)) return;
  checked.add(name);
  let message: string | undefined;
  if (!ATTRIBUTE_NAME.test(name)) {
    message = `attribute name "${name}" must start with a lowercase ASCII letter, followed by ASCII letters and digits`;
  } else if (isLibraryMember(name)) {
    message = `attribute name "${name}" is a property or member of the form library's choice object`;
  }
  if (message === undefined) return;
  reporter.report("invalid-attribute-name", path, message, "key");
}

function checkSameAttributes(
  names: string[],
  expected: { names: string[]; index: number },
  path: Path,
  reporter: Reporter,
): void {
  const missing = expected.names.filter((name) => !names.includes(name));
  const extra = names.filter((name) => !expected.names.includes(name));
  if (missing.length === 0 && extra.length === 0) return;
  const parts = [
    ...(missing.length > 0 ? [`lacks ${quoteAll(missing)}`] : []),
    ...(extra.length > 0 ? [`has ${quoteAll(extra)}`] : []),
  ];
  reporter.report(
    "inconsistent-attributes",
    path,
    `every row must have the same attribute names; unlike choices[${expected.index}], this row ${parts.join(" and ")}`,
  );
}

function quoteAll(names: string[]): string {
  return names.map((name) => `"${name}"`).join(", ");
}
