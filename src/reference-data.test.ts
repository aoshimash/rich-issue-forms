// Runs the form library without a browser to pin the behavior that
// docs/reference-data.md relies on: a reference data row becomes a choice whose
// attributes are choice properties, `{$item.<attribute>}` in `choicesVisibleIf`
// reads them, and type-ahead filtering in a `dropdown` works over the choices
// that remain. If an upgrade of the library changes one of these results, the
// document has to be revised with it.
import {
  type ListModel,
  type QuestionCheckboxModel,
  type QuestionDropdownModel,
  Serializer,
} from "survey-core";
import { describe, expect, it } from "vitest";
import { createForm, type FormDefinition } from "./form";

function definition(elements: unknown[]): FormDefinition {
  return {
    formId: "test",
    defaultLocale: "en",
    pages: [{ name: "p0", elements }],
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

describe("choice attributes", () => {
  it("a key that is not a registered choice property is dropped", () => {
    const form = createForm(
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

  it("a registered one is read by {$item.<attribute>} in choicesVisibleIf", () => {
    Serializer.addProperty("itemvalue", { name: "region" });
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
    const zone = form.getQuestionByName("zone") as QuestionDropdownModel;
    const many = form.getQuestionByName("zones") as QuestionCheckboxModel;
    expect(values(zone.visibleChoices)).toEqual([]);
    form.setValue("region", "north");
    expect(values(zone.visibleChoices)).toEqual(["north-1", "north-2"]);
    expect(values(many.visibleChoices)).toEqual(["north-1", "north-2"]);
    form.locale = "ja";
    expect(zone.visibleChoices.map((choice) => choice.text)).toEqual([
      "北 1",
      "北 2",
    ]);
  });

  it("setData reports a choice that the attribute condition hides", () => {
    Serializer.addProperty("itemvalue", { name: "region" });
    const form = createForm(
      definition([
        region,
        {
          type: "dropdown",
          name: "zone",
          choicesVisibleIf: "{region} = {$item.region}",
          choices: zones,
        },
      ]),
    );
    form.data = { region: "north" };
    const found = form.setData({ region: "north", zone: "south-1" });
    expect(found.map((issue) => [issue.type, issue.question?.name])).toEqual([
      ["invalidChoiceValue", "zone"],
    ]);
  });
});

describe("type-ahead filtering in a dropdown", () => {
  it("is on by default and narrows the choices the condition leaves", () => {
    Serializer.addProperty("itemvalue", { name: "region" });
    const form = createForm(
      definition([
        region,
        {
          type: "dropdown",
          name: "zone",
          choicesVisibleIf: "{region} = {$item.region}",
          choices: zones,
        },
      ]),
    );
    const zone = form.getQuestionByName("zone") as QuestionDropdownModel;
    expect(zone.searchEnabled).toBe(true);
    form.setValue("region", "north");
    // What typing into the dropdown's input does.
    const list = zone.dropdownListModel;
    list.inputStringRendered = "2";
    const items = (list.popupModel.contentComponentData.model as ListModel)
      .visibleItems;
    expect(items.map((item) => item.id)).toEqual(["north-2"]);
  });
});
