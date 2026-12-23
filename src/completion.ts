// What completing a form does: write the issue from the completed form's
// values and decide how it reaches the new-issue page. The browser runtime
// (src/form-site.ts) opens the page; everything up to that is here, so that it
// runs and is tested without a browser.
import type { Model } from "survey-core";
import type { FormDefinition } from "./definition";
import { withUtcOffsets } from "./input-type";
import { writeIssue } from "./issue-body";
import { metadataTemplateOf } from "./issue-metadata";
import { type Handover, handover, type Repository } from "./new-issue";
import type { RecordForm } from "./record-form";

export interface CompletionHandlers {
  // Called once the form is complete, while the completion action is still
  // being handled, so that the handler can open a page and write to the
  // clipboard on the requester's action.
  written: (handover: Handover) => void;
  // Called when the issue cannot be written from the form's values. The form
  // is not completed. The values are the form's own, so this is a fault of the
  // form site or of the definition, not of the requester's input.
  failed: (error: unknown) => void;
  // Called when the form changes a record and the requester has changed none
  // of its values. The form is not completed.
  noChange: () => void;
}

// Adds the issue writing to a model built by createForm. It runs after
// createForm's own completion handler, which normalizes the text values and
// blocks completion while an error remains (decisions 21 and 27), and only
// when that handler allowed completion. `record` is set for a form that changes
// a record, and then says which values the issue states.
export function writeOnCompletion(
  model: Model,
  definition: FormDefinition,
  repository: Repository,
  record: RecordForm | undefined,
  handlers: CompletionHandlers,
): void {
  let written: Handover | undefined;
  model.onCompleting.add((sender, options) => {
    written = undefined;
    if (!options.allow) return;
    if (record?.isUnchanged) {
      options.allow = false;
      handlers.noChange();
      return;
    }
    try {
      written = handover(
        repository,
        writeIssue(
          definition,
          withUtcOffsets(definition, record?.requestedValues() ?? sender.data),
        ),
        metadataTemplateOf(definition),
      );
    } catch (error) {
      options.allow = false;
      handlers.failed(error);
    }
  });
  model.onComplete.add(() => {
    if (written !== undefined) handlers.written(written);
  });
}

// Shows a completed form again with the values it was completed with, on the
// page it was completed on.
export function reopen(model: Model): void {
  model.clear(false, false);
}
