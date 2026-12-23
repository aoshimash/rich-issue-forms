// The site generator's command line:
//
//   generate-site <input-dir> <output-dir> [<owner>/<name>]
//   generate-site --preview [--port <port>] [--comments <file>] <input-dir> [<owner>/<name>]
//   generate-site --preview --show-issue [--port <port>] [--comments <file>] <input-dir>
//   generate-site --issue-forms <input-dir>
//
// The repository whose new-issue page the forms open is the last argument.
// Without it, it is read from the `origin` remote of the git repository that
// holds the input directory (decision 29). The built script finds the form
// site runtime next to itself.
//
// With `--preview`, it writes nothing into the repository: it serves the form
// site on 127.0.0.1 and regenerates it when a definition changes, until it is
// stopped (SPEC 6.6). Without `--port`, the operating system picks the port.
// With `--comments`, the form author can comment on the pages, and each comment
// is appended to the file as one line of JSON (src/preview-comments.ts). With
// `--show-issue`, completing a form shows the issue on a page of the preview, and
// nothing goes to GitHub (decision 66).
//
// With `--issue-forms`, it writes the issue form of every form that opts in
// and the metadata template of every form with issue metadata into the
// repository's `.github/ISSUE_TEMPLATE/`, and removes the ones it wrote that no
// form emits any more (decisions 35 and 52). The form author commits
// the result.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { emitIssueForms } from "./emit-issue-forms";
import { guardExit, installGuard, untilIdle } from "./load-checks";
import { repositoryFromRemote } from "./new-issue";
import { startPreview } from "./preview";
import { MENU_MAP_PATH } from "./preview-notice";
import { generateSite } from "./site-generator";

const USAGE = `usage: generate-site <input-dir> <output-dir> [<owner>/<name>]
       generate-site --preview [--port <port>] [--comments <file>] <input-dir> [<owner>/<name>]
       generate-site --preview --show-issue [--port <port>] [--comments <file>] <input-dir>
       generate-site --issue-forms <input-dir>`;

function usage(): never {
  console.error(USAGE);
  process.exit(2);
}

let parsed: ReturnType<typeof parse>;
function parse() {
  return parseArgs({
    options: {
      preview: { type: "boolean", default: false },
      "issue-forms": { type: "boolean", default: false },
      port: { type: "string" },
      comments: { type: "string" },
      "show-issue": { type: "boolean", default: false },
    },
    allowPositionals: true,
  });
}
try {
  parsed = parse();
} catch {
  usage();
}
const { values, positionals } = parsed;

function originRepository(dir: string): string {
  let remote: string;
  try {
    remote = execFileSync("git", ["-C", dir, "remote", "get-url", "origin"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error(
      "no repository given, and the git remote origin cannot be read; pass <owner>/<name>",
    );
  }
  const { owner, name } = repositoryFromRemote(remote);
  return `${owner}/${name}`;
}

const runtimeDir = fileURLToPath(new URL("./form-site/", import.meta.url));

// Every mode lints the definitions, which runs the top-level code of the custom
// checks (docs/custom-checks.md). Called once the arguments are known to be
// right, so that a usage error is not blamed on a check.
let finished = () => {};
function guard(): void {
  installGuard();
  finished = guardExit(1, "the site generator", "finished");
}

function fail(error: unknown): never {
  finished();
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

if (values["show-issue"] && !values.preview) usage();

if (values["issue-forms"]) {
  const [inputDir] = positionals;
  if (
    inputDir === undefined ||
    positionals.length !== 1 ||
    values.preview ||
    values.port !== undefined ||
    values.comments !== undefined
  ) {
    usage();
  }
  guard();
  try {
    const { written, removed, unchanged } = await emitIssueForms(inputDir, {
      settle: untilIdle,
    });
    for (const file of written) console.log(`wrote ${file}`);
    for (const file of removed) console.log(`removed ${file}`);
    for (const file of unchanged) console.log(`unchanged ${file}`);
    if (written.length + removed.length + unchanged.length === 0)
      console.log("no form emits an issue form or a metadata template");
    finished();
  } catch (error) {
    fail(error);
  }
} else if (!values.preview) {
  const [inputDir, outDir, repositoryArg] = positionals;
  if (
    inputDir === undefined ||
    outDir === undefined ||
    positionals.length > 3 ||
    values.port !== undefined ||
    values.comments !== undefined
  ) {
    usage();
  }
  guard();
  try {
    await generateSite({
      inputDir,
      outDir,
      runtimeDir,
      repository: repositoryArg ?? originRepository(inputDir),
      settle: untilIdle,
    });
    finished();
  } catch (error) {
    fail(error);
  }
} else {
  const [inputDir, repositoryArg] = positionals;
  const port = values.port === undefined ? 0 : Number(values.port);
  if (
    inputDir === undefined ||
    positionals.length > (values["show-issue"] ? 1 : 2) ||
    !Number.isInteger(port) ||
    port < 0 ||
    port > 65535
  ) {
    usage();
  }
  guard();
  try {
    const repository = values["show-issue"]
      ? undefined
      : (repositoryArg ?? originRepository(inputDir));
    const preview = await startPreview({
      inputDir,
      runtimeDir,
      repository,
      port,
      comments: values.comments,
      log: (message) => console.log(message),
    });
    console.log(`Previewing ${inputDir} at ${preview.url}`);
    console.log(`The menu map is at ${preview.url}${MENU_MAP_PATH.slice(1)}`);
    if (values.comments !== undefined)
      console.log(`Comments made on a page are added to ${values.comments}`);
    console.log(
      repository === undefined
        ? "Completing a form shows the issue it writes. Nothing is sent to GitHub."
        : `Completing a form opens the real new-issue page of ${repository} on GitHub; the issue is created only if you submit it there.`,
    );
    console.log("Press Ctrl+C to stop.");
    let stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
      finished();
      preview.close().then(() => process.exit(0), fail);
    };
    // SIGHUP: the terminal that runs it was closed. The handlers stay in
    // place, because npm can deliver the same signal twice, and a second one
    // without a handler would end the process before the cleanup.
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
      process.on(signal, stop);
    }
  } catch (error) {
    fail(error);
  }
}
