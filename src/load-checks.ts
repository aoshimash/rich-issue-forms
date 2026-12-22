// Loads custom checks in Node.js (docs/custom-checks.md, "Running in the
// issue check" and "What the linter reports"): every `.mjs` file of the
// `checks` directory, imported by its file URL, with every import from a
// check module refused. Loading runs the module's top-level code; nothing
// here calls the function.
//
// Errors that a check leaves behind (an unhandled rejection, an exception
// thrown later, for example by a timer) are recorded instead of ending the
// process, so that the command that loaded the checks can report them.
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { CheckFunction } from "./custom-check";
import { IDENTIFIER } from "./site-definition";

export const CHECKS_DIR = "checks";
export const CHECK_EXTENSION = ".mjs";

export interface CheckFile {
  name: string;
  // The file's path: the input directory joined with `checks/<name>.mjs`.
  file: string;
  // The default export, when it is a function.
  run?: CheckFunction;
  // Set when the module loaded and its default export is not a function.
  notAFunction: boolean;
  // Why the check cannot be used: a load error, or an error its top-level
  // code left behind.
  failures: string[];
}

export interface LoadedChecks {
  // The `checks` directory, joined with the input directory.
  dir: string;
  // Files named `<check name>.mjs`, by check name, in name order.
  checks: Map<string, CheckFile>;
  // Files of the directory whose name is not a check name followed by `.mjs`.
  invalidFiles: string[];
  // Errors left behind after loading that no check file could be named for.
  unattributed: string[];
}

// Whether a check loaded, its default export is a function, and nothing it
// left behind failed.
export function isUsable(check: CheckFile): check is CheckFile & {
  run: CheckFunction;
} {
  return check.run !== undefined && check.failures.length === 0;
}

// One line describing a thrown value, which can come from anywhere.
export function describeError(error: unknown): string {
  let text: string;
  try {
    text =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : `${typeof error === "string" ? "" : "non-error value: "}${String(error)}`;
  } catch {
    text = "a value that cannot be shown";
  }
  const [first = ""] = text.split(/\r\n?|\n/);
  return first.length > 500 ? `${first.slice(0, 500)}…` : first;
}

function stackOf(error: unknown): string {
  try {
    if (error instanceof Error) return `${error.message}\n${error.stack ?? ""}`;
    return String(error);
  } catch {
    return "";
  }
}

// --- The process guard ------------------------------------------------------

// Every unhandled rejection and uncaught exception of this process since the
// guard was installed, described.
const observed: string[] = [];
let guarded = false;
let listener: ((description: string) => void) | undefined;

// The check being imported, to which an error raised meanwhile belongs.
let loading: CheckFile | undefined;
// The check files of the latest load, by file URL without query, to name the
// check an error raised later comes from.
let latest: LoadedChecks | undefined;
const byUrl = new Map<string, CheckFile>();

function record(error: unknown): void {
  const description = describeError(error);
  observed.push(description);
  listener?.(description);
  // A check its stack names, first: an earlier check's timer can fire while
  // another check is being imported.
  const text = stackOf(error);
  for (const [url, check] of byUrl) {
    if (text.includes(url) || text.includes(check.file)) {
      check.failures.push(
        `its top-level code left an error${check === loading ? "" : " that was raised later"}: ${description}`,
      );
      return;
    }
  }
  if (loading !== undefined) {
    loading.failures.push(`its top-level code left an error: ${description}`);
    return;
  }
  // Without a loaded check, no check's code ran: the error is not one.
  if (latest !== undefined && latest.checks.size > 0)
    latest.unattributed.push(description);
}

// Records unhandled rejections and uncaught exceptions instead of letting
// Node.js end the process. Installed once per process.
export function installGuard(): void {
  if (guarded) return;
  guarded = true;
  process.on("unhandledRejection", record);
  process.on("uncaughtException", record);
}

// Keeps a custom check that calls process.exit from ending a command as if it
// had finished: until the returned function is called, a process that ends says
// so on standard error and ends with `status`. `unfinished` completes the
// message, such as "the linter" and "reported its findings".
export function guardExit(
  status: number,
  command: string,
  unfinished: string,
): () => void {
  let finished = false;
  process.on("exit", (code) => {
    if (finished) return;
    console.error(
      `${command} was ended with exit status ${code} before it ${unfinished}; a custom check may have called process.exit`,
    );
    process.exitCode = status;
  });
  return () => {
    finished = true;
  };
}

// The errors recorded so far; a command compares the count before and after.
export function observedErrors(): readonly string[] {
  return observed;
}

// Called with every recorded error, for a long-running command to log it.
export function onObservedError(
  callback: ((description: string) => void) | undefined,
): void {
  listener = callback;
}

// Whether a check is being imported: a command that is waiting for one is
// not finished when Node.js has nothing left to run (importCheck ends such a
// load as a failure).
export function isLoading(): boolean {
  return loading !== undefined;
}

// Resolves when Node.js has nothing left to run (its `beforeExit` event). Only
// a command that runs to its end uses it; a server never gets there.
//
// It resolves from a callback scheduled by the event, so that Node.js has work
// again and does not end before what follows runs; a later untilIdle then gets
// its own event.
export function untilIdle(): Promise<void> {
  return new Promise((done) =>
    process.once("beforeExit", () => setImmediate(done)),
  );
}

// Lets the microtasks and pending callbacks of the current turn run, so that
// an unhandled rejection is reported. A short stand-in for untilIdle where the
// process does not end, such as the preview or a test.
export async function ticks(): Promise<void> {
  for (let index = 0; index < 3; index++) {
    await new Promise((done) => setImmediate(done));
  }
}

// --- Refusing imports -------------------------------------------------------

const checkUrls = new Set<string>();
let hooked = false;

function withoutQuery(url: string): string {
  return url.replace(/[?#].*$/s, "");
}

function refuseImportsFromChecks(): void {
  if (hooked) return;
  hooked = true;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const parent = context.parentURL;
      if (parent !== undefined && checkUrls.has(withoutQuery(parent))) {
        throw new Error(
          `a custom check must not import anything: ${withoutQuery(parent)} imports ${JSON.stringify(specifier)}`,
        );
      }
      return nextResolve(specifier, context);
    },
  });
}

// --- Loading ----------------------------------------------------------------

// Each load imports new module instances, so that a changed file is read
// again (the preview); Node.js keeps every module it has imported.
let generation = 0;

export async function loadChecks(inputDir: string): Promise<LoadedChecks> {
  installGuard();
  refuseImportsFromChecks();
  const dir = join(inputDir, CHECKS_DIR);
  const result: LoadedChecks = {
    dir,
    checks: new Map(),
    invalidFiles: [],
    unattributed: [],
  };
  latest = result;
  byUrl.clear();
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return result;
  generation += 1;
  for (const entry of readdirSync(dir).sort()) {
    const file = join(dir, entry);
    if (!statSync(file).isFile()) continue;
    const name = entry.endsWith(CHECK_EXTENSION)
      ? entry.slice(0, -CHECK_EXTENSION.length)
      : undefined;
    if (name === undefined || !IDENTIFIER.test(name)) {
      result.invalidFiles.push(file);
      continue;
    }
    const check: CheckFile = { name, file, notAFunction: false, failures: [] };
    result.checks.set(name, check);
    // Node.js names a module by its real path, which is what the resolve
    // hook sees as the importing module.
    const url = pathToFileURL(realpathSync(resolve(file))).href;
    checkUrls.add(url);
    byUrl.set(url, check);
    await importCheck(check, `${url}?load=${generation}`);
  }
  return result;
}

async function importCheck(check: CheckFile, url: string): Promise<void> {
  loading = check;
  try {
    // A top-level await that never settles leaves nothing to run; the load
    // then ends as a failure instead of the process ending without a result.
    let idle: (() => void) | undefined;
    const stalled = new Promise<"stalled">((done) => {
      idle = () => done("stalled");
      process.once("beforeExit", idle);
    });
    let loaded: unknown;
    try {
      loaded = await Promise.race([import(/* @vite-ignore */ url), stalled]);
    } finally {
      if (idle !== undefined) process.off("beforeExit", idle);
    }
    if (loaded === "stalled") {
      check.failures.push("its top-level code never finished");
    } else {
      const exported = (loaded as { default?: unknown }).default;
      if (typeof exported === "function") {
        check.run = exported as CheckFunction;
      } else {
        check.notAFunction = true;
      }
    }
  } catch (error) {
    check.failures.push(`it cannot be loaded: ${describeError(error)}`);
  }
  // An unhandled rejection of the top-level code is reported once the
  // current turn's microtasks have run.
  await ticks();
  loading = undefined;
}
