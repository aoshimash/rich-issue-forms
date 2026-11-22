import { describe, expect, it } from "vitest";
import {
  DefinitionError,
  placePages,
  readSiteDefinition,
} from "./site-definition";

function site(top: unknown) {
  return { defaultLocale: "en", top };
}

const formChoice = { label: "A form", form: "a-form" };

describe("readSiteDefinition", () => {
  it("reads nested pages and both target kinds", () => {
    const definition = readSiteDefinition(
      site({
        title: { default: "Top", ja: "トップ" },
        description: "d",
        choices: [
          formChoice,
          {
            label: "More",
            page: {
              id: "more",
              title: "More",
              description: "d",
              choices: [formChoice],
            },
          },
        ],
      }),
    );
    expect(definition.top.choices[1]?.page?.id).toBe("more");
    expect(definition.top.choices[0]?.form).toBe("a-form");
  });

  it.each([
    [
      "a top page with an id",
      { id: "top", title: "t", description: "d", choices: [formChoice] },
    ],
    ["a page without choices", { title: "t", description: "d", choices: [] }],
    [
      "an unknown key",
      { title: "t", description: "d", choices: [formChoice], extra: 1 },
    ],
    [
      "a mapping without default",
      { title: { ja: "t" }, description: "d", choices: [formChoice] },
    ],
    [
      "a choice with both targets",
      {
        title: "t",
        description: "d",
        choices: [{ label: "x", form: "a", page: {} }],
      },
    ],
    [
      "a choice with no target",
      { title: "t", description: "d", choices: [{ label: "x" }] },
    ],
    [
      "an identifier that is not lowercase",
      {
        title: "t",
        description: "d",
        choices: [{ label: "x", form: "A-Form" }],
      },
    ],
    [
      "an identifier that leaves its directory",
      {
        title: "t",
        description: "d",
        choices: [
          {
            label: "x",
            page: {
              id: "..",
              title: "t",
              description: "d",
              choices: [formChoice],
            },
          },
        ],
      },
    ],
    [
      "the reserved identifier forms",
      {
        title: "t",
        description: "d",
        choices: [
          {
            label: "x",
            page: {
              id: "forms",
              title: "t",
              description: "d",
              choices: [formChoice],
            },
          },
        ],
      },
    ],
    [
      "two sibling pages with the same identifier",
      {
        title: "t",
        description: "d",
        choices: [
          {
            label: "x",
            page: {
              id: "same",
              title: "t",
              description: "d",
              choices: [formChoice],
            },
          },
          {
            label: "y",
            page: {
              id: "same",
              title: "t",
              description: "d",
              choices: [formChoice],
            },
          },
        ],
      },
    ],
  ])("rejects %s", (_name, top) => {
    expect(() => readSiteDefinition(site(top))).toThrow(DefinitionError);
  });

  it("rejects a translation key that is not a locale code", () => {
    expect(() =>
      readSiteDefinition(
        site({
          title: { default: "t", en_US: "t" },
          description: "d",
          choices: [formChoice],
        }),
      ),
    ).toThrow(DefinitionError);
  });

  it("rejects a default locale that is not a locale code", () => {
    expect(() =>
      readSiteDefinition({
        defaultLocale: "en_US",
        top: { title: "t", description: "d", choices: [formChoice] },
      }),
    ).toThrow(DefinitionError);
  });

  it("rejects a missing default locale", () => {
    expect(() =>
      readSiteDefinition({
        top: { title: "t", description: "d", choices: [formChoice] },
      }),
    ).toThrow(DefinitionError);
  });
});

describe("placePages", () => {
  it("gives each page the chain of identifiers from the top page", () => {
    const child = (id: string, choices: unknown[]) => ({
      label: id,
      page: { id, title: id, description: "d", choices },
    });
    const definition = readSiteDefinition(
      site({
        title: "t",
        description: "d",
        choices: [
          child("a", [child("b", [formChoice])]),
          child("c", [formChoice]),
        ],
      }),
    );
    expect(placePages(definition).map((placed) => placed.path)).toEqual([
      [],
      ["a"],
      ["a", "b"],
      ["c"],
    ]);
  });
});
