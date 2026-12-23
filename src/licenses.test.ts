// The license texts that copies of the project carry (decision 31):
// public/licenses.txt goes into the prebuilt files and every form site.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8");

const licenses = read("public/licenses.txt");

it("has the project's own license in every place that is copied alone", () => {
  expect(read("skills/rich-issue-forms/LICENSE")).toBe(read("LICENSE"));
  expect(licenses).toContain(read("LICENSE"));
});

// The versions are named so that an upgrade fails here until someone has
// checked the license texts of the new version and what it includes.
it("names every dependency in the prebuilt files at its version", () => {
  const { dependencies } = JSON.parse(read("package.json")) as {
    dependencies: Record<string, string>;
  };
  for (const [name, version] of Object.entries(dependencies)) {
    expect(licenses).toContain(`${name} ${version}`);
  }
});
