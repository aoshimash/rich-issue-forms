// A form that changes a record (docs/form-definition.md, "Record forms"),
// from selecting the record to checking the issue: the form site's model
// without a browser, the body it writes, and the issue check on that body.
import type { Model } from "survey-core";
import { describe, expect, it } from "vitest";
import { reopen, writeOnCompletion } from "./completion";
import { registerCheck, setFaultPolicy } from "./custom-check";
import {
  type ChoiceElement,
  type FieldElement,
  type FormDefinition,
  isSingleChoice,
} from "./definition";
import { evaluate } from "./evaluate";
import { readBody } from "./issue-body";
import { checkBody, checkDraft } from "./issue-check";
import { openForm } from "./live-form";
import { withCurrentValues } from "./record";
import type { RecordForm } from "./record-form";

type Element = Record<string, unknown>;

const ACCOUNTS = [
  {
    value: "a",
    text: "Account A",
    regionNow: "north",
    zoneNow: "n1",
    accessNow: "read",
    reasonNow: "",
    notesNow: "First line\nSecond line",
  },
  {
    value: "b",
    text: "Account B",
    regionNow: "south",
    zoneNow: "s1",
    accessNow: "edit",
    reasonNow: "On call",
    notesNow: "",
  },
  // Its zone is not in its region.
  {
    value: "mixed",
    regionNow: "north",
    zoneNow: "s1",
    accessNow: "read",
    reasonNow: "",
    notesNow: "",
  },
];

const FIELDS: Element[] = [
  {
    type: "dropdown",
    name: "region",
    title: "Region",
    isRequired: true,
    currentValue: "regionNow",
    choices: ["north", "south"],
  },
  {
    type: "dropdown",
    name: "zone",
    title: "Zone",
    currentValue: "zoneNow",
    choicesVisibleIf: "{region} = {$item.region}",
    choices: [
      { value: "n1", region: "north" },
      { value: "n2", region: "north" },
      { value: "s1", region: "south" },
    ],
  },
  {
    type: "dropdown",
    name: "access",
    title: "Access",
    isRequired: true,
    currentValue: "accessNow",
    choices: ["read", "edit"],
  },
  {
    type: "text",
    name: "reason",
    title: "Reason",
    isRequired: true,
    visibleIf: "{access} = 'edit'",
    currentValue: "reasonNow",
  },
  {
    type: "comment",
    name: "notes",
    title: "Notes",
    currentValue: "notesNow",
  },
  { type: "text", name: "ticket", title: "Ticket" },
];

function recordForm(
  elements: Element[] = FIELDS,
  rows: Element[] = ACCOUNTS,
): FormDefinition {
  return {
    formId: "change-account",
    defaultLocale: "en",
    issueTitle: "Change {account}",
    recordField: "account",
    pages: [
      {
        name: "target",
        elements: [
          {
            type: "dropdown",
            name: "account",
            title: "Account",
            isRequired: true,
            choices: rows as ChoiceElement[],
          },
        ],
      },
      { name: "settings", elements: elements as FieldElement[] },
    ],
  };
}

interface Session {
  model: Model;
  record: RecordForm;
  // Completes the form; the written body, or why there is none.
  complete(): string | "blocked" | "no-change";
}

function open(definition: FormDefinition): Session {
  const { model, record } = openForm(definition);
  if (record === undefined) throw new Error("not a record form");
  let outcome = "blocked";
  writeOnCompletion(model, definition, { owner: "o", name: "r" }, record, {
    written: (handover) => {
      outcome =
        handover.kind === "clipboard"
          ? handover.body
          : (new URL(handover.url).searchParams.get("body") ?? "");
    },
    failed: (error) => {
      throw error;
    },
    noChange: () => {
      outcome = "no-change";
    },
  });
  return {
    model,
    record,
    complete() {
      outcome = "blocked";
      model.currentPage = model.visiblePages.at(-1);
      model.completeLastPage();
      return outcome;
    },
  };
}

function select(value: string, definition = recordForm()): Session {
  const session = open(definition);
  session.model.setValue("account", value);
  return session;
}

function fieldsIn(body: string) {
  const read = readBody(body);
  if (read.kind !== "data-block") throw new Error(`no data block: ${body}`);
  return { ...read.data.fields };
}

function check(body: string, definition = recordForm()) {
  return checkBody(new Map([[definition.formId, definition]]), body).findings;
}

function draft(
  values: Record<string, unknown>,
  definition = recordForm(),
): unknown[] {
  return checkDraft(
    new Map([[definition.formId, definition]]),
    definition.formId,
    values,
  ).findings;
}

const violation = (field: string, rule: string) => ({
  type: "violation",
  field,
  rule,
});

describe("selecting a record", () => {
  it("fills in the current values of the shown fields", () => {
    const { model, record } = select("a");
    expect(model.data).toEqual({
      account: "a",
      region: "north",
      zone: "n1",
      access: "read",
      notes: "First line\nSecond line",
    });
    expect(record.isUnchanged).toBe(true);
  });

  it("replaces the values and edits of the previous record, and keeps other fields", () => {
    const { model, record } = select("a");
    model.setValue("ticket", "T-1");
    model.setValue("notes", "Edited");
    model.setValue("zone", "n2");
    model.setValue("account", "b");
    expect(model.data).toEqual({
      account: "b",
      region: "south",
      zone: "s1",
      access: "edit",
      reason: "On call",
      ticket: "T-1",
    });
    expect(record.isUnchanged).toBe(true);
  });

  it("removes the values when the selection is cleared", () => {
    const { model, record } = select("b");
    model.setValue("ticket", "T-1");
    model.getQuestionByName("account").value = undefined;
    expect(model.data).toEqual({ ticket: "T-1" });
    expect(record.isUnchanged).toBe(false);
  });

  it("keeps edits, an emptied field included, when another field changes", () => {
    const { model } = select("a");
    model.getQuestionByName("notes").value = "";
    model.setValue("zone", "n2");
    model.setValue("ticket", "T-1");
    expect(model.getValue("notes")).toBeFalsy();
    expect(model.getValue("zone")).toBe("n2");
  });

  it("shows no error left from the previous record", () => {
    const { model } = select("a");
    const region = model.getQuestionByName("region");
    region.value = undefined;
    region.validate(true);
    expect(region.errors).toHaveLength(1);
    model.setValue("account", "b");
    expect(region.errors).toHaveLength(0);
  });

  it("lets a default of another field follow the current values", () => {
    const { model } = select(
      "a",
      recordForm([
        ...FIELDS,
        {
          type: "text",
          name: "host",
          title: "Host",
          defaultValueExpression: "{region} + '-host'",
        },
      ]),
    );
    expect(model.getValue("host")).toBe("north-host");
    model.setValue("region", "south");
    expect(model.getValue("host")).toBe("south-host");
  });
});

describe("a field that is hidden or shown", () => {
  it("starts at its current value when it is shown, and holds none while hidden", () => {
    const { model, record } = select("b");
    model.setValue("reason", "Edited");
    model.setValue("access", "read");
    expect(model.getValue("reason")).toBeUndefined();
    model.setValue("access", "edit");
    expect(model.getValue("reason")).toBe("On call");
    expect(record.isChanged("reason")).toBe(false);
  });

  it("starts at its current value when its choice is offered by the same change", () => {
    const { model, record } = select(
      "a",
      recordForm(
        FIELDS.map((field) =>
          field.name === "zone"
            ? {
                ...field,
                visibleIf: "{region} notempty",
                choicesVisibleIf: undefined,
                choices: [
                  { value: "n1", visibleIf: "{region} = 'north'" },
                  { value: "n2", visibleIf: "{region} = 'north'" },
                ],
              }
            : field,
        ),
      ),
    );
    model.getQuestionByName("region").value = undefined;
    expect(model.getValue("zone")).toBeUndefined();
    record.undo("region");
    expect(model.getValue("zone")).toBe("n1");
    expect(record.isChanged("zone")).toBe(false);
  });

  it("does not decide the visibility of another field while hidden", () => {
    // `vpn` is hidden and has a current value in the record; `contact` is
    // shown while `vpn` is empty.
    const definition = recordForm(
      [
        {
          type: "dropdown",
          name: "remote",
          title: "Remote",
          currentValue: "remoteNow",
          choices: ["yes", "no"],
        },
        {
          type: "text",
          name: "vpn",
          title: "VPN",
          currentValue: "vpnNow",
          visibleIf: "{remote} = 'yes'",
        },
        {
          type: "text",
          name: "contact",
          title: "Contact",
          isRequired: true,
          currentValue: "contactNow",
          visibleIf: "{vpn} empty",
        },
        { type: "text", name: "note", title: "Note", currentValue: "noteNow" },
      ],
      [
        {
          value: "a",
          remoteNow: "no",
          vpnNow: "old",
          contactNow: "Kim",
          noteNow: "",
        },
      ],
    );
    const { model, complete } = select("a", definition);
    expect(model.getValue("contact")).toBe("Kim");
    model.setValue("note", "New");
    const body = complete();
    expect(fieldsIn(body)).toEqual({ account: "a", note: "New" });
    expect(check(body, definition)).toEqual([]);
  });
});

describe("a current value that cannot be selected", () => {
  it.each(["visibleIf", "enableIf"])(
    "starts the field empty and unchanged when its choice has a false %s",
    (condition) => {
      const plan = {
        type: "dropdown",
        name: "plan",
        title: "Plan",
        currentValue: "planNow",
        choices: [{ value: "legacy", [condition]: "1 = 2" }, "new"],
      };
      const note = {
        type: "text",
        name: "note",
        title: "Note",
        currentValue: "noteNow",
      };
      const rows = [{ value: "a", planNow: "legacy", noteNow: "" }];
      const definition = recordForm([plan, note], rows);
      const { model, record, complete } = select("a", definition);
      expect(model.getValue("plan")).toBeUndefined();
      expect(record.isUnavailable("plan")).toBe(true);
      expect(record.isChanged("plan")).toBe(false);
      model.setValue("note", "New");
      const body = complete();
      expect(fieldsIn(body)).toEqual({ account: "a", note: "New" });
      expect(check(body, definition)).toEqual([]);
    },
  );

  it("does so for a record whose values contradict each other", () => {
    const { model, record, complete } = select("mixed");
    expect(record.isUnavailable("zone")).toBe(true);
    model.setValue("notes", "New");
    const body = complete();
    expect(fieldsIn(body)).toEqual({
      account: "mixed",
      notes: "New",
      ticket: null,
    });
    expect(check(body)).toEqual([]);
  });

  it("fills it in when another change makes the choice available", () => {
    const { model, record, complete } = select("mixed");
    model.setValue("region", "south");
    expect(model.getValue("zone")).toBe("s1");
    expect(record.isChanged("zone")).toBe(false);
    const body = complete();
    expect(fieldsIn(body)).toEqual({
      account: "mixed",
      region: "south",
      ticket: null,
    });
    expect(check(body)).toEqual([]);
  });

  it("empties it again when that change is taken back", () => {
    const { model, record } = select("mixed");
    model.setValue("region", "south");
    model.setValue("region", "north");
    expect(model.getValue("zone")).toBeUndefined();
    expect(record.isUnavailable("zone")).toBe(true);
    expect(record.isUnchanged).toBe(true);
  });

  it("empties the field again on undo", () => {
    const { model, record } = select("mixed");
    model.setValue("zone", "n2");
    expect(record.canUndo("zone")).toBe(true);
    record.undo("zone");
    expect(model.getValue("zone")).toBeUndefined();
    expect(record.isUnavailable("zone")).toBe(true);
  });

  it("does not ask to empty a field that the request shows", () => {
    // `plan` is hidden in the record, whose value for it is retired.
    const definition = recordForm(
      [
        {
          type: "dropdown",
          name: "remote",
          title: "Remote",
          currentValue: "remoteNow",
          choices: ["yes", "no"],
        },
        {
          type: "dropdown",
          name: "plan",
          title: "Plan",
          currentValue: "planNow",
          visibleIf: "{remote} = 'yes'",
          choices: [{ value: "legacy", enableIf: "1 = 2" }, "new"],
        },
      ],
      [{ value: "a", remoteNow: "no", planNow: "legacy" }],
    );
    const { model, record, complete } = select("a", definition);
    model.setValue("remote", "yes");
    expect(record.isUnavailable("plan")).toBe(true);
    const body = complete();
    expect(fieldsIn(body)).toEqual({ account: "a", remote: "yes" });
    expect(check(body, definition)).toEqual([]);
    // A draft can ask to empty it.
    expect(
      draft({ account: "a", remote: "yes", plan: null }, definition),
    ).toEqual([]);
  });

  it("states a field whose choice the changes rule out while it is hidden", () => {
    const { model, record, complete } = select(
      "a",
      recordForm(
        FIELDS.map((field) =>
          field.name === "zone"
            ? { ...field, visibleIf: "{ticket} empty" }
            : field,
        ),
      ),
    );
    model.setValue("ticket", "T-1");
    model.setValue("region", "south");
    expect(model.getValue("zone")).toBeUndefined();
    model.getQuestionByName("ticket").value = undefined;
    expect(record.isChanged("zone")).toBe(true);
    expect(fieldsIn(complete())).toMatchObject({ region: "south", zone: null });
  });
});

// Fields without a current value take part in what is offered: here the
// service, chosen first, filters the records and the zones.
describe("a form whose records are filtered by another field", () => {
  const definition = recordForm(
    [
      {
        type: "dropdown",
        name: "zone",
        title: "Zone",
        isRequired: true,
        currentValue: "zoneNow",
        choicesVisibleIf: "{service} = {$item.service}",
        choices: [
          { value: "n1", service: "s1" },
          { value: "m1", service: "s2" },
        ],
      },
      {
        type: "text",
        name: "contact",
        title: "Contact",
        isRequired: true,
        currentValue: "contactNow",
        visibleIf: "{account} notempty",
      },
      { type: "text", name: "notes", title: "Notes", currentValue: "notesNow" },
    ],
    [
      {
        value: "a",
        service: "s1",
        zoneNow: "n1",
        contactNow: "",
        notesNow: "",
      },
      {
        value: "b",
        service: "s2",
        zoneNow: "m1",
        contactNow: "",
        notesNow: "",
      },
    ],
  );
  const target = (definition.pages as { elements: Element[] }[])[0];
  target?.elements.unshift({
    type: "dropdown",
    name: "service",
    title: "Service",
    isRequired: true,
    choices: ["s1", "s2"],
  });
  Object.assign(target?.elements[1] ?? {}, {
    choicesVisibleIf: "{service} = {$item.service}",
  });

  it("starts at the current value", () => {
    const { model, record } = open(definition);
    model.setValue("service", "s1");
    model.setValue("account", "a");
    expect(model.getValue("zone")).toBe("n1");
    expect(record.isUnavailable("zone")).toBe(false);
  });

  it("does not report what the record already violates", () => {
    expect(
      draft({ service: "s1", account: "a", notes: "New" }, definition),
    ).toEqual([]);
  });
});

it("writes an issue that passes the check when two fields hide each other", () => {
  const side = (name: string, other: string) => ({
    type: "text",
    name,
    title: name,
    currentValue: `${name}Now`,
    visibleIf: `{${other}} empty`,
    requiredIf: `{${other}} empty`,
  });
  const definition = recordForm(
    [
      side("left", "right"),
      side("right", "left"),
      { type: "text", name: "notes", title: "Notes", currentValue: "notesNow" },
    ],
    [{ value: "a", leftNow: "l", rightNow: "r", notesNow: "" }],
  );
  const { model, complete } = select("a", definition);
  expect(model.data).toEqual({ account: "a", left: "l" });
  model.setValue("notes", "New");
  const body = complete();
  expect(fieldsIn(body)).toEqual({ account: "a", notes: "New" });
  expect(check(body, definition)).toEqual([]);
});

describe("undo", () => {
  it("puts back the value the field started at", () => {
    const { model, record } = select("a");
    model.setValue("notes", "Edited");
    expect(record.isChanged("notes")).toBe(true);
    record.undo("notes");
    expect(model.getValue("notes")).toBe("First line\nSecond line");
    expect(record.isChanged("notes")).toBe(false);
  });

  it("is not offered for a choice that the other values hide", () => {
    const { model, record } = select("a");
    model.setValue("region", "south");
    expect(model.getValue("zone")).toBeUndefined();
    expect(record.isChanged("zone")).toBe(true);
    expect(record.canUndo("zone")).toBe(false);
    record.undo("region");
    expect(record.isChanged("zone")).toBe(true);
    expect(record.canUndo("zone")).toBe(true);
  });

  it("does not count white space at either end as a change", () => {
    const { model, record } = select("b");
    model.setValue("reason", " On call ");
    expect(record.isChanged("reason")).toBe(false);
  });
});

describe("completing a record form", () => {
  it("is blocked while nothing has changed, also with other fields filled in", () => {
    const { model, complete } = select("a");
    model.setValue("ticket", "T-1");
    expect(complete()).toBe("no-change");
    model.setValue("zone", "n2");
    expect(fieldsIn(complete())).toEqual({
      account: "a",
      zone: "n2",
      ticket: "T-1",
    });
  });

  it("is blocked while an unchanged value breaks a rule", () => {
    const rows = [{ ...ACCOUNTS[0], regionNow: "" }];
    const { model, complete } = select("a", recordForm(FIELDS, rows));
    model.setValue("notes", "New");
    expect(complete()).toBe("blocked");
    model.setValue("region", "north");
    expect(fieldsIn(complete())).toMatchObject({ region: "north" });
  });

  it("writes an emptied field as null, and leaves out what the request hides", () => {
    const { model, complete } = select("b");
    model.getQuestionByName("zone").value = undefined;
    model.setValue("access", "read");
    const body = complete();
    expect(fieldsIn(body)).toEqual({
      account: "b",
      zone: null,
      access: "read",
      ticket: null,
    });
    expect(check(body)).toEqual([]);
  });

  it("can be reopened, with what was changed and what was not", () => {
    const { model, record, complete } = select("a");
    model.setValue("zone", "n2");
    const body = complete();
    reopen(model);
    expect(record.isChanged("zone")).toBe(true);
    expect(record.isChanged("region")).toBe(false);
    expect(complete()).toBe(body);

    reopen(model);
    record.undo("zone");
    expect(complete()).toBe("no-change");
  });

  it("leaves a reference to an unchanged field empty in the title", () => {
    const definition = {
      ...recordForm(),
      issueTitle: "Change {account} {region}",
    };
    const result = checkDraft(
      new Map([[definition.formId, definition]]),
      definition.formId,
      { account: "a", notes: "New" },
    );
    expect(result.issue?.title).toBe("Change Account A");
  });
});

describe("checking an issue of a record form", () => {
  it("takes the fields it leaves out from the record", () => {
    expect(draft({ account: "a", notes: "New" })).toEqual([]);
    // The change shows `reason`, which is empty in the record.
    expect(draft({ account: "a", access: "edit" })).toEqual([
      violation("reason", "required"),
    ]);
    // Region stays north, so its zones do.
    expect(draft({ account: "a", zone: "s1" })).toEqual([
      violation("zone", "hidden-choice"),
    ]);
    // Region changes, so the zone the record has is no longer possible.
    expect(draft({ account: "a", region: "south" })).toEqual([
      violation("zone", "hidden-choice"),
    ]);
  });

  it("reports a value the issue states and a violation of another field", () => {
    expect(draft({ account: "a", region: null, zone: null })).toEqual([
      violation("region", "required"),
    ]);
    expect(draft({ account: "b", access: "read", reason: null })).toEqual([
      violation("reason", "not-included"),
    ]);
  });

  it("does not report what the record itself violates", () => {
    const rows = [{ ...ACCOUNTS[0], regionNow: "", accessNow: "edit" }];
    const definition = recordForm(FIELDS, rows);
    expect(draft({ account: "a", notes: "New" }, definition)).toEqual([]);
    expect(
      draft({ account: "a", notes: "New", reason: null }, definition),
    ).toEqual([violation("reason", "required")]);
  });

  it("accepts a value equal to the current one, and requires a stated change", () => {
    const written = select("a");
    written.model.setValue("access", "edit");
    written.model.setValue("reason", "Rotation");
    const body = written.complete();
    const applied = recordForm(FIELDS, [
      { ...ACCOUNTS[0], accessNow: "edit", reasonNow: "Rotation" },
    ]);
    expect(check(body, applied)).toEqual([]);
    expect(evaluate(recordForm(), { account: "a", ticket: "T-1" })).toEqual([
      { field: "account", rule: "no-change" },
    ]);
  });

  it("reports only the record field when the record no longer exists", () => {
    const { model, complete } = select("a");
    model.setValue("notes", "New");
    const removed = recordForm(FIELDS, ACCOUNTS.slice(1));
    expect(
      check(complete(), removed).filter(({ type }) => type === "violation"),
    ).toEqual([
      violation("account", "not-a-choice"),
      violation("account", "required"),
    ]);
  });

  it("treats every field as usual when no record is selected", () => {
    expect(draft({ ticket: "T-1" })).toEqual([
      violation("account", "required"),
      violation("region", "required"),
      violation("access", "required"),
    ]);
  });

  it("lists no-change where the record field is declared", () => {
    expect(evaluate(recordForm(), { account: "a", other: "x" })).toEqual([
      { field: "account", rule: "no-change" },
      { field: "other", rule: "unknown-field" },
    ]);
  });

  it("reads an empty section of a body without a data block as a request to empty the field", () => {
    const body = (sections: string) =>
      `${sections}\n\n### Form ID\n\nchange-account`;
    expect(
      check(body("### Account\n\nAccount A\n\n### Notes\n\n_No response_")),
    ).toEqual([]);
    expect(
      check(body("### Account\n\nAccount A\n\n### Region\n\nNone")),
    ).toEqual([
      violation("region", "required"),
      violation("zone", "hidden-choice"),
    ]);
    // `reason` is hidden, so its empty section is read as absent.
    expect(
      check(body("### Account\n\nAccount A\n\n### Reason\n\n_No response_")),
    ).toEqual([violation("account", "no-change")]);
    expect(
      check(
        body(
          "### Account\n\nAccount A\n\n### Reason\n\n_No response_\n\n### Notes\n\nNew",
        ),
      ),
    ).toEqual([]);
  });
});

// Forms with random conditions, rules, records, and edits. For every issue
// the form site writes: the issue check passes it, it states exactly the
// fields that show another value than they started at, and draft mode writes
// the same fields from it.
describe("any record form", () => {
  setFaultPolicy((fault) => {
    throw fault;
  });
  registerCheck(
    "not-all-a",
    (_value, values) =>
      Object.values(values).filter((value) => value === "a").length < 3,
  );

  let seed = 0;
  const random = (limit: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * limit);
  };
  const pick = <T>(items: readonly T[]): T => items[random(items.length)] as T;
  const VALUES = ["a", "b", "c"] as const;

  const condition = (names: string[]) => {
    const name = pick(names);
    return pick([
      `{${name}} = '${pick(VALUES)}'`,
      `{${name}} <> '${pick(VALUES)}'`,
      `{${name}} empty`,
      `{${name}} notempty`,
      `{${name}} = '${pick(VALUES)}' or {${pick(names)}} notempty`,
    ]);
  };

  const shownNames = (model: Model): string[] =>
    model
      .getAllQuestions()
      .filter((question) => question.isVisible && question.isParentVisible)
      .map((question) => question.name);

  const randomForm = (): FormDefinition => {
    const elements: Element[] = [];
    const names = ["account"];
    const count = 3 + random(3);
    for (let index = 0; index < count; index++) {
      const name = `f${index}`;
      const type = pick(["text", "comment", "dropdown", "radiogroup"]);
      const element: Element = { type, name, title: name.toUpperCase() };
      if (index === 0 || random(4) > 0) element.currentValue = `${name}Now`;
      if (isSingleChoice(type)) {
        element.choices = VALUES.map((value) =>
          random(3) > 0
            ? { value }
            : {
                value,
                [pick(["visibleIf", "enableIf"])]:
                  random(4) === 0 ? "1 = 2" : condition(names),
              },
        );
      }
      if (index > 0 && random(2) === 0) element.visibleIf = condition(names);
      // Not both: with both, the library stops requiring the field once the
      // condition has turned false, in any form.
      const required = random(5);
      if (required === 0) element.isRequired = true;
      if (required === 1) element.requiredIf = condition(names);
      if (random(5) === 0) element.enableIf = condition(names);
      if (random(4) === 0) {
        const others = names.slice(1);
        element.validators = [
          others.length > 0 && random(2) === 0
            ? { type: "check", check: "not-all-a", fields: others, text: "x" }
            : { type: "expression", expression: condition([...names, name]) },
        ];
      }
      elements.push(element);
      names.push(name);
    }
    const rows = ["A", "B"].map((value) => {
      const row: Element = { value };
      for (const { name, type } of elements) {
        const text = isSingleChoice(type as string) ? "" : " a ";
        row[`${name}Now`] = pick([...VALUES, "", text]);
      }
      return row;
    });
    return recordForm(elements, rows);
  };

  it.each([1, 2, 3, 4])(
    "writes an issue that passes the check (%i)",
    (start) => {
      seed = start;
      let completed = 0;
      for (let form = 0; form < 30; form++) {
        const definition = randomForm();
        const { model, record, complete } = select(
          pick(["A", "B"]),
          definition,
        );
        for (let edit = 1 + random(4); edit > 0; edit--) {
          const shown = new Set(shownNames(model));
          const checkNewlyShown = () => {
            for (const name of shownNames(model)) {
              // It holds the value it starts at.
              if (!shown.has(name)) {
                expect(record.canUndo(name), JSON.stringify(definition)).toBe(
                  false,
                );
              }
            }
          };
          if (random(8) === 0) {
            model.setValue("account", pick(["A", "B"]));
            checkNewlyShown();
            continue;
          }
          const question = pick(model.getAllQuestions().slice(1));
          if (!question.isVisible || question.isReadOnly) continue;
          const value = pick([...VALUES, undefined]);
          const choices = question.visibleChoices as
            | { value: string; isEnabled: boolean }[]
            | undefined;
          if (
            value !== undefined &&
            isSingleChoice(question.getType()) &&
            !choices?.some((item) => item.value === value && item.isEnabled)
          ) {
            continue;
          }
          question.value = value;
          checkNewlyShown();
        }
        const stated = shownNames(model).filter(
          (name) => !record.isTracked(name) || record.isChanged(name),
        );
        const body = complete();
        if (body === "blocked" || body === "no-change") continue;
        completed++;
        const context = JSON.stringify({ definition, body });
        expect(Object.keys(fieldsIn(body)), context).toEqual(stated);
        // The check evaluates what the requester saw.
        const seen = withCurrentValues(definition, fieldsIn(body));
        for (const name of shownNames(model)) {
          expect(seen[name] || null, `${name} ${context}`).toEqual(
            model.getValue(name) || null,
          );
        }
        expect(check(body, definition), context).toEqual([]);
        expect(draft(fieldsIn(body), definition), context).toEqual([]);
      }
      expect(completed).toBeGreaterThan(5);
    },
  );
});

it("a condition on a date and time shows the same field in the form and in the issue", () => {
  const definition = recordForm(
    [
      { type: "text", name: "start", title: "S", inputType: "datetime-local" },
      {
        type: "text",
        name: "note",
        title: "N",
        currentValue: "noteNow",
        visibleIf: "{start} = '2026-12-24T14:30'",
      },
    ],
    [{ value: "a", noteNow: "Old" }],
  );
  const { model, complete } = select("a", definition);
  model.setValue("start", "2026-12-24T14:30");
  expect(model.getValue("note")).toBe("Old");
  model.setValue("note", "New");
  const body = complete();
  expect(fieldsIn(body)).toMatchObject({ note: "New" });
  expect(check(body, definition)).toEqual([]);
});

describe("a number and a date with a current value", () => {
  const definition = recordForm(
    [
      {
        type: "text",
        name: "seats",
        title: "Seats",
        inputType: "number",
        max: 50,
        currentValue: "seatsNow",
      },
      {
        type: "text",
        name: "ends",
        title: "Ends",
        inputType: "date",
        currentValue: "endsNow",
      },
    ],
    [{ value: "a", seatsNow: "25", endsNow: "2026-12-31" }],
  );

  it("start at it, and only a changed one is written, as a number", () => {
    const { model, record, complete } = open(definition);
    model.setValue("account", "a");
    expect(model.getValue("seats")).toBe(25);
    expect(model.getValue("ends")).toBe("2026-12-31");
    model.setValue("seats", 25);
    expect(record.isUnchanged).toBe(true);
    model.setValue("seats", 30);
    const body = complete();
    expect(body).toContain('"fields":{"account":"a","seats":30}');
    expect(
      checkBody(new Map([["change-account", definition]]), body).result,
    ).toBe("pass");
  });

  it("cannot be requested when out of range", () => {
    expect(evaluate(definition, { account: "a", seats: 51 })).toEqual([
      { field: "seats", rule: "range" },
    ]);
  });
});
