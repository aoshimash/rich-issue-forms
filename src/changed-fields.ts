// Which fields of a form differ between two of its definitions, for the marks
// that the local preview puts on them (src/preview-page.ts).
import type { FormDefinition } from "./definition";

// Field name -> the field's definition as text.
export type FieldTexts = Record<string, string>;

export function fieldTexts({ pages }: FormDefinition): FieldTexts {
  return Object.fromEntries(
    pages.flatMap(({ elements }) =>
      elements.map((field) => [field.name, JSON.stringify(field)]),
    ),
  );
}

export function changedFields(
  before: FieldTexts,
  now: FieldTexts,
): { name: string; change: "added" | "changed" }[] {
  return Object.entries(now)
    .filter(([name, text]) => before[name] !== text)
    .map(([name]) => ({
      name,
      change: Object.hasOwn(before, name) ? "changed" : "added",
    }));
}
