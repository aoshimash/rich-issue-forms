import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { FormDefinition } from "./form";
import { type LocalizableString, localesOf, localize } from "./locale";
import type { NavigationData, PageData } from "./page-data";
import {
  DefinitionError,
  IDENTIFIER,
  type NavigationPage,
  placePages,
  readSiteDefinition,
} from "./site-definition";
import { parseYaml } from "./yaml";

// Where the form site's own files go. No URL path segment derived from an
// identifier starts with `_`, so this cannot collide with a page.
export const ASSETS_DIR = "_assets";
export const RUNTIME_SCRIPT = "form-site.js";
export const RUNTIME_STYLES = "form-site.css";

export interface GenerateOptions {
  // Holds `site.yaml` (the site definition) and `forms/*.yaml` (form definitions).
  inputDir: string;
  // Must not exist yet, or be empty.
  outDir: string;
  // The built form site runtime: the script and the styles.
  runtimeDir: string;
}

function readForms(formsDir: string): Map<string, FormDefinition> {
  const forms = new Map<string, FormDefinition>();
  const files = readdirSync(formsDir)
    .filter((name) => name.endsWith(".yaml"))
    .sort();
  for (const file of files) {
    const value = parseYaml(readFileSync(join(formsDir, file), "utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new DefinitionError(`${file}: expected a mapping`);
    }
    const definition = value as Record<string, unknown>;
    const { formId, defaultLocale } = definition;
    if (typeof formId !== "string" || !IDENTIFIER.test(formId)) {
      throw new DefinitionError(
        `${file}: formId must be lowercase letters and digits in groups joined by single hyphens`,
      );
    }
    if (typeof defaultLocale !== "string" || defaultLocale === "") {
      throw new DefinitionError(`${file}: defaultLocale must be a locale code`);
    }
    if (forms.has(formId)) {
      throw new DefinitionError(
        `${file}: formId "${formId}" is already declared`,
      );
    }
    forms.set(formId, { ...definition, formId, defaultLocale });
  }
  return forms;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// One page of the form site. `root` is the relative path from the page to the
// form site's base, so the same output works at any base path (decision 19).
function pageHtml(
  root: string,
  lang: string,
  title: string,
  data: PageData,
): string {
  // Escaping `<` keeps `</script>` in a definition from closing the element.
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${root}${ASSETS_DIR}/${RUNTIME_STYLES}">
<script type="module" src="${root}${ASSETS_DIR}/${RUNTIME_SCRIPT}"></script>
</head>
<body>
<main id="form-site"></main>
<script type="application/json" id="form-site-data">${json}</script>
</body>
</html>
`;
}

// The default-locale text of a localizable string in a form definition, which
// the library may hold in either form.
function defaultText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "default" in value) {
    const text = value.default;
    if (typeof text === "string") return text;
  }
  return undefined;
}

function collectStrings(page: NavigationPage, into: LocalizableString[]): void {
  into.push(page.title, page.description);
  for (const choice of page.choices) {
    into.push(choice.label);
    if (choice.description !== undefined) into.push(choice.description);
    if (choice.page !== undefined) collectStrings(choice.page, into);
  }
}

// Writes the complete form site: every navigation page and every form as the
// directory index of its URL path (decision 19), and the runtime files.
export function generateSite({
  inputDir,
  outDir,
  runtimeDir,
}: GenerateOptions): void {
  const site = readSiteDefinition(
    parseYaml(readFileSync(join(inputDir, "site.yaml"), "utf8")),
  );
  const forms = readForms(join(inputDir, "forms"));

  // Every page is built before anything is written, so a definition error
  // leaves no partial site behind.
  const pages: { path: string[]; html: string }[] = [];

  const strings: LocalizableString[] = [];
  collectStrings(site.top, strings);
  const others = new Set(
    strings.flatMap((text) => localesOf(text, site.defaultLocale)),
  );
  others.delete(site.defaultLocale);
  const locales = [site.defaultLocale, ...[...others].sort()];

  for (const { path, page } of placePages(site)) {
    const root = "../".repeat(path.length);
    const data: NavigationData = {
      kind: "navigation",
      defaultLocale: site.defaultLocale,
      locales,
      title: page.title,
      description: page.description,
      choices: page.choices.map((choice) => {
        let href: string;
        if (choice.page?.id !== undefined) {
          href = `${choice.page.id}/`;
        } else if (choice.form !== undefined && forms.has(choice.form)) {
          href = `${root}forms/${choice.form}/`;
        } else {
          throw new DefinitionError(
            `site definition: choice targets form "${choice.form}", which no form definition declares`,
          );
        }
        return { label: choice.label, description: choice.description, href };
      }),
    };
    const title = localize(page.title, site.defaultLocale, site.defaultLocale);
    pages.push({ path, html: pageHtml(root, site.defaultLocale, title, data) });
  }

  for (const [formId, definition] of forms) {
    const html = pageHtml(
      "../../",
      definition.defaultLocale,
      defaultText(definition.title) ?? formId,
      { kind: "form", definition },
    );
    pages.push({ path: ["forms", formId], html });
  }

  mkdirSync(outDir, { recursive: true });
  if (readdirSync(outDir).length > 0) {
    throw new Error(`${outDir} is not empty`);
  }
  for (const { path, html } of pages) {
    const dir = join(outDir, ...path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), html);
  }
  for (const file of [RUNTIME_SCRIPT, RUNTIME_STYLES]) {
    cpSync(join(runtimeDir, file), join(outDir, ASSETS_DIR, file));
  }
}
