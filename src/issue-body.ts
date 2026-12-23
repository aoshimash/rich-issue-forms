// Writes the issue title and the issue body of SPEC 6.3 from a form
// definition and the values of a completed form, and reads a body back. The
// form site (on completion) and the issue check (draft mode and checking an
// issue) both use this module, so that they write and read the same bytes.
//
// Only the kinds of value that the supported field types yield are handled
// (docs/form-definition.md): text (`text`), multi-line text (`comment`), code
// (`comment` with `codeLanguage`), date, date and time, and number (`text` with
// `inputType`), single choice (`dropdown`, `radiogroup`), and multiple choice
// (`checkbox`, `tagbox`).
import type { Question } from "survey-core";
import {
  ATTACHMENTS_COMMENT,
  isAttachments,
  withoutLeadingAttachments,
} from "./attachments";
import {
  areCustomEntries,
  ENTRY_SEPARATOR,
  type NamedChoice,
  readEntries,
  readEntry,
} from "./custom-choice";
import {
  type ChoiceFieldType,
  type FieldType,
  type FormDefinition,
  fieldElements,
  isSingleChoice,
} from "./definition";
import { createForm } from "./form";
import { isIncluded } from "./included";
import { type InputType, isDate, isDateTime, parseNumber } from "./input-type";
import { parseIssueTitle } from "./issue-title";
import { defaultText, type LocalizableString } from "./locale";
import {
  comparable,
  currentValuesIn,
  trackedFields,
  withCurrentValues,
} from "./record";
import {
  type JsonObject,
  type JsonValue,
  parseStrictJson,
} from "./strict-json";
import { FENCE, normalizeFieldText } from "./text";

// ---------------------------------------------------------------------------
// The fields of a definition

export interface Field {
  name: string;
  type: FieldType;
  // In the form's default locale.
  label: string;
  choices: NamedChoice[];
  // Whether an entry that is not among the choices is a value too.
  custom: boolean;
  // Of a code field.
  codeLanguage?: string;
  // Of a date, date and time, or number field.
  inputType?: InputType;
}

// The fields in the order in which the definition declares them, across all
// pages. Labels are read from the definition, not from the library, because
// the library replaces `{name}` in its text properties with values. The issue
// template output uses the same labels, so that both paths write the same
// headings (SPEC 6.5).
export function fieldsOf(definition: FormDefinition): Field[] {
  const fields: Field[] = [];
  for (const { field } of fieldElements(definition)) {
    const { type, name, codeLanguage, inputType } = field;
    if (fields.some((other) => other.name === name)) {
      throw new Error(`field "${name}": declared twice`);
    }
    const label = labelText(field.title, name);
    const choices = (field.choices ?? []).map((choice): NamedChoice => {
      if (typeof choice === "string") return { value: choice, label: choice };
      const { value, text } = choice;
      return {
        value,
        label: text === undefined ? value : labelText(text, name),
      };
    });
    for (const text of [label, ...choices.map((choice) => choice.label)]) {
      // A line break would end the heading line or split a rendered value.
      if (/[\n\r]/.test(text)) {
        throw new Error(`field "${name}": a line break in a label`);
      }
    }
    fields.push({
      name,
      type,
      label,
      choices,
      custom: field.allowCustomChoices === true,
      ...(codeLanguage !== undefined && { codeLanguage }),
      ...(inputType !== undefined && { inputType }),
    });
  }
  return fields;
}

function labelText(text: LocalizableString | undefined, field: string): string {
  const label = defaultText(text);
  if (label === undefined) {
    throw new Error(`field "${field}": no text in the default locale`);
  }
  return label;
}

// ---------------------------------------------------------------------------
// Values

// The value of a field as the data block's `fields` member holds it: `null`
// for an empty value.
export type DataValue = null | string | number | string[];

// A value the writer cannot write: of the wrong JSON type for its field, a
// date or a date and time in another notation or that does not exist, a
// line break in a `text` value, a choice the field does not have, an entry
// that the field cannot take, or a repeated choice.
export class UnwritableValueError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(`field "${field}": ${message}`);
    this.name = "UnwritableValueError";
  }
}

function dataValue(field: Field, value: unknown): DataValue {
  if (value === undefined || value === null) return null;
  switch (field.type) {
    case "text":
    case "comment": {
      if (field.inputType === "number") {
        if (typeof value !== "number" || !Number.isFinite(value)) {
          throw new UnwritableValueError(field.name, "not a number");
        }
        return value;
      }
      if (typeof value !== "string") {
        throw new UnwritableValueError(field.name, "not a string");
      }
      const normalized = normalizeFieldText(value, field.codeLanguage);
      if (field.type === "text" && normalized.includes("\n")) {
        throw new UnwritableValueError(field.name, "a line break in a text");
      }
      if (normalized === "") return null;
      if (field.inputType === "date" && !isDate(normalized)) {
        throw new UnwritableValueError(field.name, "not a date");
      }
      if (field.inputType === "datetime-local" && !isDateTime(normalized)) {
        throw new UnwritableValueError(field.name, "not a date and time");
      }
      return normalized;
    }
    case "dropdown":
    case "radiogroup": {
      if (typeof value !== "string") {
        throw new UnwritableValueError(field.name, "not a string");
      }
      requireEntries(field, field.type, [value]);
      return value;
    }
    case "checkbox":
    case "tagbox": {
      if (
        !Array.isArray(value) ||
        !value.every((item) => typeof item === "string")
      ) {
        throw new UnwritableValueError(field.name, "not an array of strings");
      }
      if (new Set(value).size !== value.length) {
        throw new UnwritableValueError(field.name, "a repeated choice");
      }
      requireEntries(field, field.type, value);
      if (value.length === 0) return null;
      return inOrder(field, value);
    }
  }
}

function requireEntries(
  { name, choices, custom }: Field,
  type: ChoiceFieldType,
  values: readonly string[],
): void {
  if (custom && areCustomEntries(values, type, choices)) return;
  for (const value of values) {
    if (!choices.some((choice) => choice.value === value)) {
      throw new UnwritableValueError(name, `no choice "${value}"`);
    }
  }
}

// The chosen choices in the order of the choice list, then the other entries
// in the order given.
function inOrder({ choices }: Field, chosen: readonly string[]): string[] {
  const values = choices.map((choice) => choice.value);
  return [
    ...values.filter((value) => chosen.includes(value)),
    ...chosen.filter((value) => !values.includes(value)),
  ];
}

function labelOf(field: Field, value: string): string {
  const choice = field.choices.find((item) => item.value === value);
  if (choice !== undefined) return choice.label;
  if (field.custom) return value;
  throw new Error(`no choice "${value}"`);
}

// The rendered value of SPEC 6.3, "Human-readable part".
function renderedValue(field: Field, value: DataValue): string {
  switch (field.type) {
    case "text":
    case "comment":
      if (field.codeLanguage !== undefined) {
        return codeBlock(field.codeLanguage, (value as string | null) ?? "");
      }
      // A number as in the data block.
      return typeof value === "number"
        ? JSON.stringify(value)
        : ((value as string | null) ?? NO_RESPONSE);
    case "dropdown":
    case "radiogroup":
      return value === null
        ? emptyValue(field)
        : labelOf(field, value as string);
    case "checkbox":
    case "tagbox":
      return value === null
        ? NO_RESPONSE
        : (value as string[])
            .map((item) => labelOf(field, item))
            .join(ENTRY_SEPARATOR);
  }
}

// GitHub writes the last for every element but a single-selection dropdown. A
// field that takes other entries has the layout of an `input`.
function emptyValue(field: Field): string {
  return isSingleChoice(field.type) && !field.custom ? NONE : NO_RESPONSE;
}

// SPEC 6.3, "Code". An empty value leaves an empty line between the fences.
export function codeBlock(language: string, value: string): string {
  return `${FENCE}${language}\n${value}\n${FENCE}`;
}

const NO_RESPONSE = "_No response_";
const NONE = "None";

// ---------------------------------------------------------------------------
// Writing

export interface WrittenIssue {
  title: string;
  body: string;
}

// Writes the issue title and the issue body for the values of a completed
// form. `values` has the shape of the library's survey data: one member per
// field name, absent, `undefined`, or `null` for no value, a string for
// `text`, `comment`, `dropdown`, and `radiogroup`, an array of strings for
// `checkbox` and `tagbox`.
//
// Fields that are not included fields under the values (SPEC 6.3) are left
// out, whatever their value, and so are names that are not fields. Inclusion
// is decided on the normalized values, which are the values the issue check
// reads from the body. In a form that changes a record, a field with a current
// value is left out unless `values` gives it a value other than that one, or
// `null` to empty it (docs/form-definition.md, "Record forms"). Throws
// UnwritableValueError for an included field whose
// value cannot be written, and Error for a definition the writer cannot use.
export function writeIssue(
  definition: FormDefinition,
  values: Readonly<Record<string, unknown>>,
): WrittenIssue {
  const fields = fieldsOf(definition);
  const written = includedValues(definition, fields, values);
  return {
    title: issueTitle(
      definition,
      fields,
      new Map(written.map(([f, v]) => [f.name, v])),
    ),
    body: body(definition, written),
  };
}

// One section of the human-readable part that the form site writes, with the
// field and value it is written from.
export interface WrittenSection {
  field: Field;
  // As the data block holds it: `null` for an empty value, choice values in
  // the order of the choice list, then other entries.
  value: DataValue;
  // `### <label>`, an empty line, and the rendered value.
  text: string;
}

// The sections of the human-readable part that writeIssue writes for the same
// values, one per included field, in order. The parity test (SPEC 6.6 (c))
// compares them with the sections GitHub writes. Throws as writeIssue does.
export function writeSections(
  definition: FormDefinition,
  values: Readonly<Record<string, unknown>>,
): WrittenSection[] {
  return includedValues(definition, fieldsOf(definition), values).map(
    ([field, value]) => ({ field, value, text: section(field, value) }),
  );
}

// The included fields under the values and the value written for each.
function includedValues(
  definition: FormDefinition,
  fields: Field[],
  given: Readonly<Record<string, unknown>>,
): [Field, DataValue][] {
  const values = withCurrentValues(definition, given);
  const converted = new Map<string, DataValue>();
  const failures = new Map<string, UnwritableValueError>();
  for (const field of fields) {
    const value = Object.hasOwn(values, field.name)
      ? values[field.name]
      : undefined;
    try {
      converted.set(field.name, dataValue(field, value));
    } catch (error) {
      if (!(error instanceof UnwritableValueError)) throw error;
      failures.set(field.name, error);
    }
  }
  const { included, kept } = completion(
    definition,
    fields.map((field) => field.name),
    converted,
  );
  const written: [Field, DataValue][] = [];
  for (const field of fields) {
    if (!included.has(field.name)) continue;
    // A value removed while its field was hidden stays removed.
    if (!kept.has(field.name)) {
      written.push([field, null]);
      continue;
    }
    const failure = failures.get(field.name);
    if (failure !== undefined) throw failure;
    written.push([field, converted.get(field.name) ?? null]);
  }
  const current = currentValuesIn(definition, given);
  if (current === undefined) return written;
  return written.filter(
    ([{ name }, value]) =>
      !current.has(name) ||
      (Object.hasOwn(given, name) && comparable(value) !== current.get(name)),
  );
}

// What completing the form leaves: the included fields (SPEC 6.3: the
// field's visibility condition and its page's are true "when the form is
// completed") and the fields that keep their value. On completion the library
// removes the value of every hidden field and evaluates the conditions again,
// until no further value is removed; a removed value does not come back when
// its field becomes visible again (`clearInvisibleQuestionValues` in
// survey-core 3.2.7). This does the same, so values that have already been
// through the library's completion come out unchanged.
//
// Assigning data to a new model fills a field that has no value from its
// `defaultValueExpression`; assigning the same data again removes that value
// (observed with survey-core 3.2.7; src/evaluate.ts relies on the same), so
// the conditions see exactly the given values.
function completion(
  definition: FormDefinition,
  names: string[],
  values: ReadonlyMap<string, DataValue>,
): { included: Set<string>; kept: Set<string> } {
  // A field whose value could not be converted starts as kept, without a
  // value for the conditions; the caller throws if it is included.
  let kept = new Set(names);
  // `kept` only shrinks, so this ends within names.length + 1 rounds.
  for (;;) {
    const form = createForm(definition);
    const data: Record<string, unknown> = Object.create(null);
    for (const [name, value] of values) {
      if (value !== null && kept.has(name)) data[name] = value;
    }
    form.data = data;
    form.data = data;
    const included = new Set(
      (form.getAllQuestions() as Question[])
        .filter(isIncluded)
        .map((question) => question.name),
    );
    const next = new Set([...kept].filter((name) => included.has(name)));
    if (next.size === kept.size) return { included, kept };
    kept = next;
  }
}

function body(definition: FormDefinition, written: [Field, DataValue][]) {
  const parts = [dataBlock(definition, written)];
  if (written.length > 0) parts.unshift(humanReadablePart(written));
  // It ends with an LF, so that a file attached at the end is on its own line.
  if (definition.attachments !== undefined) {
    parts.push(`${ATTACHMENTS_COMMENT}\n`);
  }
  return parts.join("\n\n");
}

function humanReadablePart(written: [Field, DataValue][]): string {
  return written.map(([field, value]) => section(field, value)).join("\n\n");
}

function section(field: Field, value: DataValue): string {
  return `### ${field.label}\n\n${renderedValue(field, value)}`;
}

const DATA_BLOCK_START = [
  "<details>",
  "<summary>Form data</summary>",
  "",
  "```json",
];
const DATA_BLOCK_END = ["```", "", "</details>"];

function dataBlock(
  definition: FormDefinition,
  written: [Field, DataValue][],
): string {
  if (typeof definition.formId !== "string") {
    throw new Error("the definition has no formId");
  }
  const members: [string, string][] = [
    ["form", JSON.stringify(definition.formId)],
    [
      "fields",
      jsonObject(
        written.map(([field, value]) => [field.name, JSON.stringify(value)]),
      ),
    ],
  ];
  const fixed = definition.fixedValues;
  if (fixed !== undefined && fixed.length > 0) {
    for (const { name, value } of fixed) {
      if (typeof name !== "string" || typeof value !== "string") {
        throw new Error("a fixed value's name or value is not a string");
      }
    }
    members.push([
      "fixed",
      jsonObject(fixed.map(({ name, value }) => [name, JSON.stringify(value)])),
    ]);
  }
  return [...DATA_BLOCK_START, jsonObject(members), ...DATA_BLOCK_END].join(
    "\n",
  );
}

// SPEC 6.3: an object is written member by member, so that member order is
// the given order whatever the names are. `JSON.stringify` of a whole object
// would put integer-like names first.
function jsonObject(members: [string, string][]): string {
  return `{${members.map(([name, value]) => `${JSON.stringify(name)}:${value}`).join(",")}}`;
}

// The issue title with every referenced field empty: the issue template
// output's `title` (docs/form-definition.md, "Issue title").
export function issueTitleWithoutValues(definition: FormDefinition): string {
  return issueTitle(definition, fieldsOf(definition), new Map());
}

// docs/form-definition.md, "Issue title".
function issueTitle(
  definition: FormDefinition,
  fields: Field[],
  written: ReadonlyMap<string, DataValue>,
): string {
  const template = definition.issueTitle;
  if (typeof template !== "string") {
    throw new Error("the definition has no issueTitle");
  }
  let title = "";
  for (const part of parseIssueTitle(template)) {
    if (part.kind === "text") {
      title += part.text;
      continue;
    }
    if (part.kind !== "reference") {
      throw new Error("issueTitle: a brace outside a reference");
    }
    const { name } = part;
    const field = fields.find((item) => item.name === name);
    if (field === undefined || field.type === "comment") {
      throw new Error(
        `issueTitle: "{${name}}" does not refer to a text, dropdown, radiogroup, checkbox, or tagbox field`,
      );
    }
    const value = written.get(name);
    if (value !== undefined && value !== null) {
      title += renderedValue(field, value);
    }
  }
  return title.trim();
}

// ---------------------------------------------------------------------------
// Reading a body

// The data block's content: the JSON text as parsed, checked against SPEC 6.3.
// Objects have no prototype (src/strict-json.ts).
export interface DataBlock {
  form: string;
  fields: Readonly<Record<string, FieldValue>>;
  fixed?: Readonly<JsonObject>;
}

// What SPEC 6.3 allows as a member of `fields`. It is not checked against the
// definition here; src/evaluate.ts does that.
export type FieldValue = null | string | number | (string | number)[];

// Why a data block is malformed. A data block for which any of these is
// reported MUST NOT pass the issue check (SPEC 6.3).
export type Malformation =
  // The lines after the JSON text are not the closing fence, an empty line,
  // and `</details>`, or the body ends before them.
  | { reason: "unterminated" }
  | { reason: "invalid-json" }
  | { reason: "duplicate-member"; name: string }
  | { reason: "not-an-object" }
  | { reason: "missing-member"; member: "form" | "fields" }
  | { reason: "unexpected-member"; member: string }
  | { reason: "wrong-member-type"; member: "form" | "fields" | "fixed" }
  | { reason: "invalid-field-value"; field: string };

export type ReadBody =
  // Created from an emitted issue form or written by hand. Find its form ID
  // with readFormIdSection and read its sections with readSections.
  | { kind: "no-data-block"; humanReadablePart: string }
  | {
      kind: "data-block";
      humanReadablePart: string;
      data: DataBlock;
      // Text after the data block, or null. It belongs to neither part, and
      // the issue check reports it as a disagreement (compareParts reports it).
      trailingText: string | null;
    }
  | {
      kind: "malformed-data-block";
      humanReadablePart: string;
      malformation: Malformation;
      trailingText: string | null;
    };

// Splits a body into its parts and parses the data block (SPEC 6.3, "Reading a
// body"). Needs no form definition: the form ID is in the data block.
export function readBody(text: string): ReadBody {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const start = lastDataBlockStart(lines);
  if (start === -1) {
    return { kind: "no-data-block", humanReadablePart: lines.join("\n") };
  }
  const before = lines.slice(0, start);
  // Without the empty line that separates the two parts.
  if (before.length > 0 && before[before.length - 1] === "") before.pop();
  const humanReadablePart = before.join("\n");

  const jsonLine = start + DATA_BLOCK_START.length;
  const json = lines[jsonLine];
  const end = jsonLine + 1;
  if (
    json === undefined ||
    !DATA_BLOCK_END.every((line, offset) => lines[end + offset] === line)
  ) {
    return {
      kind: "malformed-data-block",
      humanReadablePart,
      malformation: { reason: "unterminated" },
      trailingText: null,
    };
  }
  // The LF that ends the `</details>` line is not text after it.
  const trailing = lines.slice(end + DATA_BLOCK_END.length).join("\n");
  const trailingText = trailing === "" ? null : trailing;

  const checked = checkDataBlock(json);
  if ("reason" in checked) {
    return {
      kind: "malformed-data-block",
      humanReadablePart,
      malformation: checked,
      trailingText,
    };
  }
  return { kind: "data-block", humanReadablePart, data: checked, trailingText };
}

function lastDataBlockStart(lines: string[]): number {
  for (
    let index = lines.length - DATA_BLOCK_START.length;
    index >= 0;
    index--
  ) {
    if (
      DATA_BLOCK_START.every((line, offset) => lines[index + offset] === line)
    ) {
      return index;
    }
  }
  return -1;
}

function checkDataBlock(json: string): DataBlock | Malformation {
  const parsed = parseStrictJson(json);
  if (!parsed.ok) {
    return parsed.reason === "duplicate-member"
      ? { reason: "duplicate-member", name: parsed.name }
      : { reason: "invalid-json" };
  }
  const root = parsed.value;
  if (!isObject(root)) return { reason: "not-an-object" };
  for (const member of Object.keys(root)) {
    if (member !== "form" && member !== "fields" && member !== "fixed") {
      return { reason: "unexpected-member", member };
    }
  }
  for (const member of ["form", "fields"] as const) {
    if (!Object.hasOwn(root, member))
      return { reason: "missing-member", member };
  }
  const { form, fields, fixed } = root;
  if (typeof form !== "string") {
    return { reason: "wrong-member-type", member: "form" };
  }
  if (!isObject(fields))
    return { reason: "wrong-member-type", member: "fields" };
  if (Object.hasOwn(root, "fixed") && !isObject(fixed)) {
    return { reason: "wrong-member-type", member: "fixed" };
  }
  for (const [field, value] of Object.entries(fields)) {
    if (!isFieldValue(value)) return { reason: "invalid-field-value", field };
  }
  const data: DataBlock = {
    form,
    fields: fields as Record<string, FieldValue>,
  };
  if (isObject(fixed)) data.fixed = fixed;
  return data;
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFieldValue(value: JsonValue): value is FieldValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number"
  ) {
    return true;
  }
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" || typeof item === "number")
  );
}

// Why the two parts of a body with a well-formed data block disagree.
export type Disagreement =
  // SPEC 6.3: text after the data block, other than the attachments of a form
  // that asks for them.
  | { reason: "trailing-text"; text: string }
  // The human-readable part differs from the one written from the data block.
  | { reason: "parts-differ"; expected: string }
  // A member of `fields` whose value the writer cannot render for its field
  // (the wrong type, a choice the field does not have, a repeated choice, a
  // line break in a `text`), so the parts cannot be compared. The issue check
  // reports the value itself as a violation.
  | { reason: "unrenderable-value"; field: string };

// Detects disagreement between the two parts (SPEC 6.3 and 6.4) by writing the
// human-readable part from the data block and the definition and comparing it
// with the one in the body. A member of `fields` that is not a field of the
// definition has no section and is not compared. No result means the parts
// agree.
export function compareParts(
  definition: FormDefinition,
  read: Extract<ReadBody, { kind: "data-block" }>,
): Disagreement[] {
  const found: Disagreement[] = [];
  const attachments = definition.attachments !== undefined;
  if (
    read.trailingText !== null &&
    !(attachments && isAttachments(read.trailingText))
  ) {
    found.push({ reason: "trailing-text", text: read.trailingText });
  }
  const written: [Field, DataValue][] = [];
  let renderable = true;
  for (const field of fieldsOf(definition)) {
    if (!Object.hasOwn(read.data.fields, field.name)) continue;
    try {
      written.push([field, dataValue(field, read.data.fields[field.name])]);
    } catch (error) {
      if (!(error instanceof UnwritableValueError)) throw error;
      found.push({ reason: "unrenderable-value", field: field.name });
      renderable = false;
    }
  }
  if (renderable) {
    const expected = humanReadablePart(written);
    const given = attachments
      ? withoutLeadingAttachments(read.humanReadablePart)
      : read.humanReadablePart;
    if (expected !== given) {
      found.push({ reason: "parts-differ", expected });
    }
  }
  return found;
}

// The label of the last element of an emitted issue form, whose section names
// the form in a body without a data block (SPEC 6.3, "Form ID section"). Fixed,
// whatever the form's default locale.
export const FORM_ID_LABEL = "Form ID";
export const FORM_ID_HEADING = `### ${FORM_ID_LABEL}`;

export interface FormIdSection {
  // The text after the heading line, without the white space at either end
  // that `String.prototype.trim` removes. It is the body's form ID only if a
  // form definition declares it.
  value: string;
  // The human-readable part before the heading line, from which the sections
  // of the fields are read.
  sectionsPart: string;
}

// Finds the form ID section of a body without a data block (SPEC 6.3,
// "Reading a body"): from the last line that is exactly `### Form ID` to the
// end. Null when there is no such line. A line `### Form ID` earlier in the
// body, such as one in a value, is part of the sections before it.
export function readFormIdSection(
  humanReadablePart: string,
): FormIdSection | null {
  const lines = humanReadablePart.split("\n");
  const line = lines.lastIndexOf(FORM_ID_HEADING);
  if (line === -1) return null;
  return {
    value: lines
      .slice(line + 1)
      .join("\n")
      .trim(),
    sectionsPart: lines.slice(0, line).join("\n"),
  };
}

// One field's section in a body without a data block.
export type Section =
  | {
      name: string;
      // The section's text after its heading line.
      text: string;
      // `null` for the empty rendered value.
      value: DataValue;
    }
  | {
      name: string;
      text: string;
      // The rendered value of a choice field names a label the field does
      // not have, or names one twice.
      problem: "unknown-label" | "repeated-label";
    };

export interface Sections {
  // The sections found, in the order of the fields.
  sections: Section[];
  // The values read, by field name, for the issue check's evaluation. An
  // empty section is left out: SPEC 6.3 reads an empty section of a field that
  // is not an included field as absent, and for an included field an absent
  // value and `null` are evaluated alike. The exception is a field that can
  // have a current value, for which `null` asks to empty it: it is `null`.
  values: Record<string, DataValue>;
  // The text before the first section found, or before the end when no
  // section is found; null when it is empty or only white space. It belongs
  // to no field.
  leadingText: string | null;
}

// Finds the sections of a body without a data block (SPEC 6.3): for each
// field in declaration order, the first line `### <label>` after the previous
// section's heading. A section's text runs to the next section found.
export function readSections(
  definition: FormDefinition,
  humanReadablePart: string,
): Sections {
  const lines = humanReadablePart.split("\n");
  const headings: [Field, number][] = [];
  let from = 0;
  for (const field of fieldsOf(definition)) {
    const line = lines.indexOf(`### ${field.label}`, from);
    if (line === -1) continue;
    headings.push([field, line]);
    from = line + 1;
  }
  const sections: Section[] = [];
  const values: Record<string, DataValue> = Object.create(null);
  const tracked = trackedFields(definition);
  headings.forEach(([field, line], index) => {
    const next = headings[index + 1]?.[1] ?? lines.length;
    const text = lines.slice(line + 1, next).join("\n");
    const section = readSection(field, text);
    sections.push(section);
    if (
      "value" in section &&
      (section.value !== null || tracked.has(field.name))
    ) {
      values[field.name] = section.value;
    }
  });
  const leading = lines.slice(0, headings[0]?.[1] ?? lines.length).join("\n");
  return {
    sections,
    values,
    leadingText: leading.trim() === "" ? null : leading,
  };
}

function readSection(field: Field, text: string): Section {
  const name = field.name;
  if (field.type === "text" || field.type === "comment") {
    // SPEC 6.3: white space at either end is removed; GitHub keeps it, except
    // in a code value.
    const value =
      field.codeLanguage === undefined
        ? text.trim()
        : normalizeFieldText(
            withoutCodeBlock(field.codeLanguage, text),
            field.codeLanguage,
          );
    if (value === "" || value === NO_RESPONSE)
      return { name, text, value: null };
    // A text that is not a number is given to the rules as it is; they reject
    // it.
    const read =
      field.inputType === "number" ? (parseNumber(value) ?? value) : value;
    return { name, text, value: read };
  }
  if (field.custom) return readCustomSection(field, text);
  // The empty line after the heading and the one before the next section.
  const rendered = withoutLineBreaksAtEnds(text);
  const single = isSingleChoice(field.type);
  if (rendered === emptyValue(field)) return { name, text, value: null };
  const labels = single ? [rendered] : rendered.split(ENTRY_SEPARATOR);
  if (new Set(labels).size !== labels.length) {
    return { name, text, problem: "repeated-label" };
  }
  const chosen: string[] = [];
  for (const label of labels) {
    const choice = field.choices.find((item) => item.label === label);
    if (choice === undefined) return { name, text, problem: "unknown-label" };
    chosen.push(choice.value);
  }
  if (single) return { name, text, value: chosen[0] ?? null };
  // Labels in any order (SPEC 6.3).
  return { name, text, value: inOrder(field, chosen) };
}

// The section of a field that takes entries outside its choices: typed into
// an `input`, so with white space at either end, and with a choice's label as
// the requester spells it. The issue check decides whether an entry is one
// that the field can take.
function readCustomSection(field: Field, text: string): Section {
  const { name } = field;
  const rendered = text.trim();
  if (rendered === "" || rendered === NO_RESPONSE) {
    return { name, text, value: null };
  }
  if (isSingleChoice(field.type)) {
    return { name, text, value: readEntry(rendered, field.choices) };
  }
  const entries = readEntries(rendered, field.choices);
  if (new Set(entries).size !== entries.length) {
    return { name, text, problem: "repeated-label" };
  }
  return { name, text, value: inOrder(field, entries) };
}

// The text between the lines that start and end the code block of a rendered
// code value, or the text as it is if it is not such a block, as in a body
// written by hand.
function withoutCodeBlock(language: string, text: string): string {
  const lines = withoutLineBreaksAtEnds(text).split("\n");
  return lines.length > 2 &&
    lines[0] === `${FENCE}${language}` &&
    lines[lines.length - 1] === FENCE
    ? lines.slice(1, -1).join("\n")
    : text;
}

// Removes LF at either end. A loop rather than a regular expression such as
// `/\n+$/`, which takes quadratic time on a long run of LF in untrusted input.
function withoutLineBreaksAtEnds(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === "\n") start++;
  while (end > start && text[end - 1] === "\n") end--;
  return text.slice(start, end);
}
