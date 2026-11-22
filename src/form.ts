import { Model, Serializer, surveyLocalization } from "survey-core";

// A form definition is the form library's survey JSON with two properties
// added: `formId` and `defaultLocale`. They are registered with the library so
// that it reads them as known survey properties instead of reporting them.
export interface FormDefinition {
  formId: string;
  defaultLocale: string;
  [property: string]: unknown;
}

for (const name of ["formId", "defaultLocale"]) {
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
    // Shows the errors and moves to the first page that has one.
    if (!sender.validate(true, true, undefined, true)) options.allow = false;
  });
  return model;
}
