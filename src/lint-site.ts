// The checks of a navigation page's file that need only the file itself
// (docs/site-definition.md). The checks against the folders and the form
// definitions are in lint.ts.
import { type Path, Reporter } from "./lint-rules";
import {
  checkIdentifier,
  checkLocale,
  checkLocalizable,
  expectKey,
  expectRecord,
  expectSequence,
  has,
  type UnknownRecord,
} from "./lint-values";

// What a choice leads to, a page or a form by its identifier, and where the
// file says so.
export interface ChoiceTarget {
  id: string;
  path: Path;
}

export interface PageCheck {
  reporter: Reporter;
  pages: ChoiceTarget[];
  forms: ChoiceTarget[];
}

function checkKeys(
  value: UnknownRecord,
  allowed: readonly string[],
  path: Path,
  what: string,
  reporter: Reporter,
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      reporter.report(
        "unknown-key",
        [...path, key],
        `"${key}" is not a key of ${what}; allowed: ${allowed.join(", ")}`,
        "key",
      );
    }
  }
}

function checkChoice(value: unknown, path: Path, check: PageCheck): void {
  const { reporter } = check;
  if (!expectRecord(value, path, reporter)) return;
  checkKeys(
    value,
    ["label", "description", "page", "form"],
    path,
    "a choice",
    reporter,
  );
  if (expectKey(value, "label", path, reporter))
    checkLocalizable(value.label, [...path, "label"], reporter);
  if (has(value, "description"))
    checkLocalizable(value.description, [...path, "description"], reporter);
  const hasPage = has(value, "page");
  const hasForm = has(value, "form");
  if (hasPage === hasForm) {
    reporter.report(
      "choice-target",
      path,
      `a choice must have exactly one of "page" and "form", found ${hasPage ? "both" : "neither"}`,
    );
  }
  if (hasForm) {
    const formPath = [...path, "form"];
    if (checkIdentifier(value.form, formPath, "a form ID", reporter))
      check.forms.push({ id: value.form, path: formPath });
  }
  if (hasPage) {
    const { page } = value;
    const pagePath = [...path, "page"];
    if (!checkIdentifier(page, pagePath, "a page identifier", reporter)) return;
    if (check.pages.some(({ id }) => id === page)) {
      reporter.report(
        "duplicate-page-id",
        pagePath,
        `another choice of this page leads to a page with the identifier "${page}"`,
      );
    }
    check.pages.push({ id: page, path: pagePath });
  }
}

// Checks a parsed page file. It does not need the other files; `pages` and
// `forms` list what its choices refer to.
export function checkPageFile(value: unknown, isTop: boolean): PageCheck {
  const check: PageCheck = { reporter: new Reporter(), pages: [], forms: [] };
  const { reporter } = check;
  if (!expectRecord(value, [], reporter)) return check;
  checkKeys(
    value,
    [...(isTop ? ["defaultLocale"] : []), "title", "description", "choices"],
    [],
    isTop ? "the top page" : "a navigation page below the top page",
    reporter,
  );
  if (isTop && expectKey(value, "defaultLocale", [], reporter))
    checkLocale(value.defaultLocale, ["defaultLocale"], reporter);
  for (const key of ["title", "description"]) {
    if (expectKey(value, key, [], reporter))
      checkLocalizable(value[key], [key], reporter);
  }
  if (expectKey(value, "choices", [], reporter)) {
    expectSequence(value.choices, ["choices"], reporter)?.forEach(
      (choice, index) => {
        checkChoice(choice, ["choices", index], check);
      },
    );
  }
  return check;
}
