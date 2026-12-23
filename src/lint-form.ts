// The checks of one form definition (docs/form-definition.md). The checks
// across form definitions and against the site definition are in lint.ts.
import { Serializer } from "survey-core";
// Registers the `check` validator class, whose properties are checked below.
import "./custom-check";
import { hasOtherChoice, OTHER_VALUE } from "./custom-choice";
import {
  type ChoiceFieldType,
  FIELD_TYPES,
  type FieldType,
  isChoiceType,
  isMultipleChoice,
} from "./definition";
import type {
  ExpressionScope,
  FormOutline,
  OutlinedField,
} from "./form-outline";
import { INPUT_TYPES, type InputType, isDate, isInputType } from "./input-type";
import { FORM_ID_LABEL } from "./issue-body";
import { FORM_ID_ELEMENT_ID } from "./issue-form";
import { boundedNames, requiredNames, type SchemaInfo } from "./json-schema";
import {
  checkChoiceLabel,
  checkDataName,
  checkDataValue,
  checkLabelLineBreak,
} from "./lint-body-text";
import { checkDependencies, dependenciesOf } from "./lint-dependencies";
import { checkIssueTitle } from "./lint-issue-title";
import { checkRecordForm } from "./lint-record-form";
import type { ReferenceDataLookup } from "./lint-reference-data";
import { checkReferences } from "./lint-references";
import { type Path, Reporter } from "./lint-rules";
import {
  checkIdentifier,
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

const FIELD_PROPERTIES = [
  "type",
  "name",
  "title",
  "description",
  "isRequired",
  "requiredIf",
  "validators",
  "visibleIf",
  "enableIf",
  "defaultValueExpression",
] as const;
// `patternText`: the message for the `pattern` of the field's property in the
// form's JSON Schema (docs/json-schema.md).
const TEXT_FIELD_PROPERTIES = [
  ...FIELD_PROPERTIES,
  "currentValue",
  "patternText",
] as const;
const CHOICE_FIELD_PROPERTIES = [
  ...FIELD_PROPERTIES,
  "choices",
  "referenceData",
  "choicesVisibleIf",
  "allowCustomChoices",
] as const;

// The properties docs/form-definition.md lists, at each place, keyed by the
// form library's class for that place. `fixedValue` and `issueMetadata` are
// not library classes.
// src/lint.test.ts checks every name against the library's registry.
export const SUPPORTED_PROPERTIES = {
  survey: [
    "formId",
    "defaultLocale",
    "title",
    "description",
    "issueTitle",
    "fixedValues",
    "issueMetadata",
    "emitIssueForm",
    "recordField",
    "attachments",
    "schema",
    "pages",
  ],
  page: ["name", "title", "visibleIf", "elements"],
  text: [...TEXT_FIELD_PROPERTIES, "inputType", "min", "max"],
  comment: [...TEXT_FIELD_PROPERTIES, "codeLanguage"],
  dropdown: [...CHOICE_FIELD_PROPERTIES, "currentValue"],
  radiogroup: [...CHOICE_FIELD_PROPERTIES, "currentValue"],
  checkbox: CHOICE_FIELD_PROPERTIES,
  tagbox: CHOICE_FIELD_PROPERTIES,
  choiceitem: ["value", "text", "visibleIf", "enableIf"],
  checkboxitem: ["value", "text", "visibleIf", "enableIf", "isExclusive"],
  regexvalidator: ["type", "text", "regex"],
  expressionvalidator: ["type", "text", "expression"],
  checkvalidator: ["type", "text", "check", "fields"],
  fixedValue: ["name", "value"],
  issueMetadata: ["labels", "assignees", "type"],
} as const satisfies Record<string, readonly string[]>;

type Place = keyof typeof SUPPORTED_PROPERTIES;

// It ends the line that starts the code block, where a space would end the
// language and a backtick the block.
const CODE_LANGUAGE = /^[A-Za-z0-9][A-Za-z0-9+#._-]*$/;

// The username of a managed user has an underscore before its short code.
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

function isPlainName(text: string): boolean {
  return text !== "" && text === text.trim() && !/[\r\n]/.test(text);
}

const VALIDATOR_CLASSES = {
  regex: "regexvalidator",
  expression: "expressionvalidator",
  check: "checkvalidator",
} as const;

type ValidatorType = keyof typeof VALIDATOR_CLASSES;

function checkProperties(
  value: UnknownRecord,
  place: Place,
  path: Path,
  reporter: Reporter,
): void {
  const allowed: readonly string[] = SUPPORTED_PROPERTIES[place];
  for (const key of Object.keys(value)) {
    if (allowed.includes(key)) continue;
    let message: string;
    if (place === "fixedValue" || place === "issueMetadata") {
      const what = place === "fixedValue" ? "a fixed value" : place;
      message = `"${key}" is not a property of ${what}; allowed: ${allowed.join(", ")}`;
    } else if (Serializer.findProperty(place, key)) {
      message = `"${key}" is a form library property that form definitions do not support here`;
    } else {
      message = `"${key}" is not a property of the form library's ${place}`;
    }
    reporter.report("unsupported-property", [...path, key], message, "key");
  }
}

// The first of the two phases: checks the structure of a form definition, each
// part on its own, and collects the outline that the second phase works on.
class FormReader {
  private readonly outline: FormOutline = {
    emitsIssueForm: false,
    fields: new Map(),
    expressions: [],
    checkFields: [],
    checks: [],
    references: new Set(),
  };
  private readonly fieldLabels = new Set<string>();
  private readonly pageNames = new Set<string>();

  constructor(
    private readonly reporter: Reporter,
    private readonly referenceData: ReferenceDataLookup,
    private readonly schemaRequired: ReadonlySet<string>,
    private readonly schemaBounded: ReadonlySet<string>,
  ) {}

  read(value: UnknownRecord): FormOutline {
    const { outline, reporter } = this;
    checkProperties(value, "survey", [], reporter);
    if (
      expectKey(value, "formId", [], reporter) &&
      checkIdentifier(value.formId, ["formId"], "a form ID", reporter)
    ) {
      outline.formId = value.formId;
    }
    if (
      expectKey(value, "defaultLocale", [], reporter) &&
      checkLocale(value.defaultLocale, ["defaultLocale"], reporter)
    ) {
      outline.defaultLocale = value.defaultLocale;
    }
    if (has(value, "emitIssueForm")) {
      if (typeof value.emitIssueForm === "boolean") {
        outline.emitsIssueForm = value.emitIssueForm;
      } else {
        reporter.report(
          "invalid-type",
          ["emitIssueForm"],
          `expected true or false, found ${describe(value.emitIssueForm)}`,
        );
      }
    }
    for (const key of ["title", "description"]) {
      // The issue form's `name` and `description`, which GitHub requires.
      if (outline.emitsIssueForm && !expectKey(value, key, [], reporter))
        continue;
      if (!has(value, key)) continue;
      checkLocalizable(value[key], [key], reporter);
      this.checkIssueFormText(
        defaultText(value[key]),
        [key],
        `the form's ${key}`,
      );
    }
    this.checkFormTitle(value);
    if (has(value, "fixedValues")) this.checkFixedValues(value.fixedValues);
    if (has(value, "issueMetadata"))
      this.checkIssueMetadata(value.issueMetadata);
    if (has(value, "schema"))
      checkIdentifier(value.schema, ["schema"], "a JSON Schema name", reporter);
    if (
      has(value, "recordField") &&
      expectString(value.recordField, ["recordField"], reporter)
    ) {
      outline.recordField = value.recordField;
    }
    if (has(value, "attachments"))
      checkLocalizable(value.attachments, ["attachments"], reporter);
    if (expectKey(value, "pages", [], reporter)) {
      const pages = expectSequence(value.pages, ["pages"], reporter);
      pages?.forEach((page, index) => {
        this.checkPage(page, index);
      });
    }
    return outline;
  }

  // Without a title, the form site shows the form ID as the page heading. A
  // form that emits an issue form has an error for it already, and so does a
  // title that is not a localizable string.
  private checkFormTitle(value: UnknownRecord): void {
    if (this.outline.emitsIssueForm) return;
    if (!has(value, "title")) {
      this.reporter.report(
        "missing-form-title",
        [],
        "the form has no title; the form site shows its form ID instead",
      );
    } else if (defaultText(value.title)?.trim() === "") {
      this.reporter.report(
        "missing-form-title",
        ["title"],
        "the form's title in the default locale is empty or only white space; the form site shows its form ID instead",
      );
    }
  }

  private checkFixedValues(value: unknown): void {
    const reporter = this.reporter;
    const items = expectSequence(value, ["fixedValues"], reporter);
    if (items === undefined) return;
    const names = new Set<string>();
    items.forEach((item, index) => {
      const path = ["fixedValues", index];
      if (!expectRecord(item, path, reporter)) return;
      checkProperties(item, "fixedValue", path, reporter);
      if (expectKey(item, "name", path, reporter)) {
        const name = item.name;
        if (typeof name !== "string" || name === "") {
          reporter.report(
            "invalid-type",
            [...path, "name"],
            `expected a non-empty string, found ${typeof name === "string" ? "an empty string" : describe(name)}`,
          );
        } else {
          if (names.has(name)) {
            reporter.report(
              "duplicate-fixed-value",
              [...path, "name"],
              `another fixed value is named "${name}"`,
            );
          }
          names.add(name);
          checkDataName(name, [...path, "name"], "fixed value", reporter);
        }
      }
      if (
        expectKey(item, "value", path, reporter) &&
        expectString(item.value, [...path, "value"], reporter)
      ) {
        checkDataValue(item.value, [...path, "value"], "fixed value", reporter);
      }
    });
  }

  // Whether the repository has the labels and the type, and whether the
  // assignees can be assigned, is not known here.
  private checkIssueMetadata(value: unknown): void {
    const reporter = this.reporter;
    const path = ["issueMetadata"];
    if (!expectRecord(value, path, reporter)) return;
    checkProperties(value, "issueMetadata", path, reporter);
    if (!SUPPORTED_PROPERTIES.issueMetadata.some((key) => has(value, key))) {
      reporter.report(
        "invalid-issue-metadata",
        path,
        "expected at least one of labels, assignees, and type",
      );
    }
    if (has(value, "labels")) {
      // The template separates labels with commas.
      this.checkMetadataList(value.labels, [...path, "labels"], (label) =>
        isPlainName(label) && !label.includes(",")
          ? undefined
          : "a label must not be empty, start or end with white space, or contain a comma or a line break",
      );
    }
    if (has(value, "assignees")) {
      this.checkMetadataList(
        value.assignees,
        [...path, "assignees"],
        (login) =>
          LOGIN.test(login)
            ? undefined
            : "an assignee must be a GitHub username, without @: ASCII letters, digits, hyphens, and underscores",
      );
    }
    if (
      has(value, "type") &&
      expectString(value.type, [...path, "type"], reporter) &&
      !isPlainName(value.type)
    ) {
      reporter.report(
        "invalid-issue-metadata",
        [...path, "type"],
        "the type must not be empty, start or end with white space, or contain a line break",
      );
    }
  }

  // `problem` says what is wrong with an entry, if anything. Entries that
  // differ only in case name the same label or user on GitHub.
  private checkMetadataList(
    value: unknown,
    path: Path,
    problem: (entry: string) => string | undefined,
  ): void {
    const reporter = this.reporter;
    const seen = new Set<string>();
    expectSequence(value, path, reporter)?.forEach((entry, index) => {
      const at = [...path, index];
      if (!expectString(entry, at, reporter)) return;
      const key = entry.toLowerCase();
      const message =
        problem(entry) ??
        (seen.has(key) ? `"${entry}" is listed twice` : undefined);
      if (message !== undefined)
        reporter.report("invalid-issue-metadata", at, message);
      seen.add(key);
    });
  }

  private checkPage(value: unknown, page: number): void {
    const path = ["pages", page];
    const reporter = this.reporter;
    if (!expectRecord(value, path, reporter)) return;
    checkProperties(value, "page", path, reporter);
    if (
      expectKey(value, "name", path, reporter) &&
      this.checkName(value.name, [...path, "name"])
    ) {
      if (this.pageNames.has(value.name)) {
        reporter.report(
          "duplicate-page-name",
          [...path, "name"],
          `another page is named "${value.name}"`,
        );
      }
      this.pageNames.add(value.name);
    }
    if (has(value, "title"))
      checkLocalizable(value.title, [...path, "title"], reporter);
    if (has(value, "visibleIf"))
      this.queueExpression(value.visibleIf, [...path, "visibleIf"]);
    if (expectKey(value, "elements", path, reporter)) {
      const elements = expectSequence(
        value.elements,
        [...path, "elements"],
        reporter,
      );
      elements?.forEach((element, index) => {
        this.checkField(element, page, [...path, "elements", index]);
      });
    }
  }

  private checkName(value: unknown, path: Path): value is string {
    if (typeof value === "string" && value !== "") return true;
    this.reporter.report(
      "invalid-type",
      path,
      `expected a non-empty string, found ${typeof value === "string" ? "an empty string" : describe(value)}`,
    );
    return false;
  }

  private checkField(value: unknown, page: number, path: Path): void {
    const { outline, reporter } = this;
    if (!expectRecord(value, path, reporter)) return;

    let type: FieldType | undefined;
    if (expectKey(value, "type", path, reporter)) {
      if (FIELD_TYPES.includes(value.type as FieldType)) {
        type = value.type as FieldType;
      } else {
        reporter.report(
          "unsupported-field-type",
          [...path, "type"],
          typeof value.type === "string"
            ? `field type "${value.type}" is not supported; supported: ${FIELD_TYPES.join(", ")}`
            : `expected a field type, found ${describe(value.type)}`,
        );
      }
    }

    const field: OutlinedField = {
      name: "",
      path,
      type: typeof value.type === "string" ? value.type : undefined,
      bounded:
        typeof value.name === "string" && this.schemaBounded.has(value.name),
      page,
      // A field the JSON Schema requires is required (docs/json-schema.md).
      required:
        value.isRequired === true ||
        (typeof value.name === "string" && this.schemaRequired.has(value.name)),
      referenceData:
        typeof value.referenceData === "string"
          ? value.referenceData
          : undefined,
      choiceValues: this.choiceValuesOf(value),
      custom: value.allowCustomChoices === true,
      dependencies: [],
    };
    if (
      expectKey(value, "name", path, reporter) &&
      this.checkName(value.name, [...path, "name"])
    ) {
      field.name = value.name;
      checkDataName(value.name, [...path, "name"], "field", reporter);
      if (outline.emitsIssueForm && value.name === FORM_ID_ELEMENT_ID) {
        reporter.report(
          "issue-form-field-id",
          [...path, "name"],
          `the name "${FORM_ID_ELEMENT_ID}" is the id of the issue form's Form ID element`,
        );
      }
      if (outline.fields.has(value.name)) {
        reporter.report(
          "duplicate-field-name",
          [...path, "name"],
          `another field is named "${value.name}"`,
        );
      } else {
        outline.fields.set(value.name, field);
      }
    }
    // The properties of an unsupported type are not known; its name is
    // still collected so that references to it are not reported as well.
    if (type === undefined) return;

    checkProperties(value, type, path, reporter);
    if (expectKey(value, "title", path, reporter)) {
      checkLocalizable(value.title, [...path, "title"], reporter);
      const label = defaultText(value.title);
      if (label !== undefined) {
        checkLabelLineBreak(label, [...path, "title"], "field", reporter);
        if (label === FORM_ID_LABEL) {
          reporter.report(
            "reserved-field-label",
            [...path, "title"],
            `"${FORM_ID_LABEL}" is the heading of the form ID section of an issue created from an emitted issue form`,
          );
        }
        this.checkIssueFormText(label, [...path, "title"], "the field label");
        if (this.fieldLabels.has(label)) {
          reporter.report(
            "duplicate-field-label",
            [...path, "title"],
            `another field has the label "${label}" in the default locale`,
          );
        }
        this.fieldLabels.add(label);
      }
    }
    if (has(value, "description"))
      checkLocalizable(value.description, [...path, "description"], reporter);
    if (has(value, "patternText"))
      checkLocalizable(value.patternText, [...path, "patternText"], reporter);
    if (
      type === "comment" &&
      has(value, "codeLanguage") &&
      expectString(value.codeLanguage, [...path, "codeLanguage"], reporter) &&
      !CODE_LANGUAGE.test(value.codeLanguage)
    ) {
      reporter.report(
        "invalid-code-language",
        [...path, "codeLanguage"],
        `"${value.codeLanguage}" is not a language identifier, such as text, json, or c++`,
      );
    }
    if (type === "text") {
      const inputType = this.checkInputType(value, path);
      if (inputType !== undefined) {
        field.inputType = inputType;
        // The notation bounds the length.
        field.bounded = true;
      }
    }
    if (has(value, "isRequired") && typeof value.isRequired !== "boolean") {
      reporter.report(
        "invalid-type",
        [...path, "isRequired"],
        `expected true or false, found ${describe(value.isRequired)}`,
      );
    }
    for (const key of [
      "requiredIf",
      "visibleIf",
      "enableIf",
      "defaultValueExpression",
    ]) {
      if (has(value, key)) this.queueExpression(value[key], [...path, key]);
    }
    if (
      has(value, "validators") &&
      this.checkValidators(
        value.validators,
        [...path, "validators"],
        typeof value.name === "string" && value.name !== ""
          ? value.name
          : undefined,
        field.inputType,
      )
    )
      field.bounded = true;
    if (isChoiceType(type)) this.checkChoiceField(value, type, path);
    // The second phase looks at the fields of the outline, which has the first
    // field of a name.
    if (outline.fields.get(field.name) !== field) return;
    field.dependencies = dependenciesOf(value);
    if (typeof value.visibleIf === "string") field.visibleIf = value.visibleIf;
    if (has(value, "currentValue") && !isMultipleChoice(type)) {
      const currentPath = [...path, "currentValue"];
      if (!expectString(value.currentValue, currentPath, reporter)) return;
      field.currentValue = value.currentValue;
      if (field.inputType === "datetime-local") {
        reporter.report(
          "misplaced-current-value",
          currentPath,
          `"${field.name}" has inputType datetime-local; such a field has no current value`,
        );
      }
      if (has(value, "codeLanguage")) {
        reporter.report(
          "misplaced-current-value",
          currentPath,
          `"${field.name}" also has codeLanguage; a code field has no current value`,
        );
      }
      if (has(value, "defaultValueExpression")) {
        reporter.report(
          "misplaced-current-value",
          currentPath,
          `"${field.name}" also has defaultValueExpression; a field starts either at its current value or at a default`,
        );
      }
    }
  }

  // docs/form-definition.md, "Dates and numbers". Returns the input type when
  // it is supported.
  private checkInputType(
    field: UnknownRecord,
    path: Path,
  ): InputType | undefined {
    const reporter = this.reporter;
    let inputType: InputType | undefined;
    if (has(field, "inputType")) {
      if (isInputType(field.inputType)) inputType = field.inputType;
      else {
        reporter.report(
          "invalid-input-type",
          [...path, "inputType"],
          `${typeof field.inputType === "string" ? `"${field.inputType}"` : describe(field.inputType)} is not supported; supported: ${INPUT_TYPES.join(", ")}`,
        );
        return undefined;
      }
    }
    const bounds = (["min", "max"] as const).filter((key) => has(field, key));
    let valid = true;
    for (const key of bounds) {
      const bound = field[key];
      let problem: string | undefined;
      if (inputType !== "date" && inputType !== "number") {
        problem = "needs a field with inputType date or number";
      } else if (inputType === "date" && !isDate(bound)) {
        problem = "must be a date such as 2026-12-24";
      } else if (inputType === "number" && !Number.isFinite(bound)) {
        problem = "must be a number";
      }
      if (problem === undefined) continue;
      valid = false;
      reporter.report("invalid-bound", [...path, key], `${key} ${problem}`);
    }
    // Dates in this notation are in the order of their text.
    if (
      valid &&
      bounds.length === 2 &&
      (field.min as string | number) > (field.max as string | number)
    ) {
      reporter.report(
        "invalid-bound",
        [...path, "max"],
        `max ${field.max} is less than min ${field.min}`,
      );
    }
    return inputType;
  }

  private choiceValuesOf(
    field: UnknownRecord,
  ): ReadonlySet<string> | undefined {
    const choices =
      typeof field.referenceData === "string"
        ? this.referenceData.get(field.referenceData)?.rows
        : field.choices;
    if (!Array.isArray(choices)) return undefined;
    return new Set(
      choices.map((choice: unknown) =>
        isRecord(choice) ? choice.value : choice,
      ) as string[],
    );
  }

  // Returns whether the field has a `regex` validator.
  private checkValidators(
    value: unknown,
    path: Path,
    owner: string | undefined,
    inputType: InputType | undefined,
  ): boolean {
    const reporter = this.reporter;
    if (!Array.isArray(value)) {
      reporter.report(
        "invalid-type",
        path,
        `expected a sequence, found ${describe(value)}`,
      );
      return false;
    }
    let hasRegex = false;
    value.forEach((validator, index) => {
      const itemPath = [...path, index];
      if (!expectRecord(validator, itemPath, reporter)) return;
      if (!expectKey(validator, "type", itemPath, reporter)) return;
      const type = validator.type;
      if (!Object.hasOwn(VALIDATOR_CLASSES, type as string)) {
        reporter.report(
          "unsupported-validator-type",
          [...itemPath, "type"],
          typeof type === "string"
            ? `validator type "${type}" is not supported; supported: regex, expression, check`
            : `expected a validator type, found ${describe(type)}`,
        );
        return;
      }
      if (type === "regex" && inputType !== undefined) {
        reporter.report(
          "unsupported-validator-type",
          [...itemPath, "type"],
          `a regex validator reads text, and this field has inputType ${inputType}; use min and max, or an expression validator`,
        );
        return;
      }
      if (type === "check") {
        this.checkCheckValidator(validator, itemPath, owner);
        return;
      }
      checkProperties(
        validator,
        VALIDATOR_CLASSES[type as ValidatorType],
        itemPath,
        reporter,
      );
      if (has(validator, "text"))
        checkLocalizable(validator.text, [...itemPath, "text"], reporter);
      if (type === "regex") {
        hasRegex = true;
        if (
          expectKey(validator, "regex", itemPath, reporter) &&
          expectString(validator.regex, [...itemPath, "regex"], reporter)
        ) {
          // Compiled as the library compiles it, without flags.
          try {
            new RegExp(validator.regex, "");
          } catch (error) {
            reporter.report(
              "invalid-regex",
              [...itemPath, "regex"],
              `not a valid regular expression: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
      } else if (expectKey(validator, "expression", itemPath, reporter)) {
        this.queueExpression(validator.expression, [...itemPath, "expression"]);
      }
    });
    return hasRegex;
  }

  // docs/custom-checks.md, "The check validator". Whether a file has the check
  // name is checked in lint.ts, which reads the `checks` directory.
  private checkCheckValidator(
    validator: UnknownRecord,
    path: Path,
    owner: string | undefined,
  ): void {
    const reporter = this.reporter;
    checkProperties(validator, "checkvalidator", path, reporter);
    if (
      expectKey(validator, "check", path, reporter) &&
      checkIdentifier(
        validator.check,
        [...path, "check"],
        "a check name",
        reporter,
      )
    ) {
      this.outline.checks.push({
        name: validator.check,
        path: [...path, "check"],
      });
    }
    if (expectKey(validator, "text", path, reporter))
      checkLocalizable(validator.text, [...path, "text"], reporter);
    if (!has(validator, "fields")) return;
    const fieldsPath = [...path, "fields"];
    if (!Array.isArray(validator.fields)) {
      reporter.report(
        "invalid-type",
        fieldsPath,
        `expected a sequence of field names, found ${describe(validator.fields)}`,
      );
      return;
    }
    const names: { name: string; path: Path }[] = [];
    validator.fields.forEach((name: unknown, index: number) => {
      if (typeof name === "string") {
        names.push({ name, path: [...fieldsPath, index] });
      } else {
        reporter.report(
          "invalid-type",
          [...fieldsPath, index],
          `expected a field name, found ${describe(name)}; quote the value`,
        );
      }
    });
    this.outline.checkFields.push({ names, owner });
  }

  private checkChoiceField(
    value: UnknownRecord,
    type: ChoiceFieldType,
    path: Path,
  ): void {
    const reporter = this.reporter;
    const hasChoices = has(value, "choices");
    const hasReferenceData = has(value, "referenceData");
    const custom = value.allowCustomChoices === true;
    if (has(value, "allowCustomChoices")) {
      const customPath = [...path, "allowCustomChoices"];
      if (typeof value.allowCustomChoices !== "boolean") {
        reporter.report(
          "invalid-type",
          customPath,
          `expected true or false, found ${describe(value.allowCustomChoices)}`,
        );
      }
      if (
        custom &&
        hasOtherChoice(type) &&
        this.choiceValuesOf(value)?.has(OTHER_VALUE)
      ) {
        reporter.report(
          "reserved-choice-value",
          customPath,
          `a choice has the value "${OTHER_VALUE}", which a ${type} with allowCustomChoices uses for its text field; the field already offers "Other", so remove the choice or give it another value`,
          "key",
        );
      }
    }
    // A tagbox without a list is a list of the requester's own entries.
    const needsList = !(custom && type === "tagbox");
    if (hasChoices ? hasReferenceData : !hasReferenceData && needsList) {
      reporter.report(
        "choices-or-reference-data",
        path,
        `a ${type} must have exactly one of "choices" and "referenceData", found ${hasChoices ? "both" : "neither"}`,
      );
    }
    const attributes = hasReferenceData
      ? this.checkReferenceData(value.referenceData, [...path, "referenceData"])
      : undefined;
    if (has(value, "choicesVisibleIf")) {
      const itemValues = this.choiceValuesOf(value);
      this.queueExpression(
        value.choicesVisibleIf,
        [...path, "choicesVisibleIf"],
        {
          item: true,
          ...(itemValues !== undefined && { itemValues }),
          ...(attributes !== undefined && { attributes }),
        },
      );
    }
    if (hasChoices)
      this.checkChoices(value.choices, type, [...path, "choices"]);
  }

  private checkChoices(
    value: unknown,
    type: ChoiceFieldType,
    path: Path,
  ): void {
    const reporter = this.reporter;
    const choices = expectSequence(value, path, reporter);
    if (choices === undefined) return;
    const values = new Set<string>();
    const labels = new Set<string>();
    choices.forEach((choice, index) => {
      const itemPath = [...path, index];
      let choiceValue: string | undefined;
      let label: string | undefined;
      let labelPath: Path = itemPath;
      if (typeof choice === "string") {
        choiceValue = choice;
        label = choice;
      } else if (isRecord(choice)) {
        checkProperties(
          choice,
          isMultipleChoice(type) ? "checkboxitem" : "choiceitem",
          itemPath,
          reporter,
        );
        if (
          expectKey(choice, "value", itemPath, reporter) &&
          expectString(choice.value, [...itemPath, "value"], reporter)
        ) {
          choiceValue = choice.value;
        }
        if (has(choice, "text")) {
          checkLocalizable(choice.text, [...itemPath, "text"], reporter);
          label = defaultText(choice.text);
          labelPath = [...itemPath, "text"];
        } else {
          label = choiceValue;
        }
        for (const key of ["visibleIf", "enableIf"]) {
          if (has(choice, key))
            this.queueExpression(choice[key], [...itemPath, key]);
        }
        if (
          isMultipleChoice(type) &&
          has(choice, "isExclusive") &&
          typeof choice.isExclusive !== "boolean"
        ) {
          reporter.report(
            "invalid-type",
            [...itemPath, "isExclusive"],
            `expected true or false, found ${describe(choice.isExclusive)}`,
          );
        }
      } else {
        reporter.report(
          "invalid-type",
          itemPath,
          `expected a string or a mapping, found ${describe(choice)}; quote a value such as 1 or true`,
        );
        return;
      }
      if (choiceValue !== undefined) {
        checkDataValue(
          choiceValue,
          typeof choice === "string" ? itemPath : [...itemPath, "value"],
          "choice",
          reporter,
        );
        if (values.has(choiceValue)) {
          reporter.report(
            "duplicate-choice-value",
            typeof choice === "string" ? itemPath : [...itemPath, "value"],
            `another choice of this field has the value "${choiceValue}"`,
          );
        }
        values.add(choiceValue);
      }
      if (label !== undefined) {
        checkChoiceLabel(label, labelPath, labels, "field", reporter);
        this.checkIssueFormText(label, labelPath, "the choice label");
      }
    });
  }

  // GitHub rejects an empty or white-space-only string where an issue form
  // expects a string ("Common validation errors when creating issue forms").
  private checkIssueFormText(
    text: string | undefined,
    path: Path,
    what: string,
  ): void {
    if (
      !this.outline.emitsIssueForm ||
      text === undefined ||
      text.trim() !== ""
    )
      return;
    this.reporter.report(
      "issue-form-blank-text",
      path,
      `${what} in the default locale is empty or only white space, which an issue form does not accept`,
    );
  }

  private queueExpression(
    value: unknown,
    path: Path,
    scope: ExpressionScope = { item: false },
  ): void {
    if (expectString(value, path, this.reporter))
      this.outline.expressions.push({ text: value, path, scope });
  }

  // Checks a field's `referenceData` against the reference data files.
  // Returns the attributes `{$item.<attribute>}` may refer to.
  private checkReferenceData(
    value: unknown,
    path: Path,
  ): ReadonlySet<string> | "unknown" {
    const { outline, reporter } = this;
    if (!checkIdentifier(value, path, "a reference data name", reporter))
      return "unknown";
    outline.references.add(value);
    const file = this.referenceData.get(value);
    if (file === undefined) {
      reporter.report(
        "missing-reference-data",
        path,
        `no reference data file is named "${value}.yaml"`,
      );
      return "unknown";
    }
    if (
      file.defaultLocale !== undefined &&
      outline.defaultLocale !== undefined &&
      file.defaultLocale !== outline.defaultLocale
    ) {
      reporter.report(
        "reference-data-locale",
        path,
        `the reference data "${value}" has the default locale "${file.defaultLocale}", and this form "${outline.defaultLocale}"`,
      );
    }
    return file.attributes ?? "unknown";
  }
}

// The result of checking one form definition: the findings, and what the
// checks across files need to know of it.
export interface FormCheck
  extends Pick<FormOutline, "formId" | "references" | "checks"> {
  reporter: Reporter;
}

// Checks one parsed form definition against the reference data files.
// `schema` is the form's JSON Schema, when the definition names one without
// errors: a field it requires counts as required, and one whose length it
// bounds as bounded (docs/json-schema.md). The definition is checked against
// it in lint.ts, once its reference data is resolved.
export function checkFormDefinition(
  value: unknown,
  referenceData: ReferenceDataLookup,
  schema?: SchemaInfo,
): FormCheck {
  const reporter = new Reporter();
  if (!expectRecord(value, [], reporter)) {
    return { reporter, references: new Set(), checks: [] };
  }
  const outline = new FormReader(
    reporter,
    referenceData,
    requiredNames(schema),
    boundedNames(schema),
  ).read(value);
  checkReferences(outline, reporter);
  checkDependencies(outline, reporter);
  checkRecordForm(outline, referenceData, reporter);
  if (
    expectKey(value, "issueTitle", [], reporter) &&
    expectString(value.issueTitle, ["issueTitle"], reporter)
  ) {
    checkIssueTitle(value.issueTitle, outline.fields, reporter);
  }
  return { reporter, ...outline };
}
