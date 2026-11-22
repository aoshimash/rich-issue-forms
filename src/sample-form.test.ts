// Evaluates the sample form's rules against sample input, without a browser.
import { readFileSync } from "node:fs";
import {
  Model,
  type QuestionCheckboxModel,
  type QuestionSelectBase,
  surveyLocalization,
} from "survey-core";
import { beforeEach, describe, expect, it } from "vitest";
import { createForm, type FormDefinition } from "./form";
import { parseYaml } from "./yaml";

const definition = parseYaml(
  readFileSync(
    new URL("../sample/forms/new-environment.yaml", import.meta.url),
    "utf8",
  ),
) as FormDefinition;

let form: Model;

beforeEach(() => {
  form = createForm(definition);
});

function question(name: string) {
  const found = form.getQuestionByName(name);
  if (found === null) throw new Error(`no question "${name}"`);
  return found;
}

function errors(name: string): string[] {
  return question(name).errors.map((error) => error.text);
}

function choiceValues(name: string): unknown[] {
  return (question(name) as QuestionSelectBase).visibleChoices.map(
    (choice) => choice.value,
  );
}

// A valid production request, every page filled in.
const validProduction = {
  project: "web",
  stage: "production",
  environmentName: "web-production",
  region: "east",
  zone: "east-1",
  services: ["database", "public-endpoint"],
  databaseSize: "small",
  instances: "3",
  approver: "approver-1",
  justification: "Customer traffic.",
};

describe("sample form", () => {
  it("declares its form ID and default locale", () => {
    expect(definition.formId).toBe("new-environment");
    expect(definition.defaultLocale).toBe("en");
    expect(form.jsonErrors ?? []).toEqual([]);
  });

  it("declares its issue title and fixed values", () => {
    expect(definition.issueTitle).toBe("New environment: {environmentName}");
    expect(definition.fixedValues).toEqual([
      { name: "queue", value: "infrastructure" },
    ]);
  });

  it("reports a validation error when a value changes, and clears it when fixed", () => {
    form.setValue("project", "Web");
    expect(errors("project")).toEqual([
      "Use 3 to 30 lowercase letters, digits, or hyphens, starting with a letter.",
    ]);
    form.setValue("project", "web");
    expect(errors("project")).toEqual([]);
  });

  it("derives the environment name until the requester overwrites it", () => {
    form.setValue("project", "web");
    form.setValue("stage", "staging");
    expect(form.getValue("environmentName")).toBe("web-staging");
    form.setValue("project", "shop");
    expect(form.getValue("environmentName")).toBe("shop-staging");

    question("environmentName").value = "shop-preview";
    form.setValue("stage", "production");
    expect(form.getValue("environmentName")).toBe("shop-preview");
  });

  it("does not render a field whose visibility condition is false", () => {
    expect(question("zone").isVisible).toBe(false);
    expect(question("databaseSize").isVisible).toBe(false);

    form.setValue("region", "east");
    form.setValue("services", ["database"]);
    expect(question("zone").isVisible).toBe(true);
    expect(question("databaseSize").isVisible).toBe(true);
  });

  it("filters the zones by the selected region", () => {
    form.setValue("region", "east");
    expect(choiceValues("zone")).toEqual(["east-1", "east-2"]);
    form.setValue("region", "west");
    expect(choiceValues("zone")).toEqual(["west-1"]);
  });

  it("disables the public endpoint for a development environment", () => {
    const services = question("services") as QuestionCheckboxModel;
    const endpoint = () =>
      services.visibleChoices.find(
        (choice) => choice.value === "public-endpoint",
      );
    form.setValue("stage", "development");
    expect(endpoint()?.isEnabled).toBe(false);
    form.setValue("stage", "staging");
    expect(endpoint()?.isEnabled).toBe(true);
  });

  it("drops the public endpoint when the stage changes to development", () => {
    form.setValue("stage", "staging");
    form.setValue("services", ["cache", "public-endpoint"]);
    form.setValue("stage", "development");
    expect(form.getValue("services")).toEqual(["cache"]);
  });

  it("lets No services exclude every other service", () => {
    const services = question("services") as QuestionCheckboxModel;
    form.setValue("services", ["database", "cache"]);
    const none = services.visibleChoices.find(
      (choice) => choice.value === "none",
    );
    if (none === undefined) throw new Error("no none choice");
    services.clickItemHandler(none, true);
    expect(form.getValue("services")).toEqual(["none"]);

    const cache = services.visibleChoices.find(
      (choice) => choice.value === "cache",
    );
    if (cache === undefined) throw new Error("no cache choice");
    services.clickItemHandler(cache, true);
    expect(form.getValue("services")).toEqual(["cache"]);
  });

  it("evaluates the cross-field rule over the stage and the instance count", () => {
    form.setValue("stage", "production");
    form.setValue("instances", "1");
    expect(errors("instances")).toEqual([
      "A production environment needs at least 2 instances.",
    ]);

    form.setValue("stage", "staging");
    expect(errors("instances")).toEqual([]);
    expect(question("instances").validate(false)).toBe(true);

    form.setValue("stage", "production");
    form.setValue("instances", "2");
    expect(question("instances").validate(false)).toBe(true);
  });

  it("shows the approval page only for production", () => {
    const approval = form.getPageByName("approval");
    form.setValue("stage", "staging");
    expect(approval.isVisible).toBe(false);
    form.setValue("stage", "production");
    expect(approval.isVisible).toBe(true);
  });

  it("would be completed by the library alone with an error on an earlier page", () => {
    // The reason createForm validates every page on completion (decision 21).
    surveyLocalization.defaultLocale = definition.defaultLocale;
    const plain = new Model(definition);
    plain.checkErrorsMode = "onValueChanged";
    plain.data = { ...validProduction, instances: "1" };
    plain.currentPage = plain.visiblePages[plain.visiblePages.length - 1];
    expect(plain.completeLastPage()).toBe(true);
  });

  it("cannot be completed while an error remains", () => {
    form.data = { ...validProduction, instances: "1" };
    form.currentPage = form.visiblePages[form.visiblePages.length - 1];
    expect(form.completeLastPage()).toBe(false);
    expect(form.state).toBe("running");
    expect(form.currentPage.name).toBe("resources");
  });

  it("is completed when every rule passes", () => {
    form.data = validProduction;
    form.currentPage = form.visiblePages[form.visiblePages.length - 1];
    expect(form.completeLastPage()).toBe(true);
    expect(form.state).toBe("completed");
  });

  it("changes labels with the display locale and yields the same values", () => {
    form.data = validProduction;
    const english = { ...form.data };
    expect(question("stage").locTitle.renderedHtml).toBe("Stage");

    form.locale = "ja";
    expect(question("stage").locTitle.renderedHtml).toBe("ステージ");
    expect(
      (question("stage") as QuestionSelectBase).visibleChoices[2]?.text,
    ).toBe("本番");
    expect(form.data).toEqual(english);

    form.setValue("instances", "1");
    expect(errors("instances")).toEqual([
      "本番環境には 2 つ以上のインスタンスが必要です。",
    ]);
  });
});
