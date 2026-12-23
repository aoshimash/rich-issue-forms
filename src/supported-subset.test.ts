// Runs the form library without a browser against small definitions, to pin
// the behavior that docs/form-definition.md relies on: which constraints the
// library enforces on values it is given, and which it applies only in the UI
// and the issue check has to enforce itself. If an upgrade of the library
// changes one of these results, the document has to be revised with it.
import {
  type IDataIssue,
  Model,
  type QuestionCheckboxModel,
  type QuestionDropdownModel,
  surveyLocalization,
} from "survey-core";
import { describe, expect, it } from "vitest";
import type { FieldElement, FormDefinition } from "./definition";
import { createForm } from "./form";
import { guards } from "./lint-dependencies";

function definition(...pages: unknown[][]): FormDefinition {
  return {
    formId: "test",
    defaultLocale: "en",
    pages: pages.map((elements, index) => ({
      name: `p${index}`,
      elements: elements as FieldElement[],
    })),
  };
}

// Two pages; the second is shown only for production.
function withProductionPage(
  first: unknown[],
  second: unknown[],
): FormDefinition {
  return {
    formId: "test",
    defaultLocale: "en",
    pages: [
      { name: "p0", elements: first as FieldElement[] },
      {
        name: "p1",
        visibleIf: "{stage} = 'production'",
        elements: second as FieldElement[],
      },
    ],
  };
}

function choice(question: QuestionCheckboxModel, value: string) {
  const found = question.visibleChoices.find((item) => item.value === value);
  if (found === undefined) throw new Error(`no choice "${value}"`);
  return found;
}

// The names of the fields with an error after validating every page. This
// is how a browserless evaluation sees a form's rules.
function failing(form: Model): string[] {
  form.validate(true);
  return form
    .getAllQuestions()
    .filter((question) => question.errors.length > 0)
    .map((question) => question.name);
}

function issues(found: IDataIssue[]) {
  return found.map((issue) => ({
    type: issue.type,
    field: issue.question?.name,
    value: issue.value,
  }));
}

const stage = {
  type: "dropdown",
  name: "stage",
  choices: ["development", "production"],
};

describe("enforced by the library on given values", () => {
  it("isRequired: an empty value, an empty array, and blank text fail", () => {
    const form = createForm(
      definition([
        { type: "text", name: "t", isRequired: true },
        { type: "comment", name: "m", isRequired: true },
        { type: "dropdown", name: "d", isRequired: true, choices: ["a"] },
        { type: "checkbox", name: "c", isRequired: true, choices: ["a"] },
        { type: "text", name: "blank", isRequired: true },
      ]),
    );
    form.data = { c: [], blank: "   " };
    expect(failing(form)).toEqual(["t", "m", "d", "c", "blank"]);
  });

  it("requiredIf: required only while the condition holds", () => {
    const form = createForm(
      definition([
        stage,
        { type: "text", name: "reason", requiredIf: "{stage} = 'production'" },
      ]),
    );
    form.data = { stage: "development" };
    expect(failing(form)).toEqual([]);
    form.data = { stage: "production" };
    expect(failing(form)).toEqual(["reason"]);
  });

  it("regex validator: a mismatch fails, an empty value passes", () => {
    const form = createForm(
      definition([
        {
          type: "text",
          name: "t",
          validators: [{ type: "regex", regex: "^[a-z]+$" }],
        },
      ]),
    );
    form.data = { t: "A1" };
    expect(failing(form)).toEqual(["t"]);
    form.data = {};
    expect(failing(form)).toEqual([]);
  });

  it("expression validator: evaluated over several fields, and also on an empty value", () => {
    const form = createForm(
      definition([
        stage,
        {
          type: "text",
          name: "instances",
          validators: [
            {
              type: "expression",
              expression: "{stage} != 'production' or {instances} >= 2",
            },
          ],
        },
      ]),
    );
    form.data = { stage: "production", instances: "1" };
    expect(failing(form)).toEqual(["instances"]);
    // Text that reads as a number is compared as a number.
    form.data = { stage: "production", instances: "10" };
    expect(failing(form)).toEqual([]);
    form.data = { stage: "production" };
    expect(failing(form)).toEqual(["instances"]);
  });

  it("validates neither a hidden field nor a field on a hidden page", () => {
    const form = createForm(
      withProductionPage(
        [
          stage,
          {
            type: "text",
            name: "approver",
            isRequired: true,
            visibleIf: "{stage} = 'production'",
          },
          {
            type: "text",
            name: "code",
            visibleIf: "{stage} = 'production'",
            validators: [{ type: "regex", regex: "^[a-z]+$" }],
          },
        ],
        [
          { type: "text", name: "ticket", isRequired: true },
          {
            type: "text",
            name: "reason",
            validators: [{ type: "expression", expression: "false" }],
          },
        ],
      ),
    );
    form.data = { stage: "development", code: "BAD", reason: "x" };
    expect(failing(form)).toEqual([]);
  });

  it("does not apply defaultValueExpression to a value missing from given data", () => {
    const form = createForm(
      definition([
        { type: "text", name: "project" },
        {
          type: "text",
          name: "environment",
          defaultValueExpression: "{project} + '-dev'",
        },
      ]),
    );
    form.data = { project: "web" };
    expect(form.data).toEqual({ project: "web" });
  });
  it("isRequired: a choice field whose value has no choice it offers fails too", () => {
    const form = createForm(
      definition([
        { type: "dropdown", name: "d", isRequired: true, choices: ["a"] },
        { type: "checkbox", name: "c", isRequired: true, choices: ["a"] },
        { type: "checkbox", name: "some", isRequired: true, choices: ["a"] },
      ]),
    );
    form.data = { d: "z", c: ["z"], some: ["a", "z"] };
    expect(failing(form)).toEqual(["d", "c"]);
  });

  it("defaultValueExpression: the first assignment fills a field that has no value yet; the next does not", () => {
    const form = createForm(
      definition([
        { type: "text", name: "project" },
        {
          type: "text",
          name: "environment",
          defaultValueExpression:
            "iif({project} notempty, {project} + '-dev', '')",
        },
      ]),
    );
    expect(form.data).toEqual({});
    form.data = { project: "web" };
    expect(form.data).toEqual({ project: "web", environment: "web-dev" });
    form.data = { project: "web" };
    expect(form.data).toEqual({ project: "web" });
  });

  // docs/form-definition.md, Dependent fields; decision 41.
  it("defaultValueExpression: applied when its field becomes visible, and recomputed until the requester edits it", () => {
    const form = createForm(
      definition([
        { type: "text", name: "project" },
        stage,
        {
          type: "text",
          name: "environment",
          visibleIf: "{project} notempty and {stage} notempty",
          defaultValueExpression:
            "iif({project} notempty and {stage} notempty, {project} + '-' + {stage}, '')",
        },
      ]),
    );
    const environment = form.getQuestionByName("environment");
    form.setValue("project", "web");
    expect([environment.isVisible, environment.value]).toEqual([
      false,
      undefined,
    ]);
    form.setValue("stage", "development");
    expect([environment.isVisible, environment.value]).toEqual([
      true,
      "web-development",
    ]);
    form.setValue("stage", "production");
    expect(environment.value).toBe("web-production");
    // Hidden again while a field it reads is empty, and filled in again
    // when that field is answered.
    form.clearValue("stage");
    expect([environment.isVisible, environment.value]).toEqual([
      false,
      undefined,
    ]);
    form.setValue("stage", "development");
    expect([environment.isVisible, environment.value]).toEqual([
      true,
      "web-development",
    ]);
    // Once edited, it no longer follows, even after being hidden and shown.
    environment.value = "web-sandbox";
    form.setValue("stage", "production");
    form.clearValue("project");
    expect(environment.isVisible).toBe(false);
    form.setValue("project", "shop");
    expect([environment.isVisible, environment.value]).toEqual([
      true,
      "web-sandbox",
    ]);
  });

  // The conditions the linter accepts as hiding a field until another is
  // answered (docs/form-definition.md, Dependent fields) are false for every
  // empty value of that field; those it does not accept are true for one.
  it.each([
    ["{a} notempty", true],
    ["{a} = 'x'", true],
    ["'x' = {a}", true],
    ["{a} = 1", true],
    ["{a} = 0", true],
    ["{a} contains 'x'", true],
    ["{a} anyof ['x']", true],
    ["{a} allof ['x']", true],
    ["{a} != 'x'", false],
    ["{a} notcontains 'x'", false],
    ["{a} anyof []", false],
    ["{a} = {c}", false],
  ])(
    "visibleIf %s hides the field while the field it reads is empty: %s",
    (visibleIf, hides) => {
      const shown = [undefined, "", []].map((value) => {
        const form = createForm(
          definition([
            { type: "checkbox", name: "a", choices: ["x", "y"] },
            { type: "text", name: "c" },
            { type: "text", name: "b", visibleIf },
          ]),
        );
        if (value !== undefined) form.setValue("a", value);
        return form.getQuestionByName("b").isVisible;
      });
      expect(shown.some((visible) => visible)).toBe(!hides);
      // The linter accepts exactly these.
      expect(guards(visibleIf).has("a")).toBe(hides);
    },
  );

  it("assigning the same data again keeps a choice that the data hides or disables", () => {
    const form = createForm(
      definition([
        stage,
        { type: "dropdown", name: "region", choices: ["east", "west"] },
        {
          type: "dropdown",
          name: "zone",
          choicesVisibleIf: "{item} contains {region}",
          choices: ["east-1", "west-1"],
        },
        {
          type: "checkbox",
          name: "services",
          choices: [
            { value: "endpoint", enableIf: "{stage} != 'development'" },
            "cache",
          ],
        },
      ]),
    );
    const data = {
      stage: "development",
      region: "west",
      zone: "east-1",
      services: ["endpoint", "cache"],
    };
    form.data = data;
    expect(form.data).toEqual({
      stage: "development",
      region: "west",
      services: ["cache"],
    });
    form.data = data;
    expect(form.data).toEqual(data);
  });
});

describe("applied only in the UI", () => {
  it("text: a line break is accepted", () => {
    const form = createForm(definition([{ type: "text", name: "t" }]));
    expect(form.setData({ t: "one\ntwo" })).toEqual([]);
    expect(form.data).toEqual({ t: "one\ntwo" });
    expect(failing(form)).toEqual([]);
  });

  it("value types: only a single-choice array is reported; a repeated choice is not", () => {
    const form = createForm(
      definition([
        { type: "text", name: "t" },
        { type: "comment", name: "m" },
        { type: "checkbox", name: "c", choices: ["a"] },
        { type: "checkbox", name: "r", choices: ["a"] },
        { type: "dropdown", name: "d", choices: ["a"] },
      ]),
    );
    const data = { t: 5, m: 6, c: "a", r: ["a", "a"], d: ["a"] };
    expect(issues(form.setData(data))).toEqual([
      { type: "invalidValueType", field: "d", value: ["a"] },
    ]);
    expect(form.data).toEqual(data);
    expect(failing(form)).toEqual([]);
  });

  it("choices: a value outside them passes validation; setData reports it", () => {
    const form = createForm(
      definition([
        { type: "dropdown", name: "d", choices: ["a"] },
        { type: "checkbox", name: "c", choices: ["a"] },
      ]),
    );
    expect(issues(form.setData({ d: "z", c: ["a", "z"] }))).toEqual([
      { type: "invalidChoiceValue", field: "d", value: "z" },
      { type: "invalidChoiceValue", field: "c", value: "z" },
    ]);
    expect(form.data).toEqual({ d: "z", c: ["a", "z"] });
    expect(failing(form)).toEqual([]);
  });

  it("hidden choice: passes validation; setData reports it; the library clears it when it becomes hidden", () => {
    const elements = [
      { type: "dropdown", name: "region", choices: ["east", "west"] },
      {
        type: "dropdown",
        name: "zone",
        choicesVisibleIf: "{item} contains {region}",
        choices: ["east-1", "west-1"],
      },
      {
        type: "checkbox",
        name: "zones",
        choices: [{ value: "east-2", visibleIf: "{region} = 'east'" }, "any"],
      },
    ];
    const given = createForm(definition(elements));
    given.setValue("region", "west");
    expect(
      issues(
        given.setData({ region: "west", zone: "east-1", zones: ["east-2"] }),
      ),
    ).toEqual([
      { type: "invalidChoiceValue", field: "zone", value: "east-1" },
      { type: "invalidChoiceValue", field: "zones", value: "east-2" },
    ]);
    expect(given.data).toEqual({
      region: "west",
      zone: "east-1",
      zones: ["east-2"],
    });
    expect(failing(given)).toEqual([]);

    // When the value that hides the choice arrives in the same data, the
    // choice becomes hidden while the data is assigned: the library drops the
    // value instead of reporting it, unless it is asked to report changes.
    const fresh = () => createForm(definition(elements));
    const data = { region: "west", zone: "east-1" };
    const dropping = fresh();
    expect(dropping.setData(data)).toEqual([]);
    expect(dropping.data).toEqual({ region: "west" });
    expect(
      issues(fresh().setData(data, { reportExpressionResultMismatches: true })),
    ).toEqual([
      { type: "expressionResultMismatch", field: "zone", value: "east-1" },
    ]);

    const edited = createForm(definition(elements));
    edited.setValue("region", "east");
    edited.setValue("zone", "east-1");
    edited.setValue("zones", ["east-2", "any"]);
    edited.setValue("region", "west");
    expect(edited.data).toEqual({ region: "west", zones: ["any"] });
  });

  it("disabled choice: passes validation and setData; kept by the library when it becomes disabled", () => {
    const elements = [
      stage,
      {
        type: "checkbox",
        name: "services",
        choices: [
          { value: "endpoint", enableIf: "{stage} = 'production'" },
          "cache",
        ],
      },
    ];
    const given = createForm(definition(elements));
    expect(
      given.setData({ stage: "development", services: ["endpoint"] }),
    ).toEqual([]);
    expect(given.getValue("services")).toEqual(["endpoint"]);
    expect(failing(given)).toEqual([]);

    // The library's default.
    surveyLocalization.defaultLocale = "en";
    const plain = new Model(definition(elements));
    plain.setValue("stage", "production");
    plain.setValue("services", ["endpoint", "cache"]);
    plain.setValue("stage", "development");
    expect(plain.getValue("services")).toEqual(["endpoint", "cache"]);
  });

  it("disabled choice: the form site clears it when it becomes disabled", () => {
    const form = createForm(
      definition([
        stage,
        {
          type: "checkbox",
          name: "services",
          choices: [
            { value: "endpoint", enableIf: "{stage} = 'production'" },
            "cache",
          ],
        },
      ]),
    );
    form.setValue("stage", "production");
    form.setValue("services", ["endpoint", "cache"]);
    form.setValue("stage", "development");
    expect(form.getValue("services")).toEqual(["cache"]);
  });

  it("disabled choice: one set by defaultValueExpression stays selected", () => {
    const form = createForm(
      definition([
        stage,
        {
          type: "dropdown",
          name: "access",
          defaultValueExpression: "'public'",
          choices: [
            { value: "public", enableIf: "{stage} = 'production'" },
            "private",
          ],
        },
      ]),
    );
    form.setValue("stage", "production");
    form.setValue("stage", "development");
    expect(form.getValue("access")).toBe("public");
  });

  it("isExclusive: passes validation and setData; clicking enforces it", () => {
    const elements = [
      {
        type: "checkbox",
        name: "services",
        choices: ["db", "cache", { value: "none", isExclusive: true }],
      },
    ];
    const given = createForm(definition(elements));
    expect(given.setData({ services: ["db", "none"] })).toEqual([]);
    expect(given.getValue("services")).toEqual(["db", "none"]);
    expect(failing(given)).toEqual([]);

    const clicked = createForm(definition(elements));
    const services = clicked.getQuestionByName(
      "services",
    ) as QuestionCheckboxModel;
    clicked.setValue("services", ["db", "cache"]);
    services.clickItemHandler(choice(services, "none"), true);
    expect(clicked.getValue("services")).toEqual(["none"]);
    services.clickItemHandler(choice(services, "db"), true);
    expect(clicked.getValue("services")).toEqual(["db"]);
  });

  it("hidden field and hidden page: a value passes validation and is removed on completion", () => {
    const form = createForm(
      withProductionPage(
        [
          stage,
          {
            type: "text",
            name: "approver",
            visibleIf: "{stage} = 'production'",
          },
        ],
        [{ type: "text", name: "ticket" }],
      ),
    );
    expect(
      form.setData({ stage: "development", approver: "a", ticket: "t" }),
    ).toEqual([]);
    expect(form.data).toEqual({
      stage: "development",
      approver: "a",
      ticket: "t",
    });
    expect(failing(form)).toEqual([]);
    expect(form.completeLastPage()).toBe(true);
    expect(form.data).toEqual({ stage: "development" });
  });

  it("read-only field: keeps a value entered before; none of its rules is applied", () => {
    const form = createForm(
      definition([
        stage,
        {
          type: "text",
          name: "owner",
          isRequired: true,
          enableIf: "{stage} = 'production'",
        },
        {
          type: "text",
          name: "deputy",
          requiredIf: "{stage} = 'development'",
          enableIf: "{stage} = 'production'",
        },
        {
          type: "text",
          name: "code",
          enableIf: "{stage} = 'production'",
          validators: [
            { type: "regex", regex: "^[a-z]+$" },
            { type: "expression", expression: "{code} = 'ok'" },
          ],
        },
      ]),
    );
    form.setValue("stage", "production");
    form.setValue("owner", "someone");
    form.setValue("stage", "development");
    expect(form.getQuestionByName("owner").isReadOnly).toBe(true);
    expect(form.getValue("owner")).toBe("someone");

    form.data = { stage: "development", code: "BAD" };
    expect(failing(form)).toEqual([]);
    form.data = { stage: "production", code: "BAD" };
    expect(failing(form)).toEqual(["owner", "code"]);
  });
});

describe("presentation defaults", () => {
  it("dropdown: type-ahead filtering is on by default", () => {
    const form = createForm(
      definition([{ type: "dropdown", name: "d", choices: ["a"] }]),
    );
    expect(
      (form.getQuestionByName("d") as QuestionDropdownModel).searchEnabled,
    ).toBe(true);
  });
});
