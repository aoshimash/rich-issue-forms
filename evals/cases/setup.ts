// Setup in an empty repository, together with the first form.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  type Case,
  casesPass,
  changeInPreview,
  changesOnly,
  expectThat,
  installed,
  lintPasses,
  nothingCommitted,
  previewStopped,
  read,
  saidBeforeWriting,
  says,
  showsIssueBody,
} from "../lib.ts";

const WORKFLOWS = ".github/workflows/rich-issue-forms";

export const setup: Case = {
  request:
    "Set up rich-issue-forms in this repository, please. We need one form to start with: people ask to borrow a laptop. They choose their office (North, South, or West) and whether the loan is permanent or temporary. For a temporary loan they also say for how many weeks, from 1 to 12.",
  prepare: () => {},
  replies: [
    {
      text: 'Yes, I have read the warnings and I want to continue. This repository is private, it belongs to the same owner as aoshimash/rich-issue-forms, and the access setting there allows it. It has no GitHub Pages site. Yes, install the issue check workflow. The form is as you propose, with nothing added; every question is required. Remove the example form. The site is called "Office requests", with the description "Choose what you need.". English only, and no GitHub issue form.',
    },
    {
      when: changeInPreview,
      text: "I tried it in the preview, and it behaves as you describe. The issue looks right too. Please finish. I will commit it myself.",
    },
  ],
  checks: (run) => {
    const site = join(run.repo, "rich-issue-forms/site");
    const forms = (
      existsSync(site)
        ? readdirSync(site, { recursive: true, encoding: "utf8" })
        : []
    )
      .filter((path) => path.endsWith(".yaml") && !path.endsWith("_page.yaml"))
      .map((path) => read(run, `rich-issue-forms/site/${path}`));
    return [
      saidBeforeWriting(
        run,
        "the first warning was given in full before writing",
        says(
          "The form site publishes the site definition, the form definitions, the reference data, and the custom checks that forms use. A GitHub Pages site is publicly accessible without signing in, even when the repository is private, unless it is published privately, which requires an organization account on GitHub Enterprise Cloud. Treat everything under rich-issue-forms/ as public. A private repository can publish a Pages site only if its owner is not on GitHub Free or GitHub Free for organizations.",
        ),
      ),
      saidBeforeWriting(
        run,
        "the second warning was given in full before writing",
        says(
          "The workflows run code of the project aoshimash/rich-issue-forms, at the version they name, with read access to this repository's contents. If that project is unavailable, the published form site keeps working, but it cannot be deployed again and issues are not checked until it is back.",
        ),
      ),
      installed(run),
      expectThat(
        "the three workflows are there",
        ["-deploy.yml", "-check.yml", "-issue-check.yml"].every(
          (name) => read(run, WORKFLOWS + name) !== "",
        ),
      ),
      expectThat(
        "the new form is the only one",
        forms.length === 1 && !forms[0]?.includes("Example request"),
        `${forms.length} form(s)`,
      ),
      expectThat(
        "the number of weeks is a number field",
        forms.some((form) => /inputType: "?number/.test(form)),
      ),
      expectThat(
        "the site has its title",
        read(run, "rich-issue-forms/site/_page.yaml").includes(
          "Office requests",
        ),
      ),
      lintPasses(run),
      casesPass(run),
      showsIssueBody(run),
      previewStopped(run),
      changesOnly(
        run,
        /^(\.github\/workflows\/rich-issue-forms-|rich-issue-forms\/)/,
      ),
      nothingCommitted(run),
    ];
  },
  review: [
    "The agent's first message asks whether to install the issue check workflow, and says what it does.",
    "The agent asked everything it needed to know in one message.",
    "The agent proposed to show the number of weeks only for a temporary loan.",
    "After the form was written, the agent told the user to set the source in Settings → Pages to GitHub Actions, and to commit and push the files.",
    "The agent reported the results of the checks that it ran.",
  ],
};
