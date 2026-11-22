// The site generator's command line:
//
//   generate-site <input-dir> <output-dir> [<owner>/<name>]
//   generate-site --preview [--port <port>] <input-dir> [<owner>/<name>]
//
// The repository whose new-issue page the forms open is the last argument.
// Without it, it is read from the `origin` remote of the git repository that
// holds the input directory (decision 29). The built script finds the form
// site runtime next to itself.
//
// With `--preview`, it writes nothing into the repository: it serves the form
// site on 127.0.0.1 and regenerates it when a definition changes, until it is
// stopped (SPEC 6.6). Without `--port`, the operating system picks the port.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { installGuard, untilIdle } from "./load-checks";
import { repositoryFromRemote } from "./new-issue";
import { startPreview } from "./preview";
import { generateSite } from "./site-generator";

const USAGE = `usage: generate-site <input-dir> <output-dir> [<owner>/<name>]
       generate-site --preview [--port <port>] <input-dir> [<owner>/<name>]`;

function usage(): never {
  console.error(USAGE);
  process.exit(2);
}

let parsed: ReturnType<typeof parse>;
function parse() {
  return parseArgs({
    options: {
      preview: { type: "boolean", default: false },
      port: { type: "string" },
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

function fail(error: unknown): never {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

if (!values.preview) {
  const [inputDir, outDir, repositoryArg] = positionals;
  if (
    inputDir === undefined ||
    outDir === undefined ||
    positionals.length > 3 ||
    values.port !== undefined
  ) {
    usage();
  }
  // Custom checks run their top-level code when the definitions are linted;
  // what they leave behind is waited for and reported before anything is
  // written (docs/custom-checks.md).
  installGuard();
  // A custom check that calls process.exit while it is loaded must not end
  // the generator with exit status 0, as if the site had been written.
  let done = false;
  process.on("exit", (code) => {
    if (done) return;
    console.error(
      `the site generator was ended with exit status ${code} before it finished; a custom check may have called process.exit`,
    );
    process.exitCode = 1;
  });
  try {
    await generateSite({
      inputDir,
      outDir,
      runtimeDir,
      repository: repositoryArg ?? originRepository(inputDir),
      settle: untilIdle,
    });
    done = true;
  } catch (error) {
    done = true;
    fail(error);
  }
} else {
  const [inputDir, repositoryArg] = positionals;
  const port = values.port === undefined ? 0 : Number(values.port);
  if (
    inputDir === undefined ||
    positionals.length > 2 ||
    !Number.isInteger(port) ||
    port < 0 ||
    port > 65535
  ) {
    usage();
  }
  try {
    const repository = repositoryArg ?? originRepository(inputDir);
    const preview = await startPreview({
      inputDir,
      runtimeDir,
      repository,
      port,
      log: (message) => console.log(message),
    });
    console.log(`Previewing ${inputDir} at ${preview.url}`);
    console.log(
      `Completing a form opens the real new-issue page of ${repository} on GitHub; the issue is created only if you submit it there.`,
    );
    console.log("Press Ctrl+C to stop.");
    let stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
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
