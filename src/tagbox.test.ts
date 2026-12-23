// A `tagbox` is a `checkbox` with another control (decision 49): the same
// value, the same body, the same issue check, the same issue form element.
// These tests give both the same input and expect the same result, and pin the
// behavior of the library's control that docs/form-definition.md relies on.
import type { QuestionTagboxModel } from "survey-core";
import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./definition";
import { createForm } from "./form";
import { checkBody, checkDraft } from "./issue-check";
import { writeIssueForm } from "./issue-form";

function form(type: "checkbox" | "tagbox"): FormDefinition {
  return {
    formId: "f",
    defaultLocale: "en",
    emitIssueForm: true,
    title: "t",
    description: "d",
    issueTitle: "For {teams}",
    pages: [
      {
        name: "p",
        elements: [
          { type: "text", name: "stage", title: "Stage" },
          {
            type,
            name: "teams",
            title: "Teams",
            isRequired: true,
            choices: [
              { value: "red", text: { default: "Red team", ja: "赤" } },
              { value: "blue", text: "Blue team" },
              { value: "ops", visibleIf: "{stage} = 'production'" },
              { value: "db", enableIf: "{stage} = 'production'" },
              { value: "all", text: "Everyone", isExclusive: true },
            ],
          },
        ],
      },
    ],
  };
}

const draft = (type: "checkbox" | "tagbox", values: Record<string, unknown>) =>
  checkDraft(new Map([["f", form(type)]]), "f", values);

describe("a tagbox compared with a checkbox", () => {
  it.each([
    ["choices in another order", { teams: ["blue", "red"] }, "pass"],
    ["a choice shown", { stage: "production", teams: ["ops", "db"] }, "pass"],
    ["no value", { teams: null }, "fail"],
    ["an empty array", { teams: [] }, "fail"],
    ["a string", { teams: "red" }, "fail"],
    ["a value outside the choices", { teams: ["red", "green"] }, "fail"],
    ["a hidden choice", { teams: ["red", "ops"] }, "fail"],
    ["a disabled choice", { teams: ["red", "db"] }, "fail"],
    ["a repeated choice", { teams: ["red", "red"] }, "fail"],
    ["an exclusive choice with another", { teams: ["all", "red"] }, "fail"],
  ])("gives the same result for %s", (_, values, result) => {
    const found = draft("tagbox", values);
    expect(found.result).toBe(result);
    expect(found).toEqual(draft("checkbox", values));
  });

  it("writes the chosen choices in the order of the choice list, and reads them back", () => {
    const body = draft("tagbox", { teams: ["blue", "red"] }).issue?.body ?? "";
    expect(body).toContain("### Teams\n\nRed team, Blue team\n");
    expect(body).toContain('"teams":["red","blue"]');
    const forms = new Map([["f", form("tagbox")]]);
    expect(checkBody(forms, body).result).toBe("pass");
    expect(
      checkBody(forms, body.replace('["red","blue"]', '["red","green"]'))
        .result,
    ).toBe("fail");
  });

  it("emits the same issue form", () => {
    expect(writeIssueForm(form("tagbox"))).toBe(
      writeIssueForm(form("checkbox")),
    );
  });
});

describe("the library's tagbox", () => {
  // The parts of the control's model that the page uses, which the library
  // does not declare as public.
  interface Control {
    inputStringRendered: string;
    getAvailableItems(): { id: string }[];
    selectItem(value: string): void;
    popupModel: { show(): void };
    keyHandler(event: object): void;
    listModel: {
      isItemVisible(item: unknown): boolean;
      selectFocusedItem(): void;
    };
  }

  function open() {
    const model = createForm(form("tagbox"));
    const field = model.getQuestionByName("teams") as QuestionTagboxModel;
    const control = field.dropdownListModel as unknown as Control;
    return {
      model,
      type(text: string) {
        control.inputStringRendered = text;
      },
      offered: () =>
        control
          .getAvailableItems()
          .filter((item) => control.listModel.isItemVisible(item))
          .map((item) => item.id),
      // What Enter does while the list is open.
      enter: () => control.listModel.selectFocusedItem(),
      select: (value: string) => control.selectItem(value),
      showList: () => control.popupModel.show(),
      press: (keyCode: number) =>
        control.keyHandler({
          keyCode,
          preventDefault() {},
          stopPropagation() {},
        }),
    };
  }

  it("narrows the choices to those whose label contains the typed text, and adds the one in focus", () => {
    const { model, type, offered, enter } = open();
    type("blue");
    expect(offered()).toEqual(["blue"]);
    enter();
    expect(model.getValue("teams")).toEqual(["blue"]);
  });

  it("does not add text that matches no choice", () => {
    const { model, type, offered, enter } = open();
    type("green");
    expect(offered()).toEqual([]);
    enter();
    expect(model.getValue("teams")).toBeUndefined();
  });

  it("adds nothing on Tab after an entry was added with Enter", () => {
    const { model, type, showList, press } = open();
    showList();
    type("blue");
    press(13);
    expect(model.getValue("teams")).toEqual(["blue"]);
    press(9);
    expect(model.getValue("teams")).toEqual(["blue"]);
  });

  it("clears the other choices when an exclusive one is added, and the reverse", () => {
    const { model, select } = open();
    select("red");
    select("all");
    expect(model.getValue("teams")).toEqual(["all"]);
    select("blue");
    expect(model.getValue("teams")).toEqual(["blue"]);
  });

  it("removes a choice that becomes hidden or disabled", () => {
    const { model } = open();
    model.setValue("stage", "production");
    model.setValue("teams", ["red", "ops", "db"]);
    model.setValue("stage", "development");
    expect(model.getValue("teams")).toEqual(["red"]);
  });
});
