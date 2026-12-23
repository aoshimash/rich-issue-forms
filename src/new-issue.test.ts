import { describe, expect, it } from "vitest";
import {
  handover,
  MAX_URL_BYTES,
  newIssueUrl,
  parseRepository,
  type Repository,
  repositoryFromRemote,
} from "./new-issue";

const repository: Repository = { owner: "octo-org", name: "forms" };

// The query parameters of a URL, decoded, in order.
function parameters(url: string): [string, string][] {
  return [...new URL(url).searchParams];
}

// A body that makes the URL with `title` and `body` exactly `bytes` long,
// using `unit` as far as it fits and ASCII letters for the rest.
function bodyFor(bytes: number, title: string, unit: string): string {
  const room = bytes - newIssueUrl(repository, title, "").length;
  const unitBytes = encodeURIComponent(unit).length;
  const count = Math.floor(room / unitBytes);
  return unit.repeat(count) + "a".repeat(room - count * unitBytes);
}

describe("parseRepository", () => {
  it.each([
    ["octo-org/forms", { owner: "octo-org", name: "forms" }],
    ["a/b", { owner: "a", name: "b" }],
    ["Octo/forms.site_2-x", { owner: "Octo", name: "forms.site_2-x" }],
  ])("reads %j", (text, expected) => {
    expect(parseRepository(text)).toEqual(expected);
  });

  it.each([
    "",
    "octo-org",
    "octo-org/",
    "/forms",
    "octo-org/forms/issues",
    "octo-org/.",
    "octo-org/..",
    "-octo/forms",
    "octo_org/forms",
    "octo-org/forms?labels=bug",
    "octo-org/forms#x",
    "octo-org/for ms",
    "octo-org/%2e%2e",
    `${"a".repeat(40)}/forms`,
    `octo-org/${"a".repeat(101)}`,
  ])("rejects %j", (text) => {
    expect(() => parseRepository(text)).toThrow(/<owner>\/<name>/);
  });
});

describe("repositoryFromRemote", () => {
  it.each([
    "https://github.com/octo-org/forms",
    "https://github.com/octo-org/forms.git",
    "https://github.com/octo-org/forms/",
    "https://token@github.com/octo-org/forms.git",
    "git@github.com:octo-org/forms.git",
    "git@github.com:octo-org/forms",
    "ssh://git@github.com/octo-org/forms.git",
    "https://github.com/octo-org/forms.git\n",
  ])("reads %j", (url) => {
    expect(repositoryFromRemote(url)).toEqual(repository);
  });

  it("does not repeat a remote URL, which can carry a credential", () => {
    expect(() =>
      repositoryFromRemote("https://user:secret@gitlab.com/octo/forms.git"),
    ).toThrow(/^the remote is not a github\.com repository$/);
  });

  it.each([
    "https://gitlab.com/octo-org/forms.git",
    "https://github.com.example/octo-org/forms",
    "https://github.com/octo-org",
    "https://github.com/octo-org/forms/extra",
    "/srv/git/forms.git",
  ])("rejects %j", (url) => {
    expect(() => repositoryFromRemote(url)).toThrow();
  });
});

describe("newIssueUrl", () => {
  it("opens the page that stands in for GitHub's, with the same query", () => {
    const page = "/_preview/new-issue";
    const query = (url: string) => url.slice(url.indexOf("?"));
    const url = newIssueUrl({ newIssuePage: page }, "New: web", "### A\n\nb");
    expect(url).toBe(
      page + query(newIssueUrl(repository, "New: web", "### A\n\nb")),
    );
  });

  it("opens the repository's new-issue page with title and body only", () => {
    const url = newIssueUrl(repository, "New: web", "### A\n\nb");
    expect(url).toBe(
      "https://github.com/octo-org/forms/issues/new?title=New%3A%20web&body=%23%23%23%20A%0A%0Ab",
    );
    expect(parameters(url).map(([name]) => name)).toEqual(["title", "body"]);
  });

  it("carries any text unchanged", () => {
    const title = "a+b & c=d #1 100% ?";
    const body =
      '### 名前\n\n"x" <y> & z+1 = 2 #3 %20 😀\n\n```json\n{"a":1}\n```';
    const url = newIssueUrl(repository, title, body);
    expect(parameters(url)).toEqual([
      ["title", title],
      ["body", body],
    ]);
    expect(url).toMatch(/^[\x21-\x7e]+$/);
  });

  it("names a template when it is given", () => {
    const url = newIssueUrl(repository, "T", "b", "rich-issue-forms-f.md");
    expect(url).toBe(
      "https://github.com/octo-org/forms/issues/new?template=rich-issue-forms-f.md&title=T&body=b",
    );
  });

  it("leaves out body when it is not given", () => {
    const url = newIssueUrl(repository, "T");
    expect(url).toBe("https://github.com/octo-org/forms/issues/new?title=T");
  });
});

describe("handover", () => {
  const title = "New environment: web-production";

  it.each([
    ["ASCII", "a"],
    ["Japanese", "日"],
    ["spaces and line breaks", " \n"],
  ])("keeps the body in a URL of 8,191 bytes (%s)", (_, unit) => {
    const body = bodyFor(MAX_URL_BYTES, title, unit);
    const result = handover(repository, { title, body });
    expect(result.kind).toBe("prefilled");
    expect(result.url.length).toBe(8191);
    expect(new TextEncoder().encode(result.url).length).toBe(8191);
    expect(parameters(result.url)).toEqual([
      ["title", title],
      ["body", body],
    ]);
  });

  it.each([
    ["ASCII", "a"],
    ["Japanese", "日"],
    ["spaces and line breaks", " \n"],
  ])(
    "hands a body over through the clipboard at 8,192 bytes (%s)",
    (_, unit) => {
      const body = bodyFor(MAX_URL_BYTES + 1, title, unit);
      expect(newIssueUrl(repository, title, body).length).toBe(8192);
      const result = handover(repository, { title, body });
      expect(result).toEqual({
        kind: "clipboard",
        url: newIssueUrl(repository, title),
        body,
      });
      expect(parameters(result.url)).toEqual([["title", title]]);
    },
  );

  it("counts the repository's owner and name", () => {
    const body = bodyFor(MAX_URL_BYTES, title, "a");
    const longer = { owner: "octo-org", name: "forms2" };
    expect(handover(repository, { title, body }).kind).toBe("prefilled");
    expect(handover(longer, { title, body }).kind).toBe("clipboard");
  });

  it("hands the title over too when the URL with the title only is too long", () => {
    const longTitle = "日".repeat(1000);
    expect(newIssueUrl(repository, longTitle).length).toBeGreaterThan(
      MAX_URL_BYTES,
    );
    expect(handover(repository, { title: longTitle, body: "b" })).toEqual({
      kind: "clipboard",
      url: "https://github.com/octo-org/forms/issues/new",
      body: "b",
      title: longTitle,
    });
  });

  it("keeps the title in a URL of exactly 8,191 bytes", () => {
    const room = MAX_URL_BYTES - newIssueUrl(repository, "").length;
    const fitting = "a".repeat(room);
    expect(handover(repository, { title: fitting, body: "b" })).toEqual({
      kind: "clipboard",
      url: newIssueUrl(repository, fitting),
      body: "b",
    });
  });

  it("names the template however the issue is handed over, and counts it", () => {
    const template = "rich-issue-forms-f.md";
    const body = bodyFor(MAX_URL_BYTES, title, "a");
    const longTitle = "日".repeat(1000);
    const base = "https://github.com/octo-org/forms/issues/new";
    expect(handover(repository, { title: "T", body: "b" }, template)).toEqual({
      kind: "prefilled",
      url: `${base}?template=${template}&title=T&body=b`,
    });
    expect(handover(repository, { title, body }).kind).toBe("prefilled");
    expect(
      handover(repository, { title: "T", body: body + title }, template),
    ).toEqual({
      kind: "clipboard",
      url: `${base}?template=${template}&title=T`,
      body: body + title,
    });
    expect(handover(repository, { title, body }, template).kind).toBe(
      "clipboard",
    );
    expect(
      handover(repository, { title: longTitle, body: "b" }, template).url,
    ).toBe(`${base}?template=${template}`);
  });

  it("throws URIError for a lone surrogate", () => {
    expect(() =>
      handover(repository, { title: "t", body: "a\ud800b" }),
    ).toThrow(URIError);
  });

  it("counts the title", () => {
    const body = bodyFor(MAX_URL_BYTES, title, "a");
    expect(handover(repository, { title: `${title}!`, body }).kind).toBe(
      "clipboard",
    );
  });
});
