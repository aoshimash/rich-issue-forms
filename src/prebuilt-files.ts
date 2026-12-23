// The prebuilt files and their version record, and the skill's copy of a
// release (decision 31). Used by this repository's build and CI through
// scripts/prebuilt-files.ts; not part of any prebuilt file.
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

export const PREBUILT_DIR = ".github/rich-issue-forms";
export const VERSION_RECORD = `${PREBUILT_DIR}/version.json`;
// The skill's copy of the latest release: `.github/rich-issue-forms/` is
// `rich-issue-forms/` there, without a leading dot.
export const SKILL_ASSETS = "skills/rich-issue-forms/assets";
// The format references (every Markdown file directly in `docs/` except the
// design decisions), and the skill's copy of them as of the latest release,
// which the skill's authoring instructions point to (decision 39).
export const FORMAT_REFERENCES_DIR = "docs";
export const NOT_A_FORMAT_REFERENCE = "decisions.md";
export const SKILL_REFERENCES = "skills/rich-issue-forms/references";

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

// The version record of the prebuilt files under `root`: every file of the
// prebuilt directory except the record itself, with the SHA-256 of its
// content.
export function versionRecord(root: string, version: string): VersionRecord {
  const paths = filesUnder(root, PREBUILT_DIR)
    .filter((path) => path !== VERSION_RECORD)
    .sort();
  const files: Record<string, string> = {};
  for (const path of paths) {
    files[path] = sha256(join(root, path));
  }
  return { version, files };
}

export function formatVersionRecord(record: VersionRecord): string {
  return `${JSON.stringify(record, null, 2)}\n`;
}

// Where the skill keeps a prebuilt file.
export function assetPath(path: string): string {
  if (path.startsWith(".github/")) {
    return `${SKILL_ASSETS}/${path.slice(".github/".length)}`;
  }
  throw new Error(`not a prebuilt path: ${path}`);
}

function readRecord(root: string): VersionRecord {
  return JSON.parse(
    readFileSync(join(root, VERSION_RECORD), "utf8"),
  ) as VersionRecord;
}

// The format references under `root`, as paths relative to it: every
// Markdown file directly in `docs/` other than the decisions, including any
// added later. Empty if `docs/` does not exist.
export function formatReferences(root: string): string[] {
  if (!existsSync(join(root, FORMAT_REFERENCES_DIR))) {
    return [];
  }
  return readdirSync(join(root, FORMAT_REFERENCES_DIR), { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith(".md") &&
        entry.name !== NOT_A_FORMAT_REFERENCE,
    )
    .map((entry) => `${FORMAT_REFERENCES_DIR}/${entry.name}`)
    .sort();
}

// Where the skill keeps its copy of a format reference.
export function referencePath(path: string): string {
  if (path.startsWith(`${FORMAT_REFERENCES_DIR}/`)) {
    return `${SKILL_REFERENCES}/${path.slice(FORMAT_REFERENCES_DIR.length + 1)}`;
  }
  throw new Error(`not a format reference: ${path}`);
}

// Every copy a release makes, as [source, copy in the skill] pairs.
function releaseCopies(root: string): [string, string][] {
  const record = readRecord(root);
  return [
    ...[VERSION_RECORD, ...Object.keys(record.files)].map(
      (path): [string, string] => [path, assetPath(path)],
    ),
    ...formatReferences(root).map((path): [string, string] => [
      path,
      referencePath(path),
    ]),
  ];
}

// Replaces the skill's assets with a copy of the version record and every
// file it lists, and the skill's references with a copy of the format
// references: the copy a release makes.
export function copyRelease(root: string): void {
  const copies = releaseCopies(root);
  rmSync(join(root, SKILL_ASSETS), { recursive: true, force: true });
  rmSync(join(root, SKILL_REFERENCES), { recursive: true, force: true });
  for (const [path, copy] of copies) {
    mkdirSync(dirname(join(root, copy)), { recursive: true });
    cpSync(join(root, path), join(root, copy));
  }
}

// The differences between the skill's copies and the files committed under
// `root`, one message each; empty if the assets are a byte-identical copy of
// the version record and every file it lists, and the references a
// byte-identical copy of the format references.
export function releaseDifferences(root: string): string[] {
  const recordPath = join(root, VERSION_RECORD);
  if (!existsSync(recordPath)) {
    return [`${VERSION_RECORD} does not exist`];
  }
  const expected = releaseCopies(root);
  const differences: string[] = [];
  if (!existsSync(join(root, FORMAT_REFERENCES_DIR))) {
    differences.push(`${FORMAT_REFERENCES_DIR} does not exist`);
  }
  for (const [path, copy] of expected) {
    if (!existsSync(join(root, copy))) {
      differences.push(`${copy} is missing (copy of ${path})`);
    } else if (sha256(join(root, copy)) !== sha256(join(root, path))) {
      differences.push(`${copy} differs from ${path}`);
    }
  }
  const copies = new Set(expected.map(([, copy]) => copy));
  for (const asset of filesUnder(root, SKILL_ASSETS)) {
    if (!copies.has(asset)) {
      differences.push(`${asset} is not a prebuilt file of this repository`);
    }
  }
  for (const reference of filesUnder(root, SKILL_REFERENCES)) {
    if (!copies.has(reference)) {
      differences.push(
        `${reference} is not a format reference of this repository`,
      );
    }
  }
  return differences;
}
