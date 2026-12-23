// The form as the requester fills it in: the library's model with what this
// project adds to it while values are edited. Works without a browser; the form
// site (src/form-site.ts) draws it.
import type { Model, Question, QuestionSelectBase } from "survey-core";
import { isAvailable } from "./custom-entries";
import { type FormDefinition, isChoiceType } from "./definition";
import { createForm } from "./form";
import { isIncluded } from "./included";
import { RecordForm } from "./record-form";

export interface LiveForm {
  model: Model;
  // Set for a form that changes a record.
  record: RecordForm | undefined;
}

export function openForm(definition: FormDefinition): LiveForm {
  const model = createForm(definition);
  // A hidden field holds no value, so that conditions read what the issue
  // states. With the library's default, the values are removed on completion,
  // which can show or hide further fields after the requester has finished
  // (decision 68).
  model.clearInvisibleValues = "onHiddenContainer";
  // The default values that hidden fields got when the model was built.
  for (const question of model.getAllQuestions() as Question[]) {
    question.clearValueIfInvisible("onHiddenContainer");
  }
  if (definition.recordField !== undefined) {
    return { model, record: new RecordForm(model, definition) };
  }
  restoreInput(model);
  return { model, record: undefined };
}

// Gives a field that is shown again the value that the requester had entered
// before it was hidden. A default value is left to the library, which computes
// it when the field is shown.
function restoreInput(model: Model): void {
  const questions = model.getAllQuestions() as Question[];
  const entered = new Map<Question, unknown>();
  let shown = new Set(questions.filter(isIncluded));
  let restoring = false;
  model.onValueChanged.add((_sender, { question: edited }) => {
    // While the conditions run, the library reports the values that they remove
    // or fill in, before it has decided which fields and choices are shown. It
    // reports the edited value last.
    // biome-ignore lint/complexity/useLiteralKeys: the property is private
    if (restoring || model["isRunningConditions"]) return;
    restoring = true;
    try {
      // A restored value can show further fields. Each field is restored at
      // most once, so conditions that depend on each other in a circle end.
      const restored = new Set<Question>();
      for (;;) {
        const next = questions.find(
          (question) =>
            isIncluded(question) &&
            !shown.has(question) &&
            entered.has(question) &&
            !restored.has(question),
        );
        if (next === undefined) break;
        restored.add(next);
        next.value = available(next, entered.get(next));
      }
    } finally {
      restoring = false;
    }
    shown = new Set(questions.filter(isIncluded));
    for (const question of shown) {
      if (question.isValueDefault) entered.delete(question);
      else if (
        question === edited ||
        entered.has(question) ||
        !question.isEmpty()
      ) {
        const { value } = question;
        // A copy, because the library changes the array of a list in place.
        entered.set(question, Array.isArray(value) ? [...value] : value);
      }
    }
  });
}

// The value without the choices that are not offered now.
function available(question: Question, value: unknown): unknown {
  if (!isChoiceType(question.getType())) return value;
  const field = question as QuestionSelectBase;
  if (Array.isArray(value)) {
    return value.filter((entry) => isAvailable(field, entry));
  }
  return typeof value === "string" && isAvailable(field, value)
    ? value
    : undefined;
}
