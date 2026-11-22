---
name: rich-issue-forms
description: Sets up rich-issue-forms in a GitHub repository (input forms on GitHub Pages that create GitHub issues) and updates its vendored files to the release bundled with this skill. Use when the user asks to set up, install, add, upgrade, or update rich-issue-forms, or to add a form site on GitHub Pages that creates GitHub issues.
compatibility: Requires Node.js (verified with versions 25 and 26) and git in the repository's working tree. The deployed form site needs GitHub Actions and GitHub Pages.
---

# rich-issue-forms: setup and update

This skill installs rich-issue-forms into a GitHub repository and updates it. It carries one release of the vendored files in `assets/`. Paths in this file that start with `scripts/`, `templates/`, or `assets/` are relative to the directory that contains this `SKILL.md` (the skill directory). Every other path is relative to the root of the repository's working tree.

In the commands below, `SCRIPT` stands for `node <skill-directory>/scripts/vendored-files.mjs`, with the skill directory's absolute path. Run every command from the root of the repository's working tree.

## Rules

These apply to both operations.

1. Only `SCRIPT` writes the vendored files and `.github/rich-issue-forms/version.json`. Do not copy, edit, regenerate, or delete them yourself. The vendored files are the files that `.github/rich-issue-forms/version.json` lists; every repository has identical copies.
2. During update, write nothing under `rich-issue-forms/`: the site definition, the form definitions, the reference data, the custom checks in `rich-issue-forms/checks/`, and the case files are the repository's own. During setup, only `SCRIPT` writes there.
3. Do not change repository settings (Pages, Actions, environments, branch protection). Tell the maintainer what to change, as the steps below say.
4. Do not commit or push unless the maintainer asks you to.
5. When `SCRIPT` exits with status 1, it has written nothing. Show its output to the maintainer and follow the step that sent you there. Exit status 2 is an error: show the output and stop, unless the step says how to continue.
6. If `node` is not available, stop and tell the maintainer that Node.js is required. The deploy workflow uses Node.js 26.

## Choose the operation

Run `SCRIPT status`.

- `Installed: no` with no vendored paths listed: follow [Setup](#setup).
- `Installed: <version>`: follow [Update](#update). If the maintainer asked only for the state, report the status output and stop.
- `Installed: no` with vendored paths listed: an earlier installation is incomplete or was not made by this skill. Show the list, and stop. Setup does not overwrite these files; the maintainer decides whether to move or remove them.

## Setup

1. **Find out whether the repository already has a GitHub Pages site.** If the GitHub CLI (`gh`) is available and authenticated, run `gh api repos/<owner>/<repo>/pages`: HTTP 404 means no site; a JSON response means a site exists (`build_type: legacy` is published from a branch, `workflow` by a GitHub Actions workflow). Otherwise, ask the maintainer to look at **Settings → Pages** of the repository. Also look for workflows in `.github/workflows/` that use `actions/deploy-pages`.

2. **Warn the maintainer**, in the conversation, before anything is written:
   - Always: "The form site publishes the site definition, the form definitions, the reference data, and the custom checks that forms use. A GitHub Pages site is publicly accessible without signing in, even when the repository is private, unless it is published privately, which requires an organization account on GitHub Enterprise Cloud. Treat everything under `rich-issue-forms/` as public. A private repository can publish a Pages site only if its owner is not on GitHub Free or GitHub Free for organizations."
   - If the repository already has a Pages site: "A repository has one Pages site, and the form site has to share it. The deploy workflow publishes only the generated form site, and the Pages source must be GitHub Actions, so deploying the form site takes the place of what is published now."

   Ask the maintainer to confirm that they want to continue. If they do not, stop without writing anything.

3. **Ask whether to install the issue check workflow.** Say what it is: a workflow that runs the issue check on every issue when it is opened or edited, against the definitions on the default branch, and shows the result in the run's job summary. It only reports; it does not comment on, label, or close issues. It runs the custom checks that forms use, which are repository code, with read access to the repository's contents and a 10-minute time limit. Update keeps whichever choice is made here. Wait for a yes or a no.

4. **Install.** Run `SCRIPT setup --issue-check-workflow yes` or `SCRIPT setup --issue-check-workflow no`, as the maintainer answered. It copies the vendored files and the deploy workflow (and the issue check workflow, if chosen), writes the version record, and, if `rich-issue-forms/` does not exist, writes starting definitions: `rich-issue-forms/site.yaml` and an example form, `rich-issue-forms/forms/example.yaml`, that its top page leads to.

5. **Check the definitions.** Run `node .github/rich-issue-forms/lint-definitions.js rich-issue-forms`. It must exit with status 0 and print nothing. If it reports findings in definitions that existed before setup, show them to the maintainer; do not change the definitions.

6. **Tell the maintainer what to do next**, in this order:
   1. In the repository on GitHub, open **Settings → Pages**, and under **Build and deployment**, set **Source** to **GitHub Actions**.
   2. Commit the files that setup wrote and push them to the default branch. The workflow "Deploy form site" (`.github/workflows/rich-issue-forms-deploy.yml`) then generates and publishes the form site. It deploys only from the default branch.
   3. If the workflow ran before Pages was enabled, its deploy job fails; re-run the failed jobs, or run the workflow manually from the Actions tab.
   4. The site's URL is shown in **Settings → Pages** and on the workflow run. The top page leads to the example form; replace it with the first real form.

7. **Report** the installed version, whether the issue check workflow was installed, and the files written, as `SCRIPT` printed them.

## Update

1. **Read the state** from `SCRIPT status`: the installed version, the release in this skill, and any locally modified, missing, or unlisted vendored files.

2. **If update would overwrite local changes** (`status` lists locally modified vendored files, missing vendored files, or files in `.github/rich-issue-forms/` that are not in the version record), show the list to the maintainer, say that update will replace or delete every listed file, and ask whether to continue. Run update with `--overwrite-modified` only after an explicit yes; otherwise stop.

3. **Run** `SCRIPT update`, adding `--overwrite-modified` only as step 2 allows. It refuses a downgrade and does nothing when the installed version is the release and nothing is modified; report that and stop. If it stops with an error part way, the version record still describes the old installation: run `SCRIPT status` and continue from step 2.

4. **Write the emitted issue forms again.** Run `node .github/rich-issue-forms/generate-site.js --issue-forms rich-issue-forms`. A new version can change what it writes for the forms that emit an issue form; it writes only files of `.github/ISSUE_TEMPLATE/` whose names start with `rich-issue-forms-` and that it wrote itself. Report the files it wrote or removed. If it exits with status 1, report its output; it has written nothing.

5. **Check the existing forms.** Run `node .github/rich-issue-forms/lint-definitions.js rich-issue-forms`. If `rich-issue-forms/cases/` exists, also run `node .github/rich-issue-forms/check-issue.js --cases rich-issue-forms rich-issue-forms/cases`. Report the results. Do not change the definitions to fix a finding; tell the maintainer which findings appeared.

6. **Report** the version change (`Updated rich-issue-forms from <old> to <new>.`, or `Restored rich-issue-forms <version>.` when the version is the same and modified files were replaced) and the replaced, added, removed, and unchanged files, as `SCRIPT` printed them. Run `git status` and confirm that nothing outside `.github/` changed. Pushing the change to the default branch redeploys the form site.
