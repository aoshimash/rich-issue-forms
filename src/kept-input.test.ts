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
function load(
  definition: FormDefinition,
  store: Store,
  version = "1",
  otherVersions = false,
) {
  const model = createForm(definition);
  const record =
    definition.recordField === undefined
      ? undefined
      : new RecordForm(model, definition);
  return {
    model,
    record,
    ...keepInput(model, () => store, KEY, version, otherVersions),
  };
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
    // In the preview, also after the form has changed.
    const changed = load(definition, store, "2", true);
    expect(changed.model.data).toEqual(after.model.data);
    expect(
      ["a", "b", "c"].map((name) => changed.record?.isChanged(name)),
    ).toEqual([true, true, false]);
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

describe("keepInput with input from other versions", () => {
  const loadChanged = (
    before: FormDefinition,
    fill: (model: Model) => void,
    now: FormDefinition,
  ) => {
    const store = memory();
    fill(load(before, store).model);
    const loadNow = () => load(now, store, "2", true);
    return { ...loadNow(), again: loadNow };
  };
  const choice = (type: "dropdown" | "radiogroup" | "tagbox", more = {}) => ({
    type,
    name: "c",
    title: "c",
    choices: ["x", "y"],
    ...more,
  });

  it("keeps the values and the page, and does not report them", () => {
    const { model, restored, again } = loadChanged(
      definitionOf([[text("a"), choice("dropdown")], [text("b")]]),
      (before) => {
        before.setValue("a", "one");
        before.setValue("c", "y");
        before.nextPage();
      },
      definitionOf([[text("a"), choice("radiogroup")], [text("b")]]),
    );
    expect(model.data).toEqual({ a: "one", c: "y" });
    expect(model.currentPage.name).toBe("p1");
    expect(restored).toBe(false);
    // Stored for the new version, so a reload keeps it as for a requester.
    expect(again().restored).toBe(true);
  });

  it("drops the values that the form no longer takes", () => {
    const now = (field: Elements[number], value: unknown) =>
      loadChanged(
        definitionOf([
          [
            text("a"),
            choice(Array.isArray(value) ? "tagbox" : "dropdown"),
            text("gone"),
          ],
        ]),
        (before) => {
          before.setValue("a", "one");
          before.setValue("c", value);
          before.setValue("gone", "z");
        },
        definitionOf([[text("a"), field]]),
      ).model.data;
    const others = choice("dropdown", { choices: ["x", "z"] });
    expect(now(others, "y")).toEqual({ a: "one" });
    // The library makes a list of one choice, and one choice or a text of a list.
    expect(now(choice("tagbox"), "y")).toEqual({ a: "one", c: ["y"] });
    expect(now(choice("dropdown"), ["x", "y"])).toEqual({ a: "one", c: "x" });
    expect(now(text("c"), ["x", "y"])).toEqual({ a: "one", c: "x, y" });
  });

  it("keeps an entry of the requester's own", () => {
    const own = { allowCustomChoices: true };
    const { model } = loadChanged(
      definitionOf([[choice("tagbox", own)]]),
      (before) => before.setValue("c", ["x", "mine"]),
      definitionOf([[choice("tagbox", { ...own, title: "changed" })]]),
    );
    expect(model.data).toEqual({ c: ["x", "mine"] });
  });
});
