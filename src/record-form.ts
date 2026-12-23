// What a record form does while the requester fills it in
// (docs/form-definition.md, "Record forms"): loads the current values of the
// selected record into the shown fields, and tells which fields the requester
// changed. Works on the library's model without a browser; the form site
// (src/form-site.ts) draws what this reports.
import type { Model, Question } from "survey-core";
import type { FormDefinition } from "./definition";
import { isIncluded } from "./included";
import {
  type CurrentValue,
  comparable,
  currentValuesOf,
  isSelectable,
  trackedFields,
  withoutChanges,
} from "./record";

export class RecordForm {
  private readonly tracked: Question[];
  private currentValues: Map<string, CurrentValue> | undefined;
  private selected: unknown;
  // The tracked fields that are shown, while a record is selected.
  private readonly shown = new Set<string>();
  // Those whose current value is a choice that cannot be selected.
  private readonly unavailable = new Set<string>();
  // The state without the requester's changes, for the last values of the
  // fields without a current value.
  private unchangedState: { key: string; values: Record<string, unknown> } = {
    key: "",
    values: {},
  };
  // The fields given their first value by the change being processed. The
  // library shows a field before it decides which of its choices are offered,
  // and removes a value whose choice is not offered yet, so the value is set
  // until the change has been processed.
  private readonly starting = new Set<Question>();
  private syncing = false;

  constructor(
    private readonly model: Model,
    private readonly definition: FormDefinition,
  ) {
    const names = trackedFields(definition);
    this.tracked = (model.getAllQuestions() as Question[]).filter((question) =>
      names.has(question.name),
    );
    // With the library's default, removing the values of hidden fields on
    // completion could show or hide further fields after the requester has
    // finished (decision 46).
    model.clearInvisibleValues = "onHiddenContainer";
    // Fired after the library has run every condition on the new value. The
    // field the requester edits is no longer starting.
    model.onValueChanged.add((_sender, { question }) => {
      if (this.syncing) return;
      this.starting.delete(question);
      this.sync();
      this.starting.clear();
    });
    model.onQuestionVisibleChanged.add(() => this.sync());
    model.onPageVisibleChanged.add(() => this.sync());
    this.sync();
  }

  // Whether the form gives the field a current value.
  isTracked(name: string): boolean {
    return this.tracked.some((question) => question.name === name);
  }

  // Whether the issue has to state the field: it holds another value than its
  // current one, or is empty because the requester's changes rule out its
  // current value.
  isChanged(name: string): boolean {
    if (!this.shown.has(name)) return false;
    const value = comparable(this.model.getValue(name));
    if (value === null && this.unavailable.has(name)) {
      return this.withoutChanges()[name] === this.currentOf(name);
    }
    return value !== this.currentOf(name);
  }

  // The current value of a field that has one in the selected record; null
  // when it is empty.
  currentOf(name: string): CurrentValue | undefined {
    return this.currentValues?.get(name);
  }

  // Whether the field is empty because its current value cannot be selected,
  // whatever the requester changed.
  isUnavailable(name: string): boolean {
    return (
      this.unavailable.has(name) &&
      comparable(this.model.getValue(name)) === null &&
      !this.isChanged(name)
    );
  }

  // Whether undo can do something: put back the current value, or, when that
  // cannot be selected, empty the field.
  canUndo(name: string): boolean {
    return (
      this.isChanged(name) &&
      comparable(this.model.getValue(name)) !== this.startOf(name)
    );
  }

  undo(name: string): void {
    if (!this.canUndo(name)) return;
    this.model.getQuestionByName(name).value = this.startOf(name) ?? undefined;
  }

  // Whether the requester has selected a record and changed none of its
  // values, so that there is nothing to request.
  get isUnchanged(): boolean {
    return (
      this.currentValues !== undefined &&
      !this.tracked.some((question) => this.isChanged(question.name))
    );
  }

  // The values of the form as the issue states them (docs/form-definition.md,
  // "Record forms"): a tracked field only when it is changed, `null` when
  // emptied, and every other field.
  requestedValues(): Record<string, unknown> {
    const values: Record<string, unknown> = Object.create(null);
    for (const { name } of this.model.getAllQuestions()) {
      if (this.shown.has(name) && !this.isChanged(name)) continue;
      values[name] = this.model.getValue(name) ?? null;
    }
    return values;
  }

  private startOf(name: string): CurrentValue {
    return this.unavailable.has(name) ? null : (this.currentOf(name) ?? null);
  }

  private withoutChanges(): Record<string, unknown> {
    const values: Record<string, unknown> = Object.create(null);
    for (const { name } of this.model.getAllQuestions()) {
      const value = this.model.getValue(name);
      if (value !== undefined && !this.isTracked(name)) values[name] = value;
    }
    const key = JSON.stringify(values);
    if (key !== this.unchangedState.key) {
      this.unchangedState = {
        key,
        values: withoutChanges(this.definition, values),
      };
    }
    return this.unchangedState.values;
  }

  // Brings the tracked fields in line with the selected record and with which
  // of them are shown. Setting a value runs the library's conditions, which
  // can show or hide further fields and choices, so this repeats until nothing
  // changes; conditions that depend on each other in a circle end at the
  // limit.
  private sync(): void {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const { recordField } = this.definition;
      const selected = this.model.getValue(recordField as string);
      if (selected !== this.selected) {
        this.selected = selected;
        this.currentValues = currentValuesOf(this.definition, selected);
        this.shown.clear();
        this.unavailable.clear();
        this.starting.clear();
        for (const question of this.tracked) setWithoutErrors(question, null);
      }
      for (let round = 0; round <= this.tracked.length; round++) {
        if (!this.syncOnce()) return;
      }
    } finally {
      this.syncing = false;
    }
  }

  private syncOnce(): boolean {
    let moved = false;
    for (const question of this.tracked) {
      const { name } = question;
      if (this.currentValues === undefined || !isIncluded(question)) {
        if (!this.shown.delete(name)) continue;
        this.unavailable.delete(name);
        this.starting.delete(question);
        setWithoutErrors(question, null);
        moved = true;
        continue;
      }
      if (!this.shown.has(name)) {
        this.shown.add(name);
        this.starting.add(question);
      }
      // An empty field whose current value can be selected again starts at it,
      // unless a change of the requester's had emptied it.
      const untouched = this.isUnavailable(name);
      const current = this.currentOf(name) ?? null;
      if (current === null || isSelectable(question, current)) {
        if (untouched) this.starting.add(question);
        this.unavailable.delete(name);
      } else {
        this.unavailable.add(name);
      }
      const start = this.startOf(name);
      if (this.starting.has(question) && comparable(question.value) !== start) {
        setWithoutErrors(question, start);
        moved = true;
      }
    }
    return moved;
  }
}

// The library validates the value as it is set. The requester has not entered
// it, so its errors are shown only when they leave the page or complete the
// form.
function setWithoutErrors(question: Question, value: CurrentValue): void {
  question.value = value ?? undefined;
  question.clearErrors();
}
