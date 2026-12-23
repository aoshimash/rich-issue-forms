// Files that a requester attaches on GitHub's new-issue page to an issue of a
// form with `attachments` (docs/form-definition.md, "Attachments"). GitHub
// uploads the file and writes a reference to it into the body, which is all
// that the body writer and the issue check deal with.

// The end of the body of such an issue. GitHub does not show it in the issue,
// only in the text box where the requester attaches the files.
export const ATTACHMENTS_COMMENT = "<!-- Attach files below this line. -->";

const URL = String.raw`https://github\.com/user-attachments/(?:assets/[0-9A-Fa-f-]{36}|files/\d+/[^\s()<>"]+)`;

// What GitHub writes for a file: an image as an element (GitHub CLI: in
// Markdown), another file as a link, and a video as its URL alone.
const ELEMENT = /<img((?: [a-z]+="[^"<>\r\n]*")+) ?\/?>/y;
const ELEMENT_SOURCE = new RegExp(` src="${URL}"`);
const MARKDOWN = new RegExp(
  String.raw`!?\[(?:\\.|[^\\\[\]\r\n])*\]\(${URL}\)`,
  "y",
);
// It can stand right before the heading of the first section.
const VIDEO = new RegExp(String.raw`${URL}(?=\s|$|### )`, "y");
const SPACE = /\s+/y;

// The length of the attachments, and of the white space around them, that the
// text starts with. Each expression matches at one position only, so that
// untrusted input takes linear time.
function attachmentsLength(text: string): number {
  let end = 0;
  const skip = (expression: RegExp) => {
    expression.lastIndex = end;
    const match = expression.exec(text);
    if (match !== null) end += match[0].length;
    return match;
  };
  for (;;) {
    skip(SPACE);
    const start = end;
    const image = skip(ELEMENT);
    if (image !== null) {
      if (ELEMENT_SOURCE.test(image[1] ?? "")) continue;
      return start;
    }
    if (skip(MARKDOWN) === null && skip(VIDEO) === null) return end;
  }
}

// The human-readable part without the attachments before it, which GitHub
// writes there when the requester has not put the cursor anywhere.
export function withoutLeadingAttachments(text: string): string {
  const length = attachmentsLength(text);
  // White space alone is not an attachment.
  return text.slice(0, length).trim() === "" ? text : text.slice(length);
}

// Whether the text after the data block is attachments only, with or without
// the comment that the writer puts before them.
export function isAttachments(text: string): boolean {
  const start = text.trimStart();
  const rest = start.startsWith(ATTACHMENTS_COMMENT)
    ? start.slice(ATTACHMENTS_COMMENT.length)
    : start;
  return attachmentsLength(rest) === rest.length;
}
