// A `radiogroup` is a `dropdown` with another control (decision 54): the same
// value, the same body, the same issue check, the same issue form element.
// These tests give both the same input and expect the same result, and pin the
// behavior of the library's control that docs/form-definition.md relies on.
import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./definition";
import { createForm } from "./form";
import { checkBody, checkDraft } from "./issue-check";
import { writeIssueForm } from "./issue-form";

type Type = "dropdown" | "radiogroup";

function form(type: Type, isRequired = true): FormDefinition {
  return {
    formId: "f",
    defaultLocale: "en",
    emitIssueForm: true,
    title: "t",
    description: "d",
    issueTitle: "For {team}",
    pages: [
      {
        name: "p",
        elements: [
          { type: "text", name: "stage", title: "Stage" },
          {
            type,
            name: "team",
            title: "Team",
            isRequired,
            choices: [
              { value: "red", text: { default: "Red team", ja: "赤" } },
              { value: "blue", text: "Blue team" },
              { value: "ops", visibleIf: "{stage} = 'production'" },
              { value: "db", enableIf: "{stage} = 'production'" },
            ],
          },
        ],
      },
    ],
  };
}

const formsWith = (type: Type, isRequired?: boolean) =>
  new Map([["f", form(type, isRequired)]]);

describe("a radiogroup compared with a dropdown", () => {
  it.each([
    ["a choice", { team: "blue" }, "pass"],
    ["a choice shown", { stage: "production", team: "ops" }, "pass"],
    ["a choice enabled", { stage: "production", team: "db" }, "pass"],
    ["no value", { team: null }, "fail"],
    ["an array", { team: ["red"] }, "fail"],
    ["a value outside the choices", { team: "green" }, "fail"],
    ["a hidden choice", { team: "ops" }, "fail"],
    ["a disabled choice", { team: "db" }, "fail"],
  ])("gives the same result for %s", (_, values, result) => {
    const found = checkDraft(formsWith("radiogroup"), "f", values);
    expect(found.result).toBe(result);
    expect(found).toEqual(checkDraft(formsWith("dropdown"), "f", values));
  });

  it("writes the choice's label and value, and reads them back", () => {
    const forms = formsWith("radiogroup");
    const issue = checkDraft(forms, "f", { team: "red" }).issue;
    expect(issue?.title).toBe("For Red team");
    const body = issue?.body ?? "";
    expect(body).toContain("### Team\n\nRed team\n");
    expect(body).toContain('"team":"red"');
    expect(checkBody(forms, body).result).toBe("pass");
    expect(
      checkBody(forms, body.replace('"team":"red"', '"team":"green"')).result,
    ).toBe("fail");
  });

  it("writes an empty value as None, and reads it back", () => {
    const forms = formsWith("radiogroup", false);
    const body = checkDraft(forms, "f", { team: null }).issue?.body ?? "";
    expect(body).toContain("### Team\n\nNone\n");
    expect(checkBody(forms, body).result).toBe("pass");
  });

  it("reads a body without a data block, as an emitted issue form creates it", () => {
    const body = (team: string) =>
      `### Stage\n\n_No response_\n\n### Team\n\n${team}\n\n### Form ID\n\nf`;
    const forms = formsWith("radiogroup", false);
    expect(checkBody(forms, body("Blue team")).result).toBe("pass");
    expect(checkBody(forms, body("None")).result).toBe("pass");
    expect(checkBody(forms, body("Green team")).result).toBe("fail");
  });

  it("emits the same issue form", () => {
    expect(writeIssueForm(form("radiogroup"))).toBe(
      writeIssueForm(form("dropdown")),
    );
  });
});

describe("the library's radiogroup", () => {
  it("removes a choice that becomes hidden or disabled", () => {
    for (const choice of ["ops", "db"]) {
      const model = createForm(form("radiogroup"));
      model.setValue("stage", "production");
      model.setValue("team", choice);
      model.setValue("stage", "development");
      expect(model.getValue("team")).toBeUndefined();
    }
  });
});
