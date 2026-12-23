import type { LocalizableString } from "./locale";

// The tree of navigation pages that the linter builds from the folders and page
// files of docs/site-definition.md.
export interface SiteDefinition {
  defaultLocale: string;
  top: NavigationPage;
}

export interface NavigationPage {
  id?: string;
  title: LocalizableString;
  description: LocalizableString;
  choices: Choice[];
  // The form IDs of the form definitions in the page's folder.
  forms: string[];
}

export interface Choice {
  label: LocalizableString;
  description?: LocalizableString;
  page?: NavigationPage;
  form?: string;
}

// A page file as written: a choice names a page by its folder's name.
export interface PageFile {
  // Only in the file of the top page.
  defaultLocale?: string;
  title: LocalizableString;
  description: LocalizableString;
  choices: (Omit<Choice, "page"> & { page?: string })[];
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

// The pages that a form's trail shows, from the top page down: the page whose
// folder holds the form definition, and the pages that one is below, whatever
// other pages also lead to the form (decision 63).
export function pagesLeadingToForm(
  placed: PlacedPage[],
  formId: string,
): PlacedPage[] {
  const home = placed.find(({ page }) => page.forms.includes(formId));
  return home === undefined ? [] : [...home.ancestors, home];
}
