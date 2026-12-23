// How the form library takes entries outside the choices of a field with
// `allowCustomChoices` (docs/form-definition.md, "Custom entries"). A dropdown
// and a tagbox take them where the requester types to filter the list, which
// is the library's `allowCustomChoices`; a radiogroup and a checkbox through
// the library's choice "Other". The value is the same either way: the text
// itself, among the values of the choices.
import {
  CustomError,
  ItemValue,
  type Model,
  type Question,
  type QuestionDropdownModel,
  type QuestionSelectBase,
  Serializer,
  SurveyValidator,
  surveyLocalization,
  ValidatorResult,
} from "survey-core";
import {
  choiceNamed,
  ENTRY_SEPARATOR,
  hasOtherChoice,
  type NamedChoice,
  OTHER_VALUE,
  readEntries,
  readEntry,
} from "./custom-choice";
import { isSingleChoice } from "./definition";
import { message } from "./messages";
import { normalizeText } from "./text";

// The library shows an entry of a dropdown or a tagbox as one of its
// `customChoices`, and adds only the text as typed to them, not the entries
// that supportCustomEntries makes of it.
function showEntries(field: QuestionSelectBase): void {
  const entries = [field.value ?? []].flat() as string[];
  const custom = entries.filter(
    (entry) =>
      !(field.choices as ItemValue[]).some((item) => item.value === entry),
  );
  const shown = (field.customChoices as ItemValue[]).map((item) => item.value);
  if (JSON.stringify(shown) === JSON.stringify(custom)) return;
  field.customChoices = custom.map((entry) => new ItemValue(entry));
}

export function takesCustomEntries(
  question: Question,
): question is QuestionSelectBase {
  return question.allowCustomChoices === true;
}

// The declared choices with their labels in the form's default locale, which
// the issue body has.
export function namedChoices(question: QuestionSelectBase): NamedChoice[] {
  return (question.choices as ItemValue[]).map(({ value, locText }) => ({
    value,
    label: locText.getLocaleText("") || value,
  }));
}

// Whether the value is a choice that can be selected now, or no choice at all.
export function isAvailable(
  question: QuestionSelectBase,
  value: string,
): boolean {
  const choice = (question.choices as ItemValue[]).find(
    (item) => item.value === value,
  );
  return (
    choice === undefined ||
    ((question.visibleChoices as ItemValue[]).includes(choice) &&
      choice.isEnabled)
  );
}

// Sets up the fields of a new model that take custom entries.
//
// In a dropdown and a tagbox, a value that the requester gives is replaced by
// what it means as it comes in: a list typed into a tagbox by its entries,
// and a choice's name by the choice. The library also stops removing choices
// that become hidden from a field with custom entries, because it takes them
// for entries, so they are removed here.
//
// The text of a choice "Other" changes with every key, so it is replaced later,
// by normalizeOthers.
export function supportCustomEntries(model: Model): void {
  const fields = (model.getAllQuestions() as Question[]).filter(
    takesCustomEntries,
  );
  if (fields.length === 0) return;
  const others = fields.filter((field) => hasOtherChoice(field.getType()));
  const lists = fields.filter((field) => !others.includes(field));
  // The value of a choice "Other" is its text.
  model.storeOthersAsComment = false;
  for (const field of others) {
    field.showOtherItem = true;
    field.validators = [...field.validators, new CustomEntryValidator()];
  }
  model.onValueChanging.add((_, options) => {
    const field = lists.find((item) => item === options.question);
    if (field === undefined) return;
    const choices = namedChoices(field);
    const declared = new Set(choices.map(({ value }) => value));
    if (Array.isArray(options.value)) {
      const entries = options.value.flatMap((value: string) =>
        declared.has(value) ? [value] : readEntries(value, choices),
      );
      options.value = [...new Set(entries)].filter((entry) =>
        isAvailable(field, entry),
      );
    } else if (
      typeof options.value === "string" &&
      !declared.has(options.value)
    ) {
      const entry = readEntry(options.value, choices);
      options.value =
        entry !== "" && isAvailable(field, entry) ? entry : undefined;
    }
  });
  model.onValueChanged.add(() => {
    for (const field of lists) {
      const { value } = field;
      if (Array.isArray(value)) {
        const left = value.filter((entry) => isAvailable(field, entry));
        if (left.length < value.length) field.value = left;
      } else if (typeof value === "string" && !isAvailable(field, value)) {
        field.clearValue();
      }
      showEntries(field);
    }
  });
}

// Replaces the text of each choice "Other" by the entry it is, or by the choice
// that it names.
export function normalizeOthers(model: Model): void {
  for (const field of model.getAllQuestions() as Question[]) {
    if (!takesCustomEntries(field) || !field.isOtherSelected) continue;
    const text = field.otherValue;
    const entry = normalizeText(text);
    const choice = choiceNamed(entry, namedChoices(field));
    if (choice === undefined || !isAvailable(field, choice.value)) {
      if (entry !== text) field.otherValue = entry;
    } else if (isSingleChoice(field.getType())) {
      field.value = choice.value;
    } else {
      const rest = (field.value as string[]).filter(
        (value) => value !== text && value !== choice.value,
      );
      field.value = [...rest, choice.value];
    }
  }
}

// The fields that take entries where the requester types to filter the list.
export function typedEntryFields(model: Model): QuestionDropdownModel[] {
  return (model.getAllQuestions() as Question[]).filter(
    (field): field is QuestionDropdownModel =>
      takesCustomEntries(field) && !hasOtherChoice(field.getType()),
  );
}

// Keeps a text that the requester typed and then left without pressing Enter,
// as an entry. The library clears it, which is right for a text that matches
// no choice, but loses an entry without a word where one is accepted.
export function addTypedEntriesOnLeave(model: Model): void {
  const fields = new Set<Question>(typedEntryFields(model));
  model.onAfterRenderQuestion.add((_, { question, htmlElement }) => {
    if (!fields.has(question)) return;
    // In the capture phase, before the library clears the text.
    htmlElement.addEventListener(
      "blur",
      (event) => {
        const { target, relatedTarget } = event as FocusEvent;
        if (!(target instanceof HTMLInputElement)) return;
        if (
          relatedTarget instanceof Node &&
          htmlElement.contains(relatedTarget)
        )
          return;
        const typed = (question as QuestionDropdownModel).dropdownListModel
          .filterString;
        if (normalizeText(typed ?? "") === "") return;
        question.value = isSingleChoice(question.getType())
          ? typed
          : [...((question.value as string[] | undefined) ?? []), typed];
      },
      true,
    );
  });
}

// Fails for a text of the choice "Other" that cannot be an entry: one with a
// line break or the separator of a checkbox's entries, or the name of a choice
// that cannot be selected.
class CustomEntryValidator extends SurveyValidator {
  getType(): string {
    return "customentryvalidator";
  }

  validate(value: unknown): ValidatorResult {
    const problem = this.problemOf(value);
    if (problem === undefined) return null as unknown as ValidatorResult;
    const locale = this.getLocale() || surveyLocalization.defaultLocale;
    return new ValidatorResult(
      value,
      new CustomError(message(problem, locale), this.errorOwner as never),
    );
  }

  private problemOf(
    value: unknown,
  ): "otherSeparator" | "otherUnavailable" | undefined {
    const field = this.errorOwner as unknown as QuestionSelectBase;
    const choices = namedChoices(field);
    const multiple = Array.isArray(value);
    for (const item of multiple ? value : [value]) {
      if (typeof item !== "string") continue;
      // The library keeps its own value for the choice "Other" when the text
      // is the value of a choice.
      const typed = item === OTHER_VALUE && field.otherValue;
      const entry = normalizeText(typed || item);
      const choice = choiceNamed(entry, choices);
      if (choice !== undefined) {
        if (!isAvailable(field, choice.value)) return "otherUnavailable";
      } else if (
        entry.includes("\n") ||
        (multiple && entry.includes(ENTRY_SEPARATOR))
      ) {
        return "otherSeparator";
      }
    }
    return undefined;
  }
}

if (!Serializer.findClass("customentryvalidator")) {
  Serializer.addClass(
    "customentryvalidator",
    [],
    () => new CustomEntryValidator(),
    "surveyvalidator",
  );
}
