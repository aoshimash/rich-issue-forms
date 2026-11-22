// Custom checks (docs/custom-checks.md): the `check` validator, registered
// with the form library as a validator class so that it runs where and when a
// field's other validators run, in the form site and in the issue check.
// Loading the check modules is done by each place: src/form-site.ts in a
// browser, src/load-checks.ts in Node.js.
import {
  CustomError,
  type ItemValue,
  type Question,
  Serializer,
  SurveyValidator,
  ValidatorResult,
} from "survey-core";
// form.ts imports this module too; normalizeText is only called at run time.
import { normalizeText } from "./form";

// A value as the data block's `fields` member holds it (SPEC 6.3).
export type CheckValue = null | string | readonly string[];
export type CheckValues = Readonly<Record<string, CheckValue>>;

// A custom check module's default export.
export type CheckFunction = (value: CheckValue, values: CheckValues) => unknown;

const registry = new Map<string, CheckFunction>();

// Makes a loaded check available to every `check` validator naming it.
export function registerCheck(name: string, check: CheckFunction): void {
  registry.set(name, check);
}

// A check that threw, returned something other than `true` or `false`, or is
// not loaded. Never a pass and never a violation.
export class CheckFault extends Error {
  constructor(
    readonly check: string,
    readonly field: string,
    reason: string,
    options?: ErrorOptions,
  ) {
    super(`custom check "${check}" on field "${field}" ${reason}`, options);
    this.name = "CheckFault";
  }
}

// What a place does with a fault: the issue check throws it, which makes its
// result "could-not-run"; the form site returns the text it shows on the
// field.
export type FaultPolicy = (fault: CheckFault) => string;

let faultPolicy: FaultPolicy = (fault) => {
  throw fault;
};

export function setFaultPolicy(policy: FaultPolicy): void {
  faultPolicy = policy;
}

// One line, quoted: a check's own message can hold anything.
function describeThrown(error: unknown): string {
  let text: string;
  try {
    text = error instanceof Error ? error.message : String(error);
  } catch {
    text = "a value that cannot be shown";
  }
  return JSON.stringify(text);
}

function isIncluded(question: Question): boolean {
  return question.isVisible && question.isParentVisible;
}

// The value of a field as the data block would hold it: normalized text, the
// chosen choice, or the chosen choices that are choices of the field in the
// order of its choice list, each once; null for an empty value or a field
// that is not included.
export function checkValueOf(question: Question): CheckValue {
  if (!isIncluded(question)) return null;
  const value: unknown = question.value;
  const type = question.getType();
  if (type === "checkbox") {
    if (!Array.isArray(value)) return null;
    const chosen = question.choices
      .map((choice: ItemValue) => choice.value)
      .filter(
        (choice: unknown, index: number, all: unknown[]) =>
          typeof choice === "string" &&
          value.includes(choice) &&
          all.indexOf(choice) === index,
      ) as string[];
    return chosen.length === 0 ? null : Object.freeze(chosen);
  }
  if (typeof value !== "string") return null;
  const text =
    type === "text" || type === "comment" ? normalizeText(value) : value;
  return text === "" ? null : text;
}

// The second argument of a check: the field's own value and the values of the
// fields it names, in an object without a prototype, frozen.
function checkValues(question: Question, names: readonly string[]) {
  const values: Record<string, CheckValue> = Object.create(null);
  const survey = question.survey as unknown as {
    getQuestionByName(name: string): Question | null;
  } | null;
  for (const name of [question.name, ...names]) {
    const other =
      name === question.name ? question : survey?.getQuestionByName(name);
    values[name] = other == null ? null : checkValueOf(other);
  }
  return Object.freeze(values);
}

export class CheckValidator extends SurveyValidator {
  getType(): string {
    return "checkvalidator";
  }

  get check(): string {
    return this.getPropertyValue("check");
  }

  set check(name: string) {
    this.setPropertyValue("check", name);
  }

  // The library loads an array property by adding to the array the getter
  // returns, so the getter keeps the array it returns.
  get fields(): string[] {
    let names = this.getPropertyValue("fields") as string[] | undefined;
    if (names === undefined) {
      names = [];
      this.setPropertyValue("fields", names);
    }
    return names;
  }

  set fields(names: string[]) {
    this.setPropertyValue("fields", names);
  }

  validate(value: unknown, name?: string): ValidatorResult {
    const question = this.errorOwner as unknown as Question;
    const field = question?.name ?? name ?? "";
    const owner = this.errorOwner as never;
    const check = registry.get(this.check);
    let result: unknown;
    let fault: CheckFault | undefined;
    if (check === undefined) {
      fault = new CheckFault(this.check, field, "is not loaded");
    } else {
      const values = checkValues(question, this.fields);
      try {
        result = check(values[question.name] ?? null, values);
        if (typeof result !== "boolean") {
          fault = new CheckFault(
            this.check,
            field,
            `returned ${result === null ? "null" : typeof result}, not true or false`,
          );
        }
      } catch (error) {
        fault = new CheckFault(
          this.check,
          field,
          `threw ${describeThrown(error)}`,
          { cause: error },
        );
      }
    }
    if (fault !== undefined) {
      return new ValidatorResult(
        value,
        new CustomError(faultPolicy(fault), owner),
      );
    }
    if (result === true) return null as unknown as ValidatorResult;
    return new ValidatorResult(
      value,
      new CustomError(this.getErrorText(field), owner),
    );
  }
}

if (!Serializer.findClass("checkvalidator")) {
  Serializer.addClass(
    "checkvalidator",
    [
      { name: "check", isRequired: true },
      { name: "fields", type: "string[]" },
    ],
    () => new CheckValidator(),
    "surveyvalidator",
  );
}

type DefinitionShape = Readonly<Record<string, unknown>>;

// The check names a form definition's `check` validators name, in the order
// of their first use.
export function checksOf(definition: DefinitionShape): string[] {
  const names = new Set<string>();
  const pages = Array.isArray(definition.pages) ? definition.pages : [];
  for (const page of pages as { elements?: unknown }[]) {
    const elements = Array.isArray(page?.elements) ? page.elements : [];
    for (const field of elements as { validators?: unknown }[]) {
      const validators = Array.isArray(field?.validators)
        ? field.validators
        : [];
      for (const validator of validators as Record<string, unknown>[]) {
        if (validator?.type === "check" && typeof validator.check === "string")
          names.add(validator.check);
      }
    }
  }
  return [...names];
}

interface Event<T> {
  add(handler: (sender: unknown, options: T) => void): void;
}

interface RevalidatedModel {
  getAllQuestions(): Question[];
  onValueChanged: Event<{ name: string }>;
  onQuestionVisibleChanged: Event<{ name: string }>;
  onPageVisibleChanged: Event<{ page: { questions: Question[] } }>;
}

// The form site re-runs a field's validators when the value a `check`
// validator of the field receives for a field it names in `fields` can have
// changed: that field's value changed, or it or its page was hidden or shown
// (a field that is not included is given null). As the library does for an
// `expression` validator that refers to another field, only when the field
// has a value or shows an error.
export function revalidateDependents(model: RevalidatedModel): void {
  const changed = (names: string[]) => {
    for (const question of model.getAllQuestions()) {
      if (names.includes(question.name)) continue;
      const depends = question.validators.some(
        (validator) =>
          validator instanceof CheckValidator &&
          validator.fields.some((name) => names.includes(name)),
      );
      if (!depends) continue;
      if (question.isEmpty() && question.errors.length === 0) continue;
      question.validate(true);
    }
  };
  model.onValueChanged.add((_sender, options) => changed([options.name]));
  model.onQuestionVisibleChanged.add((_sender, options) =>
    changed([options.name]),
  );
  model.onPageVisibleChanged.add((_sender, options) =>
    changed(options.page.questions.map((question) => question.name)),
  );
}
