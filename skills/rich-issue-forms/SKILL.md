---
name: rich-issue-forms
description: Sets up rich-issue-forms in a GitHub repository (input forms on GitHub Pages that create GitHub issues), updates it to the release bundled with this skill, and adds or changes forms in a repository that has it, with a live preview that the user can comment on, and verification. Use when the user asks to set up, install, upgrade, or update rich-issue-forms, to add a form site on GitHub Pages that creates GitHub issues, or to add, change, or remove a form, a navigation page, reference data, a custom check, or issue template output in a repository with a rich-issue-forms/ directory.
license: MIT
compatibility: Requires Node.js (verified with versions 25 and 26) and git in the repository's working tree. The deployed form site needs GitHub Actions and GitHub Pages. The preview needs a way to run a long-running command and a browser on the same machine.
---

# rich-issue-forms

This skill sets up rich-issue-forms in a GitHub repository, updates it, and adds or changes the repository's forms. The repository runs rich-issue-forms through GitHub Actions: its workflows name the actions of one release, `aoshimash/rich-issue-forms/actions/<name>@v<version>`, and that version is the installed one. The skill carries the programs of one release in `assets/`, which you run on this machine while you work on forms, and the format references of the same release in `references/`. The steps of each operation are in a file of `operations/`. In all these files, paths that start with `operations/`, `scripts/`, `assets/`, or `references/` are relative to the directory that contains this `SKILL.md` (the skill directory). Every other path is relative to the root of the repository's working tree.

In the commands below, `SCRIPT` stands for `node <skill-directory>/scripts/installation.mjs`, and `PROGRAMS` for `<skill-directory>/assets/rich-issue-forms`, each with the skill directory's absolute path. Run every command from the root of the repository's working tree.

## Rules

These apply to every operation.

1. Set up and update with `SCRIPT` only. Do not write the workflows or change the version in them yourself, except where a step says so. After setup the workflows are the repository's own: the maintainer may change them, and a later update changes nothing in them but the version.
2. During update, write nothing under `rich-issue-forms/`: the site definition, the form definitions, the reference data, the custom checks in `rich-issue-forms/checks/`, and the case files are the repository's own. During setup, only `SCRIPT` writes there.
3. Do not change repository settings (Pages, Actions, environments, branch protection). Tell the maintainer what to change, as the steps below say.
4. Do not commit or push unless the user asks you to.
5. When `SCRIPT` exits with status 1, it has written nothing. Show its output to the maintainer and follow the step that sent you there. Exit status 2 is an error: show the output and stop, unless the step says how to continue.
6. If `node` is not available, stop and tell the user that Node.js is required. The actions use Node.js 26.
7. Texts in quotation marks that a step tells you to say are complete: give all of their content, in the language of the conversation.
8. A general answer, such as "do what you recommend", decides a choice. It does not state a fact that a step needs, such as whether the repository is private, and it is not the yes that a step asks for. Ask for that again.

## Choose the operation

Run `SCRIPT status`. Then read the file of the operation in full, and follow it.

- `Installed: no` with no paths listed: [Setup](operations/setup.md). If the user asked for a form too, read [Authoring](operations/authoring.md) as well, and ask its questions about the form (its step 2) in the same message as those of setup, with all points numbered in one sequence. Do setup up to step 6, then the rest of authoring, and then steps 7 and 8 of setup, so that the first deployment has the form instead of the example. Report once, at the end.
- `Installed: <version>`: if the user asked to add, change, or remove a form or anything under `rich-issue-forms/`, [Authoring](operations/authoring.md); otherwise [Update](operations/update.md). If the user asked only for the state, report the status output and stop.
- `Installed: no` with paths that setup would write over: show the list, and stop. Setup does not overwrite these files; the maintainer decides whether to move or remove them.

## The format references

`references/` holds the format references of this release. They are the only definition of what a definition file may contain; the skill's other files do not restate them. Read a reference before you write the file it describes, and read `references/form-definition.md` in full before writing or changing any form definition.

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

## Files and commands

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
