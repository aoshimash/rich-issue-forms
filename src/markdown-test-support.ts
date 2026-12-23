// Reading Markdown in the tests that compare documents with the repository.

// The text outside fenced code blocks, and the fenced code blocks with their
// info strings.
export function split(text: string): {
  prose: string;
  blocks: { info: string; lines: string[] }[];
} {
  const prose: string[] = [];
  const blocks: { info: string; lines: string[] }[] = [];
  let open: {
    fence: string;
    indent: string;
    block: (typeof blocks)[0];
  } | null = null;
  for (const line of text.split("\n")) {
    if (open === null) {
      const start = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
      if (start !== null) {
        const block = { info: (start[3] ?? "").trim(), lines: [] };
        blocks.push(block);
        open = { fence: start[2] ?? "", indent: start[1] ?? "", block };
      } else {
        prose.push(line);
      }
    } else if (line.trim() === open.fence) {
      open = null;
    } else {
      open.block.lines.push(
        line.startsWith(open.indent) ? line.slice(open.indent.length) : line,
      );
    }
  }
  return { prose: prose.join("\n"), blocks };
}

// GitHub's anchor for a heading: lowercase, punctuation other than hyphens
// and underscores removed, spaces replaced by hyphens, and a suffix -1, -2, …
// for repeated headings.
export function anchors(markdown: string): Set<string> {
  const seen = new Map<string, number>();
  const result = new Set<string>();
  for (const line of split(markdown).prose.split("\n")) {
    const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading === null) continue;
    const base = (heading[1] ?? "")
      .toLowerCase()
      .replace(/<[^>]*>/g, "")
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/ /g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    result.add(count === 0 ? base : `${base}-${count}`);
  }
  return result;
}

// Relative link targets in Markdown links and HTML src attributes.
export function links(markdown: string): string[] {
  const { prose } = split(markdown);
  const targets = [
    ...[...prose.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1] ?? ""),
    ...[...prose.matchAll(/\ssrc="([^"]+)"/g)].map((m) => m[1] ?? ""),
  ];
  return targets.filter((target) => !/^[a-z]+:/i.test(target));
}
