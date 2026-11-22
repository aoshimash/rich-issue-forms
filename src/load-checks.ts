// PROTOTYPE for issue #43: loads custom checks in Node.js from the working
// tree, refusing any import from a check module.
import { existsSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type CheckFunction, registerCheck } from "./custom-check";

export const CHECKS_DIR = "checks";
const EXTENSION = ".mjs";

export async function loadChecks(definitionsDir: string): Promise<string[]> {
  const dir = resolve(definitionsDir, CHECKS_DIR);
  if (!existsSync(dir)) return [];
  const prefix = pathToFileURL(dir).href + "/";
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (context.parentURL?.startsWith(prefix)) {
        throw new Error(
          `${context.parentURL}: a custom check must not import anything (found "${specifier}")`,
        );
      }
      return nextResolve(specifier, context);
    },
  });
  const names: string[] = [];
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith(EXTENSION)) continue;
    const name = file.slice(0, -EXTENSION.length);
    const module = (await import(
      /* @vite-ignore */ pathToFileURL(join(dir, file)).href
    )) as { default?: unknown };
    if (typeof module.default !== "function") {
      throw new Error(
        `${join(dir, file)}: the default export is not a function`,
      );
    }
    registerCheck(name, module.default as CheckFunction);
    names.push(name);
  }
  return names;
}
