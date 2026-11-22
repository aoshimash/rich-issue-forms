// Installs, inspects, and updates the vendored files of rich-issue-forms in a
// repository, from the release in this skill's assets/. Needs only Node.js;
// imports only Node.js built-in modules and installs nothing.
//
//   node vendored-files.mjs status [<repository>]
//   node vendored-files.mjs setup --issue-check-workflow yes|no [<repository>]
//   node vendored-files.mjs update [--overwrite-modified] [<repository>]
//
// <repository> is the root of the repository's working tree; it defaults to
// the current directory. Exit statuses: 0 done (or nothing to do), 1 refused
// with nothing written (the output says why and what would allow it),
// 2 usage error or a damaged skill.
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = fileURLToPath(new URL("..", import.meta.url));
const ASSETS_DIR = join(SKILL_DIR, "assets");
const STARTING_DEFINITIONS = join(SKILL_DIR, "templates", "rich-issue-forms");

const VENDORED_DIR = ".github/rich-issue-forms";
const VERSION_RECORD = `${VENDORED_DIR}/version.json`;
const DEPLOY_WORKFLOW = ".github/workflows/rich-issue-forms-deploy.yml";
const ISSUE_CHECK_WORKFLOW =
  ".github/workflows/rich-issue-forms-issue-check.yml";
const DEFINITIONS_DIR = "rich-issue-forms";

class Refusal extends Error {}
class Failure extends Error {}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// A path that a version record may list: a file under the vendored directory
// or one of the two vendored workflows, with no `.` or `..` segment. The
// installed record is a file of the repository, so nothing it lists is
// deleted or overwritten unless it passes this check.
function isVendoredPath(path) {
  if (path === DEPLOY_WORKFLOW || path === ISSUE_CHECK_WORKFLOW) {
    return true;
  }
  if (!path.startsWith(`${VENDORED_DIR}/`) || path === VERSION_RECORD) {
    return false;
  }
  return (
    path
      .slice(VENDORED_DIR.length + 1)
      .split("/")
      // A segment cannot start with `.`, which rules out `.` and `..`.
      .every((segment) => /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(segment))
  );
}

// A SemVer version without build metadata.
const PRERELEASE_ID = "(?:0|[1-9]\\d*|\\d*[A-Za-z-][0-9A-Za-z-]*)";
const VERSION = new RegExp(
  `^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-(${PRERELEASE_ID}(?:\\.${PRERELEASE_ID})*))?$`,
);

// Reads and checks a version record; `where` names it in messages.
function readRecord(path, where) {
  let record;
  try {
    record = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Failure(`${where} is not readable JSON: ${error.message}`);
  }
  const valid =
    record !== null &&
    typeof record === "object" &&
    typeof record.version === "string" &&
    VERSION.test(record.version) &&
    record.files !== null &&
    typeof record.files === "object" &&
    !Array.isArray(record.files) &&
    Object.entries(record.files).every(
      ([file, hash]) =>
        isVendoredPath(file) &&
        typeof hash === "string" &&
        /^[0-9a-f]{64}$/.test(hash),
    );
  if (!valid) {
    throw new Failure(`${where} is not a valid version record`);
  }
  return record;
}

function formatRecord(record) {
  return `${JSON.stringify(record, null, 2)}\n`;
}

// SemVer precedence: negative if a < b, 0 if equal, positive if a > b.
function compareVersions(a, b) {
  const [, ...pa] = VERSION.exec(a);
  const [, ...pb] = VERSION.exec(b);
  for (let i = 0; i < 3; i++) {
    const d = Number(pa[i]) - Number(pb[i]);
    if (d !== 0) return d;
  }
  if (pa[3] === undefined || pb[3] === undefined) {
    return (pa[3] === undefined ? 1 : 0) - (pb[3] === undefined ? 1 : 0);
  }
  const ia = pa[3].split(".");
  const ib = pb[3].split(".");
  for (let i = 0; i < Math.min(ia.length, ib.length); i++) {
    const na = /^\d+$/.test(ia[i]);
    const nb = /^\d+$/.test(ib[i]);
    if (na && nb) {
      const d = Number(ia[i]) - Number(ib[i]);
      if (d !== 0) return d;
    } else if (na !== nb) {
      return na ? -1 : 1;
    } else if (ia[i] !== ib[i]) {
      return ia[i] < ib[i] ? -1 : 1;
    }
  }
  return ia.length - ib.length;
}

// Where this skill keeps a vendored file: its path without `.github/`.
function assetOf(path) {
  return join(ASSETS_DIR, path.slice(".github/".length));
}

// The release in this skill, after checking every asset against it.
function readRelease() {
  const release = readRecord(
    assetOf(VERSION_RECORD),
    "the skill's release record (assets/rich-issue-forms/version.json)",
  );
  for (const [path, hash] of Object.entries(release.files)) {
    const asset = assetOf(path);
    if (!existsSync(asset) || sha256(asset) !== hash) {
      throw new Failure(
        `the skill is damaged: ${relative(SKILL_DIR, asset)} does not match its release record`,
      );
    }
  }
  if (!(DEPLOY_WORKFLOW in release.files)) {
    throw new Failure(
      "the skill is damaged: its release has no deploy workflow",
    );
  }
  return release;
}

// Every entry under `dir` that is not a directory (files and symbolic links,
// which are not followed), as paths relative to `root` with `/` separators.
function filesUnder(root, dir) {
  const absolute = join(root, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { recursive: true, encoding: "utf8" })
    .filter((name) => !lstatSync(join(absolute, name)).isDirectory())
    .map((name) => relative(root, join(absolute, name)).split(sep).join("/"))
    .sort();
}

// The state of the vendored files installed in `root`.
function inspect(root) {
  const recordPath = join(root, VERSION_RECORD);
  if (!existsSync(recordPath)) {
    const present = [
      ...filesUnder(root, VENDORED_DIR),
      ...[DEPLOY_WORKFLOW, ISSUE_CHECK_WORKFLOW].filter((path) =>
        existsSync(join(root, path)),
      ),
    ];
    return { installed: false, present };
  }
  const record = readRecord(recordPath, VERSION_RECORD);
  const modified = [];
  const missing = [];
  for (const [path, hash] of Object.entries(record.files)) {
    const file = join(root, path);
    if (!existsSync(file)) missing.push(path);
    else if (sha256(file) !== hash) modified.push(path);
  }
  const unlisted = filesUnder(root, VENDORED_DIR).filter(
    (path) => path !== VERSION_RECORD && !(path in record.files),
  );
  return { installed: true, record, modified, missing, unlisted };
}

// Copies a vendored file from the release, replacing whatever is at its path
// (a symbolic link there is removed, not written through).
function copyAsset(root, path) {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  rmSync(target, { force: true });
  cpSync(assetOf(path), target);
}

// Writes the version record last, through a temporary file, so that an
// interrupted setup or update never leaves a record that lists files it did
// not write.
function writeRecord(root, record) {
  const path = join(root, VERSION_RECORD);
  writeFileSync(`${path}.tmp`, formatRecord(record));
  renameSync(`${path}.tmp`, path);
}

function list(title, paths) {
  if (paths.length === 0) return;
  console.log(`${title}:`);
  for (const path of paths) console.log(`  ${path}`);
}

function status(root) {
  const release = readRelease();
  const state = inspect(root);
  console.log(`Release in this skill: ${release.version}`);
  if (!state.installed) {
    console.log("Installed: no (no .github/rich-issue-forms/version.json)");
    list("Vendored paths present without a version record", state.present);
  } else {
    console.log(`Installed: ${state.record.version}`);
    console.log(
      `Issue check workflow: ${ISSUE_CHECK_WORKFLOW in state.record.files ? "installed" : "not installed"}`,
    );
    const order = compareVersions(release.version, state.record.version);
    console.log(
      `Update: ${order > 0 ? `available (${state.record.version} -> ${release.version})` : order === 0 ? "none (same version)" : `none (the installed version is newer than ${release.version})`}`,
    );
    list("Locally modified vendored files", state.modified);
    list("Vendored files missing", state.missing);
    list(`Files in ${VENDORED_DIR}/ not in the version record`, state.unlisted);
    if (
      state.modified.length + state.missing.length + state.unlisted.length ===
      0
    ) {
      console.log("Every vendored file matches the version record.");
    }
  }
  console.log(
    `Definitions: ${existsSync(join(root, DEFINITIONS_DIR, "site.yaml")) ? `${DEFINITIONS_DIR}/site.yaml exists` : `${DEFINITIONS_DIR}/site.yaml does not exist`}`,
  );
}

function setup(root, issueCheckWorkflow) {
  const release = readRelease();
  const state = inspect(root);
  if (state.installed) {
    throw new Refusal(
      `rich-issue-forms ${state.record.version} is already installed (${VERSION_RECORD} exists). Use update instead.`,
    );
  }
  if (state.present.length > 0) {
    list(
      "Vendored paths already present without a version record",
      state.present,
    );
    throw new Refusal(
      "Setup does not overwrite these files. Move or remove them, then run setup again.",
    );
  }
  const files = {};
  for (const [path, hash] of Object.entries(release.files)) {
    if (path === ISSUE_CHECK_WORKFLOW && !issueCheckWorkflow) continue;
    copyAsset(root, path);
    files[path] = hash;
  }
  writeRecord(root, { version: release.version, files });
  console.log(`Installed rich-issue-forms ${release.version}.`);
  list("Written", [...Object.keys(files), VERSION_RECORD]);
  console.log(
    `Issue check workflow: ${issueCheckWorkflow ? "installed" : "not installed"}`,
  );
  if (existsSync(join(root, DEFINITIONS_DIR))) {
    console.log(
      `Definitions: ${DEFINITIONS_DIR}/ already exists; nothing was written there.`,
    );
  } else {
    cpSync(STARTING_DEFINITIONS, join(root, DEFINITIONS_DIR), {
      recursive: true,
    });
    list("Starting definitions written", filesUnder(root, DEFINITIONS_DIR));
  }
}

function update(root, overwriteModified) {
  const release = readRelease();
  const state = inspect(root);
  if (!state.installed) {
    throw new Refusal(
      `rich-issue-forms is not installed (${VERSION_RECORD} does not exist). Use setup instead.`,
    );
  }
  const installed = state.record;
  const order = compareVersions(release.version, installed.version);
  if (order < 0) {
    throw new Refusal(
      `The installed version ${installed.version} is newer than this skill's release ${release.version}. Update does not downgrade.`,
    );
  }
  const conflicts =
    state.modified.length + state.missing.length + state.unlisted.length;
  if (order === 0 && conflicts === 0) {
    console.log(
      `rich-issue-forms ${installed.version} is installed and unmodified. Nothing to update.`,
    );
    return;
  }
  if (conflicts > 0 && !overwriteModified) {
    list("Locally modified vendored files", state.modified);
    list("Vendored files missing", state.missing);
    list(`Files in ${VENDORED_DIR}/ not in the version record`, state.unlisted);
    throw new Refusal(
      "Update would overwrite or delete these files, so nothing was written. Run update with --overwrite-modified to replace them anyway.",
    );
  }

  // The issue check workflow is kept installed, or not installed, as the
  // installed record says.
  const files = {};
  for (const [path, hash] of Object.entries(release.files)) {
    if (
      path === ISSUE_CHECK_WORKFLOW &&
      !(ISSUE_CHECK_WORKFLOW in installed.files)
    )
      continue;
    files[path] = hash;
  }
  const replaced = [];
  const unchanged = [];
  const added = [];
  for (const [path, hash] of Object.entries(files)) {
    if (!(path in installed.files)) added.push(path);
    else if (
      installed.files[path] !== hash ||
      state.modified.includes(path) ||
      state.missing.includes(path)
    )
      replaced.push(path);
    else unchanged.push(path);
  }
  const removed = Object.keys(installed.files).filter(
    (path) => !(path in files),
  );

  // File by file, and the record last: if this stops part way, the old
  // record still describes the installation, `status` lists what differs,
  // and update with --overwrite-modified completes it.
  for (const path of [...removed, ...state.unlisted]) {
    rmSync(join(root, path), { force: true });
  }
  for (const path of Object.keys(files)) copyAsset(root, path);
  writeRecord(root, { version: release.version, files });

  console.log(
    order === 0
      ? `Restored rich-issue-forms ${release.version}.`
      : `Updated rich-issue-forms from ${installed.version} to ${release.version}.`,
  );
  list("Replaced", replaced);
  list("Added", added);
  list("Removed", [...removed, ...state.unlisted]);
  list("Unchanged", unchanged);
  console.log(`Nothing under ${DEFINITIONS_DIR}/ was read or written.`);
}

function usage(message) {
  throw new Failure(
    `${message}\nusage: vendored-files.mjs status [<repository>]\n       vendored-files.mjs setup --issue-check-workflow yes|no [<repository>]\n       vendored-files.mjs update [--overwrite-modified] [<repository>]`,
  );
}

function main(argv) {
  const [command, ...rest] = argv;
  const options = {};
  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--issue-check-workflow" && command === "setup") {
      options.issueCheckWorkflow = rest[++i];
    } else if (arg === "--overwrite-modified" && command === "update") {
      options.overwriteModified = true;
    } else if (arg.startsWith("-")) {
      usage(`unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length > 1) usage("expected at most one repository directory");
  const root = resolve(positional[0] ?? ".");
  if (!existsSync(join(root, ".git"))) {
    throw new Failure(
      `${root} is not the root of a git working tree (it has no .git)`,
    );
  }
  for (const dir of [".github", ".github/workflows", VENDORED_DIR]) {
    if (
      existsSync(join(root, dir)) &&
      lstatSync(join(root, dir)).isSymbolicLink()
    ) {
      throw new Failure(
        `${dir} is a symbolic link; the vendored files are not written through it`,
      );
    }
  }
  switch (command) {
    case "status":
      return status(root);
    case "setup":
      if (
        options.issueCheckWorkflow !== "yes" &&
        options.issueCheckWorkflow !== "no"
      ) {
        usage(
          "setup needs --issue-check-workflow yes or --issue-check-workflow no",
        );
      }
      return setup(root, options.issueCheckWorkflow === "yes");
    case "update":
      return update(root, options.overwriteModified === true);
    default:
      usage(
        command === undefined
          ? "missing command"
          : `unknown command: ${command}`,
      );
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  if (error instanceof Refusal) {
    console.log(`Refused: ${error.message}`);
    process.exit(1);
  }
  console.error(
    `Error: ${error instanceof Failure ? error.message : error.stack}`,
  );
  process.exit(2);
}
