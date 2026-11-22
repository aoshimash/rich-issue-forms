import {
  Model,
  type Question,
  Serializer,
  surveyLocalization,
} from "survey-core";

// A form definition is the form library's survey JSON with four properties
// added: `formId`, `defaultLocale`, `issueTitle`, and `fixedValues`
// (decisions 20 and 25). They are registered with the library so that it reads
// them as known survey properties instead of reporting them. The library keeps
// their values as written; it does not interpret them.
export interface FormDefinition {
  formId: string;
  defaultLocale: string;
  // Required by the format (docs/form-definition.md); optional here because
  // nothing checks it on load yet.
  issueTitle?: string;
  fixedValues?: FixedValue[];
  [property: string]: unknown;
}

// A name-value pair written into the data block's `fixed` member (SPEC 6.3).
// A sequence rather than a mapping keeps the declared order: a JavaScript
// object puts integer-like names such as "2" first.
export interface FixedValue {
  name: string;
  value: string;
}

for (const name of ["formId", "defaultLocale", "issueTitle", "fixedValues"]) {
  if (!Serializer.findProperty("survey", name)) {
    Serializer.addProperty("survey", { name, visible: false });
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

// SPEC 6.3: CR LF and CR become LF, then white space at either end is
// removed. The body writer and the form site's completion both use it, so the
// value the form validates is the value written (decision 27).
export function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}
