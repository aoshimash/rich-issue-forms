import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { checksOf } from "./custom-check";
import { type FormDefinition, formTitle } from "./definition";
import { descriptionHtml } from "./description";
import { escapeHtml } from "./html";
import { formatFinding, type LintOptions, lintDefinitions } from "./lint";
import {
  defaultText,
  type LocalizableString,
  localesOf,
  localize,
} from "./locale";
import { parseRepository, type StandIn } from "./new-issue";
import type { NavigationData, PageData, Trail } from "./page-data";
import { trailHtml } from "./page-header";
import {
  DefinitionError,
  type NavigationPage,
  type PlacedPage,
  pagesLeadingToForm,
  placePages,
  type SiteDefinition,
} from "./site-definition";

// Where the form site's own files go. No URL path segment derived from an
// identifier starts with `_`, so this cannot collide with a page.
export const ASSETS_DIR = "_assets";
export const RUNTIME_SCRIPT = "form-site.js";
export const RUNTIME_STYLES = "form-site.css";
// The licenses of the software in the runtime, which its copies have to carry.
export const RUNTIME_LICENSES = "licenses.txt";
// Where each custom check a form uses is published, as `<check>.js`.
export const CHECKS_ASSETS_DIR = "checks";

export interface GenerateOptions {
  // Holds `site/` (the site definition and the form definitions), `data/*.yaml` (reference data files), and `checks/*.mjs`
  // (custom checks).
  inputDir: string;
  // Must not exist yet, or be empty.
  outDir: string;
  // The built form site runtime: the script and the styles.
  runtimeDir: string;
  // `<owner>/<name>`: the repository whose new-issue page the forms open
  // (decision 29), or what stands in for it (decision 66).
  repository: string | StandIn;
  // Passed to the linter (src/lint.ts).
  settle?: LintOptions["settle"];
}

export interface GeneratedSite {
  site: SiteDefinition;
  // By form ID.
  forms: ReadonlyMap<string, FormDefinition>;
}

// One page of the form site. `root` is the relative path from the page to the
// form site's base, so the same output works at any base path (decision 19).
// The breadcrumb trail, header, title, and description are written in the
// default locale, so the page is not empty while the runtime loads; the runtime
// redraws them in the display locale. A form page also holds the empty form area.
function pageHtml(
  root: string,
  lang: string,
  title: string,
  description: string | undefined,
  data: PageData,
): string {
  // Escaping `<` keeps `</script>` in a definition from closing the element.
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  const intro =
    description === undefined ? "" : `\n${descriptionHtml(description)}`;
  const trail = trailHtml(data.trail, title, lang);
  const formArea =
    data.kind === "form"
      ? `\n<div class="rif-form rif-loading" aria-busy="true"></div>`
      : "";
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
<main id="form-site">
<div class="rif-guide">${trail === "" ? "" : `\n${trail}`}
<header class="rif-header"><h1 class="rif-title">${escapeHtml(title)}</h1></header>${intro}
</div>
<div class="rif-work">${formArea}
</div>
</main>
<script type="application/json" id="form-site-data">${json}</script>
</body>
</html>
`;
}

// The runtime shows no description for a form whose description is blank.
function nonBlank(text: string | undefined): string | undefined {
  return text === undefined || text.trim() === "" ? undefined : text;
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
// directory index of its URL path (decision 19), the runtime files, and each
// custom check a form uses, copied byte for byte (docs/custom-checks.md).
// Resolves to the definitions it was generated from.
export async function generateSite({
  inputDir,
  outDir,
  runtimeDir,
  repository: target,
  settle,
}: GenerateOptions): Promise<GeneratedSite> {
  const repository =
    typeof target === "string" ? parseRepository(target) : target;
  // The definitions are checked by the linter, the one implementation of
  // their rules. Any error stops generation; warnings do not.
  const { findings, site, forms, checks } = await lintDefinitions(inputDir, {
    settle,
  });
  const errors = findings.filter((finding) => finding.severity === "error");
  if (errors.length > 0 || site === undefined) {
    throw new DefinitionError(errors.map(formatFinding).join("\n"));
  }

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

  // The trail of a page whose relative path to the form site's base is `root`.
  const trailOf = (root: string, leading: PlacedPage[]): Trail | undefined =>
    leading.length === 0
      ? undefined
      : {
          defaultLocale: site.defaultLocale,
          pages: leading.map(({ path, page }) => ({
            title: page.title,
            href: `${root}${path.map((segment) => `${segment}/`).join("")}`,
          })),
        };

  const placed = placePages(site);
  for (const { path, page, ancestors } of placed) {
    const root = "../".repeat(path.length);
    const data: NavigationData = {
      kind: "navigation",
      trail: trailOf(root, ancestors),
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
          // The linter reports a choice whose form does not exist.
          throw new Error(`unreachable: choice targets "${choice.form}"`);
        }
        return { label: choice.label, description: choice.description, href };
      }),
    };
    const title = localize(page.title, site.defaultLocale, site.defaultLocale);
    const description = localize(
      page.description,
      site.defaultLocale,
      site.defaultLocale,
    );
    pages.push({
      path,
      html: pageHtml(root, site.defaultLocale, title, description, data),
    });
  }

  // Check name -> the file it is copied from. A check no form uses is not
  // published.
  const published = new Map<string, string>();
  for (const [formId, definition] of forms) {
    const used = checksOf(definition).map((name) => {
      const check = checks.get(name);
      // The linter leaves out a form whose check cannot be used.
      if (check === undefined) throw new Error(`unreachable: check "${name}"`);
      published.set(name, check.file);
      return {
        name,
        url: `../../${ASSETS_DIR}/${CHECKS_ASSETS_DIR}/${name}.js`,
      };
    });
    const html = pageHtml(
      "../../",
      definition.defaultLocale,
      formTitle(definition),
      nonBlank(defaultText(definition.description)),
      {
        kind: "form",
        trail: trailOf("../../", pagesLeadingToForm(placed, formId)),
        definition,
        repository,
        checks: used,
      },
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
  for (const file of [RUNTIME_SCRIPT, RUNTIME_STYLES, RUNTIME_LICENSES]) {
    cpSync(join(runtimeDir, file), join(outDir, ASSETS_DIR, file));
  }
  if (published.size > 0) {
    const dir = join(outDir, ASSETS_DIR, CHECKS_ASSETS_DIR);
    mkdirSync(dir, { recursive: true });
    for (const [name, file] of published) {
      copyFileSync(file, join(dir, `${name}.js`));
    }
  }
  return { site, forms };
}
