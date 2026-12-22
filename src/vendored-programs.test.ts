// The vendored Node.js programs run in a repository that holds the vendored
// files and the definitions, and nothing to install (decision 14).
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

let repository: string;

beforeAll(() => {
  repository = mkdtempSync(join(tmpdir(), "vendored-programs-"));
  for (const path of [
    ".github/rich-issue-forms",
    ".github/ISSUE_TEMPLATE",
    "rich-issue-forms",
  ]) {
    cpSync(join(root, path), join(repository, path), { recursive: true });
  }
});

afterAll(() => rmSync(repository, { recursive: true, force: true }));

function run(program: string, args: string[]) {
  const { status, stderr } = spawnSync(
    process.execPath,
    [`.github/rich-issue-forms/${program}`, ...args],
    { cwd: repository, encoding: "utf8", timeout: 20_000 },
  );
  return { status, stderr };
}

describe("a repository with only the vendored files and the definitions", () => {
  it("runs the linter", () => {
    const { status, stderr } = run("lint-definitions.js", ["rich-issue-forms"]);
    expect(stderr).toBe("");
    expect(status).toBe(0);
  });

  it("runs the issue check", () => {
    const { status } = run("check-issue.js", [
      "rich-issue-forms",
      join(root, "fixtures/sample-form-bodies/every-field-filled.md"),
    ]);
    expect(status).toBe(0);
  });

  it("runs the site generator, which copies the form site runtime", () => {
    const { status } = run("generate-site.js", [
      "rich-issue-forms",
      "site",
      "octo-org/forms",
    ]);
    expect(status).toBe(0);
    expect(existsSync(join(repository, "site/_assets/form-site.js"))).toBe(
      true,
    );
  });
});
