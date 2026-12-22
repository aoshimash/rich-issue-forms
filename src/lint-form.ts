// The checks of one form definition (docs/form-definition.md). The checks
// across form definitions and against the site definition are in lint.ts.
import {
  ArrayOperand,
  BinaryOperand,
  ConditionsParser,
  Const,
  FunctionOperand,
  type Operand,
  Serializer,
  UnaryOperand,
  Variable,
} from "survey-core";
// Registers the `check` validator class, whose properties are checked below.
import "./custom-check";
import { normalizeText } from "./form";
import { ELEMENT_ID, FORM_ID_ELEMENT_ID, FORM_ID_LABEL } from "./issue-form";
import { boundedNames, requiredNames, type SchemaInfo } from "./json-schema";
import type { ReferenceDataInfo } from "./lint-reference-data";
import { type Path, Reporter } from "./lint-rules";
import {
  checkIdentifier,
  checkLocale,
  checkLocalizable,
  defaultText,
  describe,
  expectKey,
  expectRecord,
  expectSequence,
  expectString,
  has,
  isRecord,
  type UnknownRecord,
} from "./lint-values";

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
] as const;

// The properties docs/form-definition.md lists, at each place, keyed by the
// form library's class for that place. `fixedValue` is not a library class.
// src/lint.test.ts checks every name against the library's registry.
export const SUPPORTED_PROPERTIES = {
  survey: [
    "formId",
    "defaultLocale",
    "title",
    "description",
    "issueTitle",
    "fixedValues",
    "emitIssueForm",
    "recordField",
    "schema",
    "pages",
  ],
  page: ["name", "title", "visibleIf", "elements"],
  text: TEXT_FIELD_PROPERTIES,
  comment: TEXT_FIELD_PROPERTIES,
  dropdown: [...CHOICE_FIELD_PROPERTIES, "currentValue"],
  checkbox: CHOICE_FIELD_PROPERTIES,
  choiceitem: ["value", "text", "visibleIf", "enableIf"],
  checkboxitem: ["value", "text", "visibleIf", "enableIf", "isExclusive"],
  regexvalidator: ["type", "text", "regex"],
  expressionvalidator: ["type", "text", "expression"],
  checkvalidator: ["type", "text", "check", "fields"],
  fixedValue: ["name", "value"],
} as const satisfies Record<string, readonly string[]>;

type Place = keyof typeof SUPPORTED_PROPERTIES;

const FIELD_TYPES = ["text", "comment", "dropdown", "checkbox"] as const;
type FieldType = (typeof FIELD_TYPES)[number];

const VALIDATOR_CLASSES = {
  regex: "regexvalidator",
  expression: "expressionvalidator",
  check: "checkvalidator",
} as const;

type ValidatorType = keyof typeof VALIDATOR_CLASSES;

const FUNCTIONS = ["iif"];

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
    if (place === "fixedValue") {
      message = `"${key}" is not a property of a fixed value; allowed: name, value`;
    } else if (Serializer.findProperty(place, key)) {
      message = `"${key}" is a form library property that form definitions do not support here`;
    } else {
      message = `"${key}" is not a property of the form library's ${place}`;
    }
    reporter.report("unsupported-property", [...path, key], message, "key");
  }
}

// A field, as far as other parts of the form refer to it.
interface FieldInfo {
  name: string;
  type: string | undefined;
  hasRegexValidator: boolean;
  // The index of its page.
  page: number;
  // `isRequired: true`.
  required: boolean;
  referenceData: string | undefined;
  // The values of its choices; undefined when they cannot be read.
  choiceValues: ReadonlySet<string> | undefined;
}

// A field's `currentValue`, checked once the record field is known.
interface PendingCurrentValue {
  info: FieldInfo;
  attribute: string;
  path: Path;
}

// What makes a field depend on another (docs/form-definition.md, Dependent
// fields): a condition or expression, or a `check` validator's `fields`.
interface DependencySource {
  // How the field refers to the other, as the finding names it.
  via: string;
  expression?: string;
  names?: string[];
}

// A field with dependency sources, checked once every field is known.
interface PendingDependent {
  info: FieldInfo;
  path: Path;
  visibleIf: string | undefined;
  sources: DependencySource[];
}

// What an expression may refer to besides fields.
interface ExpressionScope {
  // `{item}`: in `choicesVisibleIf`.
  item: boolean;
  // `{$item.<attribute>}`: in the `choicesVisibleIf` of a field with
  // `referenceData` (docs/reference-data.md, Dependent choices), with the
  // attributes of that file, or "unknown" when they cannot be read. Absent
  // elsewhere.
  attributes?: ReadonlySet<string> | "unknown";
}

// A `check` validator's `fields`, checked once every field is known.
interface PendingCheckFields {
  names: { name: string; path: Path }[];
  // The `name` of the field the validator is on, if it has a valid one.
  owner: string | undefined;
}

// A `check` validator's valid check name, and where it is.
export interface CheckUse {
  name: string;
  path: Path;
}

interface PendingExpression {
  text: string;
  path: Path;
  scope: ExpressionScope;
}

// The result of checking one form definition.
export interface FormCheck {
  reporter: Reporter;
  // Set when the definition declares a valid form ID.
  formId?: string;
  // The reference data names its fields refer to.
  references: Set<string>;
  // The check names its `check` validators name, with a valid name.
  checks: CheckUse[];
  // The JSON Schema name in `schema`, if valid (docs/json-schema.md).
  schema?: string;
}

// The reference data files of the input directory, by reference data name.
export type ReferenceDataLookup = ReadonlyMap<string, ReferenceDataInfo>;

class FormChecker {
  readonly reporter = new Reporter();
  private readonly references = new Set<string>();
  private readonly checks: CheckUse[] = [];
  private readonly checkFields: PendingCheckFields[] = [];
  private defaultLocale: string | undefined;

  constructor(
    private readonly referenceData: ReferenceDataLookup,
    private readonly schemaRequired: ReadonlySet<string>,
    private readonly schemaBounded: ReadonlySet<string>,
  ) {}

  private readonly fields = new Map<string, FieldInfo>();
  private readonly expressions: PendingExpression[] = [];
  private readonly fieldLabels = new Map<string, Path>();
  private readonly pageNames = new Set<string>();
  private readonly dependents: PendingDependent[] = [];
  private readonly currentValues: PendingCurrentValue[] = [];
  private recordField: string | undefined;
  // The index of the page being checked.
  private page = 0;
  // Whether the form emits an issue form (decision 35).
  private emitsIssueForm = false;

  check(value: unknown): FormCheck {
    const result: FormCheck = {
      reporter: this.reporter,
      references: this.references,
      checks: this.checks,
    };
    const reporter = this.reporter;
    if (!expectRecord(value, [], reporter)) return result;
    checkProperties(value, "survey", [], reporter);
    if (
      expectKey(value, "formId", [], reporter) &&
      checkIdentifier(value.formId, ["formId"], "a form ID", reporter)
    ) {
      result.formId = value.formId;
    }
    if (
      expectKey(value, "defaultLocale", [], reporter) &&
      checkLocale(value.defaultLocale, ["defaultLocale"], reporter)
    ) {
      this.defaultLocale = value.defaultLocale;
    }
    if (has(value, "emitIssueForm")) {
      if (typeof value.emitIssueForm === "boolean") {
        this.emitsIssueForm = value.emitIssueForm;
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
      if (this.emitsIssueForm && !expectKey(value, key, [], reporter)) continue;
      if (!has(value, key)) continue;
      checkLocalizable(value[key], [key], reporter);
      this.checkIssueFormText(
        defaultText(value[key]),
        [key],
        `the form's ${key}`,
      );
    }
    if (has(value, "fixedValues")) this.checkFixedValues(value.fixedValues);
    if (
      has(value, "schema") &&
      checkIdentifier(value.schema, ["schema"], "a JSON Schema name", reporter)
    ) {
      result.schema = value.schema;
    }
    if (
      has(value, "recordField") &&
      expectString(value.recordField, ["recordField"], reporter)
    ) {
      this.recordField = value.recordField;
    }
    if (expectKey(value, "pages", [], reporter)) {
      const pages = expectSequence(value.pages, ["pages"], reporter);
      pages?.forEach((page, index) => {
        this.page = index;
        this.checkPage(page, ["pages", index]);
      });
    }
    // Expressions and the issue title refer to fields anywhere in the form, so
    // they are checked once every field is known.
    for (const expression of this.expressions) this.checkExpression(expression);
    for (const pending of this.checkFields) this.checkCheckFields(pending);
    for (const dependent of this.dependents) this.checkDependent(dependent);
    if (this.recordField !== undefined) this.checkRecordField(this.recordField);
    for (const pending of this.currentValues) this.checkCurrentValue(pending);
    if (
      expectKey(value, "issueTitle", [], reporter) &&
      expectString(value.issueTitle, ["issueTitle"], reporter)
    ) {
      this.checkIssueTitle(value.issueTitle);
    }
    return result;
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

  private checkPage(value: unknown, path: Path): void {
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
        this.checkField(element, [...path, "elements", index]);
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

  private checkField(value: unknown, path: Path): void {
    const reporter = this.reporter;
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

    const info: FieldInfo = {
      name: "",
      type: typeof value.type === "string" ? value.type : undefined,
      hasRegexValidator:
        typeof value.name === "string" && this.schemaBounded.has(value.name),
      page: this.page,
      // A field the JSON Schema requires is required (docs/json-schema.md).
      required:
        value.isRequired === true ||
        (typeof value.name === "string" && this.schemaRequired.has(value.name)),
      referenceData:
        typeof value.referenceData === "string"
          ? value.referenceData
          : undefined,
      choiceValues: this.choiceValuesOf(value),
    };
    if (
      expectKey(value, "name", path, reporter) &&
      this.checkName(value.name, [...path, "name"])
    ) {
      info.name = value.name;
      checkDataName(value.name, [...path, "name"], "field", reporter);
      if (this.emitsIssueForm && value.name === FORM_ID_ELEMENT_ID) {
        reporter.report(
          "issue-form-field-id",
          [...path, "name"],
          `the name "${FORM_ID_ELEMENT_ID}" is the id of the issue form's Form ID element`,
        );
      }
      if (this.fields.has(value.name)) {
        reporter.report(
          "duplicate-field-name",
          [...path, "name"],
          `another field is named "${value.name}"`,
        );
      } else {
        this.fields.set(value.name, info);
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
        const other = this.fieldLabels.get(label);
        if (other !== undefined) {
          reporter.report(
            "duplicate-field-label",
            [...path, "title"],
            `another field has the label "${label}" in the default locale`,
          );
        } else {
          this.fieldLabels.set(label, path);
        }
      }
    }
    if (has(value, "description"))
      checkLocalizable(value.description, [...path, "description"], reporter);
    if (has(value, "patternText"))
      checkLocalizable(value.patternText, [...path, "patternText"], reporter);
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
      )
    )
      info.hasRegexValidator = true;
    if (type === "dropdown" || type === "checkbox")
      this.checkChoiceField(value, type, path);
    if (info.name !== "" && this.fields.get(info.name) === info) {
      const sources = dependencySources(value);
      if (has(value, "currentValue") && type !== "checkbox") {
        const currentPath = [...path, "currentValue"];
        if (expectString(value.currentValue, currentPath, reporter)) {
          this.currentValues.push({
            info,
            attribute: value.currentValue,
            path: currentPath,
          });
          if (has(value, "defaultValueExpression")) {
            reporter.report(
              "misplaced-current-value",
              currentPath,
              `"${info.name}" also has defaultValueExpression; a field starts either at its current value or at a default`,
            );
          }
          if (this.recordField !== undefined) {
            sources.push({ via: "currentValue", names: [this.recordField] });
          }
        }
      }
      if (sources.length > 0) {
        this.dependents.push({
          info,
          path,
          visibleIf:
            typeof value.visibleIf === "string" ? value.visibleIf : undefined,
          sources,
        });
      }
    }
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

  // docs/form-definition.md, Record forms.
  private checkRecordField(name: string): void {
    const reporter = this.reporter;
    const path = ["recordField"];
    const field = this.fields.get(name);
    let problem: string | undefined;
    if (field === undefined) {
      problem = "is not the name of a field of the form";
    } else if (field.type !== "dropdown" || field.referenceData === undefined) {
      problem = "is not a dropdown with referenceData";
    } else if (!field.required) {
      problem = "does not have isRequired: true";
    }
    if (problem !== undefined) {
      reporter.report("invalid-record-field", path, `"${name}" ${problem}`);
    }
    if (this.currentValues.length === 0) {
      reporter.report(
        "unused-record-field",
        path,
        "no field has a currentValue, so the form changes no record",
      );
    }
    if (this.emitsIssueForm) {
      reporter.report(
        "issue-form-record-field",
        path,
        "a form with emitIssueForm: true cannot have a recordField; a GitHub issue form cannot show the current values of a record",
      );
    }
  }

  private checkCurrentValue({ info, attribute, path }: PendingCurrentValue) {
    const reporter = this.reporter;
    if (this.recordField === undefined) {
      reporter.report(
        "misplaced-current-value",
        path,
        "the form has no recordField, which selects the record that current values come from",
      );
      return;
    }
    if (info.name === this.recordField) {
      reporter.report(
        "misplaced-current-value",
        path,
        `"${info.name}" is the record field, which selects the record and has no current value itself`,
      );
      return;
    }
    const data = this.fields.get(this.recordField)?.referenceData;
    const file = data === undefined ? undefined : this.referenceData.get(data);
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
      const valid =
        info.type === "dropdown"
          ? (info.choiceValues?.has(value) ?? true)
          : info.type !== "text" || !value.includes("\n");
      return valid ? [] : [{ record: row.value, value }];
    });
    const [first] = invalid;
    if (first === undefined) return;
    const others =
      invalid.length === 1 ? "" : ` (and ${invalid.length - 1} more rows)`;
    reporter.report(
      "invalid-current-value",
      path,
      info.type === "dropdown"
        ? `the row "${String(first.record)}" of "${data}"${others} has the ${attribute} "${first.value}", which is not a choice of "${info.name}"`
        : `the row "${String(first.record)}" of "${data}"${others} has a line break in ${attribute}, which the text field "${info.name}" cannot hold; use a comment field`,
    );
  }

  // docs/form-definition.md, Dependent fields. Only references to fields of
  // the form with `isRequired: true` count; an expression that cannot be
  // parsed has already been reported and counts for nothing.
  private checkDependent({
    info,
    path,
    visibleIf,
    sources,
  }: PendingDependent): void {
    const samePage = new Map<string, string[]>();
    const laterPage = new Map<string, string[]>();
    for (const source of sources) {
      const names =
        source.names ??
        (source.expression === undefined
          ? []
          : fieldReferences(source.expression));
      for (const name of names) {
        const other = this.fields.get(name);
        if (other === undefined || other === info || !other.required) continue;
        const into =
          other.page === info.page
            ? samePage
            : other.page > info.page
              ? laterPage
              : undefined;
        if (into === undefined) continue;
        const vias = into.get(name) ?? [];
        if (!vias.includes(source.via)) vias.push(source.via);
        into.set(name, vias);
      }
    }
    if (laterPage.size > 0) {
      this.reporter.report(
        "dependency-on-later-page",
        path,
        `"${info.name}" depends on ${describeDependencies(laterPage)}, on a later page, which the requester answers after this one; move "${info.name}" to that page or a later one`,
      );
    }
    const guarded =
      visibleIf === undefined ? new Set<string>() : guards(visibleIf);
    const unguarded = new Map(
      [...samePage].filter(([name]) => !guarded.has(name)),
    );
    if (unguarded.size === 0) return;
    const terms = [...unguarded.keys()].map((name) => `{${name}} notempty`);
    const suggestion =
      visibleIf === undefined
        ? terms.join(" and ")
        : `${terms.join(" and ")} and (${visibleIf})`;
    this.reporter.report(
      "dependent-field-not-hidden",
      visibleIf === undefined ? path : [...path, "visibleIf"],
      `"${info.name}" depends on ${describeDependencies(unguarded)}, on the same page, and ${visibleIf === undefined ? "has no visibleIf to hide it" : "its visibleIf does not hide it"} until ${unguarded.size === 1 ? "that field is" : "those fields are"} answered; for example, visibleIf: "${suggestion}"`,
    );
  }

  // Returns whether the field has a `regex` validator.
  private checkValidators(
    value: unknown,
    path: Path,
    owner: string | undefined,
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
      this.checks.push({ name: validator.check, path: [...path, "check"] });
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
    this.checkFields.push({ names, owner });
  }

  private checkCheckFields({ names, owner }: PendingCheckFields): void {
    const seen = new Set<string>();
    for (const { name, path } of names) {
      if (!this.fields.has(name)) {
        this.reporter.report(
          "unknown-reference",
          path,
          `"${name}" is not the name of a field of the form`,
        );
      } else if (name === owner) {
        this.reporter.report(
          "check-own-field",
          path,
          `"${name}" is the field the validator is on, whose value the check always receives`,
        );
      } else if (seen.has(name)) {
        this.reporter.report(
          "duplicate-check-field",
          path,
          `"${name}" is already named in these fields`,
        );
      }
      seen.add(name);
    }
  }

  private checkChoiceField(
    value: UnknownRecord,
    type: "dropdown" | "checkbox",
    path: Path,
  ): void {
    const reporter = this.reporter;
    const hasChoices = has(value, "choices");
    const hasReferenceData = has(value, "referenceData");
    if (hasChoices === hasReferenceData) {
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
      this.queueExpression(
        value.choicesVisibleIf,
        [...path, "choicesVisibleIf"],
        attributes === undefined ? { item: true } : { item: true, attributes },
      );
    }
    if (hasChoices)
      this.checkChoices(value.choices, type, [...path, "choices"]);
  }

  private checkChoices(
    value: unknown,
    type: "dropdown" | "checkbox",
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
          type === "checkbox" ? "checkboxitem" : "choiceitem",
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
          type === "checkbox" &&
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
    if (!this.emitsIssueForm || text === undefined || text.trim() !== "")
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
      this.expressions.push({ text: value, path, scope });
  }

  // Parses the expression with the library's parser and checks what it
  // calls and refers to. Nothing is evaluated.
  private checkExpression({ text, path, scope }: PendingExpression): void {
    const reporter = this.reporter;
    const parser = new ConditionsParser();
    const ast = parser.parseExpression(text);
    if (!ast) {
      const at = parser.error?.at;
      reporter.report(
        "expression-syntax",
        path,
        `the expression cannot be parsed${at === undefined ? "" : ` (at character ${at + 1})`}: ${text}`,
      );
      return;
    }
    const operands: Operand[] = [];
    ast.addOperandsToList(operands);
    for (const operand of operands) {
      if (operand instanceof FunctionOperand) {
        if (!FUNCTIONS.includes(operand.functionName)) {
          reporter.report(
            "unsupported-function",
            path,
            `function "${operand.functionName}" is not supported; the only supported function is iif`,
          );
        }
      } else if (operand instanceof Variable) {
        this.checkReference(operand.variable, path, scope);
      }
    }
  }

  private checkReference(
    name: string,
    path: Path,
    scope: ExpressionScope,
  ): void {
    const reporter = this.reporter;
    if (name === "item") {
      if (!scope.item) {
        reporter.report(
          "misplaced-item-reference",
          path,
          "{item} may be used only in choicesVisibleIf",
        );
      }
      return;
    }
    if (name.startsWith("$item.")) {
      const attribute = name.slice("$item.".length);
      if (scope.attributes === undefined) {
        reporter.report(
          "misplaced-item-reference",
          path,
          `{${name}} may be used only in the choicesVisibleIf of a field with referenceData`,
        );
      } else if (
        scope.attributes !== "unknown" &&
        !scope.attributes.has(attribute)
      ) {
        reporter.report(
          "unknown-attribute",
          path,
          `{${name}} does not refer to an attribute of the field's reference data`,
        );
      }
      return;
    }
    if (!this.fields.has(name)) {
      reporter.report(
        "unknown-reference",
        path,
        `{${name}} does not refer to a field of this form`,
      );
    }
  }

  private checkIssueTitle(title: string): void {
    const reporter = this.reporter;
    const path = ["issueTitle"];
    if (/[\r\n]/.test(title)) {
      reporter.report(
        "issue-title-line-break",
        path,
        "the issue title must not contain a line break",
      );
    }
    let outside = "";
    let index = 0;
    while (index < title.length) {
      const open = title.indexOf("{", index);
      const close = title.indexOf("}", index);
      if (close !== -1 && (open === -1 || close < open)) {
        reporter.report(
          "issue-title-brace",
          path,
          `"}" at character ${close + 1} does not end a reference; braces cannot be written as text`,
        );
        outside += title.slice(index, close);
        index = close + 1;
        continue;
      }
      if (open === -1) {
        outside += title.slice(index);
        break;
      }
      outside += title.slice(index, open);
      if (close === -1) {
        reporter.report(
          "issue-title-brace",
          path,
          `"{" at character ${open + 1} starts a reference that has no "}"`,
        );
        break;
      }
      const name = title.slice(open + 1, close);
      if (name.includes("{")) {
        reporter.report(
          "issue-title-brace",
          path,
          `"{" in the reference "{${name}}"; braces cannot be written as text`,
        );
      } else {
        this.checkTitleReference(name);
      }
      index = close + 1;
    }
    if (outside.trim() === "") {
      reporter.report(
        "issue-title-empty",
        path,
        "the issue title must contain text outside its references, so that it is never empty",
      );
    }
  }

  private checkTitleReference(name: string): void {
    const reporter = this.reporter;
    const path = ["issueTitle"];
    const field = this.fields.get(name);
    if (field === undefined) {
      reporter.report(
        "issue-title-reference",
        path,
        `{${name}} does not refer to a field of this form`,
      );
      return;
    }
    if (field.type === "comment") {
      reporter.report(
        "issue-title-reference",
        path,
        `{${name}} refers to a comment field; the issue title may refer only to text, dropdown, and checkbox fields`,
      );
      return;
    }
    if (field.type === "text" && !field.hasRegexValidator) {
      reporter.report(
        "issue-title-unbounded",
        path,
        `{${name}} refers to a text field without a regex validator, or a pattern or maxLength in the form's JSON Schema; one should bound the length of its value`,
      );
    }
  }

  // Checks a field's `referenceData` against the reference data files.
  // Returns the attributes `{$item.<attribute>}` may refer to.
  private checkReferenceData(
    value: unknown,
    path: Path,
  ): ReadonlySet<string> | "unknown" {
    const reporter = this.reporter;
    if (!checkIdentifier(value, path, "a reference data name", reporter))
      return "unknown";
    this.references.add(value);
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
      this.defaultLocale !== undefined &&
      file.defaultLocale !== this.defaultLocale
    ) {
      reporter.report(
        "reference-data-locale",
        path,
        `the reference data "${value}" has the default locale "${file.defaultLocale}", and this form "${this.defaultLocale}"`,
      );
    }
    return file.attributes ?? "unknown";
  }
}

// The references of a field that make it depend on other fields
// (docs/form-definition.md, Dependent fields). Its own `visibleIf`, which is
// how it waits for them, and its `enableIf` are not among them.
function dependencySources(field: UnknownRecord): DependencySource[] {
  const sources: DependencySource[] = [];
  const add = (via: string, value: unknown) => {
    if (typeof value === "string") sources.push({ via, expression: value });
  };
  add("choicesVisibleIf", field.choicesVisibleIf);
  if (Array.isArray(field.choices)) {
    for (const choice of field.choices) {
      if (!isRecord(choice)) continue;
      add("a choice's visibleIf", choice.visibleIf);
      add("a choice's enableIf", choice.enableIf);
    }
  }
  add("defaultValueExpression", field.defaultValueExpression);
  add("requiredIf", field.requiredIf);
  if (Array.isArray(field.validators)) {
    for (const validator of field.validators) {
      if (!isRecord(validator)) continue;
      if (validator.type === "expression")
        add("an expression validator", validator.expression);
      if (validator.type === "check" && Array.isArray(validator.fields)) {
        sources.push({
          via: "a check validator's fields",
          names: validator.fields.filter(
            (name: unknown): name is string => typeof name === "string",
          ),
        });
      }
    }
  }
  return sources;
}

function parse(expression: string): Operand | undefined {
  return new ConditionsParser().parseExpression(expression) ?? undefined;
}

// The names in `{name}` references of an expression, other than `{item}` and
// `{$item.<attribute>}`. None when it cannot be parsed.
function fieldReferences(expression: string): string[] {
  const ast = parse(expression);
  if (ast === undefined) return [];
  const operands: Operand[] = [];
  ast.addOperandsToList(operands);
  return operands
    .filter((operand) => operand instanceof Variable)
    .map((operand) => (operand as Variable).variable)
    .filter((name) => name !== "item" && !name.startsWith("$item."));
}

// A literal that no empty value equals or contains: a string other than ""
// or a number.
function isNonEmptyLiteral(operand: unknown): boolean {
  if (!(operand instanceof Const) || operand instanceof Variable) return false;
  const value = operand.correctValue;
  return (
    (typeof value === "string" && value !== "") || typeof value === "number"
  );
}

// The fields a condition is false for while they are empty, decided from how
// it is written (docs/form-definition.md, Dependent fields): `{a} notempty`;
// `{a} = x` and `x = {a}`, `{a} contains x`, where x is a non-empty literal;
// `{a} anyof [...]` and `{a} allof [...]` over non-empty literals; any operand
// of `and`; every operand of `or`. Anything else hides no field. Nothing is
// evaluated.
export function guards(condition: string): Set<string> {
  const ast = parse(condition);
  return ast === undefined ? new Set() : guardsOf(ast);
}

function guardsOf(operand: Operand): Set<string> {
  if (operand instanceof UnaryOperand) {
    const inner = operand.expression;
    return operand.operator === "notempty" && inner instanceof Variable
      ? new Set([inner.variable])
      : new Set();
  }
  if (!(operand instanceof BinaryOperand)) return new Set();
  const left: unknown = operand.leftOperand;
  const right: unknown = operand.rightOperand;
  if (operand.isConjunction) {
    const a = guardsOf(left as Operand);
    const b = guardsOf(right as Operand);
    return operand.conjunction === "and"
      ? new Set([...a, ...b])
      : new Set([...a].filter((name) => b.has(name)));
  }
  switch (operand.operator) {
    case "equal":
      if (left instanceof Variable && isNonEmptyLiteral(right))
        return new Set([left.variable]);
      if (right instanceof Variable && isNonEmptyLiteral(left))
        return new Set([right.variable]);
      return new Set();
    case "contains":
      return left instanceof Variable && isNonEmptyLiteral(right)
        ? new Set([left.variable])
        : new Set();
    case "anyof":
    case "allof":
      return left instanceof Variable &&
        right instanceof ArrayOperand &&
        right.values.length > 0 &&
        right.values.every(isNonEmptyLiteral)
        ? new Set([left.variable])
        : new Set();
    default:
      return new Set();
  }
}

// `"a" (defaultValueExpression) and "b" (requiredIf, choicesVisibleIf)`.
function describeDependencies(dependencies: Map<string, string[]>): string {
  const parts = [...dependencies].map(
    ([name, vias]) => `"${name}" (${vias.join(", ")})`,
  );
  return parts.length <= 1
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

// A line break in a label would end its heading line or split a rendered
// value in the human-readable part, and the body writer refuses it.
function checkLabelLineBreak(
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
  return new FormChecker(
    referenceData,
    requiredNames(schema),
    boundedNames(schema),
  ).check(value);
}
