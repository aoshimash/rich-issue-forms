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

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkKeys(
  value: UnknownRecord,
  allowed: readonly string[],
  where: string,
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new DefinitionError(`${where}: unknown key "${key}"`);
    }
  }
}

function readLocalizable(value: unknown, where: string): LocalizableString {
  if (typeof value === "string") return value;
  if (isRecord(value) && typeof value.default === "string") {
    for (const [locale, text] of Object.entries(value)) {
      if (typeof text !== "string") {
        throw new DefinitionError(`${where}.${locale}: expected a string`);
      }
      if (locale !== "default" && !isLocaleCode(locale)) {
        throw new DefinitionError(`${where}.${locale}: not a locale code`);
      }
    }
    return value as LocalizableString;
  }
  throw new DefinitionError(
    `${where}: expected a string or a mapping with a "default" key`,
  );
}

function readIdentifier(value: unknown, where: string): string {
  if (typeof value !== "string" || !IDENTIFIER.test(value)) {
    throw new DefinitionError(
      `${where}: expected lowercase letters and digits in groups joined by single hyphens`,
    );
  }
  return value;
}

function readPage(
  value: unknown,
  where: string,
  isTop: boolean,
): NavigationPage {
  if (!isRecord(value))
    throw new DefinitionError(`${where}: expected a mapping`);
  checkKeys(value, ["id", "title", "description", "choices"], where);
  const page: NavigationPage = {
    title: readLocalizable(value.title, `${where}.title`),
    description: readLocalizable(value.description, `${where}.description`),
    choices: [],
  };
  if (isTop) {
    if ("id" in value)
      throw new DefinitionError(`${where}: the top page has no "id"`);
  } else {
    page.id = readIdentifier(value.id, `${where}.id`);
  }
  if (!Array.isArray(value.choices) || value.choices.length === 0) {
    throw new DefinitionError(
      `${where}.choices: expected a non-empty sequence`,
    );
  }
  const childIds = new Set<string>();
  value.choices.forEach((item, index) => {
    const choice = readChoice(item, `${where}.choices[${index}]`);
    const childId = choice.page?.id;
    if (childId !== undefined) {
      if (childIds.has(childId)) {
        throw new DefinitionError(
          `${where}.choices[${index}]: duplicate page id "${childId}"`,
        );
      }
      if (isTop && childId === "forms") {
        throw new DefinitionError(
          `${where}.choices[${index}]: "forms" is reserved for form URLs`,
        );
      }
      childIds.add(childId);
    }
    page.choices.push(choice);
  });
  return page;
}

function readChoice(value: unknown, where: string): Choice {
  if (!isRecord(value))
    throw new DefinitionError(`${where}: expected a mapping`);
  checkKeys(value, ["label", "description", "page", "form"], where);
  const choice: Choice = {
    label: readLocalizable(value.label, `${where}.label`),
  };
  if (value.description !== undefined) {
    choice.description = readLocalizable(
      value.description,
      `${where}.description`,
    );
  }
  const hasPage = value.page !== undefined;
  const hasForm = value.form !== undefined;
  if (hasPage === hasForm) {
    throw new DefinitionError(
      `${where}: expected exactly one of "page" and "form"`,
    );
  }
  if (hasPage) choice.page = readPage(value.page, `${where}.page`, false);
  else choice.form = readIdentifier(value.form, `${where}.form`);
  return choice;
}

// Reads a parsed site definition, rejecting anything the form site cannot be
// generated from. This is not the linter: it stops at the first problem.
export function readSiteDefinition(value: unknown): SiteDefinition {
  if (!isRecord(value))
    throw new DefinitionError("site definition: expected a mapping");
  checkKeys(value, ["defaultLocale", "top"], "site definition");
  if (!isLocaleCode(value.defaultLocale)) {
    throw new DefinitionError("defaultLocale: expected a locale code");
  }
  return {
    defaultLocale: value.defaultLocale,
    top: readPage(value.top, "top", true),
  };
}

// A navigation page and its URL path below the form site's base, as segments.
export interface PlacedPage {
  path: string[];
  page: NavigationPage;
}

// Every navigation page with its URL path: the chain of identifiers from the
// top page (docs/site-definition.md, URLs).
export function placePages(site: SiteDefinition): PlacedPage[] {
  const placed: PlacedPage[] = [];
  const visit = (page: NavigationPage, path: string[]) => {
    placed.push({ path, page });
    for (const choice of page.choices) {
      if (choice.page?.id !== undefined)
        visit(choice.page, [...path, choice.page.id]);
    }
  };
  visit(site.top, []);
  return placed;
}
