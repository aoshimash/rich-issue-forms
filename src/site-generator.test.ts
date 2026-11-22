import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import type { PageData } from "./page-data";
import { DefinitionError } from "./site-definition";
import { generateSite, RUNTIME_SCRIPT, RUNTIME_STYLES } from "./site-generator";
import { parseYaml } from "./yaml";

const sampleDir = fileURLToPath(
  new URL("../rich-issue-forms", import.meta.url),
);

let work: string;
let runtimeDir: string;

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "site-generator-"));
  // Stands in for the built runtime, which these tests do not need.
  runtimeDir = join(work, "runtime");
  mkdirSync(runtimeDir);
  for (const file of [RUNTIME_SCRIPT, RUNTIME_STYLES]) {
    writeFileSync(join(runtimeDir, file), "");
  }
});

const REPOSITORY = "octo-org/forms.site";

function generate(inputDir = sampleDir, repository = REPOSITORY): string {
  const outDir = join(work, "site");
  generateSite({ inputDir, outDir, runtimeDir, repository });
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
];

describe("generateSite", () => {
  it("writes every navigation page and form as the index of its URL path", () => {
    const outDir = generate();
    for (const path of PAGES) {
      expect(existsSync(join(outDir, path, "index.html")), path).toBe(true);
    }
    expect(existsSync(join(outDir, "_assets", RUNTIME_SCRIPT))).toBe(true);
    expect(existsSync(join(outDir, "_assets", RUNTIME_STYLES))).toBe(true);
  });

  it.each(["https://example.test/", "https://example.test/sub/path/"])(
    "resolves every reference to a generated file under %s",
    (base) => {
      const outDir = generate();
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

  it("embeds the navigation page or the form for the runtime", () => {
    const outDir = generate();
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

  it("writes the reference data rows into the form page as choices", () => {
    const outDir = generate();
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

  it("writes the reference data of the input directory it is given", () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const file = join(inputDir, "data/zones.yaml");
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace("default: Zone 6", "default: Zone 7"),
    );
    const data = pageData(
      readFileSync(
        join(generate(inputDir), "forms/new-environment/index.html"),
        "utf8",
      ),
    );
    expect(JSON.stringify(data)).toContain('"default":"Zone 7"');
  });

  it("rejects reference data the linter reports an error for", () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    writeFileSync(join(inputDir, "data/zones.yaml"), "defaultLocale: en\n");
    expect(() => generate(inputDir)).toThrow(/missing-key/);
  });

  it("rejects a choice whose form does not exist", () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    writeFileSync(
      join(inputDir, "site.yaml"),
      "defaultLocale: en\ntop:\n  title: t\n  description: d\n  choices:\n    - label: x\n      form: missing\n",
    );
    expect(() => generate(inputDir)).toThrow(DefinitionError);
  });

  it("rejects two form definitions with the same form ID", () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    cpSync(
      join(inputDir, "forms/new-environment.yaml"),
      join(inputDir, "forms/copy.yaml"),
    );
    expect(() => generate(inputDir)).toThrow(DefinitionError);
  });

  it("rejects a form definition the linter reports an error for", () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const form = join(inputDir, "forms/new-environment.yaml");
    writeFileSync(
      form,
      readFileSync(form, "utf8").replace("type: comment", "type: rating"),
    );
    expect(() => generate(inputDir)).toThrow(/unsupported-field-type/);
  });

  it("refuses an output directory that is not empty", () => {
    const outDir = generate();
    expect(() =>
      generateSite({
        inputDir: sampleDir,
        outDir,
        runtimeDir,
        repository: REPOSITORY,
      }),
    ).toThrow(/not empty/);
  });

  it("gives each form the repository whose new-issue page it opens", () => {
    const html = readFileSync(
      join(generate(), "forms/new-environment/index.html"),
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
  ])("rejects the repository %j and writes nothing", (repository) => {
    expect(() => generate(sampleDir, repository)).toThrow(
      /not a repository in the form <owner>\/<name>/,
    );
    expect(existsSync(join(work, "site"))).toBe(false);
  });

  it("keeps text from closing the data element", () => {
    const inputDir = join(work, "input");
    cpSync(sampleDir, inputDir, { recursive: true });
    const site = readFileSync(join(inputDir, "site.yaml"), "utf8");
    writeFileSync(
      join(inputDir, "site.yaml"),
      site.replace("default: Requests", 'default: "</script><b>x"'),
    );
    const html = readFileSync(join(generate(inputDir), "index.html"), "utf8");
    expect(html).not.toContain("</script><b>");
    expect(pageData(html)).toMatchObject({
      title: { default: "</script><b>x" },
    });
  });
});
