import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registeredAttributes } from "./form";
import { newIssueUrl } from "./new-issue";
import {
  isDefinitionChange,
  PAGE_FILES,
  type Preview,
  previewAdditions,
  startPreview,
} from "./preview";
import {
  COMMENTS_PATH,
  EVENTS_PATH,
  MENU_MAP_PATH,
  NEW_ISSUE_PATH,
} from "./preview-notice";
import {
  generateSite,
  RUNTIME_LICENSES,
  RUNTIME_SCRIPT,
  RUNTIME_STYLES,
} from "./site-generator";

const sampleDir = fileURLToPath(
  new URL("../sample/rich-issue-forms", import.meta.url),
);
const REPOSITORY = "octo-org/forms";
const FORM = join("site", "infrastructure", "new-environment.yaml");
const ZONES = join("data", "zones.yaml");

let work: string;
let inputDir: string;
let runtimeDir: string;
let preview: Preview | undefined;
const logs: string[] = [];

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "preview-test-"));
  inputDir = join(work, "definitions");
  cpSync(sampleDir, inputDir, { recursive: true });
  // Stands in for the built runtime, which these tests do not need.
  runtimeDir = join(work, "runtime");
  mkdirSync(runtimeDir);
  writeFileSync(join(runtimeDir, RUNTIME_SCRIPT), "// runtime");
  writeFileSync(join(runtimeDir, RUNTIME_STYLES), "");
  for (const file of Object.values(PAGE_FILES))
    writeFileSync(join(runtimeDir, file), `/* ${file} */`);
  writeFileSync(join(runtimeDir, RUNTIME_LICENSES), "");
  logs.length = 0;
});

afterEach(async () => {
  await preview?.close();
  preview = undefined;
});

async function start(port = 0, comments?: string): Promise<Preview> {
  preview = await startPreview({
    inputDir,
    runtimeDir,
    repository: REPOSITORY,
    port,
    comments,
    log: (message) => logs.push(message),
  });
  return preview;
}

// The build numbers the preview announces, as an open page receives them.
async function openEvents(base: string) {
  const controller = new AbortController();
  const response = await fetch(new URL(EVENTS_PATH, base), {
    signal: controller.signal,
  });
  expect(response.headers.get("content-type")).toBe("text/event-stream");
  const reader = response.body
    ?.pipeThrough(new TextDecoderStream())
    .getReader();
  if (reader === undefined) throw new Error("no body");
  let buffer = "";
  return {
    async next(): Promise<string> {
      for (;;) {
        const end = buffer.indexOf("\n\n");
        if (end >= 0) {
          const event = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          return event.replace(/^data: /, "");
        }
        const { value, done } = await reader.read();
        if (done) throw new Error("events ended");
        buffer += value;
      }
    },
    close: () => controller.abort(),
  };
}

// A request with a path and headers exactly as given, which fetch would
// normalize or refuse.
function rawGet(
  base: string,
  path: string,
  headers: Record<string, string> = {},
): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = new URL(base);
    request(
      { host: url.hostname, port: url.port, path, headers },
      (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      },
    )
      .on("error", reject)
      .end();
  });
}

function previewDirs(): string[] {
  return readdirSync(tmpdir()).filter((name) =>
    name.startsWith("rich-issue-forms-preview-"),
  );
}

describe("isDefinitionChange", () => {
  it.each([
    "site",
    join("site", "_page.yaml"),
    join("site", "infrastructure", "a.yaml"),
    "data",
    join("data", "regions.yaml"),
    "checks",
    join("checks", "network-range.mjs"),
    "schemas",
    join("schemas", "request.json"),
  ])("counts %s", (path) => {
    expect(isDefinitionChange(path)).toBe(true);
  });

  it.each([
    "README.md",
    "site.yaml",
    "sitex",
    "checksx",
    "schemasx",
    join(".git", "index"),
  ])("ignores %s", (path) => {
    expect(isDefinitionChange(path)).toBe(false);
  });

  it("counts a change without a path", () => {
    expect(isDefinitionChange(null)).toBe(true);
  });
});

describe("startPreview", () => {
  it("serves the form site on 127.0.0.1 with the preview additions", async () => {
    const { url } = await start();
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    const response = await fetch(new URL("forms/new-environment/", url));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain(previewAdditions(REPOSITORY, 1));
    expect(html).toContain("https://github.com/octo-org/forms/issues");
    expect(html).toContain('id="form-site-data"');
    const script = await fetch(new URL("_assets/form-site.js", url));
    expect(script.headers.get("content-type")).toMatch(/^text\/javascript/);
    expect(await script.text()).toBe("// runtime");
  });

  it("without a repository, hands the issue over to a page of its own", async () => {
    preview = await startPreview({ inputDir, runtimeDir, port: 0, log() {} });
    const { url } = preview;
    const form = await (
      await fetch(new URL("forms/new-environment/", url))
    ).text();
    expect(form).toContain("Nothing is sent to GitHub.");
    expect(form).not.toContain("https://github.com");
    const page = JSON.parse(
      /id="form-site-data"[^>]*>([^<]*)</.exec(form)?.[1] ?? "",
    );
    const issue = await fetch(
      new URL(newIssueUrl(page.repository, "New: web", "### A"), url),
    );
    expect(issue.status).toBe(200);
    expect(await issue.text()).toContain("/_preview/page.js");
  });

  it("with a repository, has no page in place of GitHub's", async () => {
    const { url } = await start();
    expect((await fetch(new URL(NEW_ISSUE_PATH, url))).status).toBe(404);
  });

  it("does not add the preview additions to a generated site", async () => {
    const outDir = join(work, "site");
    await generateSite({
      inputDir,
      outDir,
      runtimeDir,
      repository: REPOSITORY,
    });
    const html = readFileSync(join(outDir, "index.html"), "utf8");
    expect(html).not.toContain("_preview");
    expect(html).not.toContain("rich-issue-forms-preview");
    expect(readdirSync(join(outDir, "_assets")).sort()).toEqual([
      "checks",
      RUNTIME_STYLES,
      RUNTIME_SCRIPT,
      RUNTIME_LICENSES,
    ]);
  });

  it("answers as a static host does, and only to itself", async () => {
    const { url } = await start();
    const redirect = await fetch(new URL("forms/new-environment", url), {
      redirect: "manual",
    });
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get("location")).toBe("/forms/new-environment/");
    expect((await fetch(new URL("forms/none/", url))).status).toBe(404);
    expect(await rawGet(url, "/../../etc/passwd")).toBe(404);
    expect(await rawGet(url, "/%2e%2e/%2e%2e/etc/passwd")).toBe(404);
    expect(await rawGet(url, "/.//forms")).toBe(404);
    // Paths the file system refuses do not stop the preview.
    expect(await rawGet(url, "/%00")).toBe(500);
    expect(await rawGet(url, `/${"a".repeat(300)}`)).toBe(500);
    expect((await fetch(url)).status).toBe(200);
    const port = new URL(url).port;
    expect(await rawGet(url, "/", { Host: `localhost:${port}` })).toBe(200);
    expect(await rawGet(url, "/", { Host: `attacker.example:${port}` })).toBe(
      403,
    );
    expect((await fetch(url, { method: "POST" })).status).toBe(405);
  });

  it("serves the menu map, and the script and styles of its additions", async () => {
    const { url } = await start();
    const map = await fetch(new URL(MENU_MAP_PATH, url));
    expect(map.status).toBe(200);
    const html = await map.text();
    expect(html).toContain(previewAdditions(REPOSITORY, 1));
    expect(html).toContain('"formId":"new-environment"');
    for (const [path, file] of Object.entries(PAGE_FILES)) {
      expect(html).toContain(`"${path}"`);
      const response = await fetch(new URL(path, url));
      expect(response.headers.get("content-type")).toMatch(
        /^text\/(css|javascript)/,
      );
      expect(await response.text()).toBe(`/* ${file} */`);
    }
  });

  describe("comments", () => {
    const comment = {
      path: "/forms/new-environment/",
      part: "field",
      label: "Stage",
      form: "new-environment",
      field: "stage",
      comment: "Show all three",
    };
    const post = (url: string, body: string, origin = new URL(url).origin) =>
      fetch(new URL(COMMENTS_PATH, url), {
        method: "POST",
        headers: { Origin: origin },
        body,
      });

    it("adds a comment from its own page to the file", async () => {
      const file = join(work, "comments.jsonl");
      const { url } = await start(0, file);
      expect(await (await fetch(url)).text()).toContain("data-takes-comments");
      expect(readFileSync(file, "utf8")).toBe("");
      expect((await post(url, JSON.stringify(comment))).status).toBe(204);
      const line = JSON.stringify({ id: 1, ...comment });
      expect(readFileSync(file, "utf8")).toBe(`${line}\n`);
      expect(logs.at(-1)).toBe(`Comment: ${line}`);
    });

    it("refuses other origins, and what is not a comment", async () => {
      const file = join(work, "comments.jsonl");
      const { url } = await start(0, file);
      const text = JSON.stringify(comment);
      expect((await post(url, text, "https://attacker.example")).status).toBe(
        403,
      );
      expect((await post(url, text, "null")).status).toBe(403);
      expect((await post(url, "{")).status).toBe(400);
      await expect(
        post(url, JSON.stringify({ ...comment, comment: "x".repeat(30_000) })),
      ).rejects.toThrow();
      expect(readFileSync(file, "utf8")).toBe("");
    });

    it("takes none without a file", async () => {
      const { url } = await start();
      expect(await (await fetch(url)).text()).not.toContain(
        "data-takes-comments",
      );
      expect((await post(url, JSON.stringify(comment))).status).toBe(400);
    });

    it("fails to start with a file it cannot write", async () => {
      const before = previewDirs().length;
      await expect(start(0, join(work, "none", "file"))).rejects.toThrow(
        /ENOENT/,
      );
      expect(previewDirs().length).toBe(before);
    });
  });

  it("regenerates and announces a new build when a form definition changes", async () => {
    const { url } = await start();
    const events = await openEvents(url);
    try {
      expect(await events.next()).toBe("1");
      const file = join(inputDir, FORM);
      writeFileSync(
        file,
        readFileSync(file, "utf8").replace(
          "default: Request a new environment",
          "default: Request a changed environment",
        ),
      );
      expect(await events.next()).toBe("2");
      const html = await (
        await fetch(new URL("forms/new-environment/", url))
      ).text();
      expect(html).toContain("Request a changed environment");
      expect(html).toContain('data-build="2"');
    } finally {
      events.close();
    }
  });

  it("regenerates when reference data changes", async () => {
    const { url } = await start();
    const events = await openEvents(url);
    try {
      expect(await events.next()).toBe("1");
      const file = join(inputDir, ZONES);
      writeFileSync(
        file,
        readFileSync(file, "utf8").replace(
          "default: Zone 1",
          "default: Zone One",
        ),
      );
      expect(await events.next()).toBe("2");
      const html = await (
        await fetch(new URL("forms/new-environment/", url))
      ).text();
      expect(html).toContain("Zone One");
    } finally {
      events.close();
    }
  });

  it("regenerates when a custom check changes, and serves the changed check", async () => {
    const { url } = await start();
    const events = await openEvents(url);
    try {
      expect(await events.next()).toBe("1");
      const file = join(inputDir, "checks/network-range.mjs");
      writeFileSync(file, "export default 1;\n");
      expect(await events.next()).toBe("2");
      const page = await fetch(new URL("forms/new-environment/", url));
      expect(page.status).toBe(500);
      expect(await page.text()).toContain("check-not-a-function");
      writeFileSync(file, "export default () => true;\n");
      expect(await events.next()).toBe("3");
      const check = await fetch(
        new URL("_assets/checks/network-range.js", url),
      );
      expect(check.headers.get("content-type")).toMatch(/^text\/javascript/);
      expect(await check.text()).toBe("export default () => true;\n");
    } finally {
      events.close();
    }
  });

  // The linter does not count attribute names that the form model registered
  // earlier in the same process as the library's own. The preview lints again
  // on every change, so its findings must not depend on earlier builds.
  it("reports reference data findings after earlier regenerations", async () => {
    const current = await start();
    await current.regenerate();
    await current.regenerate();
    expect(current.error).toBeUndefined();
    const events = await openEvents(current.url);
    try {
      expect(await events.next()).toBe("3");
      const file = join(inputDir, ZONES);
      const original = readFileSync(file, "utf8");

      writeFileSync(file, original.replaceAll("    region:", "    area:"));
      expect(await events.next()).toBe("4");
      expect(current.error).toContain("unknown-attribute");

      writeFileSync(file, original.replaceAll("    region:", "    owner:"));
      expect(await events.next()).toBe("5");
      expect(current.error).toContain("invalid-attribute-name");

      writeFileSync(file, original);
      expect(await events.next()).toBe("6");
      expect(current.error).toBeUndefined();
      // Generating a site never builds the form model, which is what
      // registers attributes.
      expect(registeredAttributes.size).toBe(0);
    } finally {
      events.close();
    }
  });

  it("does not regenerate for a file that is not a definition", async () => {
    const current = await start();
    writeFileSync(join(inputDir, "notes.txt"), "not a definition");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(current.build).toBe(1);
  });

  it("shows definition errors in place of every page, and recovers", async () => {
    const current = await start();
    const events = await openEvents(current.url);
    try {
      expect(await events.next()).toBe("1");
      const file = join(inputDir, FORM);
      const original = readFileSync(file, "utf8");
      writeFileSync(file, `${original}\nelements: 3\n`);
      expect(await events.next()).toBe("2");
      expect(current.error).toContain("unsupported-property");
      expect(logs.at(-1)).toContain("unsupported-property");
      const response = await fetch(
        new URL("forms/new-environment/", current.url),
      );
      expect(response.status).toBe(500);
      const html = await response.text();
      expect(html).toContain("The form site cannot be generated");
      expect(html).toContain("unsupported-property");
      // The error page reloads too, so the page recovers on the next build.
      expect(html).toContain('data-build="2"');
      // It has the form site's styles, although no site was generated.
      expect(html).toContain('href="/_assets/form-site.css"');
      const styles = await fetch(new URL("_assets/form-site.css", current.url));
      expect(styles.status).toBe(200);
      expect(styles.headers.get("content-type")).toContain("text/css");

      writeFileSync(file, original);
      expect(await events.next()).toBe("3");
      expect(current.error).toBeUndefined();
      expect(
        (await fetch(new URL("forms/new-environment/", current.url))).status,
      ).toBe(200);
    } finally {
      events.close();
    }
  });

  it("starts with definition errors", async () => {
    writeFileSync(join(inputDir, "site/_page.yaml"), "title: [");
    const current = await start();
    expect(current.error).toContain("yaml-syntax");
    expect((await fetch(current.url)).status).toBe(500);
  });

  it("removes its generated sites when closed", async () => {
    const before = previewDirs().length;
    const current = await start();
    expect(previewDirs().length).toBe(before + 1);
    await current.regenerate();
    await current.close();
    preview = undefined;
    expect(previewDirs().length).toBe(before);
  });

  it("fails on a port in use, leaving nothing behind", async () => {
    const first = await start();
    const before = previewDirs().length;
    await expect(
      startPreview({
        inputDir,
        runtimeDir,
        repository: REPOSITORY,
        port: Number(new URL(first.url).port),
        log: () => {},
      }),
    ).rejects.toThrow(/EADDRINUSE/);
    expect(previewDirs().length).toBe(before);
  });
});
