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
import { beforeAll, describe, expect, it } from "vitest";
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

// Runs before `region` is registered below.
describe("a choice key that is not a registered choice property", () => {
  it("is dropped, so a condition cannot read it", () => {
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
