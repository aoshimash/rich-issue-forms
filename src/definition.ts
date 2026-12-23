// The shape of a form definition without lint errors, and the one walk over
// its fields.
import type { InputType } from "./input-type";
import { defaultText, type LocalizableString } from "./locale";

// A form definition is the form library's survey JSON with eight properties
// added: `formId`, `defaultLocale`, `issueTitle`, `fixedValues`,
// `issueMetadata`, `emitIssueForm`, `recordField`, and `attachments` (decisions
// 20, 25, 52, 35, 46, and 58), and one on a field, `currentValue` (decision 46). src/form.ts registers them with the
// library, which keeps their values as written and does not interpret them.
//
// Typed here are the properties this project reads; the library reads the rest.
export interface FormDefinition {
  formId: string;
  defaultLocale: string;
  title?: LocalizableString;
  description?: LocalizableString;
  // Required by the format (docs/form-definition.md); optional here because
  // nothing checks it on load yet.
  issueTitle?: string;
  fixedValues?: FixedValue[];
  issueMetadata?: IssueMetadata;
  // Whether the form emits a GitHub issue form (SPEC 6.5). Absent is false.
  emitIssueForm?: boolean;
  // The field that selects the record the form changes (src/record.ts).
  recordField?: string;
  // What the requester is asked to attach on GitHub.
  attachments?: LocalizableString;
  pages: PageElement[];
  [property: string]: unknown;
}

// A name-value pair written into the data block's `fixed` member (SPEC 6.3).
// A sequence rather than a mapping keeps the declared order: a JavaScript
// object puts integer-like names such as "2" first.
export interface FixedValue {
  name: string;
  value: string;
}

// What GitHub sets on an issue of the form when the requester creates it.
// Without lint errors, at least one member is present, and no sequence is
// empty.
export interface IssueMetadata {
  labels?: string[];
  assignees?: string[];
  type?: string;
}

export interface PageElement {
  visibleIf?: string;
  elements: FieldElement[];
  [property: string]: unknown;
}

export const FIELD_TYPES = [
  "text",
  "comment",
  "dropdown",
  "radiogroup",
  "checkbox",
  "tagbox",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

// The types that yield a single choice (SPEC 6.3). They differ in the control
// alone (decision 54), so no other code tells them apart.
export type SingleChoiceType = "dropdown" | "radiogroup";

export function isSingleChoice(
  type: string | undefined,
): type is SingleChoiceType {
  return type === "dropdown" || type === "radiogroup";
}

// The types that yield a multiple choice (SPEC 6.3). They differ in the control
// alone (decision 49), so no other code tells them apart.
export type MultipleChoiceType = "checkbox" | "tagbox";

export function isMultipleChoice(type: string): type is MultipleChoiceType {
  return type === "checkbox" || type === "tagbox";
}

// The types whose value comes from a choice list.
export type ChoiceFieldType = SingleChoiceType | MultipleChoiceType;

export function isChoiceType(type: string): type is ChoiceFieldType {
  return isSingleChoice(type) || isMultipleChoice(type);
}

export interface FieldElement {
  type: FieldType;
  name: string;
  title?: LocalizableString;
  description?: LocalizableString;
  isRequired?: boolean;
  visibleIf?: string;
  // The attribute of the record that gives the field's current value.
  currentValue?: string;
  // `choices` of a choice field. In a definition as written, a
  // field has either these or `referenceData`; src/reference-data.ts replaces
  // the latter with the former.
  choices?: ChoiceElement[];
  referenceData?: string;
  // Whether a choice field also takes entries that are not among its choices.
  allowCustomChoices?: boolean;
  validators?: { type: string; [property: string]: unknown }[];
  // `comment` only: the value is code in this language (SPEC 6.3, "Code").
  codeLanguage?: string;
  // `text` only: the value is a date, a date and time, or a number.
  inputType?: InputType;
  // The bounds of a `date` or `number`.
  min?: string | number;
  max?: string | number;
  [property: string]: unknown;
}

// A choice, or a row of reference data with its attributes.
export type ChoiceElement =
  | string
  | { value: string; text?: LocalizableString; [property: string]: unknown };

// The form's title in its default locale: the page heading. The form ID stands
// in for a title that is absent or blank, which the linter warns about.
export function formTitle(definition: FormDefinition): string {
  const title = defaultText(definition.title) ?? "";
  return title.trim() === "" ? definition.formId : title;
}

export interface PlacedField {
  field: FieldElement;
  page: PageElement;
  // Where the field is in the definition, for a lint finding.
  path: (string | number)[];
}

// Every field, in the order in which the definition declares them, across all
// pages.
export function fieldElements(definition: FormDefinition): PlacedField[] {
  return definition.pages.flatMap((page, p) =>
    page.elements.map((field, f) => ({
      field,
      page,
      path: ["pages", p, "elements", f],
    })),
  );
}
