// The checks of the site definition that need only the file itself
// (docs/site-definition.md). The checks against form definitions are in
// lint.ts.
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

// A choice that targets a form, for the checks against form definitions.
export interface FormTarget {
  formId: string;
  path: Path;
}

export interface SiteCheck {
  reporter: Reporter;
  targets: FormTarget[];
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

function checkPage(
  value: unknown,
  path: Path,
  isTop: boolean,
  check: SiteCheck,
): void {
  const { reporter } = check;
  if (!expectRecord(value, path, reporter)) return;
  checkKeys(
    value,
    ["id", "title", "description", "choices"],
    path,
    "a navigation page",
    reporter,
  );
  if (isTop) {
    if (has(value, "id")) {
      reporter.report(
        "top-page-id",
        [...path, "id"],
        'the top page must not have "id"',
        "key",
      );
    }
  } else if (expectKey(value, "id", path, reporter)) {
    checkIdentifier(value.id, [...path, "id"], "a page identifier", reporter);
  }
  for (const key of ["title", "description"]) {
    if (expectKey(value, key, path, reporter))
      checkLocalizable(value[key], [...path, key], reporter);
  }
  if (!expectKey(value, "choices", path, reporter)) return;
  const choices = expectSequence(value.choices, [...path, "choices"], reporter);
  if (choices === undefined) return;
  const childIds = new Set<string>();
  choices.forEach((choice, index) => {
    const choicePath = [...path, "choices", index];
    const childId = checkChoice(choice, choicePath, check);
    if (childId === undefined) return;
    const idPath = [...choicePath, "page", "id"];
    if (childIds.has(childId)) {
      reporter.report(
        "duplicate-page-id",
        idPath,
        `another choice of this page leads to a page with the identifier "${childId}"`,
      );
    }
    childIds.add(childId);
    if (isTop && childId === "forms") {
      reporter.report(
        "reserved-page-id",
        idPath,
        'a child of the top page must not have the identifier "forms", the first segment of every form URL',
      );
    }
  });
}

// Returns the identifier of the page the choice leads to, if it has a valid one.
function checkChoice(
  value: unknown,
  path: Path,
  check: SiteCheck,
): string | undefined {
  const { reporter } = check;
  if (!expectRecord(value, path, reporter)) return undefined;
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
      check.targets.push({ formId: value.form, path: formPath });
  }
  if (hasPage) {
    checkPage(value.page, [...path, "page"], false, check);
    const page = value.page;
    const id =
      typeof page === "object" && page !== null
        ? (page as UnknownRecord).id
        : undefined;
    if (typeof id === "string") return id;
  }
  return undefined;
}

// Checks a parsed site definition. It does not need the form definitions;
// `targets` lists the form IDs its choices refer to.
export function checkSiteDefinition(value: unknown): SiteCheck {
  const check: SiteCheck = { reporter: new Reporter(), targets: [] };
  const { reporter } = check;
  if (!expectRecord(value, [], reporter)) return check;
  checkKeys(
    value,
    ["defaultLocale", "top"],
    [],
    "the site definition",
    reporter,
  );
  if (expectKey(value, "defaultLocale", [], reporter))
    checkLocale(value.defaultLocale, ["defaultLocale"], reporter);
  if (expectKey(value, "top", [], reporter))
    checkPage(value.top, ["top"], true, check);
  return check;
}
