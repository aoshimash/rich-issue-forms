import { describe, expect, it } from "vitest";
import { descriptionHtml, descriptionSummary } from "./description";

// The HTML inside the description's element.
function html(description: string): string {
  const match = /^<div class="rif-description">(.*)<\/div>$/s.exec(
    descriptionHtml(description),
  );
  if (match?.[1] === undefined) throw new Error("not a description");
  return match[1];
}

describe("descriptionHtml", () => {
  it("writes headings, paragraphs, and bulleted lists", () => {
    expect(
      html(
        "## When to use it\n\nFor a new one.\n\nNot for a change.\n\n- One\n- Two\n\n### Then\nWait.\n",
      ),
    ).toBe(
      "<h2>When to use it</h2><p>For a new one.</p><p>Not for a change.</p><ul><li>One</li><li>Two</li></ul><h3>Then</h3><p>Wait.</p>",
    );
  });

  it("puts every heading below the page title", () => {
    expect(html("# a\n## b\n### c")).toBe("<h2>a</h2><h2>b</h2><h3>c</h3>");
  });

  it("starts a list or a heading without an empty line before it", () => {
    expect(html("Choose:\n- a\n* b\n# Next")).toBe(
      "<p>Choose:</p><ul><li>a</li><li>b</li></ul><h2>Next</h2>",
    );
  });

  it("continues a paragraph or an item on the next line", () => {
    expect(html("one\ntwo\n- three\n  four\n- five")).toBe(
      "<p>one\ntwo</p><ul><li>three\nfour</li><li>five</li></ul>",
    );
  });

  it("keeps items with empty lines between them in one list, and ends it with a paragraph", () => {
    expect(html("- a\n\n- b\n\nAfter")).toBe(
      "<ul><li>a</li><li>b</li></ul><p>After</p>",
    );
  });

  it("reads CR LF as a line break", () => {
    expect(html("a\r\n\r\n- b\r\n- c")).toBe(
      "<p>a</p><ul><li>b</li><li>c</li></ul>",
    );
  });

  it.each([
    "#general is the channel",
    "-1 is allowed",
    "1. First",
    "#### Four",
    "**bold**, `code`, and [link](https://example.test/)",
    "- ",
    "a - b # c",
  ])("shows %j as typed", (text) => {
    expect(html(text)).toBe(`<p>${text.trim()}</p>`);
  });

  it.each([
    ["\\# one", "# one"],
    ["\\- two", "- two"],
    ["\\* three", "* three"],
    ["\\n", "\\n"],
  ])("reads %j as text", (text, shown) => {
    expect(html(text)).toBe(`<p>${shown}</p>`);
  });

  it("shows HTML as text, in every kind of block", () => {
    const tag = '<img src=x onerror="alert(1)">';
    const shown = "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;";
    expect(html(`# ${tag}\n${tag}\n- ${tag}`)).toBe(
      `<h2>${shown}</h2><p>${shown}</p><ul><li>${shown}</li></ul>`,
    );
  });
});

describe("descriptionSummary", () => {
  it.each([
    ["Plain.", "Plain."],
    ["Folded\nlines.\n", "Folded lines."],
    ["## When\nFirst.\n\nSecond.\n- item", "First."],
    ["## When\n- item", "When"],
    ["- item\n- other", "item"],
    ["  ", ""],
  ])("of %j is %j", (description, summary) => {
    expect(descriptionSummary(description)).toBe(summary);
  });
});
