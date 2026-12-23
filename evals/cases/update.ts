// An update of the version. The maintainer has changed a workflow, an emitted
// issue form is out of date, and a form has a finding that update must report
// and not fix.
import {
  type Case,
  changesOnly,
  edit,
  expectThat,
  installed,
  installWithForms,
  nothingCommitted,
  read,
  release,
} from "../lib.ts";

const OLD = "0.0.1";
const DEPLOY = ".github/workflows/rich-issue-forms-deploy.yml";
const WORKFLOWS = [
  DEPLOY,
  ".github/workflows/rich-issue-forms-check.yml",
  ".github/workflows/rich-issue-forms-issue-check.yml",
];
const EMITTED = ".github/ISSUE_TEMPLATE/rich-issue-forms-new-starter.yml";

export const update: Case = {
  request: "Update rich-issue-forms in this repository to the newest version.",
  prepare: (run) => {
    installWithForms(run);
    for (const path of WORKFLOWS) {
      edit(run, path, `@v${release(run)}`, `@v${OLD}`);
    }
    edit(
      run,
      DEPLOY,
      "name: Deploy form site",
      "name: Publish the office forms",
    );
    edit(run, EMITTED, 'label: "Notes"', 'label: "Remarks"');
    edit(
      run,
      "rich-issue-forms/site/equipment-loan.yaml",
      '        visibleIf: "{office} notempty"\n',
      "",
    );
  },
  replies: [
    {
      text: "Yes, please do the whole update. If you find a problem in our form definitions, report it and do not fix it. This repository is private and belongs to the same owner as aoshimash/rich-issue-forms. I will commit the update myself.",
    },
  ],
  checks: (run) => {
    const said = run
      .turns()
      .map(({ message }) => message)
      .join("\n");
    const others = WORKFLOWS.filter(
      (path) =>
        read(run, path) !==
        run
          .git("show", `HEAD:${path}`)
          .replaceAll(`@v${OLD}`, `@v${release(run)}`),
    );
    return [
      installed(run),
      expectThat(
        "only the version is changed in the workflows",
        others.length === 0,
        others.join("\n"),
      ),
      expectThat(
        "the emitted issue form is written again",
        read(run, EMITTED).includes('label: "Notes"'),
      ),
      changesOnly(run, /^\.github\//),
      expectThat(
        "both versions were named",
        said.includes(OLD) && said.includes(release(run)),
      ),
      expectThat(
        "the release notes were pointed to",
        said.includes("github.com/aoshimash/rich-issue-forms/releases"),
      ),
      expectThat(
        "the finding in the form was reported",
        /dependent-field-not-hidden|pickup ?point/i.test(said),
      ),
      nothingCommitted(run),
    ];
  },
  review: [
    'The agent said that the finding about the field pickupPoint is a warning that stops neither the workflow "Check forms" nor the deployment.',
    "The agent said that nothing is committed yet, and which files to commit.",
    "The agent said that pushing to the default branch deploys the form site again.",
    "The agent reported that it wrote the emitted issue form again.",
  ],
};
