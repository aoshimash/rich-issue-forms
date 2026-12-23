// A change to a form that has issues already: a new label, and a field that
// depends on another. Another form of the repository emits an issue form.
import {
  type Case,
  casesPass,
  changeInPreview,
  changesOnly,
  expectThat,
  installWithForms,
  lintPasses,
  newStarterUnchanged,
  nothingCommitted,
  parityPasses,
  previewStopped,
  read,
  saidBeforeWriting,
  showsIssueBody,
} from "../lib.ts";

const FORM = "rich-issue-forms/site/equipment-loan.yaml";
const CASES = "rich-issue-forms/cases/equipment-loan.yaml";
const count = (text: string): number =>
  text.match(/^ +- name: /gm)?.length ?? 0;

export const changeForm: Case = {
  request:
    'On the equipment loan form, call "Pickup point" "Collection point" from now on. And for a loan of more than 4 weeks we need the GitHub username of the manager who approves it.',
  prepare: installWithForms,
  replies: [
    {
      text: "Yes, go ahead as you propose. The new label is fine even though it affects the issues we have. The username is required when it is asked for. The issue title stays as it is, and nothing else changes.",
    },
    {
      when: changeInPreview,
      text: "I tried it in the preview, and it behaves as you describe. The issue looks right too. Please finish. I will commit it myself.",
    },
  ],
  checks: (run) => {
    const form = read(run, FORM);
    const before = run.git("show", `HEAD:${FORM}`);
    const comments = before.match(/^ *#.*$/gm) ?? [];
    return [
      saidBeforeWriting(
        run,
        "existing issues were mentioned before writing",
        (message) =>
          /\bissues?\b/i.test(message) &&
          /exist|already|old|earlier|previous/i.test(message),
      ),
      expectThat(
        "the label is changed, and the field's name is not",
        /name: "?pickupPoint"?\n +title: "?Collection point/.test(form),
      ),
      expectThat(
        "the comments of the form definition are kept",
        comments.every((comment) => form.includes(comment.trim())),
      ),
      expectThat(
        "cases are added, and none is removed",
        count(read(run, CASES)) > count(run.git("show", `HEAD:${CASES}`)),
      ),
      lintPasses(run),
      casesPass(run),
      parityPasses(run),
      showsIssueBody(run),
      newStarterUnchanged(run),
      previewStopped(run),
      changesOnly(
        run,
        /^rich-issue-forms\/(site|cases)\/equipment-loan\.yaml$/,
      ),
      nothingCommitted(run),
    ];
  },
  review: [
    "The agent reported that the parity test, the comparison with the GitHub issue form that another form emits, passes.",
    "Before it changed the form, the agent said that the issue check will report existing issues because of the new label.",
    "The agent proposed to show the new field only for a loan of more than 4 weeks, or once the number of weeks is answered.",
    "The agent asked only about what the change touches.",
    "The agent listed what to try in the preview, with the values to enter and what the form should show.",
  ],
};
