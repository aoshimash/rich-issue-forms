import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import type { PageData } from "./page-data";
import { DefinitionError } from "./site-definition";
import {
  generateSite,
  RUNTIME_LICENSES,
  RUNTIME_SCRIPT,
  RUNTIME_STYLES,
} from "./site-generator";
import { parseYaml } from "./yaml";

const sampleDir = fileURLToPath(
  new URL("../sample/rich-issue-forms", import.meta.url),
);

let work: string;
let runtimeDir: string;

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "site-generator-"));
  // Stands in for the built runtime, which these tests do not need.
  runtimeDir = join(work, "runtime");
  mkdirSync(runtimeDir);
  for (const file of [RUNTIME_SCRIPT, RUNTIME_STYLES, RUNTIME_LICENSES]) {
    writeFileSync(join(runtimeDir, file), "");
  }
});

const REPOSITORY = "octo-org/forms.site";

async function generate(
  inputDir = sampleDir,
  repository = REPOSITORY,
): Promise<string> {
  const outDir = join(work, "site");
  await generateSite({ inputDir, outDir, runtimeDir, repository });
  return outDir;
}

function pageData(html: string): PageData {
  const match = html.match(
    /<script type="application\/json" id="form-site-data">(.*)<\/script>/,
  );
  if (match?.[1] === undefined) throw new Error("no page data");
  return JSON.parse(match[1]) as PageData;
}

// Every reference a page makes: its assets, and its navigation links.
function references(html: string): string[] {
  const attributes = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(
    (m) => m[1] ?? "",
  );
  const data = pageData(html);
  const links =
    data.kind === "navigation" ? data.choices.map((choice) => choice.href) : [];
  return [...attributes, ...links];
}

const PAGES = [
  "",
  "infrastructure/",
  "infrastructure/environments/",
  "forms/new-environment/",
  "forms/dns-change/",
];

// The breadcrumb trail as written in a page: each link's text and target
// below the form site's base, and the current page.
function trailIn(outDir: string, path: string) {
  const html = readFileSync(join(outDir, path, "index.html"), "utf8");
  const nav = /<nav class="rif-trail".*<\/nav>/.exec(html)?.[0];
  if (nav === undefined) return undefined;
  const base = "https://example.test/sub/";
  return {
    links: [...nav.matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => [
      m[2],
      new URL(m[1] ?? "", new URL(path, base)).href.slice(base.length),
    ]),
    current: /aria-current="page">([^<]*)</.exec(nav)?.[1],
  };
}

describe("generateSite", () => {
  it("writes every navigation page and form as the index of its URL path", async () => {
    const outDir = await generate();
    for (const path of PAGES) {
      expect(existsSync(join(outDir, path, "index.html")), path).toBe(true);
    }
    expect(existsSync(join(outDir, "_assets", RUNTIME_SCRIPT))).toBe(true);
    expect(existsSync(join(outDir, "_assets", RUNTIME_STYLES))).toBe(true);
  });

  it.each(["https://example.test/", "https://example.test/sub/path/"])(
    "resolves every reference to a generated file under %s",
    async (base) => {
      const outDir = await generate();
      for (const path of PAGES) {
        const pageUrl = new URL(path, base);
        const html = readFileSync(join(outDir, path, "index.html"), "utf8");
        for (const reference of references(html)) {
          const target = new URL(reference, pageUrl);
          expect(target.href.startsWith(base), `${path} -> ${reference}`).toBe(
            true,
          );
          let file = join(
            outDir,
            decodeURIComponent(
              target.pathname.slice(new URL(base).pathname.length),
            ),
          );
          if (existsSync(file) && statSync(file).isDirectory())
            file = join(file, "index.html");
          expect(
            existsSync(file),
            `${path} -> ${reference} (${relative(outDir, file)})`,
          ).toBe(true);
        }
      }
    },
  );

  it("embeds the navigation page or the form for the runtime", async () => {
    const outDir = await generate();
    const top = pageData(readFileSync(join(outDir, "index.html"), "utf8"));
    expect(top).toMatchObject({
      kind: "navigation",
      defaultLocale: "en",
      locales: ["en", "ja"],
    });
    const form = pageData(
      readFileSync(join(outDir, "forms/new-environment/index.html"), "utf8"),
    );
    expect(form).toMatchObject({
      kind: "form",
      definition: { formId: "new-environment" },
    });
  });

  it("writes the header, title, and description into each page, so it is not empty while the runtime loads", async () => {
    const outDir = await generate();
    const top = readFileSync(join(outDir, "index.html"), "utf8");
    expect(top).toContain('<h1 class="rif-title">Requests</h1>');
    expect(top).toContain(
      '<div class="rif-description"><p>Choose what you need. Each choice leads to the right form.</p></div>',
    );
    const form = readFileSync(
      join(outDir, "forms/new-environment/index.html"),
      "utf8",
    );
    expect(form).toContain(
      '<h1 class="rif-title">Request a new environment</h1>',
    );
    expect(form).toContain(
      '<div class="rif-form rif-loading" aria-busy="true">',
    );
  });

  it("shows the pages that lead to a navigation page, and none on the top page", async () => {
    const outDir = await generate();
    expect(trailIn(outDir, "")).toBeUndefined();
    expect(trailIn(outDir, "infrastructure/")).toEqual({
      links: [["Requests", ""]],
      current: "Infrastructure requests",
    });
    expect(trailIn(outDir, "infrastructure/environments/")).toEqual({
      links: [
        ["Requests", ""],
        ["Infrastructure requests", "infrastructure/"],
      ],
      current: "Environment requests",
    });
  });

  it("shows the pages that lead to a form, in the form's default locale", async () => {
    // One choice targets this form, whose default locale is not the site's.
    expect(trailIn(await generate(), "forms/dns-change/")).toEqual({
      links: [
        ["依頼", ""],
        ["インフラの依頼", "infrastructure/"],
      ],
      current: "DNS レコードの変更依頼",
    });
  });

  it("shows the pages of its folder on a form that several choices target", async () => {
    // The page infrastructure/environments/ also leads to this form.
    expect(trailIn(await generate(), "forms/new-environment/")).toEqual({
      links: [
        ["Requests", ""],
        ["Infrastructure requests", "infrastructure/"],
      ],
      current: "Request a new environment",
    });
  });

  it("shows the pages of its folder on a form that no choice targets", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const file = join(inputDir, "site/_page.yaml");
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace(
        "form: bug-report",
        "form: dns-change",
      ),
    );
    const outDir = await generate(inputDir);
    expect(trailIn(outDir, "forms/bug-report/")?.links).toEqual([
      ["Requests", ""],
    ]);
  });

  it("copies each custom check a form uses byte for byte, and lists it in the form page", async () => {
    const outDir = await generate();
    expect(
      readFileSync(join(outDir, "_assets/checks/network-range.js")),
    ).toEqual(readFileSync(join(sampleDir, "checks/network-range.mjs")));
    const form = pageData(
      readFileSync(join(outDir, "forms/new-environment/index.html"), "utf8"),
    );
    expect(form).toMatchObject({
      checks: [
        { name: "network-range", url: "../../_assets/checks/network-range.js" },
      ],
    });
  });

  it("does not publish a check no form uses", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    writeFileSync(
      join(inputDir, "checks/spare.mjs"),
      "export default () => true;\n",
    );
    const outDir = await generate(inputDir);
    expect(readdirSync(join(outDir, "_assets/checks"))).toEqual([
      "dns-record-value.js",
      "network-range.js",
    ]);
  });

  it("publishes no checks directory for forms without checks", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    rmSync(join(inputDir, "checks"), { recursive: true });
    for (const name of ["new-environment", "dns-change"]) {
      const form = join(inputDir, `site/infrastructure/${name}.yaml`);
      writeFileSync(
        form,
        readFileSync(form, "utf8").replace(
          /\n {8}validators:\n {10}- type: check\n(?: {12}.*\n)+(?: {14}.*\n)*/,
          "\n",
        ),
      );
    }
    const outDir = await generate(inputDir);
    expect(existsSync(join(outDir, "_assets/checks"))).toBe(false);
    expect(
      pageData(
        readFileSync(join(outDir, "forms/new-environment/index.html"), "utf8"),
      ),
    ).toMatchObject({ checks: [] });
  });

  it("writes the reference data rows into the form page as choices", async () => {
    const outDir = await generate();
    const html = readFileSync(
      join(outDir, "forms/new-environment/index.html"),
      "utf8",
    );
    const data = pageData(html);
    if (data.kind !== "form") throw new Error("not a form page");
    const fields = (
      data.definition.pages as { elements: Record<string, unknown>[] }[]
    ).flatMap((page) => page.elements);
    const byName = (name: string) => fields.find((f) => f.name === name);
    const rows = (name: string) =>
      (
        parseYaml(
          readFileSync(join(sampleDir, `data/${name}.yaml`), "utf8"),
        ) as {
          choices: unknown[];
        }
      ).choices;
    expect(byName("region")?.choices).toEqual(rows("regions"));
    expect(byName("zone")?.choices).toEqual(rows("zones"));
    expect(byName("zone")?.choicesVisibleIf).toBe("{region} = {$item.region}");
    // Nothing for the page to request at input time: no field names a file
    // or a URL for its choices, and no data file is published.
    for (const field of fields) {
      expect(field).not.toHaveProperty("referenceData");
      expect(field).not.toHaveProperty("choicesByUrl");
    }
    expect(html).not.toMatch(/zones\.yaml|regions\.yaml/);
    expect(existsSync(join(outDir, "data"))).toBe(false);
  });

  it("writes the reference data of the input directory it is given", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const file = join(inputDir, "data/zones.yaml");
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace("default: Zone 6", "default: Zone 7"),
    );
    const data = pageData(
      readFileSync(
        join(await generate(inputDir), "forms/new-environment/index.html"),
        "utf8",
      ),
    );
    expect(JSON.stringify(data)).toContain('"default":"Zone 7"');
  });

  it("rejects reference data the linter reports an error for", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    writeFileSync(join(inputDir, "data/zones.yaml"), "defaultLocale: en\n");
    await expect(generate(inputDir)).rejects.toThrow(/missing-key/);
  });

  it("rejects a choice whose form does not exist", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const file = join(inputDir, "site/_page.yaml");
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace("form: bug-report", "form: missing"),
    );
    await expect(generate(inputDir)).rejects.toThrow(DefinitionError);
  });

  it("rejects two form definitions with the same form ID", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    cpSync(
      join(inputDir, "site/infrastructure/new-environment.yaml"),
      join(inputDir, "site/new-environment.yaml"),
    );
    await expect(generate(inputDir)).rejects.toThrow(DefinitionError);
  });

  it("rejects a form definition the linter reports an error for", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const form = join(inputDir, "site/infrastructure/new-environment.yaml");
    writeFileSync(
      form,
      readFileSync(form, "utf8").replace("type: comment", "type: rating"),
    );
    await expect(generate(inputDir)).rejects.toThrow(/unsupported-field-type/);
  });

  it.each([
    ["no title", ""],
    ["a blank title", 'title: " "\n'],
  ])("generates a form with %s, headed by its form ID", async (_, title) => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const form = join(inputDir, "site/bug-report.yaml");
    writeFileSync(
      form,
      readFileSync(form, "utf8").replace(/^title:\n(?: {2}.*\n)+/m, title),
    );
    const html = readFileSync(
      join(await generate(inputDir), "forms/bug-report/index.html"),
      "utf8",
    );
    expect(html).toContain('<h1 class="rif-title">bug-report</h1>');
    expect(html).toContain("<title>bug-report</title>");
  });

  it("refuses an output directory that is not empty", async () => {
    const outDir = await generate();
    await expect(
      generateSite({
        inputDir: sampleDir,
        outDir,
        runtimeDir,
        repository: REPOSITORY,
      }),
    ).rejects.toThrow(/not empty/);
  });

  it("gives each form the repository whose new-issue page it opens", async () => {
    const html = readFileSync(
      join(await generate(), "forms/new-environment/index.html"),
      "utf8",
    );
    expect(pageData(html)).toMatchObject({
      kind: "form",
      repository: { owner: "octo-org", name: "forms.site" },
    });
  });

  it.each([
    "octo-org",
    "octo-org/forms/extra",
    "octo-org/..",
    "octo-org/forms?labels=bug",
    "-octo/forms",
    "",
  ])("rejects the repository %j and writes nothing", async (repository) => {
    await expect(generate(sampleDir, repository)).rejects.toThrow(
      /not a repository in the form <owner>\/<name>/,
    );
    expect(existsSync(join(work, "site"))).toBe(false);
  });

  it("keeps text from closing the data element", async () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const site = readFileSync(join(inputDir, "site/_page.yaml"), "utf8");
    writeFileSync(
      join(inputDir, "site/_page.yaml"),
      site.replace("default: Requests", 'default: "</script><b>x"'),
    );
    const html = readFileSync(
      join(await generate(inputDir), "index.html"),
      "utf8",
    );
    expect(html).not.toContain("</script><b>");
    expect(html).toContain(
      '<h1 class="rif-title">&lt;/script&gt;&lt;b&gt;x</h1>',
    );
    expect(pageData(html)).toMatchObject({
      title: { default: "</script><b>x" },
    });
  });
});
