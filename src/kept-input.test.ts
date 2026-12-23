import type { Model } from "survey-core";
import { describe, expect, it } from "vitest";
import { reopen } from "./completion";
import type { FormDefinition } from "./definition";
import { createForm } from "./form";
import { keepInput, type Store, versionOf } from "./kept-input";
import { RecordForm } from "./record-form";

const KEY = "key";

function memory(): Store & { texts: Map<string, string> } {
  const texts = new Map<string, string>();
  return {
    texts,
    getItem: (key) => texts.get(key) ?? null,
    setItem: (key, text) => void texts.set(key, text),
    removeItem: (key) => void texts.delete(key),
  };
}

type Elements = FormDefinition["pages"][number]["elements"];

const definitionOf = (
  pages: Elements[],
  form: Partial<FormDefinition> = {},
): FormDefinition => ({
  formId: "f",
  defaultLocale: "en",
  issueTitle: "T",
  pages: pages.map((elements, index) => ({ name: `p${index}`, elements })),
  ...form,
});

// The page as it is loaded: the form with what the store holds.
function load(definition: FormDefinition, store: Store, version = "1") {
  const model = createForm(definition);
  const record =
    definition.recordField === undefined
      ? undefined
      : new RecordForm(model, definition);
  return { model, record, ...keepInput(model, () => store, KEY, version) };
}

const text = (name: string, more = {}) => ({
  type: "text" as const,
  name,
  title: name,
  ...more,
});

// Fills in the form with the first function, and expects the same values after
// a reload.
function reloaded(
  definition: FormDefinition,
  fill: (model: Model) => void,
): Model {
  const store = memory();
  const before = load(definition, store).model;
  fill(before);
  const after = load(definition, store);
  expect(after.restored).toBe(true);
  expect(after.model.data).toEqual(before.data);
  expect(after.model.currentPage.name).toBe(before.currentPage.name);
  return after.model;
}

describe("keepInput", () => {
  it("keeps the values and the page", () => {
    const definition = definitionOf([
      [
        text("a"),
        { type: "checkbox", name: "b", title: "b", choices: ["x", "y"] },
      ],
      [text("n", { inputType: "number" })],
    ]);
    reloaded(definition, (model) => {
      model.setValue("a", "one\u{1F600}");
      model.setValue("b", ["y", "x"]);
      model.setValue("n", 3);
      model.nextPage();
    });
  });

  it("keeps values that are shown or offered only with other values", () => {
    const definition = definitionOf([
      [
        text("late", { visibleIf: "{pick} = 'p'" }),
        {
          type: "dropdown",
          name: "pick",
          title: "pick",
          choices: ["o", { value: "p", visibleIf: "{first} = 'yes'" }],
        },
        text("first"),
      ],
      [text("last", { visibleIf: "{late} notempty" })],
    ]);
    reloaded(definition, (model) => {
      model.setValue("first", "yes");
      model.setValue("pick", "p");
      model.setValue("late", "l");
      model.nextPage();
      model.setValue("last", "z");
    });
  });

  it("keeps entries that are not in the list", () => {
    const own = { allowCustomChoices: true, choices: ["x", "y"] };
    const definition = definitionOf([
      [
        { type: "dropdown", name: "a", title: "a", ...own },
        { type: "radiogroup", name: "b", title: "b", ...own },
        { type: "checkbox", name: "c", title: "c", ...own },
        { type: "tagbox", name: "d", title: "d", allowCustomChoices: true },
      ],
    ]);
    reloaded(definition, (model) => {
      model.setValue("a", "Own");
      model.setValue("b", "Other one");
      model.setValue("c", ["x", "third"]);
      model.setValue("d", ["h1", "h2"]);
    });
  });

  describe("with a default value", () => {
    const definition = definitionOf([
      [text("name", { defaultValueExpression: "{base} + '-x'" }), text("base")],
    ]);

    it("still computes one that the requester has not edited", () => {
      const model = reloaded(definition, (before) =>
        before.setValue("base", "a"),
      );
      expect(model.getValue("name")).toBe("a-x");
      model.setValue("base", "b");
      expect(model.getValue("name")).toBe("b-x");
    });

    it("does not replace one that the requester has edited", () => {
      const model = reloaded(definition, (before) => {
        before.setValue("base", "a");
        before.getQuestionByName("name").value = "mine";
      });
      model.setValue("base", "b");
      expect(model.getValue("name")).toBe("mine");
    });

    it("leaves one empty that the requester has emptied", () => {
      const model = reloaded(definition, (before) => {
        before.setValue("base", "a");
        before.getQuestionByName("name").clearValue();
      });
      expect(model.getValue("name")).toBeUndefined();
    });
  });

  it("keeps the changes to a record and starts the rest at its values", () => {
    const definition = definitionOf(
      [
        [
          {
            type: "dropdown",
            name: "host",
            title: "host",
            isRequired: true,
            choices: [
              { value: "h1", aNow: "one", bNow: "two", cNow: "three" },
              { value: "h2", aNow: "1", bNow: "2", cNow: "3" },
            ] as unknown as string[],
          },
        ],
        [
          text("a", { currentValue: "aNow" }),
          text("b", { currentValue: "bNow" }),
          text("c", { currentValue: "cNow" }),
        ],
      ],
      { recordField: "host" },
    );
    const store = memory();
    const before = load(definition, store);
    before.model.setValue("host", "h2");
    before.model.nextPage();
    before.model.setValue("a", "changed");
    before.model.getQuestionByName("b").clearValue();
    const after = load(definition, store);
    expect(after.model.data).toEqual({ host: "h2", a: "changed", c: "3" });
    expect(after.model.currentPage.name).toBe("p1");
    expect(
      ["a", "b", "c"].map((name) => after.record?.isChanged(name)),
    ).toEqual([true, true, false]);
    expect(after.record?.currentOf("a")).toBe("1");
  });

  it("shows no errors until the requester goes on", () => {
    const definition = definitionOf([
      [text("a", { validators: [{ type: "regex", regex: "^x$" }] }), text("b")],
    ]);
    const model = reloaded(definition, (before) => before.setValue("a", "no"));
    expect(model.getQuestionByName("a").errors).toHaveLength(0);
    expect(model.validate()).toBe(false);
  });

  const simple = definitionOf([[text("a")], [text("b")]]);

  it("stores nothing until the requester has entered something", () => {
    const store = memory();
    const { model, restored } = load(simple, store);
    expect(restored).toBe(false);
    model.setValue("a", "x");
    expect(store.texts.size).toBe(1);
    model.clearValue("a");
    expect(store.texts.size).toBe(0);
  });

  it("does not fill in a form that has changed", () => {
    const store = memory();
    load(simple, store).model.setValue("a", "x");
    const { model, restored } = load(simple, store, "2");
    expect(restored).toBe(false);
    expect(model.data).toEqual({});
  });

  it("forgets the input, and keeps it again when the form is reopened", () => {
    const store = memory();
    const { model, forget, keep } = load(simple, store);
    model.setValue("a", "x");
    model.nextPage();
    model.completeLastPage();
    forget();
    expect(store.texts.size).toBe(0);
    reopen(model);
    keep();
    expect(load(simple, store).model.data).toEqual({ a: "x" });
  });

  it("works without a store, and with one that holds something else", () => {
    const refused = (): Store => {
      throw new Error("refused");
    };
    const model = createForm(simple);
    const kept = keepInput(model, refused, KEY, "1");
    expect(kept.restored).toBe(false);
    model.setValue("a", "x");
    expect(kept.forget).not.toThrow();
    for (const held of ["{", "null", "3", '{"version":"1"}']) {
      const store = memory();
      store.setItem(KEY, held);
      expect(load(simple, store).restored, held).toBe(false);
    }
  });
});

describe("versionOf", () => {
  it("differs for different texts", () => {
    const texts = ["", "a", "b", "ab", "ba", '{"a":1}', '{"a":2}'];
    expect(new Set(texts.map(versionOf)).size).toBe(texts.length);
  });
});
