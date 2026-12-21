import {
  Model,
  type Question,
  Serializer,
  surveyLocalization,
} from "survey-core";
// Registers the `check` and `schema` validator classes with the library.
import "./custom-check";
import "./schema-validator";

// A form definition is the form library's survey JSON with six properties
// added: `formId`, `defaultLocale`, `issueTitle`, `fixedValues`,
// `emitIssueForm`, and `recordField` (decisions 20, 25, 35, and 46), and one on
// a field, `currentValue` (decision 46). They are registered with the library so that it reads
// them as known properties instead of reporting them. The library keeps
// their values as written; it does not interpret them.
export interface FormDefinition {
  formId: string;
  defaultLocale: string;
  // Required by the format (docs/form-definition.md); optional here because
  // nothing checks it on load yet.
  issueTitle?: string;
  fixedValues?: FixedValue[];
  // Whether the form emits a GitHub issue form (SPEC 6.5). Absent is false.
  emitIssueForm?: boolean;
  // The field that selects the record the form changes (src/record.ts).
  recordField?: string;
  [property: string]: unknown;
}

// A name-value pair written into the data block's `fixed` member (SPEC 6.3).
// A sequence rather than a mapping keeps the declared order: a JavaScript
// object puts integer-like names such as "2" first.
export interface FixedValue {
  name: string;
  value: string;
}

for (const name of [
  "formId",
  "defaultLocale",
  "issueTitle",
  "fixedValues",
  "emitIssueForm",
  "recordField",
]) {
  if (!Serializer.findProperty("survey", name)) {
    Serializer.addProperty("survey", { name, visible: false });
  }
}

for (const type of ["text", "comment", "dropdown"]) {
  if (!Serializer.findProperty(type, "currentValue")) {
    Serializer.addProperty(type, { name: "currentValue", visible: false });
  }
}

// Builds the model that both the form site and browserless evaluation use, so
// that the rules behave the same in both.
//
// The library keeps the locale of `default` texts in one global setting, so it
// is set from the definition before the model is built. Validation runs on
// every value change and text values change while typing (SPEC 6.1), whatever
// the definition says.
//
// The values of hidden fields are removed on completion, the library's
// default, which a definition could otherwise change. A selected choice is
// removed when it becomes disabled: the library keeps it by default, and the
// issue check rejects a disabled choice as a value (SPEC 6.4), so an issue
// created through the form site would fail the check.
//
// On completion, each text value is replaced by its normalized value before
// the validation that gates completion, so that the rules see the values the
// body carries (decision 27). The library has already validated the current
// page on the values as typed by then; those errors were shown while typing.
//
// Completion is blocked while any visible page has an error. With these
// settings the library validates only the current page on completion, so a
// rule broken on an earlier page would not stop it.
export function createForm(definition: FormDefinition): Model {
  surveyLocalization.defaultLocale = definition.defaultLocale;
  registerAttributes(definition);
  const model = new Model(definition);
  model.checkErrorsMode = "onValueChanged";
  model.textUpdateMode = "onTyping";
  model.clearInvisibleValues = "onComplete";
  model.clearDisabledChoices = true;
  model.onCompleting.add((sender, options) => {
    for (const question of sender.getAllQuestions() as Question[]) {
      const type = question.getType();
      if (type !== "text" && type !== "comment") continue;
      const value = question.value;
      if (typeof value !== "string") continue;
      const normalized = normalizeText(value);
      if (normalized !== value) question.value = normalized;
    }
    // Shows the errors and moves to the first page that has one.
    if (!sender.validate(true, true, undefined, true)) options.allow = false;
  });
  return model;
}

// The attribute names that registerAttributes has added to the library's
// choice class in this process. The linter does not count them as the
// library's own properties (docs/reference-data.md, Attributes).
export const registeredAttributes = new Set<string>();

// The library drops a choice key that is not a registered choice property, so
// the attributes of reference data rows (docs/reference-data.md) are
// registered before the form is built, as decision 26 describes. A key that is
// already a property of the library's richest choice class (`checkboxitem`)
// is the library's own and is left alone. In a resolved definition only rows
// have other keys: the linter rejects them in a form definition's `choices`.
function registerAttributes(definition: FormDefinition): void {
  const pages = Array.isArray(definition.pages) ? definition.pages : [];
  for (const page of pages as { elements?: unknown }[]) {
    const elements = Array.isArray(page?.elements) ? page.elements : [];
    for (const field of elements as { choices?: unknown }[]) {
      if (!Array.isArray(field?.choices)) continue;
      for (const choice of field.choices as unknown[]) {
        if (typeof choice !== "object" || choice === null) continue;
        for (const key of Object.keys(choice)) {
          if (Serializer.findProperty("checkboxitem", key)) continue;
          Serializer.addProperty("itemvalue", { name: key });
          registeredAttributes.add(key);
        }
      }
    }
  }
}

// SPEC 6.3: CR LF and CR become LF, then white space at either end is
// removed. The body writer and the form site's completion both use it, so the
// value the form validates is the value written (decision 27).
export function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}
