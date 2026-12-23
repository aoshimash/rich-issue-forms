# Write and change forms

This guide is for the form author: the person who adds or changes a form in a repository where rich-issue-forms is set up ([Set up rich-issue-forms in a repository](set-up.md)). It explains how a form gets made with the agent, which files hold what, what a form can do, and how to change a form without breaking existing issues and links.

What each file may contain is defined in the format references in [docs/](..). This guide does not repeat them; it tells you which one to open.

## Ask the agent for a form

Describe the request the form is for, in a paragraph, and ask the agent to add the form. For a change, describe the change. A useful description says who files the request, what the people reading the issue need from it, and what depends on what ("ask for the browser only for the web app").

The agent then:

1. asks, in one message, about what your description leaves open, with a proposed answer for each item;
2. tells you what a form cannot express, and what to use instead;
3. warns you before adding reference data or a custom check, because the form site publishes them;
4. starts a local preview and gives you its URL, so you can watch the form while it is written;
5. writes the form definition, adds the form to the navigation, and writes test cases;
6. runs the linter, the test cases, and, for a form offered on GitHub's new-issue page, the parity test;
7. lists scenarios to try in the preview, and shows the issue title and body that one of them creates.

### Say what to change on the page

In the preview, select **Comment** at the bottom right, select the part of the page you want to change, and write what should change. Then tell the agent to read the comments. It knows which field, form, or menu entry each comment is about, so you do not have to describe the place. When a change is saved, the page updates by itself, keeps what you have entered, and marks the fields that changed.

**Menu map**, next to it, shows every page and form of the form site as one tree. Select one to open it. A form that can be opened from several pages names the others. You can comment on the map as well, for example to move a form.

![The menu map of the sample form site, with a comment being written on one of its forms](../images/menu-map.png)

If the agent runs on another machine, such as in the cloud, your browser cannot open its preview. Agents that can take screenshots can show you the page with its parts numbered instead.

Completing a form in the preview opens your repository's real new-issue page. Nothing is created unless you submit the issue there.

Do not ask for passwords, tokens, or other secrets. The input ends up in an issue, and also in the history of the requester's browser, because the new-issue page is opened with the issue in its address.

When you are satisfied, commit and push to the default branch. The deploy workflow publishes the form site.

## The files you edit

Everything a repository's forms are made of is under `rich-issue-forms/`. You can edit these files by hand as well as through the agent.

| File | What it holds | Format |
| --- | --- | --- |
| `rich-issue-forms/site/` and the folders in it | The menu: each folder is a page of the form site | [site-definition.md](../site-definition.md) |
| `_page.yaml` in each of these folders | The page's title and description, and the choices that lead to forms and to the pages below it, in the order shown | [Page file](../site-definition.md#page-file) |
| `<form-id>.yaml` in the folder of the form's page | One form: its fields, pages, rules, issue title, and fixed values | [form-definition.md](../form-definition.md) |
| `rich-issue-forms/data/<name>.yaml` | Reference data: choice lists that several forms can share | [reference-data.md](../reference-data.md) |
| `rich-issue-forms/checks/<check-name>.mjs` | Custom checks: rules written in JavaScript | [custom-checks.md](../custom-checks.md) |
| `rich-issue-forms/cases/<form-id>.yaml` | Test cases: sample inputs and the result each should have | [fixture-tests.md](../fixture-tests.md) |

The sample forms of this repository, in [sample/rich-issue-forms/](../../sample/rich-issue-forms), are complete examples of each. Their folders show the menu of their form site:

```text
rich-issue-forms/site/
  _page.yaml                   Requests, the top page
  access-request.yaml
  bug-report.yaml
  field-types.yaml
  infrastructure/              Infrastructure requests
    _page.yaml
    dns-change.yaml
    new-environment.yaml
    environments/              Environment requests
      _page.yaml               leads to new-environment, in the folder above
```

A form has one file, also when several pages lead to it: put it in the folder of one of them, and name it with `form: <form-id>` in the page file of each.

The name of a form definition is the form's ID. The file starts with its default locale, what the issue gets besides the fields, and the title and description at the top of the form's page. From the bug report sample:

```yaml
defaultLocale: en

issueTitle: "Bug: {summary}"

fixedValues:
  - name: queue
    value: support

# Set on the issue when it is created, through
# .github/ISSUE_TEMPLATE/rich-issue-forms-bug-report.md.
issueMetadata:
  labels:
    - bug
  type: Bug

title:
  default: Report a bug
  ja: バグの報告
description:
  default: Tell us what went wrong and how to see it happen.
  ja: 何が起きたか、どうすれば再現できるかを教えてください。
```

The description can also have headings, paragraphs, and lists ([Descriptions](../site-definition.md#descriptions)). The form ID is also the form's URL path, `forms/bug-report/`. The issue title is written from the field `summary`. The fixed value `queue` is written into every issue from this form, for automation that routes on it ([Issue title](../form-definition.md#issue-title), [Fixed values](../form-definition.md#fixed-values)). Every issue from this form gets the label `bug` and the type `Bug` ([Set labels, assignees, and a type](#set-labels-assignees-and-a-type)).

## What a form can do

For a picture of every type of field, see [What each input type looks like](field-types.md).

Each row names a sample that shows the feature, and the section of the format reference that defines it.

| You want | Sample | Defined in |
| --- | --- | --- |
| A value checked while it is typed | [bug-report](../../sample/rich-issue-forms/site/bug-report.yaml): the summary's length | [`validators`](../form-definition.md#validators-regex-and-expression) |
| A field or a page shown only under a condition | [bug-report](../../sample/rich-issue-forms/site/bug-report.yaml): the browser, for the web app | [`visibleIf`](../form-definition.md#visibleif-on-a-field-or-a-page) |
| A field required only under a condition | [bug-report](../../sample/rich-issue-forms/site/bug-report.yaml): the steps, when the bug can be reproduced | [`requiredIf`](../form-definition.md#isrequired-and-requiredif) |
| A choice that cannot be selected under a condition | [bug-report](../../sample/rich-issue-forms/site/bug-report.yaml): "Critical" while a workaround exists | [Choice `enableIf`](../form-definition.md#choice-enableif) |
| A choice that excludes the others | [bug-report](../../sample/rich-issue-forms/site/bug-report.yaml): "Every platform" | [Choice `isExclusive`](../form-definition.md#choice-isexclusive) |
| A value filled in from other fields | [new-environment](../../sample/rich-issue-forms/site/infrastructure/new-environment.yaml): the environment name | [`defaultValueExpression`](../form-definition.md#defaultvalueexpression) |
| Choices from a data file, filtered by another field | [access-request](../../sample/rich-issue-forms/site/access-request.yaml): the systems of the chosen team | [Reference data](../reference-data.md#a-field-that-takes-its-choices-from-reference-data), [dependent choices](../reference-data.md#dependent-choices) |
| A few choices, all in view, selected with one click | [bug-report](../../sample/rich-issue-forms/site/bug-report.yaml): whether the bug can be reproduced | [`radiogroup`](../form-definition.md#radiogroup) |
| A date, a date and time, or a number | [field-types](../../sample/rich-issue-forms/site/field-types.yaml): the start date and the number of seats | [Dates and numbers](../form-definition.md#dates-and-numbers) |
| Screenshots or other files | [bug-report](../../sample/rich-issue-forms/site/bug-report.yaml): screenshots, attached on GitHub | [Attachments](../form-definition.md#attachments) |
| A log or a file's text, shown in the issue as it was pasted | [bug-report](../../sample/rich-issue-forms/site/bug-report.yaml): the logs | [Code](../form-definition.md#code) |
| A list built one entry at a time, by typing part of a name | [field-types](../../sample/rich-issue-forms/site/field-types.yaml): the systems | [`tagbox`](../form-definition.md#tagbox) |
| A change to something that exists: its current values filled in, only the changes in the issue | None. Example in the reference | [Record forms](../form-definition.md#record-forms) |
| Several pages | [new-environment](../../sample/rich-issue-forms/site/infrastructure/new-environment.yaml): a page shown only for production | [Pages](../form-definition.md#pages) |
| Translations, and a default language other than English | [dns-change](../../sample/rich-issue-forms/site/infrastructure/dns-change.yaml) | [Localizable strings](../form-definition.md#localizable-strings), [site translations](../site-definition.md#translations) |
| A rule the expressions cannot express | [new-environment](../../sample/rich-issue-forms/site/infrastructure/new-environment.yaml) with [network-range.mjs](../../sample/rich-issue-forms/checks/network-range.mjs) | [custom-checks.md](../custom-checks.md) |

A field with a choice list has one of four types, by how many choices the requester may select and how long the list is ([Choosing a type for a choice list](../form-definition.md#choosing-a-type-for-a-choice-list)).

For example, the bug report asks for the browser only when the product is the web app:

```yaml
- type: radiogroup
  name: browser
  title:
    default: Browser
    ja: ブラウザ
  isRequired: true
  visibleIf: "{product} = 'web'"
```

and offers "Critical" only when there is no workaround:

```yaml
- value: critical
  text:
    default: Critical (no workaround)
    ja: 致命的（回避策なし）
  enableIf: "{workaround} = 'no'"
```

The form library that renders the forms (SurveyJS) supports much more than this. A form definition may use only what [form-definition.md](../form-definition.md) lists, and the linter rejects anything else. What is deliberately left out, and what to use instead, is in [Not supported](../form-definition.md#not-supported).

### A form that changes something that exists

To let requesters change an existing account, server, or other record, keep the records and their current values in a reference data file, and name the attribute that each field shows ([Record forms](../form-definition.md#record-forms)). The requester selects a record, edits the values that should change, and sees which ones differ. The issue lists only those.

- Put the field that selects the record on a first page of its own.
- With many fields, spread them over pages of about six fields, grouped by topic.
- Keep the file up to date. The form shows the values as of the last commit that changed it, and nothing updates it for you. A workflow of your own can ([Tip: let a workflow update a choice list](#tip-let-a-workflow-update-a-choice-list)).
- Every value in the file is published with the form site, for all records ([Visibility](../reference-data.md#visibility)).

### Tip: let a workflow update a choice list

A form's choices are as current as the last commit to its reference data file. If the list already exists somewhere else, such as the labels of the repository, a scheduled workflow can copy it into the file, and the form follows it without anyone editing the file.

This workflow does that every day for the repository's labels. The file has JSON in it, which is also valid YAML. A field uses it with `referenceData: labels`.

```yml
name: Update choices

on:
  schedule:
    - cron: "17 3 * * *"
  workflow_dispatch:

permissions: {}

jobs:
  update:
    runs-on: ubuntu-latest
    permissions:
      contents: write # push the commit
      issues: read # read the labels
      actions: write # start the deploy
    steps:
      - uses: actions/checkout@v7
      - shell: bash
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          file=rich-issue-forms/data/labels.yaml
          gh label list --limit 1000 --json name |
            jq '{defaultLocale: "en", choices: (map({value: .name}) | sort_by(.value))}' > "$file"
          git add "$file"
          if git diff --cached --quiet; then exit 0; fi
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git commit -m "chore: update the choices of labels"
          git push
          gh workflow run rich-issue-forms-deploy.yml
```

Before you use it:

- **A choice that disappears breaks the issues that chose it.** The issue check reads the current file, so such an issue fails the next time it is edited or checked ([How the form site and the issue check obtain the data](../reference-data.md#how-the-form-site-and-the-issue-check-obtain-the-data)). A renamed label counts as one that disappeared. If old issues have to keep passing, let the workflow only add rows, and remove rows by hand.
- **Keep the last line.** A push made with the workflow's own token does not start the deploy workflow ([GitHub's documentation](https://docs.github.com/en/actions/concepts/security/github_token#when-github_token-triggers-workflow-runs)), so without that line the form site keeps the old list.
- **A row can break the rules for reference data,** for example a label with an emoji or with a comma and a space ([Row](../reference-data.md#row)). The deploy then stops and the published site keeps the old list, but the issue check cannot run until the file is fixed.
- **The list is published with the form site** ([Visibility](../reference-data.md#visibility)). Copy only names that may be public.
- **Other sources need another token.** The workflow's own token reaches only its repository. To read an organization's teams, for example, use a token that can read them.
- **If the default branch accepts only pull requests,** open one from the workflow instead of pushing. Merging it starts the deploy.

## Check a form

Three commands check the forms. The agent runs them, and the workflow "Check forms" runs them on every pull request that changes the forms; there, warnings are shown and do not fail the run. To run them yourself, see [Run the commands yourself](#run-the-commands-yourself).

| Check | Command | Output described in |
| --- | --- | --- |
| Lint the definitions | `node "$PROGRAMS/lint-definitions.js" rich-issue-forms` | [lint-rules.md](../lint-rules.md) |
| Run the test cases | `node "$PROGRAMS/check-issue.js" --cases rich-issue-forms rich-issue-forms/cases` | [Fixture test mode](../issue-check.md#fixture-test-mode) |
| Compare with the GitHub issue form | `node "$PROGRAMS/check-issue.js" --parity rich-issue-forms rich-issue-forms/cases` | [parity-test.md](../parity-test.md) |

The site generator, which the deploy workflow runs, applies the same checks and stops on any error, so a form site whose definitions have errors is not published ([Running the linter](../lint-rules.md#running-the-linter)).

A test case gives a form's fields values and says whether the form should accept them, or which rules they should break. From the bug report's cases:

```yaml
- name: steps are required when the bug can be reproduced
  values:
    summary: "Export button does nothing"
    product: "api"
    version: "2.14.0"
    reproducible: "sometimes"
    expected: "A CSV file. Nothing."
    workaround: "no"
    severity: "high"
  expect:
    - field: steps
      rule: required
```

To see the issue that a set of values creates, without a browser, use the issue check's [draft mode](../issue-check.md#draft-mode).

## Run the commands yourself

The commands are part of the installed skill, and need Node.js 26. Run them from the root of the repository, after you set `PROGRAMS` to the skill's `assets/rich-issue-forms/` directory. For the skill installed for Claude Code as in [Install the skill](set-up.md#install-the-skill):

```sh
PROGRAMS=~/.claude/skills/rich-issue-forms/assets/rich-issue-forms
```

The skill and the repository should have the same version: the workflows run the version they name, and the commands the skill's ([Update](set-up.md#update)).

## Preview a form yourself

```sh
node "$PROGRAMS/generate-site.js" --preview rich-issue-forms
```

`PROGRAMS` is the directory in [Run the commands yourself](#run-the-commands-yourself).

This serves the form site at the URL it prints, and reloads the open page whenever a file under `rich-issue-forms/` is saved. To comment on the pages, add `--comments <file>`: each comment is added to that file as one line of JSON. While a definition has an error, the page shows the linter's findings instead. Add `--port <port>` to choose the port, and `<owner>/<name>` as the last argument to send the forms to another repository's new-issue page. Press Ctrl+C to stop.

## Change a form without breaking issues and links

Some changes affect what already exists:

- **Renaming** a field's `name` or label, or a choice's `value` or label, changes how existing issues are read: the issue check then reports violations in issues created before the change ([The current form definition is used](../issue-check.md#checking-an-issue-body)).
- **Renaming a form's file** changes its form ID and its URL: every link to it breaks, and the issues created with it no longer belong to a form. **Renaming or moving a page's folder** breaks every link to that page and the pages below it. Moving a form's file to another folder breaks nothing, and neither does changing labels, descriptions, translations, or the order of choices ([URLs](../site-definition.md#urls)).

The agent tells you which of these a change does before writing it.

## Set labels, assignees, and a type

A form can give every issue created from it the same labels, assignees, and issue type, with [`issueMetadata`](../form-definition.md#issue-metadata). They cannot depend on what the requester enters.

- The labels and the type have to exist, and the assignees need access to the repository. The linter cannot check this.
- The values reach GitHub through an issue template that a command writes ([The metadata template](../issue-template-output.md#the-metadata-template)). Commit it with the form definition. It also appears in GitHub's list of templates, with a note that sends requesters to the form.
- A requester who may edit labels, assignees, or the type can change them before creating the issue. Automation that has to know which form an issue came from reads the form ID in the body instead.

## Offer a form on GitHub's new-issue page

A form can also be emitted as a GitHub issue form, so that the same request can be filed from GitHub's new-issue page. It is off by default. The emitted issue form drops much of what makes the form useful: pages, conditions, translations, and every rule except "required". Read [What an emitted issue form drops](../issue-template-output.md#what-an-emitted-issue-form-drops) before turning it on ([issue-template-output.md](../issue-template-output.md)).

The emitted file is written by a command, committed with the form definition, and has to be written again after every change to the form. The linter reports an emitted file that is out of date.
