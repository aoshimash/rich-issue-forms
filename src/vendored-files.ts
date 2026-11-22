// The vendored files of a repository and their version record, and the
// skill's copy of a release (decision 31). Used by this repository's build and
// CI through scripts/vendored-files.ts; not part of any vendored file.
//
// Imports only Node.js built-in modules, so that Node.js runs it from source.
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";

export const VENDORED_DIR = ".github/rich-issue-forms";
export const VERSION_RECORD = `${VENDORED_DIR}/version.json`;
export const WORKFLOWS_DIR = ".github/workflows";
// The vendored workflows a repository may have; the issue check workflow is
// installed only if the maintainer chooses it (SPEC 6.6).
export const VENDORED_WORKFLOWS = [
  "rich-issue-forms-deploy.yml",
  "rich-issue-forms-issue-check.yml",
];
// The skill's copy of the latest release. Its paths have no leading dot:
// `rich-issue-forms/` is placed at `.github/rich-issue-forms/` and
// `workflows/` at `.github/workflows/`.
export const SKILL_ASSETS = "skills/rich-issue-forms/assets";

export interface VersionRecord {
  version: string;
  files: Record<string, string>;
}

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// Every file under `dir`, as paths relative to `root` with `/` separators.
function filesUnder(root: string, dir: string): string[] {
  const absolute = join(root, dir);
  if (!existsSync(absolute)) {
    return [];
  }
  return readdirSync(absolute, { recursive: true, encoding: "utf8" })
    .filter((name) => statSync(join(absolute, name)).isFile())
    .map((name) => relative(root, join(absolute, name)).split(sep).join("/"));
}

// The version record of the vendored files under `root`: every file of the
// vendored directory except the record itself, and the vendored workflows
// that exist, each with the SHA-256 of its content.
export function versionRecord(root: string, version: string): VersionRecord {
  const paths = [
    ...filesUnder(root, VENDORED_DIR).filter((path) => path !== VERSION_RECORD),
    ...VENDORED_WORKFLOWS.map((name) => `${WORKFLOWS_DIR}/${name}`).filter(
      (path) => existsSync(join(root, path)),
    ),
  ].sort();
  const files: Record<string, string> = {};
  for (const path of paths) {
    files[path] = sha256(join(root, path));
  }
  return { version, files };
}

export function formatVersionRecord(record: VersionRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`;
}

// Where the skill keeps a vendored file of a repository.
export function assetPath(path: string): string {
  if (path.startsWith(".github/")) {
    return `${SKILL_ASSETS}/${path.slice(".github/".length)}`;
  }
  throw new Error(`not a vendored path: ${path}`);
}

function readRecord(root: string): VersionRecord {
  return JSON.parse(
    readFileSync(join(root, VERSION_RECORD), "utf8"),
  ) as VersionRecord;
}

// Replaces the skill's assets with a copy of the version record and every
// file it lists: the copy a release makes.
export function copyRelease(root: string): void {
  const record = readRecord(root);
  rmSync(join(root, SKILL_ASSETS), { recursive: true, force: true });
  for (const path of [VERSION_RECORD, ...Object.keys(record.files)]) {
    const asset = join(root, assetPath(path));
    mkdirSync(dirname(asset), { recursive: true });
    cpSync(join(root, path), asset);
  }
}

// The differences between the skill's assets and the vendored files committed
// under `root`, one message each; empty if the assets are a byte-identical
// copy of the version record and every file it lists.
export function releaseDifferences(root: string): string[] {
  const recordPath = join(root, VERSION_RECORD);
  if (!existsSync(recordPath)) {
    return [`${VERSION_RECORD} does not exist`];
  }
  const record = readRecord(root);
  const expected = [VERSION_RECORD, ...Object.keys(record.files)];
  const differences: string[] = [];
  for (const path of expected) {
    const asset = assetPath(path);
    if (!existsSync(join(root, asset))) {
      differences.push(`${asset} is missing (copy of ${path})`);
    } else if (sha256(join(root, asset)) !== sha256(join(root, path))) {
      differences.push(`${asset} differs from ${path}`);
    }
  }
  const copies = new Set(expected.map(assetPath));
  for (const asset of filesUnder(root, SKILL_ASSETS)) {
    if (!copies.has(asset)) {
      differences.push(`${asset} is not a vendored file of this repository`);
    }
  }
  return differences;
}
