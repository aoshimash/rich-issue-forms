// Reference data (docs/reference-data.md): a field with `referenceData` has
// the rows of the named file as its `choices`. This is the one place that
// gives it them; the linter returns the resolved form definitions, and the
// site generator, the issue check, and everything they call work on those, so
// the form site and the issue check cannot see different data.
import type { FormDefinition } from "./form";
import type { LocalizableString } from "./locale";

// The directory next to `forms` that holds the reference data files.
export const DATA_DIR = "data";

// A row: a choice in the form library's format, with string attributes.
export interface Row {
  value: string;
  text?: LocalizableString;
  [attribute: string]: unknown;
}

// A reference data file without lint errors.
export interface ReferenceData {
  defaultLocale: string;
  choices: Row[];
}

// Returns a copy of `definition` in which each field with `referenceData` has
// `choices` set to the rows of that file, in the file's order, and no
// `referenceData`. `data` must hold every file the definition names; the
// linter has checked that it does.
export function resolveReferenceData(
  definition: FormDefinition,
  data: ReadonlyMap<string, ReferenceData>,
): FormDefinition {
  const resolved = structuredClone(definition);
  const pages = Array.isArray(resolved.pages) ? resolved.pages : [];
  for (const page of pages as { elements?: unknown }[]) {
    const elements = Array.isArray(page?.elements) ? page.elements : [];
    for (const field of elements as Record<string, unknown>[]) {
      if (!Object.hasOwn(field, "referenceData")) continue;
      const name = field.referenceData as string;
      const file = data.get(name);
      if (file === undefined) {
        throw new Error(`no reference data named "${name}"`);
      }
      delete field.referenceData;
      field.choices = structuredClone(file.choices);
    }
  }
  return resolved;
}
