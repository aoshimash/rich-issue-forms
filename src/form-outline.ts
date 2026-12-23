// What a form definition declares and what its parts refer to, as far as it
// could be read. src/lint-form.ts builds it while it checks the structure; the
// checks that need every field of the form work on it.
import type { InputType } from "./input-type";
import type { Path } from "./lint-rules";

export interface FormOutline {
  // Set when the definition declares a valid form ID.
  formId?: string;
  // Set when the definition declares a valid locale code.
  defaultLocale?: string;
  // Whether the form emits an issue form (decision 35).
  emitsIssueForm: boolean;
  recordField?: string;
  // In declaration order. Of fields with the same name, the first.
  fields: Map<string, OutlinedField>;
  // Every condition and expression, in the order in which they were read.
  expressions: OutlinedExpression[];
  // The `fields` of the `check` validators.
  checkFields: CheckFields[];
  // The valid check names of the `check` validators.
  checks: CheckUse[];
  // The reference data names the fields refer to.
  references: Set<string>;
}

export type OutlinedFields = ReadonlyMap<string, OutlinedField>;

export interface OutlinedField {
  name: string;
  path: Path;
  // As written; it may be a type that is not supported.
  type: string | undefined;
  // The index of its page.
  page: number;
  // Whether it is required, by `isRequired` or by the form's JSON Schema.
  required: boolean;
  // Whether a `regex` validator, or a rule of the form's JSON Schema, can
  // bound the length of its value.
  bounded: boolean;
  visibleIf?: string;
  // Of a `text` field, when it is one that is supported.
  inputType?: InputType;
  // The attribute that gives its current value (Record forms).
  currentValue?: string;
  referenceData: string | undefined;
  // The values of its choices; undefined when they cannot be read.
  choiceValues: ReadonlySet<string> | undefined;
  // Whether it takes entries that are not among its choices.
  custom: boolean;
  dependencies: Dependency[];
}

// What makes a field depend on others (docs/form-definition.md, Dependent
// fields): a condition or expression, or a `check` validator's `fields`.
export interface Dependency {
  // How the field refers to the others, as the finding names it.
  via: string;
  names: string[];
}

export interface OutlinedExpression {
  text: string;
  path: Path;
  scope: ExpressionScope;
}

// What an expression may refer to besides fields.
export interface ExpressionScope {
  // `{item}`: in `choicesVisibleIf`.
  item: boolean;
  // The values of the field's choices, which `{item}` stands for, when they can
  // be read.
  itemValues?: ReadonlySet<string>;
  // `{$item.<attribute>}`: in the `choicesVisibleIf` of a field with
  // `referenceData` (docs/reference-data.md, Dependent choices), with the
  // attributes of that file, or "unknown" when they cannot be read. Absent
  // elsewhere.
  attributes?: ReadonlySet<string> | "unknown";
}

export interface CheckFields {
  names: { name: string; path: Path }[];
  // The `name` of the field the validator is on, if it has a valid one.
  owner: string | undefined;
}

// A `check` validator's valid check name, and where it is.
export interface CheckUse {
  name: string;
  path: Path;
}
