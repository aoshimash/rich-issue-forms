import type { LocalizableString } from "./locale";

// The structure of docs/site-definition.md.
export interface SiteDefinition {
  defaultLocale: string;
  top: NavigationPage;
}

export interface NavigationPage {
  id?: string;
  title: LocalizableString;
  description: LocalizableString;
  choices: Choice[];
}

export interface Choice {
  label: LocalizableString;
  description?: LocalizableString;
  page?: NavigationPage;
  form?: string;
}

// Navigation page identifiers and form IDs. Paths built from them cannot
// contain `.`, `/`, or a leading `_`, so they stay inside the output directory
// and apart from the form site's own files.
export const IDENTIFIER = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export class DefinitionError extends Error {}

// A well-formed BCP 47 language tag, which the browser's `Intl` APIs accept.
export function isLocaleCode(value: unknown): value is string {
  if (typeof value !== "string" || value === "") return false;
  try {
    Intl.getCanonicalLocales(value);
    return true;
  } catch {
    return false;
  }
}

// A navigation page, its URL path below the form site's base, as segments,
// and the pages that lead to it, from the top page down.
export interface PlacedPage {
  path: string[];
  page: NavigationPage;
  ancestors: PlacedPage[];
}

// Every navigation page with its URL path: the chain of identifiers from the
// top page (docs/site-definition.md, URLs).
export function placePages(site: SiteDefinition): PlacedPage[] {
  const placed: PlacedPage[] = [];
  const visit = (
    page: NavigationPage,
    path: string[],
    ancestors: PlacedPage[],
  ) => {
    const current = { path, page, ancestors };
    placed.push(current);
    for (const choice of page.choices) {
      if (choice.page?.id !== undefined)
        visit(choice.page, [...path, choice.page.id], [...ancestors, current]);
    }
  };
  visit(site.top, [], []);
  return placed;
}

// The pages that lead to a form, from the top page down. With several choices
// that target the form, only the top page is on the way to it whichever choice
// was followed (decision 47).
export function pagesLeadingToForm(
  placed: PlacedPage[],
  formId: string,
): PlacedPage[] {
  const parents = placed.flatMap((place) =>
    place.page.choices
      .filter((choice) => choice.form === formId)
      .map(() => place),
  );
  const [parent] = parents;
  if (parent === undefined) return [];
  if (parents.length > 1) return placed.slice(0, 1);
  return [...parent.ancestors, parent];
}
