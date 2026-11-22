// The skill's setup and update script (skills/rich-issue-forms/scripts/),
// run as the skill runs it: a Node.js command against a repository directory,
// with the release in the skill's assets/.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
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
  versionRecord,
} from "./vendored-files";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKILL = join(ROOT, "skills/rich-issue-forms");
const SCRIPT = join(SKILL, "scripts/vendored-files.mjs");
const ISSUE_CHECK_WORKFLOW =
  ".github/workflows/rich-issue-forms-issue-check.yml";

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
    if (!path.startsWith(".git/") && statSync(join(repo, path)).isFile()) {
      result[path] = sha256(path);
    }
  }
  return result;
}

// An installed older version: every file of the release with other content,
// a vendored file the release no longer ships, the version record, and
// definitions of the repository's own.
function installOlder(options: { issueCheck: boolean }): void {
  for (const path of Object.keys(release.files)) {
    if (path !== ISSUE_CHECK_WORKFLOW || options.issueCheck) {
      file(path, `old ${path}`);
    }
  }
  file(".github/rich-issue-forms/retired.js", "old");
  file(VERSION_RECORD, formatVersionRecord(versionRecord(repo, "0.0.1")));
  file("rich-issue-forms/site.yaml", "own site definition");
  file("rich-issue-forms/forms/mine.yaml", "own form");
  file("rich-issue-forms/data/list.yaml", "own data");
  file("rich-issue-forms/checks/check.mjs", "own check");
  file("rich-issue-forms/cases/mine.yaml", "own cases");
}

describe("setup", () => {
  it("installs the release without the issue check workflow and writes the starting definitions", () => {
    const result = run("setup", "--issue-check-workflow", "no");
    expect(result.status).toBe(0);
    expect(existsSync(join(repo, ISSUE_CHECK_WORKFLOW))).toBe(false);
    // The record is the one this repository's build writes for these files.
    const record = readFileSync(join(repo, VERSION_RECORD), "utf8");
    expect(record).toBe(
      formatVersionRecord(versionRecord(repo, release.version)),
    );
    const expected = { ...release.files };
    delete expected[ISSUE_CHECK_WORKFLOW];
    expect(JSON.parse(record).files).toEqual(expected);
    expect(snapshot("rich-issue-forms")).toEqual({
      "rich-issue-forms/site.yaml": expect.any(String),
      "rich-issue-forms/forms/example.yaml": expect.any(String),
    });
    expect(result.output).toContain("Issue check workflow: not installed");
  });

  it("installs the issue check workflow if chosen", () => {
    expect(run("setup", "--issue-check-workflow", "yes").status).toBe(0);
    const record = JSON.parse(
      readFileSync(join(repo, VERSION_RECORD), "utf8"),
    ) as VersionRecord;
    expect(record).toEqual(release);
    expect(sha256(ISSUE_CHECK_WORKFLOW)).toBe(
      release.files[ISSUE_CHECK_WORKFLOW],
    );
  });

  it("writes starting definitions that the vendored linter accepts", () => {
    run("setup", "--issue-check-workflow", "no");
    const lint = spawnSync(
      process.execPath,
      [
        join(repo, ".github/rich-issue-forms/lint-definitions.js"),
        join(repo, "rich-issue-forms"),
      ],
      { encoding: "utf8" },
    );
    expect(lint.stdout + lint.stderr).toBe("");
    expect(lint.status).toBe(0);
  });

  it("leaves an existing definitions directory alone", () => {
    file("rich-issue-forms/site.yaml", "own");
    expect(run("setup", "--issue-check-workflow", "no").status).toBe(0);
    expect(snapshot("rich-issue-forms")).toEqual({
      "rich-issue-forms/site.yaml": sha256("rich-issue-forms/site.yaml"),
    });
    expect(readFileSync(join(repo, "rich-issue-forms/site.yaml"), "utf8")).toBe(
      "own",
    );
  });

  it("refuses an installed repository and vendored files without a record, writing nothing", () => {
    run("setup", "--issue-check-workflow", "no");
    const installed = snapshot();
    const again = run("setup", "--issue-check-workflow", "yes");
    expect(again.status).toBe(1);
    expect(again.output).toContain("Use update instead");
    expect(snapshot()).toEqual(installed);

    rmSync(join(repo, VERSION_RECORD));
    const partial = snapshot();
    const result = run("setup", "--issue-check-workflow", "no");
    expect(result.status).toBe(1);
    expect(result.output).toContain(".github/rich-issue-forms/check-issue.js");
    expect(snapshot()).toEqual(partial);
  });

  it("requires the answer about the issue check workflow and the root of a working tree", () => {
    expect(run("setup").status).toBe(2);
    expect(snapshot()).toEqual({});
    rmSync(join(repo, ".git"), { recursive: true });
    expect(run("setup", "--issue-check-workflow", "no").status).toBe(2);
    expect(snapshot()).toEqual({});
  });
});

describe("update", () => {
  it("replaces the vendored files, removes retired ones, keeps the definitions byte-identical, and reports the versions", () => {
    installOlder({ issueCheck: false });
    const definitions = snapshot("rich-issue-forms");
    const own = "own workflow";
    file(".github/workflows/ci.yml", own);

    const result = run("update");
    expect(result.status).toBe(0);
    expect(result.output).toContain(
      `Updated rich-issue-forms from 0.0.1 to ${release.version}.`,
    );
    expect(result.output).toContain(".github/rich-issue-forms/retired.js");
    expect(snapshot("rich-issue-forms")).toEqual(definitions);
    expect(readFileSync(join(repo, ".github/workflows/ci.yml"), "utf8")).toBe(
      own,
    );
    expect(existsSync(join(repo, ".github/rich-issue-forms/retired.js"))).toBe(
      false,
    );
    // The issue check workflow stays not installed.
    expect(existsSync(join(repo, ISSUE_CHECK_WORKFLOW))).toBe(false);
    const record = readFileSync(join(repo, VERSION_RECORD), "utf8");
    expect(record).toBe(
      formatVersionRecord(versionRecord(repo, release.version)),
    );
    expect(JSON.parse(record).version).toBe(release.version);
  });

  it("keeps an installed issue check workflow installed", () => {
    installOlder({ issueCheck: true });
    expect(run("update").status).toBe(0);
    expect(sha256(ISSUE_CHECK_WORKFLOW)).toBe(
      release.files[ISSUE_CHECK_WORKFLOW],
    );
  });

  it("refuses to overwrite a modified, missing, or unlisted vendored file unless told to", () => {
    installOlder({ issueCheck: false });
    file(".github/rich-issue-forms/check-issue.js", "edited here");
    rmSync(join(repo, ".github/workflows/rich-issue-forms-deploy.yml"));
    file(".github/rich-issue-forms/notes.txt", "added here");
    const before = snapshot();

    const refused = run("update");
    expect(refused.status).toBe(1);
    expect(refused.output).toContain(
      "Locally modified vendored files:\n  .github/rich-issue-forms/check-issue.js",
    );
    expect(refused.output).toContain(
      "Vendored files missing:\n  .github/workflows/rich-issue-forms-deploy.yml",
    );
    expect(refused.output).toContain(".github/rich-issue-forms/notes.txt");
    expect(snapshot()).toEqual(before);

    const definitions = snapshot("rich-issue-forms");
    expect(run("update", "--overwrite-modified").status).toBe(0);
    expect(snapshot("rich-issue-forms")).toEqual(definitions);
    expect(existsSync(join(repo, ".github/rich-issue-forms/notes.txt"))).toBe(
      false,
    );
    expect(sha256(".github/rich-issue-forms/check-issue.js")).toBe(
      release.files[".github/rich-issue-forms/check-issue.js"],
    );
  });

  it("does nothing when the release is installed and unmodified", () => {
    run("setup", "--issue-check-workflow", "no");
    const before = snapshot();
    const result = run("update");
    expect(result.status).toBe(0);
    expect(result.output).toContain("Nothing to update");
    expect(snapshot()).toEqual(before);
  });

  it("refuses a downgrade and a repository without an installation", () => {
    expect(run("update").status).toBe(1);
    run("setup", "--issue-check-workflow", "no");
    const record = JSON.parse(
      readFileSync(join(repo, VERSION_RECORD), "utf8"),
    ) as VersionRecord;
    file(VERSION_RECORD, formatVersionRecord({ ...record, version: "99.0.0" }));
    const before = snapshot();
    const result = run("update");
    expect(result.status).toBe(1);
    expect(result.output).toContain("does not downgrade");
    expect(snapshot()).toEqual(before);
  });

  it("rejects a version record that lists a file outside the vendored paths, deleting nothing", () => {
    installOlder({ issueCheck: false });
    file("README.md", "own");
    const record = JSON.parse(
      readFileSync(join(repo, VERSION_RECORD), "utf8"),
    ) as VersionRecord;
    for (const path of [
      "README.md",
      ".github/rich-issue-forms/../../README.md",
    ]) {
      record.files = { ...record.files, [path]: sha256("README.md") };
      file(VERSION_RECORD, formatVersionRecord(record));
      const before = snapshot();
      const result = run("update", "--overwrite-modified");
      expect(result.status).toBe(2);
      expect(result.output).toContain("not a valid version record");
      expect(snapshot()).toEqual(before);
      delete record.files[path];
    }
  });
});

describe("update recovery and edge cases", () => {
  it("restores modified files of the installed version only when told to", () => {
    run("setup", "--issue-check-workflow", "no");
    file(".github/rich-issue-forms/generate-site.js", "edited here");
    expect(run("update").status).toBe(1);
    const result = run("update", "--overwrite-modified");
    expect(result.status).toBe(0);
    expect(result.output).toContain(
      `Restored rich-issue-forms ${release.version}.`,
    );
    expect(sha256(".github/rich-issue-forms/generate-site.js")).toBe(
      release.files[".github/rich-issue-forms/generate-site.js"],
    );
  });

  it("reinstalls a missing issue check workflow that the record lists", () => {
    installOlder({ issueCheck: true });
    rmSync(join(repo, ISSUE_CHECK_WORKFLOW));
    expect(run("update", "--overwrite-modified").status).toBe(0);
    expect(sha256(ISSUE_CHECK_WORKFLOW)).toBe(
      release.files[ISSUE_CHECK_WORKFLOW],
    );
  });

  it("keeps the old record when an update stops part way, so that it can be completed", () => {
    installOlder({ issueCheck: false });
    const record = readFileSync(join(repo, VERSION_RECORD), "utf8");
    const workflows = join(repo, ".github/workflows");
    rmSync(join(repo, ".github/workflows/rich-issue-forms-deploy.yml"));
    file(".github/workflows/rich-issue-forms-deploy.yml", "old");
    chmodSync(workflows, 0o555);
    try {
      expect(run("update", "--overwrite-modified").status).toBe(2);
    } finally {
      chmodSync(workflows, 0o755);
    }
    expect(readFileSync(join(repo, VERSION_RECORD), "utf8")).toBe(record);
    const status = run("status");
    expect(status.output).toContain("Installed: 0.0.1");
    expect(status.output).toContain("Locally modified vendored files");
    expect(run("update", "--overwrite-modified").status).toBe(0);
    expect(run("status").output).toContain(
      "Every vendored file matches the version record.",
    );
  });

  it("updates from a pre-release and rejects a version that is not SemVer", () => {
    installOlder({ issueCheck: false });
    const record = JSON.parse(
      readFileSync(join(repo, VERSION_RECORD), "utf8"),
    ) as VersionRecord;
    file(
      VERSION_RECORD,
      formatVersionRecord({ ...record, version: "1.0.0-01" }),
    );
    expect(run("update").status).toBe(2);
    file(
      VERSION_RECORD,
      formatVersionRecord({ ...record, version: `${release.version}-rc.1` }),
    );
    const result = run("update");
    expect(result.status).toBe(0);
    expect(result.output).toContain(
      `from ${release.version}-rc.1 to ${release.version}`,
    );
  });

  it("reports a dangling symbolic link as unlisted and does not write through a linked directory", () => {
    run("setup", "--issue-check-workflow", "no");
    symlinkSync(
      join(repo, "nowhere"),
      join(repo, ".github/rich-issue-forms/link"),
    );
    const status = run("status");
    expect(status.status).toBe(0);
    expect(status.output).toContain(".github/rich-issue-forms/link");

    const outside = mkdtempSync(join(tmpdir(), "skill-script-outside-"));
    try {
      rmSync(join(repo, ".github"), { recursive: true });
      symlinkSync(outside, join(repo, ".github"));
      expect(run("setup", "--issue-check-workflow", "no").status).toBe(2);
      expect(readdirSync(outside)).toEqual([]);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

describe("status", () => {
  it("reports what is installed and what was modified", () => {
    installOlder({ issueCheck: false });
    file(".github/rich-issue-forms/generate-site.js", "edited here");
    const result = run("status");
    expect(result.status).toBe(0);
    expect(result.output).toContain("Installed: 0.0.1");
    expect(result.output).toContain("Issue check workflow: not installed");
    expect(result.output).toContain(
      `Update: available (0.0.1 -> ${release.version})`,
    );
    expect(result.output).toContain(
      "Locally modified vendored files:\n  .github/rich-issue-forms/generate-site.js",
    );
  });
});
