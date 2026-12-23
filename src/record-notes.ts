// Marks the fields of a record form that the requester changed, and shows the
// current value next to them (docs/form-definition.md, "Record forms").
import type { Model, Question, QuestionSelectBase } from "survey-core";
import { isSingleChoice } from "./definition";
import { message } from "./messages";
import type { RecordForm } from "./record-form";

// Draws a note below each field whose value differs from its current value or
// whose current value cannot be selected, and keeps it up to date. The note is
// a node of its own in the field's element, not a description or a title
// action of the library's: a description belongs to the form author, and
// title actions move into a menu on a narrow screen. Returns a function that
// redraws every note, for a change of the display locale.
export function drawRecordNotes(
  model: Model,
  record: RecordForm,
  locale: () => string,
): () => void {
  const notes = new Map<string, { root: HTMLElement; note: HTMLElement }>();

  const draw = (question: Question) => {
    const { name } = question;
    const drawn = notes.get(name);
    if (drawn === undefined) return;
    const { root, note } = drawn;
    const changed = record.isChanged(name);
    // An attribute, not a class: the library writes the class list again.
    root.toggleAttribute("data-rif-changed", changed);
    note.hidden = !changed && !record.isUnavailable(name);
    if (note.hidden) {
      note.classList.remove("rif-record-note-open");
      note.replaceChildren();
      return;
    }
    const text = document.createElement("button");
    text.type = "button";
    text.className = "rif-record-note-text";
    text.textContent = message(
      changed ? "changedFrom" : "unavailable",
      locale(),
    ).replace("{value}", () => shownValue(question, record, locale()));
    const open = note.classList.contains("rif-record-note-open");
    text.setAttribute("aria-expanded", String(open));
    text.addEventListener("click", () => {
      note.classList.toggle("rif-record-note-open");
      text.setAttribute(
        "aria-expanded",
        String(note.classList.contains("rif-record-note-open")),
      );
    });
    note.replaceChildren(text);
    if (!record.canUndo(name)) return;
    const undo = document.createElement("button");
    undo.type = "button";
    undo.className = "rif-record-note-undo";
    undo.textContent = message("undo", locale());
    undo.setAttribute(
      "aria-label",
      `${undo.textContent}: ${question.locTitle.renderedHtml}`,
    );
    undo.addEventListener("click", () => {
      record.undo(name);
      question.focus();
    });
    note.append(undo);
  };

  const drawAll = () => {
    for (const name of notes.keys()) draw(model.getQuestionByName(name));
  };

  // Called again when the library builds the field's element anew, such as on
  // a return to its page.
  model.onAfterRenderQuestion.add((_sender, { question, htmlElement }) => {
    if (!record.isTracked(question.name)) return;
    const note = document.createElement("div");
    note.className = "rif-record-note";
    htmlElement.append(note);
    notes.set(question.name, { root: htmlElement, note });
    draw(question);
  });
  model.onValueChanged.add(drawAll);
  return drawAll;
}

function shownValue(
  question: Question,
  record: RecordForm,
  locale: string,
): string {
  const value = record.currentOf(question.name) ?? null;
  if (value === null) return message("emptyValue", locale);
  if (!isSingleChoice(question.getType())) return String(value);
  const choice = (question as QuestionSelectBase).choices.find(
    (item) => item.value === value,
  );
  return choice?.text ?? String(value);
}
