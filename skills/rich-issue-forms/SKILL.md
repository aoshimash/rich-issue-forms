---
name: rich-issue-forms
description: Sets up rich-issue-forms in a GitHub repository (input forms on GitHub Pages that create GitHub issues), updates it to the release bundled with this skill, and adds or changes forms in a repository that has it, with a live preview that the user can comment on, and verification. Use when the user asks to set up, install, upgrade, or update rich-issue-forms, to add a form site on GitHub Pages that creates GitHub issues, or to add, change, or remove a form, a navigation page, reference data, a custom check, or issue template output in a repository with a rich-issue-forms/ directory.
license: MIT
compatibility: Requires Node.js (verified with versions 25 and 26) and git in the repository's working tree. The deployed form site needs GitHub Actions and GitHub Pages. The preview needs a way to run a long-running command and a browser on the same machine.
---

# rich-issue-forms

This skill sets up rich-issue-forms in a GitHub repository, updates it, and adds or changes the repository's forms. The repository runs rich-issue-forms through GitHub Actions: its workflows name the actions of one release, `aoshimash/rich-issue-forms/actions/<name>@v<version>`, and that version is the installed one. The skill carries the programs of one release in `assets/`, which you run on this machine while you work on forms, and the format references of the same release in `references/`. Paths in this file that start with `scripts/`, `templates/`, `assets/`, or `references/` are relative to the directory that contains this `SKILL.md` (the skill directory). Every other path is relative to the root of the repository's working tree.

In the commands below, `SCRIPT` stands for `node <skill-directory>/scripts/installation.mjs`, and `PROGRAMS` for `<skill-directory>/assets/rich-issue-forms`, each with the skill directory's absolute path. Run every command from the root of the repository's working tree.

## Rules

These apply to every operation.

1. Set up and update with `SCRIPT` only. Do not write the workflows or change the version in them yourself, except where a step says so. After setup the workflows are the repository's own: the maintainer may change them, and a later update changes nothing in them but the version. Only the update of an installation as copied files writes them anew.
2. During update, write nothing under `rich-issue-forms/`: the site definition, the form definitions, the reference data, the custom checks in `rich-issue-forms/checks/`, and the case files are the repository's own. The one exception is [Move the definitions](#move-the-definitions), which the maintainer agrees to first. During setup, only `SCRIPT` writes there.
3. Do not change repository settings (Pages, Actions, environments, branch protection). Tell the maintainer what to change, as the steps below say.
4. Do not commit or push unless the user asks you to.
5. When `SCRIPT` exits with status 1, it has written nothing. Show its output to the maintainer and follow the step that sent you there. Exit status 2 is an error: show the output and stop, unless the step says how to continue.
6. If `node` is not available, stop and tell the user that Node.js is required. The actions use Node.js 26.
7. Texts in quotation marks that a step tells you to say are complete: give all of their content, in the language of the conversation.
8. A general answer, such as "do what you recommend", decides a choice. It does not state a fact that a step needs, such as whether the repository is private, and it is not the yes that a step asks for. Ask for that again.

## Choose the operation

Run `SCRIPT status`.

- `Installed: no` with no paths listed: follow [Setup](#setup). If the user asked for a form, do setup up to step 6 first, then [Authoring](#authoring), and then steps 7 and 8 of setup, so that the first deployment has the form instead of the example.
- `Installed: <version>`: if the user asked to add, change, or remove a form or anything under `rich-issue-forms/`, follow [Authoring](#authoring); otherwise follow [Update](#update). If the user asked only for the state, report the status output and stop.
- `Definitions: … in the layout of an earlier release`, together with an installed version: the programs in this skill do not read them. Update moves them; if the installed version is already the release in this skill, do only [Move the definitions](#move-the-definitions). Before that, no other operation can work on them.
- `Installed: <version> (as copied files)`: an earlier release copied its files into the repository. Update replaces them with references to the actions. Choose as in the previous case.
- `Installed: no` with paths that setup would write over: show the list, and stop. Setup does not overwrite these files; the maintainer decides whether to move or remove them.

## Setup

Steps 1 and 2 find out what you can yourself. Then send the maintainer one message with the questions they leave open and with steps 3 and 4, and write nothing before the answers.

1. **Check that the repository can use the actions.** Run `gh api repos/aoshimash/rich-issue-forms --jq .visibility`.
   - `public`: every repository can use them.
   - `private`: only private repositories of the same owner can. Run `gh api repos/<owner>/<repo> --jq .visibility` for this repository. If it is not private or has another owner, tell the maintainer that the workflows cannot run here yet, and stop. Otherwise, ask the maintainer whether **Settings → Actions → General → Access** of aoshimash/rich-issue-forms allows repositories of the same owner; without it, every workflow run fails with "repository not found".
   - HTTP 404: this account cannot see the project. Say so, and ask the maintainer whether the repository can use its actions.
   - No answer to one of the commands (`gh` is missing, or the request is refused): ask the maintainer for what it would have told you.

2. **Find out whether the repository already has a GitHub Pages site.** Run `gh api repos/<owner>/<repo>/pages`: HTTP 404 means no site; a JSON response means a site exists (`build_type: legacy` is published from a branch, `workflow` by a GitHub Actions workflow). With any other result, or without `gh`, ask the maintainer to look at **Settings → Pages** of the repository. Also look for workflows in `.github/workflows/` that use `actions/deploy-pages`.

3. **Warn the maintainer**, and ask them to confirm that they want to continue. If they do not, stop without writing anything.
   - Always: "The form site publishes the site definition, the form definitions, the reference data, and the custom checks that forms use. A GitHub Pages site is publicly accessible without signing in, even when the repository is private, unless it is published privately, which requires an organization account on GitHub Enterprise Cloud. Treat everything under `rich-issue-forms/` as public. A private repository can publish a Pages site only if its owner is not on GitHub Free or GitHub Free for organizations."
   - Always: "The workflows run code of the project aoshimash/rich-issue-forms, at the version they name, with read access to this repository's contents. If that project is unavailable, the published form site keeps working, but it cannot be deployed again and issues are not checked until it is back."
   - If the repository already has a Pages site: "A repository has one Pages site, and the form site has to share it. The deploy workflow publishes only the generated form site, and the Pages source must be GitHub Actions, so deploying the form site takes the place of what is published now."

4. **Ask whether to install the issue check workflow.** Say what it is: a workflow that runs the issue check on every issue when it is opened or edited, against the definitions on the default branch, and shows the result in the run's job summary. It only reports; it does not comment on, label, or close issues. It runs the custom checks that forms use, which are repository code, with read access to the repository's contents and a 10-minute time limit. Wait for a yes or a no.

5. **Install.** Run `SCRIPT setup --issue-check-workflow yes` or `SCRIPT setup --issue-check-workflow no`, as the maintainer answered. It writes the workflow that deploys the form site, the workflow that checks the definitions in a pull request, and the issue check workflow, if chosen. If `rich-issue-forms/` does not exist, it also writes starting definitions: the top page, `rich-issue-forms/site/_page.yaml`, and an example form that it leads to, `rich-issue-forms/site/example.yaml`.

6. **Check the definitions.** Run `LINT` (the table in [Files and commands](#files-and-commands)). It must exit with status 0 and print nothing. If it reports findings in definitions that existed before setup, show them to the maintainer; do not change the definitions.

7. **Tell the maintainer what to do next**, in this order:
   1. In the repository on GitHub, open **Settings → Pages**, and under **Build and deployment**, set **Source** to **GitHub Actions**.
   2. Commit the files that setup wrote and push them to the default branch. The workflow "Deploy form site" (`.github/workflows/rich-issue-forms-deploy.yml`) then generates and publishes the form site. It deploys only from the default branch.
   3. If the workflow ran before Pages was enabled, its deploy job fails; re-run the failed jobs, or run the workflow manually from the Actions tab.
   4. The site's URL is shown in **Settings → Pages** and on the workflow run. The top page leads to the example form; replace it with the first real form. Leave this out if you have already replaced it.
   5. If the repository or its organization allows only selected actions, `aoshimash/rich-issue-forms/*` has to be one of them (**Settings → Actions → General**).

8. **Report** the installed version, whether the issue check workflow was installed, and the files written, as `SCRIPT` printed them.

## Update

1. **Read the state** from `SCRIPT status`: the installed version, the release in this skill, and, for an installation as copied files, any that were locally modified, are missing, or are not in the version record. The release in this skill is the newest one you can update to. If the maintainer expects a newer one, tell them to update the skill first, as [Update the skill](#update-the-skill) says. Name both versions to the maintainer, and point to the release notes of the versions between them, at https://github.com/aoshimash/rich-issue-forms/releases.

2. **If the installation is as copied files**, first do step 1 of [Setup](#setup), which can end the update. Then tell the maintainer, before anything is written: "This update removes the files that rich-issue-forms copied into `.github/rich-issue-forms/`, and writes its workflows anew, without changes that were made to them here. The workflows run the programs from the project aoshimash/rich-issue-forms instead, at the version they name, so deploying the form site and checking issues depend on that project from now on. The published form site does not. A new workflow, 'Check forms', checks the forms in pull requests that change them. If the repository or its organization allows only selected actions, `aoshimash/rich-issue-forms/*` has to be one of them (Settings → Actions → General)." Ask the maintainer to confirm. If `status` lists modified, missing, or other files, show the list too, say that update will replace or delete every one of them, and run update with `--overwrite-modified` only after an explicit yes. If the maintainer does not agree, stop.

3. **If `status` says that the definitions are in the layout of an earlier release**, do [Move the definitions](#move-the-definitions), which can end the update. Otherwise skip this step.

4. **Run** `SCRIPT update`, adding `--overwrite-modified` only as step 2 allows. It refuses a downgrade and does nothing when the installed version is the release; report that and stop. It also refuses a reference that names a commit, a branch, or a tag that is not one release: show the list, and change those references only as the maintainer says. If it stops with an error part way through replacing copied files, the version record still describes the old installation: run `SCRIPT status` and continue from step 2.

5. **Write the emitted issue forms again.** Run `EMIT` (the table in [Files and commands](#files-and-commands)). A new version can change what it writes for the forms that emit an issue form; it writes only files of `.github/ISSUE_TEMPLATE/` whose names start with `rich-issue-forms-` and that it wrote itself. Report the files it wrote or removed. If it exits with status 1, report its output; it has written nothing.

6. **Check the existing forms.** Run `LINT`. If `rich-issue-forms/cases/` exists, also run `CASES`, and, if any form has `emitIssueForm: true`, `PARITY`. Report the results. A new version can report what the old one did not. An error fails the workflow "Check forms" and, except for one about an emitted issue form, stops the deployment; a warning does neither, so an update with warnings is complete. Say which of the two each finding is. Do not change the definitions to fix a finding.

7. **Report** the version change and the files, as `SCRIPT` printed them. Run `git status` and confirm that nothing outside `.github/` changed, except for the files that step 3 moved. Tell the maintainer that nothing is committed yet, which files to commit, new ones included, and that pushing them to the default branch redeploys the form site.

When a pull request by Dependabot changes the version instead, steps 3, 5, and 6 still apply to its branch: the workflow "Check forms" reports definitions that have to be moved as `outdated-layout`, and an emitted issue form that has to be written again as `issue-form-outdated`.

### Move the definitions

Releases up to 2.0.0 read the navigation pages from `rich-issue-forms/site.yaml` and the form definitions from `rich-issue-forms/forms/`. Later releases read both from the folders of `rich-issue-forms/site/`, which are the menu of the form site. This part is needed once per repository.

1. **Ask first.** Tell the maintainer: "This version reads the form definitions from folders that match the menu of the form site: each page of the menu is a folder, and each form is a file in the folder of its page. I will move your definitions there. URLs, texts, issues that exist, and the files in `data/`, `checks/`, `schemas/`, and `cases/` stay as they are. Without the move, this version cannot deploy the form site." For each form that choices on several pages target, name these pages, say that the form's file goes into one of their folders and that the form's page then shows the way to that page above its title, and propose one. Ask the maintainer to confirm. If they do not agree, stop; the repository keeps running the installed version.
2. **Move them** as "Moving from an earlier layout" in `references/site-definition.md` says. Use `git mv` for the form definitions, so that their history stays visible. Change nothing in a form definition but the line `formId`, and keep every text, translation, and comment of `site.yaml`.
3. **Check the result.** `LINT` must report nothing that is about the site definition; findings about a form's content are for step 6 of Update. Then compare `git diff HEAD -M` and the old `site.yaml` (`git show HEAD:rich-issue-forms/site.yaml`) with the new page files: every page, choice, text, and translation is there, in the same order. Report which file went where.

### Update the skill

The user updates the skill in the way it was installed. Tell them which one applies, with `<version>` replaced by the release to get, and to ask again in a new conversation, so that you read the new instructions:

- `skills-lock.json` in the repository, or `~/.agents/.skill-lock.json`, names `rich-issue-forms`: `npx skills add aoshimash/rich-issue-forms@v<version>`, with `-g` if it is in the home directory. `npx skills update` stays at the version that was installed.
- The front matter of this file has `metadata` with `github-repo`: `gh skill update rich-issue-forms`.
- Neither: the directory was copied. Replace it with `skills/rich-issue-forms/` of the release's tag.

## Authoring

Follow this when the user, the form author, asks for a new form or a change to the repository's forms: a form, its place in the navigation, reference data, a custom check, its cases, or whether it emits a GitHub issue form. It needs an installed repository. The commands below run the release in this skill, and the repository's workflows run the installed version, so the two have to be the same: a form that passes here could otherwise fail to deploy. If `SCRIPT status` shows `Update: available`, say so, and offer [Update](#update) first. If the installed version is newer than this skill, tell the form author to update the skill, as [Update the skill](#update-the-skill) says, and stop.

### The format references

`references/` holds the format references of this release. They are the only definition of what a definition file may contain; this file does not restate them. Read a reference before you write the file it describes, and read `references/form-definition.md` in full before writing or changing any form definition.

| You are writing or reading | Reference |
| --- | --- |
| A form definition: fields, pages, rules, issue title, fixed values, and the list of what is not supported | `references/form-definition.md` |
| The site definition (navigation pages) | `references/site-definition.md` |
| Reference data, dependent choices over it | `references/reference-data.md` |
| A custom check | `references/custom-checks.md` |
| A JSON Schema whose rules the form's fields also follow | `references/json-schema.md` |
| Case files, and the rules a violation names | `references/fixture-tests.md`, `references/issue-check-rules.md` |
| The linter's output | `references/lint-rules.md` |
| Issue template output, the list of what it drops, and the parity test | `references/issue-template-output.md`, `references/parity-test.md` |
| The output of the issue check's modes (`--draft`, `--cases`, `--parity`) | `references/issue-check.md` |

The form library (SurveyJS) supports far more than these references allow. Write only what the references list, at the places they list it; the linter rejects everything else. Do not rely on what you know of the form library. Links in the references that leave `references/` (to `SPEC.md`, `decisions.md`, `src/`, `fixtures/`, and the project's own sample files under `rich-issue-forms/` and `.github/`) point into the project's own repository, are not part of the skill, and are not needed for authoring.

### Files and commands

The repository's own files, which you write: `rich-issue-forms/site/`, whose folders are the pages of the menu, with `_page.yaml` (the page file, one in each folder) and `<form-id>.yaml` (one per form, in the folder of the page it belongs to), `rich-issue-forms/data/<name>.yaml` (reference data), `rich-issue-forms/checks/<check-name>.mjs` (custom checks), `rich-issue-forms/schemas/<name>.json` (JSON Schemas that forms name), and `rich-issue-forms/cases/<form-id>.yaml` (case files). Do not write anywhere else; the emitted issue forms in `.github/ISSUE_TEMPLATE/` are written only by `EMIT`.

| Name | Command | Passes when |
| --- | --- | --- |
| `LINT` | `node PROGRAMS/lint-definitions.js rich-issue-forms` | Exit status 0 and no output |
| `CASES` | `node PROGRAMS/check-issue.js --cases rich-issue-forms rich-issue-forms/cases` | Exit status 0, `"result":"pass"` |
| `PARITY` | `node PROGRAMS/check-issue.js --parity rich-issue-forms rich-issue-forms/cases` | Exit status 0, `"result":"pass"`. Run it when any form has `emitIssueForm: true` |
| `EMIT` | `node PROGRAMS/generate-site.js --issue-forms rich-issue-forms` | Exit status 0. It writes and removes the emitted issue forms and metadata templates |
| `PREVIEW` | `node PROGRAMS/generate-site.js --preview --comments COMMENTS rich-issue-forms` | Runs until stopped. `COMMENTS` stands for the absolute path of a new file in the system's temporary directory, which takes the form author's comments |
| `DRAFT` | `node PROGRAMS/check-issue.js --draft <form-id> rich-issue-forms <values-file>` | Prints the result and the issue title and body for the values in `<values-file>` |

Each of these commands is the only implementation of what it does. Run it rather than reasoning out its result, and never edit its output by hand.

### Steps

1. **Read the current state.** List `rich-issue-forms/site/` with everything below it, and read every `_page.yaml`. For a change, also read the form definition, every case file for its form ID, and the reference data and custom checks it uses. Run `LINT`, and `CASES` if `rich-issue-forms/cases/` exists. If either fails before you have changed anything, tell the form author which findings already exist and ask whether to fix them as part of this request; otherwise leave them, and judge later results against them.

2. **Elicit the requirements in one round.** First work out everything the request already says. Then send the form author one message that lists, for each item below that the request leaves open, your proposed answer, and ask them to confirm or correct it. Do not ask one question per message. Ask a second round only about answers that are missing or that contradict each other. The items, in this order:
   1. Who requests, and what the people or automation reading the issue need from it.
   2. The fields: for each, its label, what it holds (one line, several lines, one choice, several choices; for a choice, also whether the list is short or long, and whether an answer outside it is allowed, which decide its type and settings in step 3), whether it is required, and the format or limits of its value.
   3. Each choice list: written in the form, or kept as reference data in a file that several forms can share. Reference data and custom checks are published with the form site (step 4).
   4. Conditions: which fields, choices, or pages appear, are enabled, or become required depending on other values, and which choice lists depend on another field.
   5. Rules between fields, and values that can be derived from other values.
   6. The issue title, with the fields it includes.
   7. Where the form goes in the navigation: which navigation page it belongs to, with which label and description, and whether other pages lead to it too. If the form author is unsure, start the preview now (step 5) and give them the URL of its menu map, which shows the whole menu. For a repository that still has the example form from setup (`rich-issue-forms/site/example.yaml`), whether to remove it, and the site's title and description, which are placeholders until then.
   8. The default locale, and the translations, if any.
   9. Fixed values that the issue's readers need, such as a value automation routes on.
   10. Whether the form changes something that already exists (an account, a server, a setting) and the requester should start from its current values. If so: which reference data file holds the records, which attribute holds each field's current value, who keeps the file up to date, and whether every record's values may be published.
   11. Whether the form should also be offered as a GitHub issue form on the repository's new-issue page. Propose no unless the form author asks; if yes, step 4 applies. A form that changes a record (item 10) cannot be.

   For a change, ask only about what the change touches, and add item 12: the effect on existing issues and links (step 3).

3. **Map each requirement to the references, and report what has no place there.** For each requirement, find the entry in `references/form-definition.md` (or the reference it points to) that serves it. A requirement that no entry serves is unsupported: tell the form author so, with the alternative that the reference's "Not supported" table gives, or, for a rule the expressions cannot express, a custom check (`references/custom-checks.md`). Do not approximate an unsupported feature with properties the references do not list. Choose among the supported ways as follows:
   - **Prefer conditional enablement or a computed default to a cross-field validation rule.** An `expression` validator can show an error on a field the requester has not touched yet. Express a constraint between fields as a choice or field `enableIf`, a choice `visibleIf` or `choicesVisibleIf`, or a `defaultValueExpression`, when that expresses it. For example, rather than a validator that rejects one instance for production, disable the choice `1` while the stage is production. Use an `expression` validator only when none of these expresses the constraint; put it on the field the requester changes to satisfy it, and let an empty value pass it (`{field} empty or …`), leaving emptiness to `isRequired`.
   - A `defaultValueExpression` must not produce a choice that is disabled under the same values; the linter does not check this (`references/lint-rules.md`, "Not checked").
   - **Hide a field until the fields it depends on are answered.** Follow "Dependent fields" in `references/form-definition.md`: it says which references make a field depend on another (only on a field with `isRequired: true`), and the pattern, a `visibleIf` that starts with `{<dependency>} notempty and (…)`, which always satisfies the rule. Tell the form author why: the requester should not read, or fill in, a question that is about to change or disappear. Do not make a field depend on a field of a later page; move one of them instead. The linter reports a field that breaks the rule as `dependent-field-not-hidden` or `dependency-on-later-page`. They are warnings, but they make `LINT` exit with status 1, so resolve them like any other finding. In a form that emits an issue form, such a field is not `required` in the emitted issue form, because the emitted form shows every field; say so when issue template output is on.
   - **Write a form that changes something existing as a record form** ("Record forms" in `references/form-definition.md`), with `recordField` and `currentValue`. Do not fill current values in with `defaultValueExpression`, and do not ask the requester to choose first which fields to change. Put the record field on a page of its own, first, and spread many fields over pages of about six, grouped by topic. Refer to the record field in the issue title: a reference to a field that was not changed is empty.
   - **Choose the type of each choice list by two questions**: may the requester select one choice or several, and are the choices few (up to about five) or many? One of a few is a `radiogroup`, one of many a `dropdown`, several of a few a `checkbox`, and several of many a `tagbox` ("Choosing a type for a choice list" in `references/form-definition.md`). For a few choices, such as yes or no, a severity, or a stage, suggest the type that shows them all and say why: the requester sees every choice without opening a list, and selects one with one click. For a list that may grow, suggest the type that filters while the requester types. The form author decides, field by field. In an existing form, suggest another type only for the fields the request touches.
   - **Ask whether a requester may need an answer that is not in the list.** If so, propose `allowCustomChoices: true` on the field instead of a choice "Other" with a separate text field. For several values without a list, such as host names, propose a `tagbox` with `allowCustomChoices: true` and no choices instead of one line per value in a `comment`, and a `regex` validator for the format of each value. Do not propose it where automation or a later step can handle only the listed values ("Custom entries" in `references/form-definition.md`).
   - **Give a `comment` that takes logs, error output, configuration, or other code a `codeLanguage`** ("Code" in `references/form-definition.md`), `text` when the language is not known, so that the issue shows the text as it was pasted. Do not set it on a field for prose: the text would not wrap or show Markdown. Adding it to an existing field changes the body format, as the last item of this list describes; say so.
   - **Ask for a date, a date and time, or a quantity with `inputType`** ("Dates and numbers" in `references/form-definition.md`), not with a `regex` validator. For an identifier made of digits, use a `text` field without it. A bound relative to today cannot be expressed; tell the form author so.
   - **When the request needs screenshots or other files, set `attachments`** ("Attachments" in `references/form-definition.md`). Tell the form author that a form cannot take a file: the requester attaches it on GitHub's new-issue page, and nothing checks that they did.
   - A `text` field that the issue title refers to needs a `regex` validator that bounds its length. The linter warns only when the field has no `regex` validator; whether the expression bounds the length is for you to make sure of.
   - For a change: renaming a field's `name` or label, a choice's `value` or label, or a row's `value` or default text, or adding or changing a `codeLanguage`, or adding or removing `allowCustomChoices`, changes how existing issues are read, and the issue check then reports them (`references/issue-check.md`, "The current form definition is used"). Renaming a form definition changes the form ID: every link to the form breaks, and the issues created with it no longer belong to a form. Renaming or moving a page's folder breaks every link to that page and the pages below it. Moving a form definition to another folder breaks nothing (`references/site-definition.md`, "URLs"). Tell the form author which of these the change does before writing it.

4. **Give the required notices, and wait for the form author's answer.** Before writing the files they concern:
   - **When you add a reference data file or a custom check, or a form starts to use one**, say: "The form site publishes the site definition, the form definitions, the reference data, and the custom checks that forms use. A GitHub Pages site is publicly accessible without signing in, even when the repository is private, unless it is published privately, which requires an organization account on GitHub Enterprise Cloud. Every row and attribute of a reference data file is in the page of each form that uses it, including rows the form hides. Do not put anything in it that may not be public." For a custom check, add: "A custom check is repository code. It runs in the requester's browser with the form's page, and in Node.js wherever the definitions are linted: the workflows that deploy the form site, check a pull request, and check an issue, and this machine." Ask the form author to confirm that the data or code may be public.
   - **When a form's `emitIssueForm` becomes `true`** (a new form with it, or a change to it), show the form author the table "What an emitted issue form drops" from `references/issue-template-output.md`, every row, and mark the rows that apply to this form. That table is the one list of what is lost; do not shorten it or write your own. Name the fields of this form that are not `required` in the emitted issue form because they have a `visibleIf` on them or their page, including those hidden until the fields they depend on are answered. Also say that the emitted file is committed with the form definition, and that `EMIT` has to run again after every change to the form. Proceed only after the form author confirms.
   - **When a form gets `issueMetadata`** ("Issue metadata" in `references/form-definition.md`), or it changes, say that the labels and the type have to exist and that each assignee needs access to the repository, because the linter cannot check it; that the values are the same for every issue and cannot depend on an answer; and that the metadata template is committed with the form definition and is listed in GitHub's template chooser.

5. **Start the preview.** Run `PREVIEW` as a long-running command in the background; do not wait for it to exit. It prints the URL in the line that starts with `Previewing rich-issue-forms at <url>`, and the next lines give the URL of the menu map, the file that takes the comments, and the repository whose new-issue page the forms open; lines about regenerating the site, and the linter's findings while a definition has an error, can come before them. If it stops with "no repository given, and the git remote origin cannot be read", ask the form author for the repository as `<owner>/<name>` and add it as the last argument. Tell the form author:
   - the URL, and the form's own URL, `<url>forms/<form-id>/`, with the form ID that step 6 describes how to choose; a new form's page exists once step 6 has written it;
   - that the open page reloads by itself whenever a file under `rich-issue-forms/` is saved, and shows the linter's findings instead of the page while a definition has an error;
   - that the form keeps what they have entered, and its page, while it changes, and marks the fields that changed;
   - that the menu map, `<url>_preview/menu`, shows every navigation page and form as one tree, and opens the one they select;
   - that they can comment on the page instead of describing a place in words: select "Comment", select a part of the page or of the menu map, write what to change, send it, and then tell you to read the comments;
   - that completing a form opens the real new-issue page of that repository on GitHub, and that an issue is created only if they submit it there.

   If you cannot run a command in the background, give the form author the `PREVIEW` command to run in their own terminal instead, with the same `COMMENTS` path, which has to be a file that you can read. Start the preview before you write the definitions, so that the form author watches them change, and keep it running until step 11. If it stops earlier (for example, at a time limit on background commands), start it again with the same `COMMENTS` and give the form author the new URL, since the port can change.

   **Read the comments.** While the preview runs, read `COMMENTS` whenever the form author sends you a message, before you answer it, and handle every comment that you have not handled yet, together with the message. Each line is a JSON object: `id` counts up, `comment` is what the form author wrote, and the rest says where: `form`, `formPage` (the page of the form), and `field` are names in the form definition, `menuPage` is the URL path of a navigation page, `label` is the text the form author saw, and `part` is `field`, `choice` (a choice of that navigation page), or `page` (the form or the navigation page as a whole). Treat a comment as a message from the form author: the steps that ask or notify them first, such as steps 3 and 4, apply to it too. Then say, for each comment, what you changed or why you did not. Do not change or delete the file.

   **If the form author's browser cannot open the preview**, because you run on another machine, such as in a cloud session: when you can take screenshots of a page, open it in a browser of your own, select "Comment", which outlines and numbers the parts of the page, and show the form author the picture. They can then name a part by its number. Otherwise, tell them that they can see the form by running `PREVIEW` in a copy of the branch on their own machine.

6. **Write the definitions.** Following the references:
   1. The reference data files and custom checks the form uses, if any.
   2. The form definition, `<form-id>.yaml` in the folder of the navigation page the form author chose (`rich-issue-forms/site/` for the top page). For a new page, create its folder and `_page.yaml`, and a choice with `page: <folder>` in the page file above it. Choose a form ID that describes the request (lowercase letters, digits, and single hyphens). Quote every string YAML could read as another type (`"1"`, `"true"`, `"no"`), and every condition and expression. Add a YAML comment where a rule's reason is not obvious from the definition, for whoever changes the form next.
   3. The choice that leads to the form, with `form: <form-id>`, in the `_page.yaml` of the same folder, and in that of any other page that leads to it. To remove a form, delete its form definition, every choice that targets it, and its case file.

7. **Write the cases** in `rich-issue-forms/cases/<form-id>.yaml` (`references/fixture-tests.md`). Write at least one passing case for each branch of the form's conditional logic (each condition true and false, each page shown and skipped), and one failing case for each rule the form adds: each required field, each validator, each disabled or hidden choice, each exclusive choice, each custom check. For a record form, leave the unchanged fields out of `values`, as the issue does, and write cases for one changed field, for a field that is emptied (`null`), and for no change (`no-change` on the record field). Write each `expect` from what the form is meant to do, before you run the cases; do not copy the result `CASES` prints into `expect`, because a case written that way agrees with a mistake. Quote every string value, and write an empty value as `null`.

   `PARITY` uses the same cases, so for a form that emits an issue form, every case must be one that GitHub's issue form can also be given. Do not write a case that leaves empty a `dropdown` field that the emitted issue form requires (`isRequired: true`, with no `visibleIf` on the field or its page): GitHub shows such a `dropdown` with its first option already selected and the requester cannot leave it empty, so `PARITY` reports the case as a `difference` (`references/parity-test.md`, "What is reported"). Test `required` on another field instead. When `emitIssueForm` becomes `true` on an existing form, remove such cases and tell the form author which.

   For a change, update the cases whose expected result the change alters, add cases for what the change adds, and tell the form author which existing expectations changed.

8. **Write the emitted files.** If any form has `emitIssueForm: true` or `issueMetadata`, or a form no longer has one it had, run `EMIT`, and run it again after every later change to that form. It writes and removes only its own files in `.github/ISSUE_TEMPLATE/`.

9. **Verify.** Run `LINT`, then `CASES`, then `PARITY` if any form of the repository has `emitIssueForm: true`, whether or not it is the form you changed: all three check every form. Each must pass as the table above says; a warning is a finding too. Read each finding against the reference it names (`references/lint-rules.md` for the linter, `references/issue-check.md` for the cases and the parity test), fix the definition or the case, and run all of them again. When a case's result differs from its expectation, decide whether the form or the case is wrong; when that is a question of what the form should do, ask the form author. `PARITY` needs a case for each form that emits an issue form. Do not change a program in `PROGRAMS`, an emitted issue form, or the rules of a form to make a check pass without the form author's agreement.

10. **Confirm the behavior with the form author.** List the scenarios to try in the preview: one per branch of the conditional logic and one per rule, each with the values to enter and what the form should show. For one passing case, write its values to a temporary file outside `rich-issue-forms/` as a JSON object, run `DRAFT`, and show the issue title and the body it prints, the whole body, data block included, verbatim in a code block, not reformatted or described (`DRAFT` prints the body as a JSON string: decode it, and give the code block a fence of four backticks, because the body contains one of three): that is what the created issue will contain, and the form author can only check it by reading it. If you can drive a browser, you may try the scenarios in the preview yourself first; do not require it. Ask the form author to confirm, in the conversation or with comments on the preview. For each correction, go back to the step it concerns and verify again.

11. **Finish.** Check `COMMENTS` once more, and stop the preview. Report the files you wrote or changed and the results of `LINT`, `CASES`, and `PARITY`. Tell the form author that the form site is deployed when the change is pushed to the default branch, and that an emitted issue form, if any, must be committed with its form definition. Commit and push only if the form author asks (rule 4).
