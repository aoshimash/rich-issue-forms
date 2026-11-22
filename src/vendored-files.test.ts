import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  copyRelease,
  formatReferences,
  formatVersionRecord,
  referencePath,
  releaseDifferences,
  VERSION_RECORD,
  versionRecord,
} from "./vendored-files";

let root: string;

function file(path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function sha256(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

// A repository with two vendored scripts, the deploy workflow, and a workflow
// of its own, with its version record written.
function repository(): void {
  root = mkdtempSync(join(tmpdir(), "vendored-files-"));
  file(".github/rich-issue-forms/generate-site.js", "generator");
  file(".github/rich-issue-forms/form-site/form-site.js", "runtime");
  file(".github/workflows/rich-issue-forms-deploy.yml", "deploy");
  file(".github/workflows/ci.yml", "own");
  file("docs/form-definition.md", "form definition");
  file("docs/lint-rules.md", "lint rules");
  file("docs/decisions.md", "decisions");
  file("docs/images/diagram.md", "not directly in docs");
  file(VERSION_RECORD, formatVersionRecord(versionRecord(root, "1.2.3")));
}

// The skill's assets as a release copies them, written independently of
// copyRelease.
function release(): void {
  cpSync(
    join(root, ".github/rich-issue-forms"),
    join(root, "skills/rich-issue-forms/assets/rich-issue-forms"),
    { recursive: true },
  );
  file(
    "skills/rich-issue-forms/assets/workflows/rich-issue-forms-deploy.yml",
    "deploy",
  );
  file(
    "skills/rich-issue-forms/references/form-definition.md",
    "form definition",
  );
  file("skills/rich-issue-forms/references/lint-rules.md", "lint rules");
}

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("versionRecord", () => {
  it("lists the vendored directory and the vendored workflows that exist, with their SHA-256, and not itself", () => {
    repository();
    expect(versionRecord(root, "1.2.3")).toEqual({
      version: "1.2.3",
      files: {
        ".github/rich-issue-forms/form-site/form-site.js": sha256("runtime"),
        ".github/rich-issue-forms/generate-site.js": sha256("generator"),
        ".github/workflows/rich-issue-forms-deploy.yml": sha256("deploy"),
      },
    });
  });

  it("lists the issue check workflow only if it exists", () => {
    repository();
    file(".github/workflows/rich-issue-forms-issue-check.yml", "check");
    expect(Object.keys(versionRecord(root, "1.2.3").files)).toContain(
      ".github/workflows/rich-issue-forms-issue-check.yml",
    );
  });
});

describe("copyRelease", () => {
  it("copies the format references, and not the decisions, a subdirectory, or a file that is not Markdown", () => {
    repository();
    file("docs/notes.txt", "not Markdown");
    file("skills/rich-issue-forms/references/stale.md", "x");
    copyRelease(root);
    expect(
      readdirSync(join(root, "skills/rich-issue-forms/references")).sort(),
    ).toEqual(["form-definition.md", "lint-rules.md"]);
    expect(formatReferences(root)).toEqual([
      "docs/form-definition.md",
      "docs/lint-rules.md",
    ]);
  });
});

describe("referencePath", () => {
  it("refuses a path outside docs/", () => {
    expect(() => referencePath("README.md")).toThrow("not a format reference");
  });
});

describe("releaseDifferences", () => {
  it("finds none in a byte-identical copy", () => {
    repository();
    release();
    expect(releaseDifferences(root)).toEqual([]);
  });

  it("finds none after copyRelease, which also removes a stale asset", () => {
    repository();
    file("skills/rich-issue-forms/assets/rich-issue-forms/stale.js", "x");
    copyRelease(root);
    expect(releaseDifferences(root)).toEqual([]);
  });

  it("reports a changed, a missing, and an extra asset", () => {
    repository();
    release();
    file(
      "skills/rich-issue-forms/assets/rich-issue-forms/generate-site.js",
      "older generator",
    );
    rmSync(
      join(
        root,
        "skills/rich-issue-forms/assets/workflows/rich-issue-forms-deploy.yml",
      ),
    );
    file("skills/rich-issue-forms/assets/rich-issue-forms/stale.js", "x");
    expect(releaseDifferences(root)).toEqual([
      "skills/rich-issue-forms/assets/rich-issue-forms/generate-site.js differs from .github/rich-issue-forms/generate-site.js",
      "skills/rich-issue-forms/assets/workflows/rich-issue-forms-deploy.yml is missing (copy of .github/workflows/rich-issue-forms-deploy.yml)",
      "skills/rich-issue-forms/assets/rich-issue-forms/stale.js is not a vendored file of this repository",
    ]);
  });

  it("reports a changed, a missing, and an extra reference", () => {
    repository();
    release();
    file("skills/rich-issue-forms/references/form-definition.md", "older");
    rmSync(join(root, "skills/rich-issue-forms/references/lint-rules.md"));
    file("skills/rich-issue-forms/references/decisions.md", "decisions");
    expect(releaseDifferences(root)).toEqual([
      "skills/rich-issue-forms/references/form-definition.md differs from docs/form-definition.md",
      "skills/rich-issue-forms/references/lint-rules.md is missing (copy of docs/lint-rules.md)",
      "skills/rich-issue-forms/references/decisions.md is not a format reference of this repository",
    ]);
  });

  it("reports a missing docs directory", () => {
    repository();
    release();
    rmSync(join(root, "docs"), { recursive: true });
    expect(releaseDifferences(root)).toEqual([
      "docs does not exist",
      "skills/rich-issue-forms/references/form-definition.md is not a format reference of this repository",
      "skills/rich-issue-forms/references/lint-rules.md is not a format reference of this repository",
    ]);
  });

  it("reports a copy of a version record that differs", () => {
    repository();
    release();
    file(VERSION_RECORD, formatVersionRecord(versionRecord(root, "1.2.4")));
    expect(releaseDifferences(root)).toEqual([
      "skills/rich-issue-forms/assets/rich-issue-forms/version.json differs from .github/rich-issue-forms/version.json",
    ]);
  });
});
