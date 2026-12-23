// The comments that the form author makes on a page of the local preview, in a
// file that the agent reads (SPEC 6.6). Every agent can read a file, whoever
// started the preview.
import { appendFileSync, readFileSync } from "node:fs";

// What a comment is about. The page's script writes it (src/preview-page.ts).
export interface CommentTarget {
  // The path of the page that the comment was made on.
  path: string;
  // `page`: the form or the navigation page as a whole.
  part: "page" | "field" | "choice";
  // The text the form author saw there.
  label: string;
  // The form ID, for a comment on a form, its field, or a choice that opens it.
  form?: string;
  // The page of the form, and the field.
  formPage?: string;
  field?: string;
  // The path of the navigation page, for a comment on it or on its choice.
  menuPage?: string;
}

export interface PageComment extends CommentTarget {
  comment: string;
}

const KEYS = [
  "path",
  "part",
  "label",
  "form",
  "formPage",
  "field",
  "menuPage",
  "comment",
] as const satisfies readonly (keyof PageComment)[];
const REQUIRED: readonly string[] = ["path", "part", "label", "comment"];

// The known keys of a comment, or undefined if the text is not one.
export function parseComment(text: string): PageComment | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  const comment: Record<string, string> = {};
  for (const key of KEYS) {
    const part = (value as Record<string, unknown>)[key];
    if (typeof part === "string" && part.trim() !== "") comment[key] = part;
    else if (part !== undefined || REQUIRED.includes(key)) return undefined;
  }
  return comment as unknown as PageComment;
}

// Appends comments to the file, one JSON object on each line, numbered on from
// the ones it has: the agent may start the preview again with the same file.
// The file is created at once, so that the agent can read it before the first
// comment.
export function commentFile(path: string): (comment: PageComment) => string {
  appendFileSync(path, "");
  let id = readFileSync(path, "utf8").split("\n").length - 1;
  return (comment) => {
    const line = JSON.stringify({ id: id + 1, ...comment });
    appendFileSync(path, `${line}\n`);
    id += 1;
    return line;
  };
}
