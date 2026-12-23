// For tests: the sample form definition as every consumer receives it, from
// the linter, with its reference data resolved into choices and its custom
// checks loaded and registered, as the issue check does.
import { fileURLToPath } from "node:url";
import { registerCheck } from "./custom-check";
import type { FormDefinition } from "./definition";
import { lintDefinitions } from "./lint";

export const sampleDir = fileURLToPath(
  new URL("../sample/rich-issue-forms", import.meta.url),
);

export async function sampleDefinition(): Promise<FormDefinition> {
  const { findings, forms, checks } = await lintDefinitions(sampleDir);
  const definition = forms.get("new-environment");
  if (findings.length > 0 || definition === undefined) {
    throw new Error("the sample does not lint clean");
  }
  for (const [name, { run }] of checks) registerCheck(name, run);
  return definition;
}
