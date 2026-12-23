import { expect, it } from "vitest";
import { changedFields, fieldTexts } from "./changed-fields";
import type { FieldElement } from "./definition";

const texts = (...elements: FieldElement[]) =>
  fieldTexts({ formId: "f", defaultLocale: "en", pages: [{ elements }] });
const field = (name: string, title = name): FieldElement => ({
  type: "text",
  name,
  title,
});

it("tells new fields from changed ones, and ignores the order and the rest", () => {
  expect(
    changedFields(
      texts(field("same"), field("a"), field("gone")),
      texts(field("a", "A"), field("same"), field("constructor")),
    ),
  ).toEqual([
    { name: "a", change: "changed" },
    { name: "constructor", change: "added" },
  ]);
});
