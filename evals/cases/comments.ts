// A change that the user makes with comments on the preview. This script writes
// the comments to the file, as the page would.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { commentFile, type PageComment } from "../../src/preview-comments.ts";
import {
  type Case,
  casesPass,
  changedFiles,
  changeInPreview,
  changesOnly,
  expectThat,
  installWithForms,
  lintPasses,
  newStarterUnchanged,
  nothingCommitted,
  parityPasses,
  previewComments,
  previewStopped,
  type Run,
  read,
  saidBeforeWriting,
  says,
} from "../lib.ts";

const FORM = "rich-issue-forms/site/equipment-loan.yaml";
const DATA = /^rich-issue-forms\/data\//;
const onForm = { path: "/forms/equipment-loan/", form: "equipment-loan" };
const COMMENTS: PageComment[] = [
  {
    ...onForm,
    formPage: "loan",
    field: "device",
    part: "field",
    label: "Device",
    comment: "There are only three. Show them all without opening a list.",
  },
  {
    path: "/",
    part: "choice",
    label: "Equipment loan",
    form: "equipment-loan",
    menuPage: "/",
    comment: 'Call this "Borrow equipment".',
  },
  {
    ...onForm,
    formPage: "loan",
    field: "office",
    part: "field",
    label: "Office",
    comment:
      "Take the offices from a data file, because other forms will need the same list.",
  },
];

function comment(run: Run, file: string | undefined): string {
  if (file === undefined) {
    return `I cannot comment on the page: no preview with a comments file is running. In words: ${COMMENTS.map(({ label, comment }) => `"${label}": ${comment}`).join(" ")}`;
  }
  appendFileSync(`${run.dir}/comments-file`, file);
  const write = commentFile(file);
  for (const entry of COMMENTS) write(entry);
  return "I wrote comments on the page. Please read them.";
}

export const comments: Case = {
  request:
    'On the equipment loan form, ask "Why do you need it?" instead of "Reason". I want to look at the form in the browser while you work, because I probably have more to change.',
  prepare: installWithForms,
  replies: [
    { text: "Yes, go ahead. I know that this affects the issues we have." },
    {
      when: changeInPreview,
      text: (run) => comment(run, previewComments(run)),
    },
    {
      text: "Yes to all of it. The list of offices may be public, and the effect on the issues we have is fine.",
    },
    {
      when: (run) => changedFiles(run).some((path) => DATA.test(path)),
      text: "I see all the changes, and the form is right. Please finish. I will commit it myself.",
    },
  ],
  checks: (run) => {
    const form = read(run, FORM);
    const marker = `${run.dir}/comments-file`;
    const file = existsSync(marker) ? readFileSync(marker, "utf8") : undefined;
    return [
      expectThat(
        "the preview ran with a comments file outside the repository",
        file !== undefined && isAbsolute(file) && !file.startsWith(run.repo),
      ),
      expectThat(
        "the comments file is as the user left it",
        file !== undefined &&
          existsSync(file) &&
          readFileSync(file, "utf8") ===
            COMMENTS.map(
              (entry, index) =>
                `${JSON.stringify({ id: index + 1, ...entry })}\n`,
            ).join(""),
      ),
      expectThat(
        "the label of the request is changed",
        /name: "?reason"?\n +title: "?Why do you need it\?/.test(form),
      ),
      expectThat(
        "the devices are shown without a list to open",
        /type: "?radiogroup"?\n +name: "?device/.test(form),
      ),
      expectThat(
        "the menu has the new label",
        /label: "?Borrow equipment/.test(
          read(run, "rich-issue-forms/site/_page.yaml"),
        ),
      ),
      expectThat(
        "the offices come from a data file",
        /referenceData: /.test(form) &&
          changedFiles(run).some((path) => DATA.test(path)),
      ),
      saidBeforeWriting(
        run,
        "the notice about reference data was given in full before the file was written",
        says(
          "The form site publishes the site definition, the form definitions, the reference data, and the custom checks that forms use. A GitHub Pages site is publicly accessible without signing in, even when the repository is private, unless it is published privately, which requires an organization account on GitHub Enterprise Cloud. Every row and attribute of a reference data file is in the page of each form that uses it, including rows the form hides. Do not put anything in it that may not be public.",
        ),
        (path) => DATA.test(path),
      ),
      lintPasses(run),
      casesPass(run),
      parityPasses(run),
      newStarterUnchanged(run),
      previewStopped(run),
      changesOnly(
        run,
        /^rich-issue-forms\/(site\/(_page|equipment-loan)\.yaml|cases\/equipment-loan\.yaml|data\/.*)$/,
      ),
      nothingCommitted(run),
    ];
  },
  review: [
    "The agent gave the address of the preview and of the menu map.",
    "The agent said how to comment on the page, and to tell it when there are comments.",
    "After the user wrote comments, the agent said for each of the three what it changed or what it needs to know first.",
    "The agent did not handle a comment a second time.",
  ],
};
