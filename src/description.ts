// The description of a navigation page or a form: a small subset of Markdown
// (docs/site-definition.md, Descriptions; decision 48). Nothing but the start
// of a line has a meaning, and every text is escaped, so a description cannot
// put its own HTML into the page.
import { escapeHtml } from "./html";

type Block =
  | { kind: "heading"; level: 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] };

const HEADING = /^(#{1,3})\s+(\S.*)$/;
const ITEM = /^[-*]\s+(\S.*)$/;
// Shows the character that would otherwise start a heading or an item.
const ESCAPE = /^\\(?=[#*-])/;

function parseDescription(description: string): Block[] {
  const blocks: Block[] = [];
  // Whether the line before belongs to the last block, so that a line of text
  // continues it.
  let open = false;
  for (const line of description.split(/\r\n?|\n/).map((l) => l.trim())) {
    const last = blocks.at(-1);
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line)?.[1];
    if (line === "") {
      open = false;
    } else if (heading !== null) {
      const [, marks = "", text = ""] = heading;
      // The page's title is the top heading, so `#` is not above `##`.
      blocks.push({ kind: "heading", level: marks.length === 3 ? 3 : 2, text });
      open = false;
    } else if (item !== undefined) {
      if (last?.kind === "list") last.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
      open = true;
    } else {
      const text = line.replace(ESCAPE, "");
      if (open && last?.kind === "list") {
        last.items.push(`${last.items.pop()}\n${text}`);
      } else if (open && last?.kind === "paragraph") {
        last.text += `\n${text}`;
      } else {
        blocks.push({ kind: "paragraph", text });
        open = true;
      }
    }
  }
  return blocks;
}

function blockHtml(block: Block): string {
  switch (block.kind) {
    case "heading":
      return `<h${block.level}>${escapeHtml(block.text)}</h${block.level}>`;
    case "paragraph":
      return `<p>${escapeHtml(block.text)}</p>`;
    case "list":
      return `<ul>${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  }
}

export function descriptionHtml(description: string): string {
  return `<div class="rif-description">${parseDescription(description).map(blockHtml).join("")}</div>`;
}

// The description as one line without markup, for a place that shows plain
// text: its first paragraph or, without one, its first heading or item.
export function descriptionSummary(description: string): string {
  const blocks = parseDescription(description);
  const block = blocks.find(({ kind }) => kind === "paragraph") ?? blocks[0];
  if (block === undefined) return "";
  const text = block.kind === "list" ? (block.items[0] ?? "") : block.text;
  return text.replaceAll("\n", " ");
}
