// The labels, assignees, and type that a form sets on its issues (SPEC 6.5,
// decision 52). GitHub takes them from a Markdown issue template that the
// new-issue URL names, so that the URL needs no parameter that requires a
// permission. src/issue-form.ts writes the template; the form site only needs
// its name, so this module does not use Node.js.
import type { FormDefinition } from "./definition";

// The emitted files are named after their form ID with this prefix, as the
// workflows are (decision 31).
export const EMITTED_PREFIX = "rich-issue-forms-";

export function metadataTemplateFileName(formId: string): string {
  return `${EMITTED_PREFIX}${formId}.md`;
}

// The template the form's new-issue URL names, or undefined for a form
// without issue metadata.
export function metadataTemplateOf(
  definition: FormDefinition,
): string | undefined {
  return definition.issueMetadata === undefined
    ? undefined
    : metadataTemplateFileName(definition.formId);
}
