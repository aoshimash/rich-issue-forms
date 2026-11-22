// PROTOTYPE for issue #43, not product code. Runs a custom check as a field
// validator of the form library, in the form site and in the issue check.
import {
  CustomError,
  type Question,
  Serializer,
  SurveyValidator,
  ValidatorResult,
} from "survey-core";
import { normalizeText } from "./form";

// What a custom check module's default export is.
export type CheckFunction = (
  value: Value,
  values: Readonly<Record<string, Value>>,
) => unknown;
export type Value = null | string | readonly string[];

const registry = new Map<string, CheckFunction>();

// Raised for a check that throws, returns something other than a boolean, or
// is not loaded. The form site shows it on the field; the issue check reports
// "could not run".
export class CheckFault extends Error {
  constructor(
    readonly check: string,
    readonly field: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(`custom check "${check}" on field "${field}": ${message}`, options);
    this.name = "CheckFault";
  }
}

export interface FaultPolicy {
  // Returns the error text shown on the field, or throws.
  onFault(fault: CheckFault): string;
}

let policy: FaultPolicy = {
  onFault(fault) {
    throw fault;
  },
};

export function setFaultPolicy(next: FaultPolicy) {
  policy = next;
}

export function registerCheck(name: string, check: CheckFunction) {
  registry.set(name, check);
}

// The value of a field as the data block's `fields` member would hold it.
function dataValue(question: Question): Value {
  const value = question.value;
  if (value === undefined || value === null) return null;
  if (typeof value === "string") {
    const type = question.getType();
    const text =
      type === "text" || type === "comment" ? normalizeText(value) : value;
    return text === "" ? null : text;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? null : Object.freeze([...value]);
  }
  return null;
}

// The values a check receives: its own field's and those of the fields it
// lists, normalized, null for an empty value or a field that is not included.
function checkValues(
  question: Question,
  names: readonly string[],
): Readonly<Record<string, Value>> {
  const values: Record<string, Value> = Object.create(null);
  const survey = question.survey as unknown as {
    getQuestionByName(name: string): Question | null;
  };
  for (const name of [question.name, ...names]) {
    const other = survey.getQuestionByName(name);
    values[name] =
      other !== null && other.isVisible && other.isParentVisible
        ? dataValue(other)
        : null;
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

  get fields(): string[] {
    // The library loads an array property by adding to the array it gets.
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
    void value;
    const question = this.errorOwner as unknown as Question;
    const field = question.name ?? name ?? "";
    const check = registry.get(this.check);
    let result: unknown;
    let fault: CheckFault | undefined;
    if (check === undefined) {
      fault = new CheckFault(this.check, field, "not loaded");
    } else {
      try {
        const values = checkValues(question, this.fields);
        result = check(values[field] ?? null, values);
        if (typeof result !== "boolean") {
          fault = new CheckFault(
            this.check,
            field,
            `returned ${typeof result}, not a boolean`,
          );
        }
      } catch (error) {
        fault = new CheckFault(this.check, field, "threw", { cause: error });
      }
    }
    if (fault !== undefined) {
      const text = policy.onFault(fault);
      return new ValidatorResult(
        value,
        new CustomError(text, this.errorOwner as never),
      );
    }
    if (result === true) return null as unknown as ValidatorResult;
    return new ValidatorResult(
      value,
      new CustomError(this.getErrorText(field), this.errorOwner as never),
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

// The check names a definition's validators refer to.
export function checksOf(definition: unknown): string[] {
  const names = new Set<string>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (typeof node === "object" && node !== null) {
      const record = node as Record<string, unknown>;
      if (record.type === "check" && typeof record.check === "string") {
        names.add(record.check);
      }
      Object.values(record).forEach(visit);
    }
  };
  visit(definition);
  return [...names];
}

// The form site re-runs a field's checks when a field they list changes, as
// the library does for an expression validator that refers to another field:
// only for a field that has a value or shows an error.
export function revalidateDependents(model: {
  getAllQuestions(): Question[];
  onValueChanged: {
    add(handler: (sender: unknown, options: { name: string }) => void): void;
  };
}) {
  model.onValueChanged.add((_sender, options) => {
    for (const question of model.getAllQuestions()) {
      if (question.name === options.name) continue;
      const lists = question.validators.some(
        (validator) =>
          validator instanceof CheckValidator &&
          validator.fields.includes(options.name),
      );
      if (!lists) continue;
      if (question.isEmpty() && question.errors.length === 0) continue;
      question.validate(true);
    }
  });
}
