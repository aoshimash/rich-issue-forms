// JSON Schema (docs/json-schema.md): a form definition may name a JSON Schema
// file in the `schemas` directory, whose rules for the form's fields apply in
// addition to the form's own rules. This module reads the file, keeps the
// supported keywords, and checks the form against them. As with reference
// data, the linter returns form definitions with the rules already merged
// (mergeSchema), and the site generator, the issue check, and everything they
// call work on those, so the form site and the issue check apply the same
// rules.
import {
  type FieldElement,
  type FormDefinition,
  fieldElements,
  isChoiceType,
  isMultipleChoice,
} from "./definition";
import { type Issue, type Path, Reporter } from "./lint-rules";
import { isRecord } from "./lint-values";

// The directory next to `forms` that holds the JSON Schema files.
export const SCHEMAS_DIR = "schemas";

// The `$schema` values accepted. The supported keywords mean the same in each.
export const DIALECTS = [
  "https://json-schema.org/draft/2020-12/schema",
  "https://json-schema.org/draft/2019-09/schema",
  "http://json-schema.org/draft-07/schema#",
  "http://json-schema.org/draft-06/schema#",
  "http://json-schema.org/draft-04/schema#",
] as const;

// Keywords that carry no rule, accepted wherever a schema is.
const ANNOTATIONS = ["$comment", "title", "description", "examples"];
const ROOT_KEYWORDS = [
  ...ANNOTATIONS,
  "$schema",
  "$id",
  "type",
  "properties",
  "required",
  "additionalProperties",
];
const STRING_KEYWORDS = ["enum", "pattern", "minLength", "maxLength"] as const;
const PROPERTY_KEYWORDS = [...ANNOTATIONS, "type", ...STRING_KEYWORDS, "items"];
const ITEMS_KEYWORDS = [...ANNOTATIONS, "type", ...STRING_KEYWORDS];

// The rules of the supported keywords that apply to a string.
export interface StringRules {
  // The strings of `enum`; a `null` in `enum` is left out.
  enum?: string[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
}

// The type names a property's `type` allows; absent when it has no `type`.
type TypeName = "string" | "number" | "array" | "null";

export interface PropertyRules extends StringRules {
  types?: ReadonlySet<TypeName>;
  // `items`, for a property that holds an array.
  items?: StringRules & { types?: ReadonlySet<TypeName> };
}

// A JSON Schema file without errors, reduced to the supported keywords.
export interface SchemaInfo {
  properties: ReadonlyMap<string, PropertyRules>;
  // `required`, in its order.
  required: readonly string[];
  // `additionalProperties: false`.
  closed: boolean;
}

// A JSON type name for messages.
function describeJson(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  if (typeof value === "object") return "an object";
  return `a ${typeof value}`;
}

// Compiles a `pattern` as the form site and the issue check compile it: with
// the `u` flag, as ECMA-262 regular expressions in Unicode mode, which JSON
// Schema refers to.
export function compilePattern(pattern: string): RegExp {
  return new RegExp(pattern, "u");
}

// The length of a string as JSON Schema counts it: in Unicode code points.
export function lengthOf(value: string): number {
  let length = 0;
  for (const _ of value) length++;
  return length;
}

// Checks a parsed JSON Schema file. `info` is set when it has no error.
export function checkSchema(value: unknown): {
  reporter: Reporter;
  info?: SchemaInfo;
} {
  const reporter = new Reporter();
  if (!isRecord(value)) {
    reporter.report(
      "invalid-type",
      [],
      `expected an object, found ${describeJson(value)}`,
    );
    return { reporter };
  }
  checkKeywords(value, ROOT_KEYWORDS, [], "the root", reporter);
  checkAnnotations(value, [], reporter);
  if (Object.hasOwn(value, "$schema")) {
    const dialect = value.$schema;
    if (!DIALECTS.includes(dialect as (typeof DIALECTS)[number])) {
      reporter.report(
        "unsupported-schema-keyword",
        ["$schema"],
        `${typeof dialect === "string" ? `"${dialect}"` : describeJson(dialect)} is not a supported dialect; supported: ${DIALECTS.join(", ")}`,
      );
    }
  }
  if (Object.hasOwn(value, "$id") && typeof value.$id !== "string") {
    reporter.report(
      "invalid-type",
      ["$id"],
      `expected a string, found ${describeJson(value.$id)}`,
    );
  }
  if (Object.hasOwn(value, "type") && value.type !== "object") {
    reporter.report(
      "unsupported-schema-keyword",
      ["type"],
      `the root must describe an object, the data block's fields member; found type ${JSON.stringify(value.type)}`,
    );
  }
  let closed = false;
  if (Object.hasOwn(value, "additionalProperties")) {
    if (typeof value.additionalProperties === "boolean") {
      closed = !value.additionalProperties;
    } else {
      reporter.report(
        "unsupported-schema-keyword",
        ["additionalProperties"],
        `only true or false is supported, found ${describeJson(value.additionalProperties)}`,
      );
    }
  }
  const properties = new Map<string, PropertyRules>();
  if (Object.hasOwn(value, "properties")) {
    if (isRecord(value.properties)) {
      for (const [name, property] of Object.entries(value.properties)) {
        const rules = checkProperty(property, ["properties", name], reporter);
        if (rules !== undefined) properties.set(name, rules);
      }
    } else {
      reporter.report(
        "invalid-type",
        ["properties"],
        `expected an object, found ${describeJson(value.properties)}`,
      );
    }
  }
  const required: string[] = [];
  if (Object.hasOwn(value, "required")) {
    if (Array.isArray(value.required)) {
      value.required.forEach((name: unknown, index: number) => {
        if (typeof name !== "string") {
          reporter.report(
            "invalid-type",
            ["required", index],
            `expected a string, found ${describeJson(name)}`,
          );
        } else if (!required.includes(name)) {
          required.push(name);
        }
      });
    } else {
      reporter.report(
        "invalid-type",
        ["required"],
        `expected an array, found ${describeJson(value.required)}`,
      );
    }
  }
  if (reporter.issues.length > 0) return { reporter };
  return { reporter, info: { properties, required, closed } };
}

function checkKeywords(
  value: Record<string, unknown>,
  allowed: readonly string[],
  path: Path,
  where: string,
  reporter: Reporter,
): void {
  for (const key of Object.keys(value)) {
    if (allowed.includes(key)) continue;
    reporter.report(
      "unsupported-schema-keyword",
      [...path, key],
      `"${key}" is not supported in ${where}; supported: ${allowed.join(", ")}`,
      "key",
    );
  }
}

function checkAnnotations(
  value: Record<string, unknown>,
  path: Path,
  reporter: Reporter,
): void {
  for (const key of ["$comment", "title", "description"]) {
    if (Object.hasOwn(value, key) && typeof value[key] !== "string") {
      reporter.report(
        "invalid-type",
        [...path, key],
        `expected a string, found ${describeJson(value[key])}`,
      );
    }
  }
  if (Object.hasOwn(value, "examples") && !Array.isArray(value.examples)) {
    reporter.report(
      "invalid-type",
      [...path, "examples"],
      `expected an array, found ${describeJson(value.examples)}`,
    );
  }
}

const TYPE_NAMES: readonly string[] = ["string", "number", "array", "null"];

function checkTypes(
  value: unknown,
  path: Path,
  reporter: Reporter,
): Set<TypeName> | undefined {
  const names = Array.isArray(value) ? value : [value];
  const types = new Set<TypeName>();
  for (const name of names) {
    if (typeof name === "string" && TYPE_NAMES.includes(name)) {
      types.add(name as TypeName);
    } else {
      reporter.report(
        "unsupported-schema-keyword",
        path,
        `type ${JSON.stringify(name)} is not supported; a field's value is a string, a number, an array of strings, or null when empty`,
      );
      return undefined;
    }
  }
  return types;
}

function checkStringRules(
  value: Record<string, unknown>,
  path: Path,
  reporter: Reporter,
): StringRules {
  const rules: StringRules = {};
  if (Object.hasOwn(value, "enum")) {
    const values = value.enum;
    if (Array.isArray(values) && values.length > 0) {
      const strings: string[] = [];
      values.forEach((item: unknown, index: number) => {
        if (typeof item === "string") strings.push(item);
        else if (item !== null) {
          reporter.report(
            "unsupported-schema-keyword",
            [...path, "enum", index],
            `only strings and null are supported in enum, found ${describeJson(item)}`,
          );
        }
      });
      rules.enum = strings;
    } else {
      reporter.report(
        "invalid-type",
        [...path, "enum"],
        `expected a non-empty array, found ${describeJson(values)}`,
      );
    }
  }
  if (Object.hasOwn(value, "pattern")) {
    const pattern = value.pattern;
    if (typeof pattern !== "string") {
      reporter.report(
        "invalid-type",
        [...path, "pattern"],
        `expected a string, found ${describeJson(pattern)}`,
      );
    } else {
      try {
        compilePattern(pattern);
        rules.pattern = pattern;
      } catch (error) {
        reporter.report(
          "invalid-regex",
          [...path, "pattern"],
          `not a valid regular expression in Unicode mode: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
  for (const key of ["minLength", "maxLength"] as const) {
    if (!Object.hasOwn(value, key)) continue;
    const length = value[key];
    if (
      typeof length === "number" &&
      Number.isSafeInteger(length) &&
      length >= 0
    ) {
      rules[key] = length;
    } else {
      reporter.report(
        "invalid-type",
        [...path, key],
        `expected a non-negative integer, found ${typeof length === "number" ? length : describeJson(length)}`,
      );
    }
  }
  return rules;
}

function checkProperty(
  value: unknown,
  path: Path,
  reporter: Reporter,
): PropertyRules | undefined {
  if (!isRecord(value)) {
    reporter.report(
      "unsupported-schema-keyword",
      path,
      `a property must be described by an object with the supported keywords, found ${describeJson(value)}`,
    );
    return undefined;
  }
  checkKeywords(value, PROPERTY_KEYWORDS, path, "a property", reporter);
  checkAnnotations(value, path, reporter);
  const rules: PropertyRules = checkStringRules(value, path, reporter);
  if (Object.hasOwn(value, "type")) {
    const types = checkTypes(value.type, [...path, "type"], reporter);
    if (types !== undefined) rules.types = types;
  }
  if (Object.hasOwn(value, "items")) {
    const items = value.items;
    const itemsPath = [...path, "items"];
    if (!isRecord(items)) {
      reporter.report(
        "unsupported-schema-keyword",
        itemsPath,
        `items must be an object with the supported keywords, found ${describeJson(items)}`,
      );
    } else {
      checkKeywords(items, ITEMS_KEYWORDS, itemsPath, "items", reporter);
      checkAnnotations(items, itemsPath, reporter);
      const itemRules: PropertyRules["items"] = checkStringRules(
        items,
        itemsPath,
        reporter,
      );
      if (Object.hasOwn(items, "type")) {
        const types = checkTypes(items.type, [...itemsPath, "type"], reporter);
        if (types !== undefined) {
          if (types.has("array")) {
            reporter.report(
              "unsupported-schema-keyword",
              [...itemsPath, "type"],
              "an element of a field's value is a string",
            );
          }
          itemRules.types = types;
        }
      }
      rules.items = itemRules;
    }
  }
  return rules;
}

// Which rule a string breaks, or undefined.
export function brokenRule(
  value: string,
  rules: StringRules,
): keyof StringRules | undefined {
  if (rules.enum !== undefined && !rules.enum.includes(value)) return "enum";
  if (rules.pattern !== undefined && !compilePattern(rules.pattern).test(value))
    return "pattern";
  const length = lengthOf(value);
  if (rules.minLength !== undefined && length < rules.minLength)
    return "minLength";
  if (rules.maxLength !== undefined && length > rules.maxLength)
    return "maxLength";
  return undefined;
}

function hasStringRule(rules: StringRules): boolean {
  return STRING_KEYWORDS.some((key) => rules[key] !== undefined);
}

// The names of the fields that the schema requires, for the checks of a form
// definition that treat a required field specially (docs/form-definition.md,
// Dependent fields).
export function requiredNames(schema: SchemaInfo | undefined): Set<string> {
  return new Set(schema?.required ?? []);
}

// The names of the fields whose length the schema bounds: by `maxLength`, or
// by a `pattern`, as a `regex` validator is taken to (issue-title-unbounded).
export function boundedNames(schema: SchemaInfo | undefined): Set<string> {
  const names = new Set<string>();
  for (const [name, rules] of schema?.properties ?? []) {
    if (rules.maxLength !== undefined || rules.pattern !== undefined)
      names.add(name);
  }
  return names;
}

const describeRule = {
  enum: (rules: StringRules) => `is not in enum ${JSON.stringify(rules.enum)}`,
  pattern: (rules: StringRules) =>
    `does not match the pattern ${JSON.stringify(rules.pattern)}`,
  minLength: (rules: StringRules) =>
    `is shorter than minLength ${rules.minLength}`,
  maxLength: (rules: StringRules) =>
    `is longer than maxLength ${rules.maxLength}`,
};

// Checks a form definition without lint errors against its schema
// (docs/json-schema.md). `resolved` is the same definition with its reference
// data resolved (src/reference-data.ts), so that the rows of a field with
// `referenceData` are checked as its choices. Issues are placed in the form
// definition.
export function checkFormAgainstSchema(
  definition: FormDefinition,
  resolved: FormDefinition,
  schema: SchemaInfo,
): Issue[] {
  const reporter = new Reporter();
  const resolvedFields = fieldElements(resolved);
  const byName = new Map<string, FieldElement>();
  const fixedValues = new Map(
    (definition.fixedValues ?? []).map((fixed, index) => [
      fixed.name,
      { value: fixed.value, path: ["fixedValues", index, "value"] },
    ]),
  );
  fieldElements(definition).forEach(({ field, path }, index) => {
    const { name } = field;
    byName.set(name, field);
    const rules = schema.properties.get(name);
    if (rules === undefined) {
      if (schema.closed) {
        reporter.report(
          "field-not-in-schema",
          [...path, "name"],
          `the schema has no property "${name}" and does not allow additional properties`,
        );
      }
      if (Object.hasOwn(field, "patternText")) {
        reporter.report(
          "pattern-text-without-pattern",
          [...path, "patternText"],
          `the schema has no property "${name}", so there is no pattern for this text`,
          "key",
        );
      }
    } else {
      checkFieldRules(
        field,
        rules,
        path,
        resolvedFields[index]?.field,
        reporter,
      );
    }
    if (schema.required.includes(name)) {
      if (field.isRequired === false) {
        reporter.report(
          "schema-loosened",
          [...path, "isRequired"],
          `the schema requires "${name}"; isRequired: false cannot make it optional`,
        );
      }
      if (Object.hasOwn(field, "requiredIf")) {
        reporter.report(
          "schema-loosened",
          [...path, "requiredIf"],
          `the schema requires "${name}" always; requiredIf would make it optional`,
          "key",
        );
      }
    }
  });
  const named = new Set([...schema.properties.keys(), ...schema.required]);
  for (const name of named) {
    if (byName.has(name)) continue;
    const fixed = fixedValues.get(name);
    if (fixed === undefined) {
      reporter.report(
        "schema-property-without-field",
        ["schema"],
        `the schema has the property "${name}", and the form has no field or fixed value of that name`,
      );
      continue;
    }
    const rules = schema.properties.get(name);
    if (rules === undefined) continue;
    if (rules.types !== undefined && !rules.types.has("string")) {
      reporter.report(
        "schema-field-mismatch",
        fixed.path,
        `the schema's property "${name}" is not a string, and a fixed value is`,
      );
      continue;
    }
    if (rules.items !== undefined) {
      reporter.report(
        "schema-field-mismatch",
        fixed.path,
        `the schema's property "${name}" has items, and a fixed value is a string`,
      );
      continue;
    }
    const broken = brokenRule(fixed.value, rules);
    if (broken !== undefined) {
      reporter.report(
        "schema-loosened",
        fixed.path,
        `the fixed value "${fixed.value}" ${describeRule[broken](rules)} of the schema's property "${name}"`,
      );
    }
  }
  return reporter.issues;
}

function checkFieldRules(
  field: FieldElement,
  rules: PropertyRules,
  path: Path,
  resolved: FieldElement | undefined,
  reporter: Reporter,
): void {
  const { name, type } = field;
  const mismatch = (message: string) =>
    reporter.report("schema-field-mismatch", [...path, "type"], message);
  const array = isMultipleChoice(type);
  const { inputType } = field;
  const valueType = array
    ? "array"
    : inputType === "number"
      ? "number"
      : "string";
  if (rules.types !== undefined && !rules.types.has(valueType)) {
    const allowed = {
      array: "an array",
      number: "a number",
      string: "a string",
    }[valueType];
    mismatch(
      `a ${inputType ?? type} field's value is ${allowed}${array ? " of strings" : ""}, and the schema's property "${name}" does not allow ${allowed}`,
    );
    return;
  }
  // They apply to a string, and a date and time is evaluated without its UTC
  // offset.
  if (
    (inputType === "number" || inputType === "datetime-local") &&
    hasStringRule(rules)
  ) {
    mismatch(
      `enum, pattern, minLength, and maxLength are not supported for a field with inputType ${inputType}, and the schema's property "${name}" has one`,
    );
    return;
  }
  if (array) {
    if (hasStringRule(rules)) {
      mismatch(
        `a ${type} field's value is an array; put enum, pattern, minLength, and maxLength of the schema's property "${name}" under items`,
      );
      return;
    }
    if (rules.items?.types !== undefined && !rules.items.types.has("string")) {
      mismatch(
        `the elements of a ${type} field's value are strings, and the items of the schema's property "${name}" are not`,
      );
      return;
    }
  } else if (rules.items !== undefined) {
    mismatch(
      `a ${type} field's value is a string, and the schema's property "${name}" has items, which apply to an array`,
    );
    return;
  }
  if ((type === "text" || type === "comment") && rules.enum !== undefined) {
    mismatch(
      `the schema's property "${name}" has enum; use a dropdown or radiogroup field with those values as choices`,
    );
    return;
  }
  // Only a `text` or `comment` field may have `patternText` (lint-form.ts).
  if (Object.hasOwn(field, "patternText") && rules.pattern === undefined) {
    reporter.report(
      "pattern-text-without-pattern",
      [...path, "patternText"],
      `the schema's property "${name}" has no pattern`,
      "key",
    );
  }
  if (!isChoiceType(type)) return;
  const choiceRules = array ? (rules.items ?? {}) : rules;
  if (field.allowCustomChoices === true && choiceRules.enum !== undefined) {
    reporter.report(
      "schema-field-mismatch",
      [...path, "allowCustomChoices"],
      `the schema's property "${name}" has ${array ? "items with enum" : "enum"}, so its field cannot take entries outside the choices`,
      "key",
    );
    return;
  }
  // The choices: every one must satisfy the rules, which the issue check then
  // enforces by rejecting any value that is not a choice. Entries that are not
  // choices are checked against the rules themselves (mergeSchema).
  const fromData = field.referenceData !== undefined;
  resolved?.choices?.forEach((choice, index) => {
    const value = typeof choice === "string" ? choice : choice.value;
    const broken = brokenRule(value, choiceRules);
    if (broken === undefined) return;
    const at = fromData
      ? [...path, "referenceData"]
      : typeof choice === "string"
        ? [...path, "choices", index]
        : [...path, "choices", index, "value"];
    reporter.report(
      "schema-loosened",
      at,
      `the choice "${value}"${fromData ? " of the reference data" : ""} ${describeRule[broken](choiceRules)} of the schema's property "${name}"${array ? " items" : ""}`,
    );
  });
}

// Returns a copy of `resolved`, a definition checked against `schema` without
// errors, with the schema's rules merged into its fields
// (docs/json-schema.md): `required` makes a field required, and `pattern`,
// `minLength`, and `maxLength` of a `text` or `comment` field become
// validators of the internal type `schema`, which a form definition cannot
// declare itself. A choice field gets nothing, unless it takes entries that
// are not among its choices: the linter has checked that each of its choices
// satisfies the rules, and any other value is already rejected. `schema` and
// `patternText` are removed. Without a schema, `resolved` is returned as it is.
export function mergeSchema(
  resolved: FormDefinition,
  schema: SchemaInfo | undefined,
): FormDefinition {
  if (schema === undefined) return resolved;
  const merged = structuredClone(resolved);
  delete merged.schema;
  for (const { field } of fieldElements(merged)) {
    const { name } = field;
    const patternText = field.patternText;
    delete field.patternText;
    if (schema.required.includes(name)) field.isRequired = true;
    const property = schema.properties.get(name);
    const rules = isMultipleChoice(field.type) ? property?.items : property;
    if (rules === undefined) continue;
    if (isChoiceType(field.type) && field.allowCustomChoices !== true) continue;
    const added: NonNullable<FieldElement["validators"]> = [];
    if (rules.pattern !== undefined) {
      added.push({
        type: "schema",
        pattern: rules.pattern,
        ...(patternText !== undefined && { text: patternText }),
      });
    }
    if (rules.minLength !== undefined || rules.maxLength !== undefined) {
      added.push({
        type: "schema",
        ...(rules.minLength !== undefined && { minLength: rules.minLength }),
        ...(rules.maxLength !== undefined && { maxLength: rules.maxLength }),
      });
    }
    if (added.length > 0) {
      field.validators = [...(field.validators ?? []), ...added];
    }
  }
  return merged;
}
