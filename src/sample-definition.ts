// For tests: the sample form definition as every consumer receives it, from
// the linter, with its reference data resolved into choices.
import { fileURLToPath } from "node:url";
import type { FormDefinition } from "./form";
import { lintDefinitions } from "./lint";

export const sampleDir = fileURLToPath(
  new URL("../rich-issue-forms", import.meta.url),
);

export function sampleDefinition(): FormDefinition {
  const { findings, forms } = lintDefinitions(sampleDir);
  const definition = forms.get("new-environment");
  if (findings.length > 0 || definition === undefined) {
    throw new Error("the sample does not lint clean");
  }
  return definition;
}
