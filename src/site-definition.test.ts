import { describe, expect, it } from "vitest";
import { placePages, type SiteDefinition } from "./site-definition";

// What a site definition is checked against is tested in src/lint.test.ts.
describe("placePages", () => {
  it("gives each page the chain of identifiers from the top page", () => {
    const formChoice = { label: "A form", form: "a-form" };
    const child = (id: string, choices: unknown[]) => ({
      label: id,
      page: { id, title: id, description: "d", choices },
    });
    const definition = {
      defaultLocale: "en",
      top: {
        title: "t",
        description: "d",
        choices: [
          child("a", [child("b", [formChoice])]),
          child("c", [formChoice]),
        ],
      },
    } as SiteDefinition;
    expect(placePages(definition).map((placed) => placed.path)).toEqual([
      [],
      ["a"],
      ["a", "b"],
      ["c"],
    ]);
  });
});
