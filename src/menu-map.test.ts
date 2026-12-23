import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./definition";
import { menuMap, menuMapHtml } from "./menu-map";
import type { SiteDefinition } from "./site-definition";

const site: SiteDefinition = {
  defaultLocale: "en",
  top: {
    forms: ["bug"],
    title: { default: "Requests", ja: "依頼" },
    description: "",
    choices: [
      {
        label: { default: "Servers", ja: "サーバー" },
        page: {
          id: "servers",
          forms: ["server"],
          title: "Server requests",
          description: "",
          choices: [
            { label: "New <server>", form: "server" },
            { label: "Report a bug", form: "bug" },
          ],
        },
      },
      { label: "Bug", form: "bug" },
    ],
  },
};
const forms = new Map<string, FormDefinition>(
  [
    { formId: "server", title: "Server" },
    { formId: "bug", title: "Bug" },
    { formId: "draft", title: { default: "Draft", ja: "下書き" } },
    { formId: "untitled" },
  ].map((form) => [form.formId, { defaultLocale: "en", pages: [], ...form }]),
);

describe("menuMap", () => {
  const map = menuMap(site, forms);

  it("is the tree of pages and forms, labeled as the choices", () => {
    const outline = (
      node: typeof map.top | (typeof map.top.choices)[number],
    ): unknown =>
      node.kind === "form"
        ? node.href
        : [node.href, node.label, ...node.choices.map(outline)];
    expect(outline(map.top)).toEqual([
      "/",
      site.top.title,
      [
        "/servers/",
        { default: "Servers", ja: "サーバー" },
        "/forms/server/",
        "/forms/bug/",
      ],
      "/forms/bug/",
    ]);
    expect(map.locales).toEqual(["en", "ja"]);
  });

  it("names the other pages that lead to a form", () => {
    expect(map.top.choices[1]).toMatchObject({
      alsoIn: [{ default: "Servers", ja: "サーバー" }],
    });
    const html = menuMapHtml(map, "ja", null);
    expect(html.match(/ここからも開けます: (サーバー|依頼)/g)).toHaveLength(2);
  });

  it("lists the forms that no choice targets", () => {
    expect(map.unlisted.map(({ label }) => label)).toEqual([
      { default: "Draft", ja: "下書き" },
      "untitled",
    ]);
  });
});

describe("menuMapHtml", () => {
  const html = menuMapHtml(menuMap(site, forms), "en", "/forms/bug/");

  it("escapes the texts", () => {
    expect(html).toContain("New &lt;server&gt;");
    expect(html).not.toContain("<server>");
  });

  it("marks the page the form author came from wherever it is", () => {
    expect(html.match(/aria-current="page"/g)).toHaveLength(2);
  });

  it("says what a comment on a node is about", () => {
    expect(html).toContain(
      'data-part="choice" data-menu-page="/servers/" data-form="server"',
    );
    expect(html).toContain('data-part="page" data-menu-page="/servers/"');
    expect(html).toContain('data-part="page" data-form="draft"');
  });
});
