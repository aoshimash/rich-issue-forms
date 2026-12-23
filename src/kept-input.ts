// Keeps the requester's input for a reload of a form's page, and for leaving the
// page and coming back in the same tab (SPEC 6.1, decision 60). Works on the
// library's model without a browser; the form site (src/form-site.ts) says
// where the input is stored.
import type { Model, PageModel, Question } from "survey-core";

// The part of the browser's Storage that is used.
export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface Input {
  // Of the form definition that the values belong to.
  version: string;
  values: Record<string, unknown>;
  page: string | undefined;
}

export interface KeptInput {
  // Whether the form was filled in with input kept from the same version.
  restored: boolean;
  // Stores the input the form has now, as every change does by itself.
  keep: () => void;
  forget: () => void;
}

// Fills the form in with the input stored under the key, if there is any from
// the same version of the form, and stores every later change. With
// `otherVersions`, input from another version is used as well, except the
// values that the form no longer takes.
//
// The store may be missing, full, or refuse access: the form works without it.
export function keepInput(
  model: Model,
  store: () => Store,
  key: string,
  version: string,
  otherVersions = false,
): KeptInput {
  const attempt = <T>(use: (store: Store) => T): T | undefined => {
    try {
      return use(store());
    } catch {
      return undefined;
    }
  };
  const input = () =>
    JSON.stringify({
      version,
      values: model.data,
      page: (model.currentPage as PageModel | null)?.name,
    } satisfies Input);
  const untouched = input();
  const forget = () => attempt((store) => store.removeItem(key));
  const keep = () => {
    if (model.state !== "running") return;
    const now = input();
    if (now === untouched) forget();
    else attempt((store) => store.setItem(key, now));
  };

  const text = attempt((store) => store.getItem(key)) ?? undefined;
  const kept = text === undefined ? undefined : read(text);
  const restored = kept?.version === version;
  if (restored) restore(model, kept);
  else if (otherVersions && kept !== undefined) {
    restore(model, kept);
    // Choices that a changed field no longer has.
    for (const question of model.getAllQuestions() as Question[])
      question.clearIncorrectValues();
    keep();
  }
  model.onValueChanged.add(keep);
  model.onCurrentPageChanged.add(keep);
  return { restored, keep, forget };
}

// Another page of the same origin can have written it.
function read(text: string): Input | undefined {
  try {
    const input = JSON.parse(text) as Input | null;
    const { values } = input ?? {};
    return typeof values === "object" && values !== null
      ? (input as Input)
      : undefined;
  } catch {
    return undefined;
  }
}

// Sets the values one by one, as the requester did, so that what follows from
// them happens again: conditions, the current values of a record, and default
// values.
function restore(model: Model, { values, page }: Input): void {
  const questions = (model.getAllQuestions() as Question[]).sort(
    (a, b) => rank(model, a) - rank(model, b),
  );
  // A value can show or offer what another one needs, so this repeats until
  // nothing changes. Conditions that depend on each other in a circle end at
  // the limit.
  for (let round = 0; round <= questions.length; round++) {
    let moved = false;
    for (const question of questions) {
      const value = Object.hasOwn(values, question.name)
        ? values[question.name]
        : undefined;
      const before = JSON.stringify(question.value);
      if (before === JSON.stringify(value)) continue;
      if (value === undefined && question.isEmpty()) continue;
      question.value = value;
      moved ||= JSON.stringify(question.value) !== before;
    }
    if (!moved) break;
  }
  // A rule over several fields was evaluated while some were still empty. The
  // errors that remain are shown when the requester edits the field, leaves
  // the page, or completes the form.
  for (const question of questions) question.clearErrors();
  const left = model.visiblePages.find(({ name }) => name === page);
  if (left !== undefined) model.currentPage = left;
}

// Selecting a record replaces the values of other fields, so it comes first. A
// field with a default value comes last: one that already has its kept value by
// then still follows the fields it is computed from.
function rank(model: Model, question: Question): number {
  if (question.name === model.getPropertyValue("recordField")) return 0;
  return question.defaultValueExpression ? 2 : 1;
}

// Tells two versions of a text apart. Not for security.
export function versionOf(text: string): string {
  let hash = 0;
  for (let index = 0; index < text.length; index++) {
    hash = (Math.imul(hash, 31) + text.charCodeAt(index)) | 0;
  }
  return `${text.length}.${hash}`;
}
