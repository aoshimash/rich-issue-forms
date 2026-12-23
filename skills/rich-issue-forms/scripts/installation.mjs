// Installs, inspects, and updates rich-issue-forms in a repository. A
// repository runs it through GitHub Actions of a release: its workflows name
// them as `uses: aoshimash/rich-issue-forms/actions/<name>@v<version>`, and
// that version is the installed one. Releases up to 1.2.0 copied the
// prebuilt files into the repository instead; update replaces such a copy
// with the workflows. Needs only Node.js; imports only Node.js built-in
// modules and installs nothing.
//
//   node installation.mjs status [<repository>]
//   node installation.mjs setup --issue-check-workflow yes|no [<repository>]
//   node installation.mjs update [--overwrite-modified] [<repository>]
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
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = fileURLToPath(new URL("..", import.meta.url));
const ASSETS_DIR = join(SKILL_DIR, "assets");
const TEMPLATES_DIR = join(SKILL_DIR, "templates");
const STARTING_DEFINITIONS = join(TEMPLATES_DIR, "rich-issue-forms");

const DEFINITIONS_DIR = "rich-issue-forms";
const WORKFLOWS_DIR = ".github/workflows";
const DEPLOY_WORKFLOW = `${WORKFLOWS_DIR}/rich-issue-forms-deploy.yml`;
const CHECK_WORKFLOW = `${WORKFLOWS_DIR}/rich-issue-forms-check.yml`;
const ISSUE_CHECK_WORKFLOW = `${WORKFLOWS_DIR}/rich-issue-forms-issue-check.yml`;

// Where releases up to 1.2.0 copied the prebuilt files, and the record
// they kept of them.
const COPY_DIR = ".github/rich-issue-forms";
const COPY_RECORD = `${COPY_DIR}/version.json`;

class Refusal extends Error {}
class Failure extends Error {}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// A path that a version record may list: a file under the directory of the
// copied files or one of the two workflows copied with them, with no `.` or
// `..` segment. The record of a copy is a file of the repository, so nothing
// it lists is deleted unless it passes this check.
function isCopiedPath(path) {
  if (path === DEPLOY_WORKFLOW || path === ISSUE_CHECK_WORKFLOW) {
    return true;
  }
  if (!path.startsWith(`${COPY_DIR}/`) || path === COPY_RECORD) {
    return false;
  }
  return (
    path
      .slice(COPY_DIR.length + 1)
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
        isCopiedPath(file) &&
        typeof hash === "string" &&
        /^[0-9a-f]{64}$/.test(hash),
    );
  if (!valid) {
    throw new Failure(`${where} is not a valid version record`);
  }
  return record;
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

// The version of the release in this skill, after checking every asset against
// the release's record: authoring runs the assets.
function readReleaseVersion() {
  const release = readRecord(
    join(ASSETS_DIR, "rich-issue-forms", "version.json"),
    "the skill's release record (assets/rich-issue-forms/version.json)",
  );
  for (const [path, hash] of Object.entries(release.files)) {
    const asset = join(ASSETS_DIR, path.slice(".github/".length));
    if (!existsSync(asset) || sha256(asset) !== hash) {
      throw new Failure(
        `the skill is damaged: ${relative(SKILL_DIR, asset)} does not match its release record`,
      );
    }
  }
  return release.version;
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

// A reference to an action of rich-issue-forms in a workflow: what precedes
// the action's name, the name, and the ref.
const REFERENCE =
  /^(\s*(?:-\s+)?uses:\s*["']?aoshimash\/rich-issue-forms\/actions\/)([a-z-]+)@([^\s"'#]+)/gim;

// The version a ref names, or undefined for a commit, a branch, or a tag such
// as `v2` that is not one release.
function versionOfRef(ref) {
  const version = ref.startsWith("v") ? ref.slice(1) : "";
  return VERSION.test(version) ? version : undefined;
}

// The workflows of the repository's own directory; symbolic links are left
// out, so that nothing is written through one.
function workflows(root) {
  const dir = join(root, WORKFLOWS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.ya?ml$/.test(entry.name))
    .map((entry) => `${WORKFLOWS_DIR}/${entry.name}`)
    .sort();
}

function references(root) {
  return workflows(root).flatMap((path) =>
    [...readFileSync(join(root, path), "utf8").matchAll(REFERENCE)].map(
      ([, , action, ref]) => ({
        path,
        action,
        ref,
        version: versionOfRef(ref),
      }),
    ),
  );
}

// How rich-issue-forms is installed in `root`: as a copy of the prebuilt files
// ("copied"), through references to its actions ("referenced"), or not
// ("none", with the paths that setup would write over). An update from a copy
// that stopped part way has both, and is still a copy.
function inspect(root) {
  const recordPath = join(root, COPY_RECORD);
  if (existsSync(recordPath)) {
    const record = readRecord(recordPath, COPY_RECORD);
    const modified = [];
    const missing = [];
    for (const [path, hash] of Object.entries(record.files)) {
      const file = join(root, path);
      if (!existsSync(file)) missing.push(path);
      else if (sha256(file) !== hash) modified.push(path);
    }
    const unlisted = [
      ...filesUnder(root, COPY_DIR),
      ...(existsSync(join(root, CHECK_WORKFLOW)) ? [CHECK_WORKFLOW] : []),
    ].filter((path) => path !== COPY_RECORD && !(path in record.files));
    return {
      kind: "copied",
      version: record.version,
      record,
      issueCheck: ISSUE_CHECK_WORKFLOW in record.files,
      modified,
      missing,
      unlisted,
    };
  }
  const found = references(root);
  if (found.length > 0) {
    return {
      kind: "referenced",
      references: found,
      issueCheck: found.some(({ action }) => action === "check-issue"),
    };
  }
  return {
    kind: "none",
    present: [
      ...filesUnder(root, COPY_DIR),
      ...[DEPLOY_WORKFLOW, CHECK_WORKFLOW, ISSUE_CHECK_WORKFLOW].filter(
        (path) => existsSync(join(root, path)),
      ),
    ],
  };
}

// Writes a file through a temporary one, so that an interrupted run leaves the
// old content or the new. A symbolic link at `path` is replaced, not followed.
function writeWhole(root, path, content) {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(`${target}.tmp`, content);
  renameSync(`${target}.tmp`, target);
}

// Writes the workflows from the skill's templates, with the actions of
// `version`, and returns their paths.
function writeWorkflows(root, version, issueCheck) {
  const paths = [
    DEPLOY_WORKFLOW,
    CHECK_WORKFLOW,
    ...(issueCheck ? [ISSUE_CHECK_WORKFLOW] : []),
  ];
  for (const path of paths) {
    const template = readFileSync(
      join(TEMPLATES_DIR, path.slice(".github/".length)),
      "utf8",
    );
    writeWhole(root, path, template.replaceAll("@VERSION", `@v${version}`));
  }
  return paths;
}

function list(title, paths) {
  if (paths.length === 0) return;
  console.log(`${title}:`);
  for (const path of paths) console.log(`  ${path}`);
}

function listConflicts(state) {
  list("Locally modified copied files", state.modified);
  list("Copied files missing", state.missing);
  list("Files in the way, not in the version record", state.unlisted);
}

function describe({ path, action, ref }) {
  return `${path}: ${action}@${ref}`;
}

function status(root) {
  const release = readReleaseVersion();
  const state = inspect(root);
  console.log(`Release in this skill: ${release}`);
  if (state.kind === "none") {
    console.log("Installed: no");
    list("Paths that setup would write over", state.present);
  } else {
    const versions =
      state.kind === "copied"
        ? [state.version]
        : [
            ...new Set(
              state.references.map(({ version, ref }) => version ?? ref),
            ),
          ];
    console.log(
      `Installed: ${versions.join(", ")}${state.kind === "copied" ? " (as copied files)" : ""}`,
    );
    console.log(
      `Issue check workflow: ${state.issueCheck ? "installed" : "not installed"}`,
    );
    if (state.kind === "copied") {
      const newer = compareVersions(state.version, release) > 0;
      console.log(
        `Update: ${newer ? `none (the installed version is newer than ${release})` : `available (${state.version} -> ${release}), which replaces the copied files with references to the actions`}`,
      );
      listConflicts(state);
    } else {
      console.log(`Update: ${updateOf(state.references, release)}`);
      list("References", state.references.map(describe));
    }
  }
  console.log(`Definitions: ${definitionsOf(root)}`);
}

// Releases up to 2.0.0 read the site definition from `site.yaml` and the form
// definitions from `forms/`; later ones read both from `site/`.
function definitionsOf(root) {
  const outdated = ["site.yaml", "forms"]
    .map((name) => `${DEFINITIONS_DIR}/${name}`)
    .filter((path) => existsSync(join(root, path)));
  if (outdated.length > 0) {
    return `${outdated.join(" and ")}, in the layout of an earlier release`;
  }
  const page = `${DEFINITIONS_DIR}/site/_page.yaml`;
  return `${page} ${existsSync(join(root, page)) ? "exists" : "does not exist"}`;
}

// What update would do with the references, for the status output.
function updateOf(found, release) {
  if (found.some(({ version }) => version === undefined)) {
    return "not by this script (a reference does not name a release)";
  }
  const orders = found.map(({ version }) => compareVersions(version, release));
  if (orders.some((order) => order > 0)) {
    return `none (the installed version is newer than ${release})`;
  }
  return orders.some((order) => order < 0)
    ? `available (to ${release})`
    : "none (same version)";
}

function setup(root, issueCheck) {
  const release = readReleaseVersion();
  const state = inspect(root);
  if (state.kind !== "none") {
    throw new Refusal(
      "rich-issue-forms is already installed. Use update instead.",
    );
  }
  if (state.present.length > 0) {
    list("Paths that setup would write over", state.present);
    throw new Refusal(
      "Setup does not overwrite these files. Move or remove them, then run setup again.",
    );
  }
  const written = writeWorkflows(root, release, issueCheck);
  console.log(`Installed rich-issue-forms ${release}.`);
  list("Written", written);
  console.log(
    `Issue check workflow: ${issueCheck ? "installed" : "not installed"}`,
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
  const release = readReleaseVersion();
  const state = inspect(root);
  switch (state.kind) {
    case "none":
      throw new Refusal(
        "rich-issue-forms is not installed. Use setup instead.",
      );
    case "copied":
      return replaceCopy(root, release, state, overwriteModified);
    case "referenced":
      return updateReferences(root, release, state.references);
  }
}

function updateReferences(root, release, found) {
  const unnamed = found.filter(({ version }) => version === undefined);
  if (unnamed.length > 0) {
    list("References that do not name a release", unnamed.map(describe));
    throw new Refusal(
      `Update changes only references of the form @v<version>, so nothing was written. Change these to @v${release}, or to the commit of that tag, by hand.`,
    );
  }
  const newer = found.filter(
    ({ version }) => compareVersions(version, release) > 0,
  );
  if (newer.length > 0) {
    list("Newer references", newer.map(describe));
    throw new Refusal(
      `These are newer than this skill's release ${release}. Update does not downgrade.`,
    );
  }
  const older = found.filter(({ version }) => version !== release);
  if (older.length === 0) {
    console.log(`rich-issue-forms ${release} is installed. Nothing to update.`);
    return;
  }
  for (const path of new Set(older.map(({ path }) => path))) {
    writeWhole(
      root,
      path,
      readFileSync(join(root, path), "utf8").replace(
        REFERENCE,
        (_, before, action) => `${before}${action}@v${release}`,
      ),
    );
  }
  const from = [...new Set(older.map(({ version }) => version))].join(", ");
  console.log(`Updated rich-issue-forms from ${from} to ${release}.`);
  list("Changed references", older.map(describe));
  console.log(`Nothing under ${DEFINITIONS_DIR}/ was read or written.`);
}

// Replaces the prebuilt files that an earlier release copied into the
// repository with workflows that run the actions of this one.
function replaceCopy(root, release, state, overwriteModified) {
  if (compareVersions(state.version, release) > 0) {
    throw new Refusal(
      `The installed version ${state.version} is newer than this skill's release ${release}. Update does not downgrade.`,
    );
  }
  const { modified, missing, unlisted } = state;
  if (
    modified.length + missing.length + unlisted.length > 0 &&
    !overwriteModified
  ) {
    listConflicts(state);
    throw new Refusal(
      "Update would overwrite or delete these files, so nothing was written. Run update with --overwrite-modified to replace them anyway.",
    );
  }
  // The workflows first and the record last: if this stops part way, the
  // record still says that a copy is installed, and update with
  // --overwrite-modified completes it.
  const written = writeWorkflows(root, release, state.issueCheck);
  const removed = [...Object.keys(state.record.files), ...unlisted].filter(
    (path) => !written.includes(path),
  );
  for (const path of removed) rmSync(join(root, path), { force: true });
  rmSync(join(root, COPY_RECORD));
  removeEmptyDirectories(join(root, COPY_DIR));
  console.log(
    `Updated rich-issue-forms from ${state.version} to ${release}. The repository now runs its actions, and the copied files are removed.`,
  );
  list("Written", written);
  list("Removed", [...removed, COPY_RECORD]);
  console.log(`Nothing under ${DEFINITIONS_DIR}/ was read or written.`);
}

// Removes `dir` and every directory in it, which hold no files any more.
function removeEmptyDirectories(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) removeEmptyDirectories(join(dir, entry.name));
  }
  rmdirSync(dir);
}

function usage(message) {
  throw new Failure(
    `${message}\nusage: installation.mjs status [<repository>]\n       installation.mjs setup --issue-check-workflow yes|no [<repository>]\n       installation.mjs update [--overwrite-modified] [<repository>]`,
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
  for (const dir of [".github", WORKFLOWS_DIR, COPY_DIR]) {
    if (
      existsSync(join(root, dir)) &&
      lstatSync(join(root, dir)).isSymbolicLink()
    ) {
      throw new Failure(
        `${dir} is a symbolic link; nothing is written through it`,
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
