// Runs the form library without a browser to pin the behavior that
// docs/reference-data.md relies on: a reference data row becomes a choice whose
// attributes are choice properties, `{$item.<attribute>}` in `choicesVisibleIf`
// reads them, and type-ahead filtering in a `dropdown` works over the choices
// that remain. If an upgrade of the library changes one of these results, the
// document has to be revised with it.
import {
  type ListModel,
  Model,
  type QuestionCheckboxModel,
  type QuestionDropdownModel,
  Serializer,
} from "survey-core";
import { beforeAll, describe, expect, it } from "vitest";
import type { FieldElement, FormDefinition } from "./definition";
import { createForm, registeredAttributes } from "./form";
import { resolveReferenceData } from "./reference-data";

function definition(elements: unknown[]): FormDefinition {
  return {
    formId: "test",
    defaultLocale: "en",
    pages: [{ name: "p0", elements: elements as FieldElement[] }],
  };
}

const region = {
  type: "dropdown",
  name: "region",
  choices: ["north", "south"],
};

// Rows of a reference data file, as they become choices.
const zones = [
  {
    value: "north-1",
    text: { default: "North 1", ja: "北 1" },
    region: "north",
  },
  {
    value: "north-2",
    text: { default: "North 2", ja: "北 2" },
    region: "north",
  },
  {
    value: "south-1",
    text: { default: "South 1", ja: "南 1" },
    region: "south",
  },
];

function values(choices: { value: unknown }[]) {
  return choices.map((choice) => choice.value);
}

// Two fields whose choices depend on `region` through the attribute.
function dependent() {
  const form = createForm(
    definition([
      region,
      {
        type: "dropdown",
        name: "zone",
        choicesVisibleIf: "{region} = {$item.region}",
        choices: zones,
      },
      {
        type: "checkbox",
        name: "zones",
        choicesVisibleIf: "{region} = {$item.region}",
        choices: zones,
      },
    ]),
  );
  return {
    form,
    zone: form.getQuestionByName("zone") as QuestionDropdownModel,
    many: form.getQuestionByName("zones") as QuestionCheckboxModel,
  };
}

// Runs before `region` is registered below. The library's own model, without
// src/form.ts, which registers every attribute of a definition.
describe("a choice key that is not a registered choice property", () => {
  it("is dropped, so a condition cannot read it", () => {
    const form = new Model(
      definition([
        region,
        {
          type: "dropdown",
          name: "zone",
          choicesVisibleIf: "{region} = {$item.unregistered}",
          choices: [{ value: "north-1", unregistered: "north" }],
        },
      ]),
    );
    const zone = form.getQuestionByName("zone") as QuestionDropdownModel;
    expect(zone.toJSON().choices).toEqual(["north-1"]);
    form.setValue("region", "north");
    expect(values(zone.visibleChoices)).toEqual([]);
  });
});

describe("a registered choice attribute", () => {
  beforeAll(() => {
    Serializer.addProperty("itemvalue", { name: "region" });
  });

  it("is read by {$item.<attribute>} in choicesVisibleIf", () => {
    const { form, zone, many } = dependent();
    expect(values(zone.visibleChoices)).toEqual([]);
    expect(values(many.visibleChoices)).toEqual([]);
    form.setValue("region", "north");
    expect(values(zone.visibleChoices)).toEqual(["north-1", "north-2"]);
    expect(values(many.visibleChoices)).toEqual(["north-1", "north-2"]);
    form.locale = "ja";
    expect(zone.visibleChoices.map((choice) => choice.text)).toEqual([
      "北 1",
      "北 2",
    ]);
  });

  it("clears a selected choice that a change of the other field hides", () => {
    const { form } = dependent();
    form.setValue("region", "north");
    form.setValue("zone", "north-2");
    form.setValue("zones", ["north-1"]);
    form.setValue("region", "south");
    expect(form.data).toEqual({ region: "south" });
  });

  it("hides a choice that setData reports and validate() accepts", () => {
    const { form } = dependent();
    form.data = { region: "north" };
    const found = form.setData({ region: "north", zone: "south-1" });
    expect(found.map((issue) => [issue.type, issue.question?.name])).toEqual([
      ["invalidChoiceValue", "zone"],
    ]);
    form.data = { region: "north", zone: "south-1" };
    expect(form.validate(true)).toBe(true);
  });

  it("leaves type-ahead filtering on, matching labels in the display locale", () => {
    const { form, zone } = dependent();
    expect(zone.searchEnabled).toBe(true);
    form.locale = "ja";
    form.setValue("region", "north");
    const list = zone.dropdownListModel;
    const shown = () =>
      (
        list.popupModel.contentComponentData.model as ListModel
      ).visibleItems.map((item) => item.id);
    // What typing into the dropdown's input does.
    list.inputStringRendered = "北 2";
    expect(shown()).toEqual(["north-2"]);
    list.inputStringRendered = "北";
    expect(shown()).toEqual(["north-1", "north-2"]);
    list.inputStringRendered = "North";
    expect(shown()).toEqual([]);
  });
});

describe("createForm", () => {
  it("registers the attributes of a definition's choices, and nothing else", () => {
    createForm(
      definition([
        region,
        {
          type: "checkbox",
          name: "sites",
          choicesVisibleIf: "{region} = {$item.area}",
          choices: [
            { value: "a", area: "north", isExclusive: false },
            { value: "b", area: "south" },
          ],
        },
      ]),
    );
    expect(registeredAttributes.has("area")).toBe(true);
    // A property of the library's choice class is not an attribute.
    expect(registeredAttributes.has("isExclusive")).toBe(false);
    expect(registeredAttributes.has("value")).toBe(false);
  });

  it("filters choices by an attribute it registered", () => {
    const form = createForm(
      definition([
        region,
        {
          type: "dropdown",
          name: "site",
          choicesVisibleIf: "{region} = {$item.place}",
          choices: [
            { value: "a", place: "north" },
            { value: "b", place: "south" },
          ],
        },
      ]),
    );
    form.setValue("region", "south");
    const site = form.getQuestionByName("site") as QuestionDropdownModel;
    expect(values(site.visibleChoices)).toEqual(["b"]);
  });
});

describe("resolveReferenceData", () => {
  const data = new Map([["zones", { defaultLocale: "en", choices: zones }]]);

  it("sets a field's choices to the rows, in order, without referenceData", () => {
    const given = definition([
      { type: "dropdown", name: "zone", referenceData: "zones" },
      { type: "text", name: "other" },
    ]);
    const resolved = resolveReferenceData(given, data);
    expect(resolved.pages).toEqual([
      {
        name: "p0",
        elements: [
          { type: "dropdown", name: "zone", choices: zones },
          { type: "text", name: "other" },
        ],
      },
    ]);
    // The given definition and the data are not changed.
    expect(
      (given.pages as { elements: { referenceData?: string }[] }[])[0]
        ?.elements[0]?.referenceData,
    ).toBe("zones");
    const choices = (
      resolved.pages as { elements: { choices: unknown[] }[] }[]
    )[0]?.elements[0]?.choices;
    expect(choices).not.toBe(zones);
  });

  it("throws for a name it has no data for", () => {
    expect(() =>
      resolveReferenceData(
        definition([{ type: "dropdown", name: "x", referenceData: "nope" }]),
        data,
      ),
    ).toThrow('no reference data named "nope"');
  });
});
