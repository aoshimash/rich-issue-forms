// The template in a form definition's `issueTitle` (docs/form-definition.md,
// Issue title): text with `{name}` references to fields. The linter and the
// body writer both read it from here.

export type TitlePart =
  | { kind: "text"; text: string }
  | { kind: "reference"; name: string }
  // The rest are not valid; a definition without lint errors has none.
  // `at` is the index of the brace.
  | { kind: "stray-close"; at: number }
  | { kind: "unclosed"; at: number }
  // `name` contains a "{".
  | { kind: "nested"; name: string };

export function parseIssueTitle(template: string): TitlePart[] {
  const parts: TitlePart[] = [];
  let index = 0;
  while (index < template.length) {
    const brace = /[{}]/.exec(template.slice(index));
    const at = brace === null ? template.length : index + brace.index;
    if (at > index) {
      parts.push({ kind: "text", text: template.slice(index, at) });
    }
    if (brace === null) break;
    if (brace[0] === "}") {
      parts.push({ kind: "stray-close", at });
      index = at + 1;
      continue;
    }
    const close = template.indexOf("}", at);
    if (close === -1) {
      parts.push({ kind: "unclosed", at });
      break;
    }
    const name = template.slice(at + 1, close);
    parts.push({ kind: name.includes("{") ? "nested" : "reference", name });
    index = close + 1;
  }
  return parts;
}
