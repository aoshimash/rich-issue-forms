// Entries outside the choices of a field (docs/form-definition.md, "Custom
// entries", decision 56): the same values, body, and issue check whichever
// control takes them.
import type { Model, QuestionTagboxModel } from "survey-core";
import { describe, expect, it } from "vitest";
import type {
  ChoiceFieldType,
  FieldElement,
  FormDefinition,
} from "./definition";
import { createForm } from "./form";
import { writeIssue } from "./issue-body";
import { checkBody, checkDraft } from "./issue-check";
import { writeIssueForm } from "./issue-form";

const CHOICES = [
  { value: "web", text: { default: "Web app", ja: "ウェブ" } },
  { value: "api", text: "API" },
  { value: "beta", visibleIf: "{stage} = 'test'" },
  { value: "old", enableIf: "{stage} = 'test'" },
];

function form(
  type: ChoiceFieldType,
  more: Partial<FieldElement> = {},
): FormDefinition {
  return {
    formId: "f",
    defaultLocale: "en",
    emitIssueForm: true,
    title: "t",
    description: "d",
    issueTitle: "For {on}",
    pages: [
      {
        name: "p",
        elements: [
          { type: "text", name: "stage", title: "Stage" },
          {
            type,
            name: "on",
            title: "On",
            allowCustomChoices: true,
            choices: CHOICES,
            ...more,
          },
        ],
      },
    ],
  };
}

const forms = (definition: FormDefinition) => new Map([["f", definition]]);
const single: ChoiceFieldType[] = ["dropdown", "radiogroup"];
const multiple: ChoiceFieldType[] = ["checkbox", "tagbox"];
const all = [...single, ...multiple];
const wrap = (type: ChoiceFieldType, value: string) =>
  multiple.includes(type) ? [value] : value;

function rulesFor(definition: FormDefinition, values: Record<string, unknown>) {
  return checkDraft(forms(definition), "f", values).findings.map((finding) =>
    "rule" in finding ? finding.rule : finding.type,
  );
}

describe.each(all)("the issue check of a %s with custom entries", (type) => {
  it.each(["Mainframe", "社内ツール", "a,b", "-", "None"])(
    "passes the entry %j, with and without the data block",
    (entry) => {
      const definition = form(type, { isRequired: true });
      const result = checkDraft(forms(definition), "f", {
        on: wrap(type, entry),
      });
      expect(result.findings).toEqual([]);
      const body = result.issue?.body as string;
      expect(body).toContain(`### On\n\n${entry}\n`);
      expect(checkBody(forms(definition), body).result).toBe("pass");
      const submitted = `### Stage\n\n_No response_\n\n### On\n\n${entry}\n\n### Form ID\n\nf`;
      expect(checkBody(forms(definition), submitted)).toMatchObject({
        result: "pass",
      });
    },
  );

  it.each([
    ["an empty entry", ""],
    ["white space at an end", "Mainframe "],
    ["a line break", "Main\nframe"],
    ["a choice's label", "Web app"],
    ["a choice's label in another case", "web APP"],
    ["a choice's value in another case", "WEB"],
  ])("rejects %s", (_, entry) => {
    expect(rulesFor(form(type), { on: wrap(type, entry) })).toContain(
      "invalid-custom-choice",
    );
  });

  it("still rejects a hidden and a disabled choice", () => {
    expect(rulesFor(form(type), { on: wrap(type, "beta") })).toContain(
      "hidden-choice",
    );
    expect(rulesFor(form(type), { on: wrap(type, "old") })).toContain(
      "disabled-choice",
    );
    expect(
      rulesFor(form(type), { stage: "test", on: wrap(type, "beta") }),
    ).toEqual([]);
  });

  it("rejects the entry without the property", () => {
    expect(
      rulesFor(form(type, { allowCustomChoices: false }), {
        on: wrap(type, "Mainframe"),
      }),
    ).toContain("not-a-choice");
  });

  it("applies validators to an entry", () => {
    const definition = form(type, {
      validators: [{ type: "regex", regex: "^[a-z]+$" }],
    });
    expect(rulesFor(definition, { on: wrap(type, "abc") })).toEqual([]);
    expect(rulesFor(definition, { on: wrap(type, "ABC") })).toEqual(["regex"]);
  });

  it("applies a regex to each entry of a list, not to the whole list", () => {
    const definition = form("tagbox", {
      validators: [{ type: "regex", regex: "^[a-z]+$" }],
    });
    expect(rulesFor(definition, { on: ["abc", "def"] })).toEqual([]);
    expect(rulesFor(definition, { on: ["abc", "DEF"] })).toEqual(["regex"]);
  });

  it("emits an input, and writes an empty value as GitHub does", () => {
    const definition = form(type);
    expect(writeIssueForm(definition)).toMatch(/type: "input"\n +id: "on"/);
    expect(writeIssue(definition, {}).body).toContain(
      "### On\n\n_No response_",
    );
  });

  it("reads a label typed on GitHub in any letter case as the choice", () => {
    const written = checkBody(
      forms(form(type)),
      "### Stage\n\n_No response_\n\n### On\n\n web APP \n\n### Form ID\n\nf",
    );
    expect(written.result).toBe("pass");
  });
});

describe("several entries", () => {
  it("are written after the choices, in the order given", () => {
    const { body } = writeIssue(form("tagbox"), {
      on: ["Zed", "api", "Ada", "web"],
    });
    expect(body).toContain("### On\n\nWeb app, API, Zed, Ada\n");
    expect(body).toContain('"on":["web","api","Zed","Ada"]');
    expect(checkBody(forms(form("tagbox")), body).result).toBe("pass");
  });

  it("cannot contain the separator", () => {
    for (const type of multiple) {
      expect(rulesFor(form(type), { on: ["a, b"] })).toContain(
        "invalid-custom-choice",
      );
    }
    expect(rulesFor(form("dropdown"), { on: "a, b" })).toEqual([]);
  });

  it("are one at most in a checkbox", () => {
    expect(rulesFor(form("checkbox"), { on: ["web", "x", "y"] })).toEqual([
      "invalid-custom-choice",
    ]);
    expect(rulesFor(form("tagbox"), { on: ["web", "x", "y"] })).toEqual([]);
  });

  it("need no choices in a tagbox", () => {
    const definition = form("tagbox", { isRequired: true });
    delete definition.pages[0]?.elements[1]?.choices;
    expect(rulesFor(definition, { on: ["x", "y"] })).toEqual([]);
    expect(rulesFor(definition, { on: ["x", "x"] })).toContain(
      "repeated-choice",
    );
    expect(rulesFor(definition, {})).toEqual(["required"]);
  });
});

it("the library's value for an empty Other is not an entry", () => {
  for (const type of ["radiogroup", "checkbox"] as const) {
    expect(rulesFor(form(type), { on: wrap(type, "other") })).toContain(
      "invalid-custom-choice",
    );
  }
  expect(rulesFor(form("dropdown"), { on: "other" })).toEqual([]);
});

function opened(definition: FormDefinition) {
  const model: Model = createForm(definition);
  const field = model.getQuestionByName("on") as QuestionTagboxModel;
  return { model, field };
}

describe("in the form", () => {
  it("a typed list is taken apart, and a choice's name is the choice", () => {
    const { model, field } = opened(form("tagbox"));
    field.renderedValue = ["api", "Zed,  web APP , , Ada, Zed"];
    expect(model.data.on).toEqual(["api", "Zed", "web", "Ada"]);
    expect(field.selectedChoices.map((item) => item.text)).toEqual([
      "API",
      "Zed",
      "Web app",
      "Ada",
    ]);
    const one = opened(form("dropdown"));
    one.field.value = " Web App ";
    expect(one.model.data.on).toBe("web");
  });

  it.each(["dropdown", "tagbox"] as const)(
    "a %s does not take the name of a choice that cannot be selected",
    (type) => {
      const { model, field } = opened(form(type));
      field.value = wrap(type, "Beta");
      expect(field.isEmpty()).toBe(true);
      model.setValue("stage", "test");
      field.value = wrap(type, "Beta");
      expect(model.data.on).toEqual(wrap(type, "beta"));
      model.setValue("stage", "production");
      expect(field.isEmpty()).toBe(true);
    },
  );

  it.each(["radiogroup", "checkbox"] as const)(
    "the text of Other in a %s becomes an entry on completion",
    (type) => {
      const { model, field } = opened(form(type));
      field.renderedValue = wrap(type, "other");
      expect(model.tryComplete()).toBe(false);
      field.otherValue = " Mainframe ";
      expect(model.tryComplete()).toBe(true);
      expect(model.data.on).toEqual(wrap(type, "Mainframe"));
      const named = opened(form(type));
      named.field.renderedValue = wrap(type, "other");
      named.field.otherValue = "web app";
      expect(named.model.tryComplete()).toBe(true);
      expect(named.model.data.on).toEqual(wrap(type, "web"));
      for (const name of ["Beta", "beta"]) {
        const hidden = opened(form(type));
        hidden.field.renderedValue = wrap(type, "other");
        hidden.field.otherValue = name;
        expect(hidden.model.tryComplete(), name).toBe(false);
      }
    },
  );

  it("the text of Other in a checkbox is one entry", () => {
    const { model, field } = opened(form("checkbox"));
    field.renderedValue = ["web", "other"];
    field.otherValue = "a, b";
    expect(model.tryComplete()).toBe(false);
    field.otherValue = "a,b";
    expect(model.tryComplete()).toBe(true);
    expect(model.data.on).toEqual(["web", "a,b"]);
  });
});
