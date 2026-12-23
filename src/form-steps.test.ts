import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./definition";
import { createForm } from "./form";
import { stepsOf } from "./form-steps";
import { sampleDefinition } from "./sample-definition";

const sample = await sampleDefinition();

function shown(form: ReturnType<typeof createForm>, locale = "en") {
  return stepsOf(form, locale).map(({ label, state }) => [label, state]);
}

describe("the steps of a form", () => {
  it("are its pages, then the creation of the issue", () => {
    const form = createForm(sample);
    expect(shown(form)).toEqual([
      ["Basics", "current"],
      ["Resources", "next"],
      ["Create the issue on GitHub", "next"],
    ]);
  });

  it("follow the pages that the answers show, and the current page", () => {
    const form = createForm(sample);
    form.setValue("stage", "production");
    form.currentPage = form.visiblePages[1];
    expect(shown(form)).toEqual([
      ["Basics", "done"],
      ["Resources", "current"],
      ["Production approval", "next"],
      ["Create the issue on GitHub", "next"],
    ]);
  });

  it("end at the creation of the issue once the form is completed", () => {
    const form = createForm(sample);
    form.data = {
      project: "web",
      stage: "staging",
      environmentName: "web-staging",
      region: "east",
      zone: "zone-4",
      services: ["cache"],
      instances: "1",
      networkRange: "10.20.0.0/22",
    };
    form.doComplete();
    expect(shown(form)).toEqual([
      ["Basics", "done"],
      ["Resources", "done"],
      ["Create the issue on GitHub", "current"],
    ]);
  });

  it("are in the display locale", () => {
    const form = createForm(sample);
    form.locale = "ja";
    expect(shown(form, "ja").map(([label]) => label)).toEqual([
      "基本情報",
      "リソース",
      "GitHub で Issue を作成",
    ]);
  });

  it("name a page without a title", () => {
    const page = (name: string) => ({
      name,
      elements: [{ type: "text", name: `${name}-field` }],
    });
    const form = (pages: object[]) =>
      createForm({
        formId: "f",
        defaultLocale: "en",
        issueTitle: "t",
        pages,
      } as unknown as FormDefinition);
    expect(shown(form([page("a")]))[0]?.[0]).toBe("Fill in the form");
    expect(shown(form([page("a"), page("b")]))[1]?.[0]).toBe("Step 2");
  });
});
