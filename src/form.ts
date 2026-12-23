import {
  Model,
  type Question,
  type QuestionTextModel,
  Serializer,
  settings,
  surveyLocalization,
} from "survey-core";
// Register the `check`, `regex`, and `schema` validator classes with the library.
import "./custom-check";
import "./regex-validator";
import "./schema-validator";
import { normalizeOthers, supportCustomEntries } from "./custom-entries";
import { type FormDefinition, fieldElements } from "./definition";
import { normalizeFieldText } from "./text";

// The properties that a form definition adds to the library's (src/definition.ts).
// They are registered so that the library reads them as known properties instead
// of reporting them.
for (const name of [
  "formId",
  "defaultLocale",
  "issueTitle",
  "fixedValues",
  "issueMetadata",
  "emitIssueForm",
  "recordField",
]) {
  if (!Serializer.findProperty("survey", name)) {
    Serializer.addProperty("survey", { name, visible: false });
  }
}

// Localizable, so that its locales count as locales of the form.
if (!Serializer.findProperty("survey", "attachments")) {
  Serializer.addProperty("survey", {
    name: "attachments:text",
    isLocalizable: true,
    visible: false,
  });
}

for (const type of ["text", "comment", "dropdown", "radiogroup"]) {
  if (!Serializer.findProperty(type, "currentValue")) {
    Serializer.addProperty(type, { name: "currentValue", visible: false });
  }
}

// In the library, only a dropdown and a tagbox have it.
for (const type of ["radiogroup", "checkbox"]) {
  if (!Serializer.findProperty(type, "allowCustomChoices")) {
    Serializer.addProperty(type, {
      name: "allowCustomChoices:boolean",
      visible: false,
    });
  }
}

if (!Serializer.findProperty("comment", "codeLanguage")) {
  Serializer.addProperty("comment", { name: "codeLanguage", visible: false });
}

// The list of a tagbox closes when an entry is added, and opens again on
// typing. By default the library leaves it open with its first choice in
// focus, and Tab, which selects the choice in focus, then adds an entry that
// the requester did not ask for (decision 49).
settings.tagboxCloseOnSelect = true;

// Builds the model that both the form site and browserless evaluation use, so
// that the rules behave the same in both.
//
// The library keeps the locale of `default` texts in one global setting, so it
// is set from the definition before the model is built. Validation runs on
// every value change and text values change while typing (SPEC 6.1), whatever
// the definition says.
//
// The values of hidden fields are removed on completion, the library's
// default, which a definition could otherwise change. The form that a requester
// fills in removes them sooner (src/live-form.ts). A selected choice is
// removed when it becomes disabled: the library keeps it by default, and the
// issue check rejects a disabled choice as a value (SPEC 6.4), so an issue
// created through the form site would fail the check.
//
// On completion, each text value is replaced by its normalized value (which
// the form site also does when the requester leaves a field) before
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
  for (const question of model.getAllQuestions()) {
    if (question.getType() === "text" && question.inputType === "date") {
      nameBounds(question as QuestionTextModel);
    }
  }
  // A field that is emptied holds no value, as one that was never filled in.
  // Otherwise conditions such as `{x} < 1` read its empty text, which the issue
  // does not state.
  model.onValueChanging.add((_sender, options) => {
    if (options.value !== "") return;
    options.value = undefined;
    options.question.updateValueFromSurvey(undefined);
  });
  supportCustomEntries(model);
  model.onCompleting.add((sender, options) => {
    normalizeInput(sender);
    // Shows the errors and moves to the first page that has one.
    if (!sender.validate(true, true, undefined, true)) options.allow = false;
  });
  return model;
}

// Replaces each text value that the requester has entered by its normalized
// value, which is the one that the issue states. Not while they are typing: a
// space at the end of a value can be one between two words.
export function normalizeInput(model: Model): void {
  normalizeOthers(model);
  for (const question of model.getAllQuestions() as Question[]) {
    const type = question.getType();
    if (type !== "text" && type !== "comment") continue;
    const value = question.value;
    if (typeof value !== "string") continue;
    const normalized = normalizeFieldText(
      value,
      question.getPropertyValue("codeLanguage"),
    );
    if (normalized !== value) question.value = normalized;
  }
}

// The library's messages name a date as a JavaScript Date writes it ("Thu Jan 01
// 2026"). These name it as it was declared, in each locale the library has. A
// date without `max` has the library's own limit, the last year of four digits
// that it accepts.
function nameBounds(question: QuestionTextModel): void {
  for (const locale of ["", ...Object.keys(surveyLocalization.locales)]) {
    const text = (name: string, bound: unknown) =>
      surveyLocalization.getString(name, locale).replace("{0}", String(bound));
    question.locMinErrorText.setLocaleText(
      locale,
      text("minError", question.renderedMin),
    );
    question.locMaxErrorText.setLocaleText(
      locale,
      text("maxError", question.renderedMax),
    );
  }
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
  for (const { field } of fieldElements(definition)) {
    for (const choice of field.choices ?? []) {
      if (typeof choice === "string") continue;
      for (const key of Object.keys(choice)) {
        if (Serializer.findProperty("checkboxitem", key)) continue;
        Serializer.addProperty("itemvalue", { name: key });
        registeredAttributes.add(key);
      }
    }
  }
}
