// The skill's setup and update script (skills/rich-issue-forms/scripts/),
// run as the skill runs it: a Node.js command against a repository directory,
// with the release in the skill's assets/.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  formatVersionRecord,
  VERSION_RECORD,
  type VersionRecord,
} from "./prebuilt-files";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKILL = join(ROOT, "skills/rich-issue-forms");
const SCRIPT = join(SKILL, "scripts/installation.mjs");
const DEPLOY_WORKFLOW = ".github/workflows/rich-issue-forms-deploy.yml";
const CHECK_WORKFLOW = ".github/workflows/rich-issue-forms-check.yml";
const ISSUE_CHECK_WORKFLOW =
  ".github/workflows/rich-issue-forms-issue-check.yml";
const COPY_DIR = ".github/rich-issue-forms";

const release = JSON.parse(
  readFileSync(join(SKILL, "assets/rich-issue-forms/version.json"), "utf8"),
) as VersionRecord;

let repo: string;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "skill-script-"));
  mkdirSync(join(repo, ".git"));
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

function run(...args: string[]): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [SCRIPT, ...args, repo], {
    encoding: "utf8",
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

function file(path: string, content: string): void {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), content);
}

function read(path: string): string {
  return readFileSync(join(repo, path), "utf8");
}

// The references to actions of rich-issue-forms in a file, as action@ref.
function references(path: string): string[] {
  return [
    ...read(path).matchAll(
      /uses: aoshimash\/rich-issue-forms\/actions\/(\S+)/g,
    ),
  ].map((match) => match[1] ?? "");
}

function sha256(path: string): string {
  return createHash("sha256")
    .update(readFileSync(join(repo, path)))
    .digest("hex");
}

// Every file of the repository except .git, with the SHA-256 of its content.
function snapshot(dir = ""): Record<string, string> {
  const result: Record<string, string> = {};
  const absolute = join(repo, dir);
  if (!existsSync(absolute)) {
    return result;
  }
  for (const name of readdirSync(absolute, {
    recursive: true,
    encoding: "utf8",
  })) {
    const path = relative(repo, join(absolute, name)).split(sep).join("/");
    if (!path.startsWith(".git/") && lstatSync(join(repo, path)).isFile()) {
      result[path] = sha256(path);
    }
  }
  return result;
}

// An installation by a release that copied the prebuilt files: scripts, the
// workflows that ran them, the version record, and definitions of the
// repository's own.
function installCopy(options: { issueCheck: boolean }): void {
  const paths = [
    `${COPY_DIR}/generate-site.js`,
    `${COPY_DIR}/form-site/form-site.js`,
    DEPLOY_WORKFLOW,
    ...(options.issueCheck ? [ISSUE_CHECK_WORKFLOW] : []),
  ];
  const files: Record<string, string> = {};
  for (const path of paths) {
    file(path, `old ${path}`);
    files[path] = sha256(path);
  }
  writeRecord({ version: "0.0.1", files });
  file("rich-issue-forms/site/_page.yaml", "own site definition");
  file("rich-issue-forms/site/mine.yaml", "own form");
  file("rich-issue-forms/checks/check.mjs", "own check");
}

function writeRecord(record: VersionRecord): void {
  file(VERSION_RECORD, formatVersionRecord(record));
}

// Names `ref` in every reference to an action of rich-issue-forms.
function reference(path: string, ref: string): void {
  file(
    path,
    read(path).replaceAll(
      /(rich-issue-forms\/actions\/[a-z-]+)@\S+/g,
      `$1@${ref}`,
    ),
  );
}

describe("status", () => {
  it("says whether the definitions are in the layout of an earlier release", () => {
    expect(run("status").output).toContain(
      "Definitions: rich-issue-forms/site/_page.yaml does not exist",
    );
    file("rich-issue-forms/site.yaml", "own");
    file("rich-issue-forms/forms/mine.yaml", "own form");
    expect(run("status").output).toContain(
      "Definitions: rich-issue-forms/site.yaml and rich-issue-forms/forms, in the layout of an earlier release",
    );
  });
});

describe("setup", () => {
  it("writes workflows that run the release's actions, and the starting definitions, and nothing else", () => {
    const result = run("setup", "--issue-check-workflow", "no");
    expect(result.status).toBe(0);
    expect(result.output).toContain("Issue check workflow: not installed");
    expect(Object.keys(snapshot()).sort()).toEqual([
      CHECK_WORKFLOW,
      DEPLOY_WORKFLOW,
      "rich-issue-forms/site/_page.yaml",
      "rich-issue-forms/site/example.yaml",
    ]);
    expect(references(DEPLOY_WORKFLOW)).toEqual([
      `generate-site@v${release.version}`,
    ]);
    expect(references(CHECK_WORKFLOW)).toEqual([
      `check-definitions@v${release.version}`,
    ]);
  });

  it("installs the issue check workflow if chosen", () => {
    expect(run("setup", "--issue-check-workflow", "yes").status).toBe(0);
    expect(references(ISSUE_CHECK_WORKFLOW)).toEqual([
      `check-issue@v${release.version}`,
    ]);
    expect(run("status").output).toContain("Issue check workflow: installed");
  });

  it("writes starting definitions that the linter accepts", () => {
    run("setup", "--issue-check-workflow", "no");
    const lint = spawnSync(
      process.execPath,
      [
        // The next release's assets: the skill's own are the last release's.
        fileURLToPath(
          new URL(
            "../.github/rich-issue-forms/lint-definitions.js",
            import.meta.url,
          ),
        ),
        "rich-issue-forms",
      ],
      { cwd: repo, encoding: "utf8" },
    );
    expect(lint.stdout + lint.stderr).toBe("");
    expect(lint.status).toBe(0);
  });

  it("leaves an existing definitions directory alone", () => {
    file("rich-issue-forms/site/_page.yaml", "own");
    expect(run("setup", "--issue-check-workflow", "no").status).toBe(0);
    expect(Object.keys(snapshot("rich-issue-forms"))).toEqual([
      "rich-issue-forms/site/_page.yaml",
    ]);
    expect(read("rich-issue-forms/site/_page.yaml")).toBe("own");
  });

  it("refuses an installed repository and files in its way, writing nothing", () => {
    run("setup", "--issue-check-workflow", "no");
    const installed = snapshot();
    const again = run("setup", "--issue-check-workflow", "yes");
    expect(again.status).toBe(1);
    expect(again.output).toContain("Use update instead");
    expect(snapshot()).toEqual(installed);

    file(DEPLOY_WORKFLOW, "own workflow");
    file(CHECK_WORKFLOW, "own workflow");
    const own = snapshot();
    const result = run("setup", "--issue-check-workflow", "no");
    expect(result.status).toBe(1);
    expect(result.output).toContain(DEPLOY_WORKFLOW);
    expect(snapshot()).toEqual(own);
  });

  it("requires the answer about the issue check workflow and the root of a working tree", () => {
    expect(run("setup").status).toBe(2);
    expect(snapshot()).toEqual({});
    rmSync(join(repo, ".git"), { recursive: true });
    expect(run("setup", "--issue-check-workflow", "no").status).toBe(2);
    expect(snapshot()).toEqual({});
  });

  it("does not write through a linked directory", () => {
    const outside = mkdtempSync(join(tmpdir(), "skill-script-outside-"));
    try {
      symlinkSync(outside, join(repo, ".github"));
      expect(run("setup", "--issue-check-workflow", "no").status).toBe(2);
      expect(readdirSync(outside)).toEqual([]);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

describe("update of the references", () => {
  it("changes only the version of the actions, in every workflow that names one", () => {
    run("setup", "--issue-check-workflow", "yes");
    // The maintainer's own changes to a workflow, and a workflow of their own.
    file(DEPLOY_WORKFLOW, `${read(DEPLOY_WORKFLOW)}# own comment\n`);
    file(
      ".github/workflows/own.yaml",
      `steps:\n  - uses: "aoshimash/rich-issue-forms/actions/check-definitions@v0.0.1" # own\n  - uses: actions/checkout@v0.0.1\n`,
    );
    const updated = snapshot();
    const own = read(".github/workflows/own.yaml");
    for (const path of [
      DEPLOY_WORKFLOW,
      CHECK_WORKFLOW,
      ISSUE_CHECK_WORKFLOW,
    ]) {
      reference(path, "v0.0.1");
    }
    expect(run("status").output).toContain(
      `Update: available (to ${release.version})`,
    );

    const result = run("update");
    expect(result.status).toBe(0);
    expect(result.output).toContain(
      `Updated rich-issue-forms from 0.0.1 to ${release.version}.`,
    );
    expect(read(".github/workflows/own.yaml")).toBe(
      own.replace(
        "check-definitions@v0.0.1",
        `check-definitions@v${release.version}`,
      ),
    );
    expect(snapshot()).toEqual({
      ...updated,
      ".github/workflows/own.yaml": sha256(".github/workflows/own.yaml"),
    });
  });

  it("does nothing when the release is installed", () => {
    run("setup", "--issue-check-workflow", "no");
    const before = snapshot();
    const result = run("update");
    expect(result.status).toBe(0);
    expect(result.output).toContain("Nothing to update");
    expect(run("status").output).toContain("Update: none (same version)");
    expect(snapshot()).toEqual(before);
  });

  it.each([
    ["a newer version", "v99.0.0", "does not downgrade"],
    ["a commit", "6d22064686beedb5a86ab105ffe582c1abc33db7", "by hand"],
    ["a moving tag", "v0", "by hand"],
  ])("refuses %s, writing nothing", (_name, ref, message) => {
    run("setup", "--issue-check-workflow", "no");
    reference(DEPLOY_WORKFLOW, "v0.0.1");
    reference(CHECK_WORKFLOW, ref);
    const before = snapshot();
    const result = run("update");
    expect(result.status).toBe(1);
    expect(result.output).toContain(message);
    expect(result.output).toContain(`check-definitions@${ref}`);
    expect(snapshot()).toEqual(before);
  });

  it("refuses a repository without an installation", () => {
    const result = run("update");
    expect(result.status).toBe(1);
    expect(result.output).toContain("Use setup instead");
  });
});

describe("update of a copy", () => {
  it("replaces the copied files with the workflows, and keeps everything else byte-identical", () => {
    installCopy({ issueCheck: false });
    const definitions = snapshot("rich-issue-forms");
    file(".github/workflows/ci.yml", "own workflow");
    expect(run("status").output).toContain(
      "Installed: 0.0.1 (as copied files)",
    );

    const result = run("update");
    expect(result.status).toBe(0);
    expect(result.output).toContain(
      `Updated rich-issue-forms from 0.0.1 to ${release.version}.`,
    );
    expect(snapshot("rich-issue-forms")).toEqual(definitions);
    expect(read(".github/workflows/ci.yml")).toBe("own workflow");
    expect(existsSync(join(repo, COPY_DIR))).toBe(false);
    // The issue check workflow stays not installed.
    expect(existsSync(join(repo, ISSUE_CHECK_WORKFLOW))).toBe(false);
    expect(references(DEPLOY_WORKFLOW)).toEqual([
      `generate-site@v${release.version}`,
    ]);
    expect(references(CHECK_WORKFLOW)).toEqual([
      `check-definitions@v${release.version}`,
    ]);
    expect(run("update").output).toContain("Nothing to update");
  });

  it("keeps an installed issue check workflow installed", () => {
    installCopy({ issueCheck: true });
    expect(run("update").status).toBe(0);
    expect(references(ISSUE_CHECK_WORKFLOW)).toEqual([
      `check-issue@v${release.version}`,
    ]);
  });

  it("refuses to delete or overwrite a modified, missing, or unlisted file unless told to", () => {
    installCopy({ issueCheck: false });
    file(`${COPY_DIR}/generate-site.js`, "edited here");
    rmSync(join(repo, DEPLOY_WORKFLOW));
    file(`${COPY_DIR}/notes.txt`, "added here");
    symlinkSync(join(repo, "nowhere"), join(repo, `${COPY_DIR}/link`));
    file(CHECK_WORKFLOW, "own workflow");
    const before = snapshot();

    const refused = run("update");
    expect(refused.status).toBe(1);
    for (const path of [
      `${COPY_DIR}/generate-site.js`,
      DEPLOY_WORKFLOW,
      `${COPY_DIR}/notes.txt`,
      `${COPY_DIR}/link`,
      CHECK_WORKFLOW,
    ]) {
      expect(refused.output).toContain(`  ${path}\n`);
    }
    expect(snapshot()).toEqual(before);

    expect(run("update", "--overwrite-modified").status).toBe(0);
    expect(existsSync(join(repo, COPY_DIR))).toBe(false);
    expect(references(CHECK_WORKFLOW)).toHaveLength(1);
  });

  it("can be completed after it stopped part way", () => {
    installCopy({ issueCheck: false });
    const record = read(VERSION_RECORD);
    // A directory at a workflow's path cannot be replaced by a file.
    mkdirSync(join(repo, CHECK_WORKFLOW, "in-the-way"), { recursive: true });
    expect(run("update", "--overwrite-modified").status).toBe(2);
    expect(read(VERSION_RECORD)).toBe(record);
    rmSync(join(repo, CHECK_WORKFLOW), { recursive: true });
    expect(run("status").output).toContain(
      "Installed: 0.0.1 (as copied files)",
    );
    expect(run("update").status).toBe(1);
    expect(run("update", "--overwrite-modified").status).toBe(0);
    expect(existsSync(join(repo, COPY_DIR))).toBe(false);
  });

  it("refuses a downgrade and a version that is not SemVer", () => {
    installCopy({ issueCheck: false });
    const record = JSON.parse(read(VERSION_RECORD)) as VersionRecord;
    writeRecord({ ...record, version: "99.0.0" });
    const before = snapshot();
    const result = run("update");
    expect(result.status).toBe(1);
    expect(result.output).toContain("does not downgrade");
    expect(snapshot()).toEqual(before);
    writeRecord({ ...record, version: "1.0.0-01" });
    expect(run("update").status).toBe(2);
  });

  it("rejects a version record that lists a file outside the copied paths, deleting nothing", () => {
    installCopy({ issueCheck: false });
    file("README.md", "own");
    const record = JSON.parse(read(VERSION_RECORD)) as VersionRecord;
    for (const path of ["README.md", `${COPY_DIR}/../../README.md`]) {
      writeRecord({
        ...record,
        files: { ...record.files, [path]: sha256("README.md") },
      });
      const before = snapshot();
      const result = run("update", "--overwrite-modified");
      expect(result.status).toBe(2);
      expect(result.output).toContain("not a valid version record");
      expect(snapshot()).toEqual(before);
    }
  });
});
