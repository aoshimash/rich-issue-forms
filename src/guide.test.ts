// The guides in docs/guide/ and the README describe how to use the project and
// link to the format references, the samples, and the prebuilt commands
// instead of restating them. These tests fail when one of those links, paths,
// commands, or quoted excerpts no longer matches the repository, so that the
// guides cannot drift from what they point to.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FIELD_TYPES, type FormDefinition } from "./definition";
import { parseYaml } from "./yaml";

const root = fileURLToPath(new URL("..", import.meta.url));
const GUIDE_DIR = "docs/guide";
// A repository of its own, so that its emitted issue templates are not offered
// on this repository's new-issue page.
const SAMPLE_REPOSITORY = "sample";
const SAMPLE_DIR = `${SAMPLE_REPOSITORY}/rich-issue-forms`;

const guides = readdirSync(join(root, GUIDE_DIR))
  .filter((name) => name.endsWith(".md"))
  .map((name) => `${GUIDE_DIR}/${name}`)
  .sort();
const documents = ["README.md", ...guides];

function read(path: string): string {
  return readFileSync(join(root, path), "utf8");
}

// The text outside fenced code blocks, and the fenced code blocks with their
// info strings.
function split(text: string): {
  prose: string;
  blocks: { info: string; lines: string[] }[];
} {
  const prose: string[] = [];
  const blocks: { info: string; lines: string[] }[] = [];
  let open: {
    fence: string;
    indent: string;
    block: (typeof blocks)[0];
  } | null = null;
  for (const line of text.split("\n")) {
    if (open === null) {
      const start = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
      if (start !== null) {
        const block = { info: (start[3] ?? "").trim(), lines: [] };
        blocks.push(block);
        open = { fence: start[2] ?? "", indent: start[1] ?? "", block };
      } else {
        prose.push(line);
      }
    } else if (line.trim() === open.fence) {
      open = null;
    } else {
      open.block.lines.push(
        line.startsWith(open.indent) ? line.slice(open.indent.length) : line,
      );
    }
  }
  return { prose: prose.join("\n"), blocks };
}

// GitHub's anchor for a heading: lowercase, punctuation other than hyphens
// and underscores removed, spaces replaced by hyphens, and a suffix -1, -2, …
// for repeated headings.
function anchors(markdown: string): Set<string> {
  const seen = new Map<string, number>();
  const result = new Set<string>();
  for (const line of split(markdown).prose.split("\n")) {
    const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading === null) continue;
    const base = (heading[1] ?? "")
      .toLowerCase()
      .replace(/<[^>]*>/g, "")
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/ /g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    result.add(count === 0 ? base : `${base}-${count}`);
  }
  return result;
}

// Relative link targets in Markdown links and HTML src attributes.
function links(markdown: string): string[] {
  const { prose } = split(markdown);
  const targets = [
    ...[...prose.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1] ?? ""),
    ...[...prose.matchAll(/\ssrc="([^"]+)"/g)].map((m) => m[1] ?? ""),
  ];
  return targets.filter((target) => !/^[a-z]+:/i.test(target));
}

describe.each(documents)("%s", (document) => {
  const text = read(document);

  it.each(links(text))("links to %s, which exists", (target) => {
    const [path = "", anchor] = target.split("#");
    const file =
      path === ""
        ? join(root, document)
        : resolve(join(root, dirname(document)), path);
    expect(existsSync(file), `${relative(root, file)} does not exist`).toBe(
      true,
    );
    if (anchor !== undefined) {
      expect(statSync(file).isFile()).toBe(true);
      expect(anchors(readFileSync(file, "utf8"))).toContain(anchor);
    }
  });

  it("runs only prebuilt commands that exist", () => {
    for (const match of text.matchAll(
      /node (?:"\$PROGRAMS|\.github\/rich-issue-forms)\/([\w-]+\.js)/g,
    )) {
      const path = `.github/rich-issue-forms/${match[1]}`;
      expect(existsSync(join(root, path)), path).toBe(true);
    }
  });

  it("runs only npm scripts that exist", () => {
    const { scripts } = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>;
    };
    for (const match of text.matchAll(/npm run ([\w-]+)/g)) {
      expect(Object.keys(scripts)).toContain(match[1]);
    }
  });

  it("starts only workflows that the skill installs and that can be started", () => {
    for (const match of text.matchAll(/gh workflow run ([\w.-]+)/g)) {
      const path = `skills/rich-issue-forms/templates/workflows/${match[1]}`;
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(parseYaml(read(path))).toHaveProperty("on.workflow_dispatch");
    }
  });

  it("names only sample files that exist", () => {
    for (const match of split(text).prose.matchAll(
      /`(rich-issue-forms\/[\w./-]+\.(?:yaml|mjs))`/g,
    )) {
      const path = match[1] ?? "";
      if (path.includes("<")) continue;
      expect(existsSync(join(root, SAMPLE_REPOSITORY, path)), path).toBe(true);
    }
  });
});

// Every file under the sample definitions, as lines.
function sampleFiles(): { path: string; lines: string[] }[] {
  const files: { path: string; lines: string[] }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else files.push({ path, lines: read(path).split("\n") });
    }
  };
  walk(SAMPLE_DIR);
  return files;
}

// Whether `excerpt` is a run of consecutive lines of `lines`, with the same
// indentation removed from every line that is not empty.
function contains(lines: string[], excerpt: string[]): boolean {
  for (let i = 0; i + excerpt.length <= lines.length; i++) {
    const first = lines[i] ?? "";
    const head = excerpt[0] ?? "";
    if (!first.endsWith(head)) continue;
    const indent = first.slice(0, first.length - head.length);
    if (indent.trim() !== "") continue;
    if (
      excerpt.every((line, j) =>
        line === "" ? lines[i + j] === "" : lines[i + j] === indent + line,
      )
    ) {
      return true;
    }
  }
  return false;
}

describe.each(guides)("YAML in %s", (guide) => {
  const blocks = split(read(guide)).blocks.filter(
    (block) => block.info === "yaml",
  );

  it.each(blocks.map((block) => [block.lines[0], block.lines]))(
    "is an excerpt of a sample file: %s",
    (_, lines) => {
      const files = sampleFiles();
      expect(
        files.some((file) => contains(file.lines, lines as string[])),
        `not found verbatim in ${SAMPLE_DIR}/:\n${(lines as string[]).join("\n")}`,
      ).toBe(true);
    },
  );
});

describe("README.md", () => {
  // `npx skills` installs the default branch when no version is named
  // (docs/decisions.md, decision 62).
  it("installs the skill of this release with the commands the setup guide gives", () => {
    const { version } = JSON.parse(read("package.json")) as { version: string };
    const install = (path: string) =>
      split(read(path))
        .blocks.flatMap((block) => block.lines)
        .filter((line) => /^(npx skills add|gh skill install) /.test(line));
    expect(install("README.md")).toEqual([
      `npx skills add aoshimash/rich-issue-forms@v${version}`,
      "gh skill install aoshimash/rich-issue-forms rich-issue-forms",
    ]);
    expect(install(`${GUIDE_DIR}/set-up.md`)).toEqual(install("README.md"));
  });
});

// How to add a type: README.md, "Changing the source".
describe("docs/guide/field-types.md", () => {
  const { pages } = parseYaml(
    read(`${SAMPLE_DIR}/site/field-types.yaml`),
  ) as FormDefinition;
  const fields = pages.flatMap((page) => page.elements);
  const names = fields.map((field) => field.name).sort();

  it("has a field of every type in its sample form", () => {
    expect(new Set(fields.map((field) => field.type))).toEqual(
      new Set(FIELD_TYPES),
    );
  });

  it("shows the picture of every field of the sample form", () => {
    const shown = links(read(`${GUIDE_DIR}/field-types.md`)).flatMap(
      (target) =>
        /^\.\.\/images\/field-types\/(.+)\.png$/.exec(target)?.[1] ?? [],
    );
    expect(shown.sort()).toEqual(names);
  });

  it("has no picture of a field that is gone", () => {
    const pictures = readdirSync(join(root, "docs/images/field-types"));
    expect(pictures.sort()).toEqual(names.map((name) => `${name}.png`).sort());
  });
});
