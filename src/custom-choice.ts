// Entries of a choice field that are not among its choices: what a requester
// types into a field with `allowCustomChoices` (docs/form-definition.md,
// "Custom entries"). The form site, the body writer and reader, and the issue
// check all take the rules from here.
import type { ChoiceFieldType } from "./definition";
import { normalizeText } from "./text";

// Separates the entries of a multiple choice in the human-readable part (SPEC
// 6.3), so no entry can contain it.
export const ENTRY_SEPARATOR = ", ";

// The form library's value for a choice "Other" whose text is still empty. It
// is fixed in the library, so a field that has that choice can have neither a
// choice nor an entry with this value.
export const OTHER_VALUE = "other";

export interface NamedChoice {
  value: string;
  label: string;
}

// Whether a type takes an entry through a choice "Other" with a text field.
// The other types take it in the field that filters their list.
export function hasOtherChoice(type: string): boolean {
  return type === "radiogroup" || type === "checkbox";
}

// The choice that a text names: by value or by label, exactly or else without
// regard to letter case.
export function choiceNamed(
  text: string,
  choices: readonly NamedChoice[],
): NamedChoice | undefined {
  const folded = text.toLowerCase();
  return (
    choices.find(({ value }) => value === text) ??
    choices.find(({ label }) => label === text) ??
    choices.find(
      ({ value, label }) =>
        value.toLowerCase() === folded || label.toLowerCase() === folded,
    )
  );
}

// Whether every value that is not one of the choices can be an entry of a
// field of this type. One that names a choice cannot: the human-readable part
// would not tell the two apart.
export function areCustomEntries(
  values: readonly string[],
  type: ChoiceFieldType,
  choices: readonly NamedChoice[],
): boolean {
  const entries = values.filter(
    (value) => !choices.some((choice) => choice.value === value),
  );
  if (type === "checkbox" && entries.length > 1) return false;
  return entries.every(
    (entry) =>
      entry !== "" &&
      entry === normalizeText(entry) &&
      !/[\n\r]/.test(entry) &&
      !(
        (type === "checkbox" || type === "tagbox") &&
        entry.includes(ENTRY_SEPARATOR)
      ) &&
      !(hasOtherChoice(type) && entry === OTHER_VALUE) &&
      choiceNamed(entry, choices) === undefined,
  );
}

// The value that a requester means by one typed entry: normalized, and the
// value of a choice if the text names one.
export function readEntry(
  text: string,
  choices: readonly NamedChoice[],
): string {
  const entry = normalizeText(text);
  return choiceNamed(entry, choices)?.value ?? entry;
}

// The same for a text that can hold several entries.
export function readEntries(
  text: string,
  choices: readonly NamedChoice[],
): string[] {
  return text
    .split(ENTRY_SEPARATOR)
    .map((part) => readEntry(part, choices))
    .filter((entry) => entry !== "");
}
