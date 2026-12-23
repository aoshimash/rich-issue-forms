// The prebuilt Node.js programs run from a directory that holds only the
// prebuilt files, on a repository that holds only the definitions, with
// nothing to install (decisions 14 and 51).
import { spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

let programs: string;
let repository: string;

beforeAll(() => {
  programs = mkdtempSync(join(tmpdir(), "prebuilt-programs-"));
  cpSync(join(root, ".github/rich-issue-forms"), programs, { recursive: true });
  repository = mkdtempSync(join(tmpdir(), "prebuilt-programs-repository-"));
  for (const path of [".github/ISSUE_TEMPLATE", "rich-issue-forms"]) {
    cpSync(join(root, "sample", path), join(repository, path), {
      recursive: true,
    });
  }
});

afterAll(() => {
  rmSync(programs, { recursive: true, force: true });
  rmSync(repository, { recursive: true, force: true });
});

function run(program: string, args: string[]) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [join(programs, program), ...args],
    { cwd: repository, encoding: "utf8", timeout: 20_000 },
  );
  return { status, stdout, stderr };
}

describe("a repository with only the definitions", () => {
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
    for (const file of ["form-site.js", "licenses.txt"]) {
      expect(existsSync(join(repository, "site/_assets", file)), file).toBe(
        true,
      );
    }
  });

  it("allows warnings, and not errors, with --allow-warnings", () => {
    // A reference data file that no form uses is a warning.
    writeFileSync(
      join(repository, "rich-issue-forms/data/unused.yaml"),
      "defaultLocale: en\nchoices:\n  - value: a\n    text: A\n",
    );
    const lint = (...args: string[]) =>
      run("lint-definitions.js", [...args, "rich-issue-forms"]);
    expect(lint().status).toBe(1);
    const allowed = lint("--allow-warnings");
    expect(allowed.stdout).toContain("0 error(s), 1 warning(s)");
    expect(allowed.status).toBe(0);

    appendFileSync(
      join(repository, "rich-issue-forms/site/bug-report.yaml"),
      "\nnotAProperty: 1\n",
    );
    expect(lint("--allow-warnings").status).toBe(1);
    expect(lint("--no-such-option").status).toBe(2);
  });
});

describe("try.mjs", () => {
  // What it prints until the preview is ready, started from another directory.
  async function output(...args: string[]): Promise<string> {
    const child = spawn(process.execPath, [join(root, "try.mjs"), ...args], {
      cwd: tmpdir(),
    });
    let printed = "";
    try {
      for await (const chunk of child.stdout) {
        printed += chunk;
        if (printed.includes("Press Ctrl+C to stop.")) break;
      }
    } finally {
      child.kill();
    }
    return printed;
  }

  it("previews the sample forms, and sends nothing to GitHub", async () => {
    const printed = await output();
    expect(printed).toMatch(
      /sample\/rich-issue-forms at http:\/\/127\.0\.0\.1:\d+\//,
    );
    expect(printed).toContain("Nothing is sent to GitHub.");
  }, 20_000);

  it("opens the new-issue page of a repository that is named", async () => {
    expect(await output("octo-org/forms")).toContain(
      "the real new-issue page of octo-org/forms",
    );
  }, 20_000);
});
