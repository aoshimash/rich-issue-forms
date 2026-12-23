// The skill's instructions are SKILL.md and the files of operations/, which an
// agent reads when it needs them. These tests fail when one of them names a
// file, a section, or a program that the skill does not have, which the agent
// would find out only while it works for a user.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { anchors, links } from "./markdown-test-support";

const skill = fileURLToPath(
  new URL("../skills/rich-issue-forms/", import.meta.url),
);
const operations = readdirSync(join(skill, "operations")).map(
  (name) => `operations/${name}`,
);

function read(path: string): string {
  return readFileSync(join(skill, path), "utf8");
}

function headings(markdown: string): string[] {
  return [...markdown.matchAll(/^#{1,6} (.+)$/gm)].map((m) => m[1] ?? "");
}

it("links to every file of operations/ from SKILL.md, so that an agent finds each in one step", () => {
  expect(links(read("SKILL.md"))).toEqual(expect.arrayContaining(operations));
});

describe.each(["SKILL.md", ...operations])("%s", (document) => {
  const text = read(document);

  it("links only to files and sections that exist", () => {
    for (const target of links(text)) {
      const [path = "", anchor] = target.split("#");
      const file =
        path === ""
          ? join(skill, document)
          : resolve(join(skill, dirname(document)), path);
      expect(existsSync(file), target).toBe(true);
      if (anchor !== undefined) {
        expect(anchors(readFileSync(file, "utf8")), target).toContain(anchor);
      }
    }
  });

  it("names only format references that the skill carries", () => {
    for (const [path] of text.matchAll(/references\/[\w-]+\.md/g)) {
      expect(existsSync(join(skill, path)), path).toBe(true);
    }
  });

  it("runs only programs that the skill carries", () => {
    for (const [, name] of text.matchAll(/PROGRAMS\/([\w-]+\.js)/g)) {
      const path = `assets/rich-issue-forms/${name}`;
      expect(existsSync(join(skill, path)), path).toBe(true);
    }
  });
});

it("names only sections of the form definition reference that exist", () => {
  // `**Hide a field …** ("Dependent fields")` in the step that says how to
  // choose among the supported ways.
  const names = [
    ...read("operations/authoring.md").matchAll(/^ {3}- .*?\("([^"]+)"\)/gm),
  ].map((m) => m[1] ?? "");
  expect(names).toContain("Dependent fields");
  const sections = headings(read("references/form-definition.md"));
  for (const name of names) expect(sections).toContain(name);
});
