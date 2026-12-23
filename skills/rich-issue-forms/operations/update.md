# Update

1. **Read the state** from `SCRIPT status`: the installed version and the release in this skill. The release in this skill is the newest one you can update to. If the maintainer expects a newer one, tell them to update the skill first, as [Update the skill](#update-the-skill) says. Name both versions to the maintainer, before the update or in the report of step 5, and point to the release notes of the versions between them, at https://github.com/aoshimash/rich-issue-forms/releases.

2. **Run** `SCRIPT update`. It refuses a downgrade and does nothing when the installed version is the release; report that and stop. It also refuses a reference that names a commit, a branch, or a tag that is not one release: show the list, and change those references only as the maintainer says.

3. **Write the emitted issue forms again.** Run `EMIT` (the table in `SKILL.md`). A new version can change what it writes for the forms that emit an issue form; it writes only files of `.github/ISSUE_TEMPLATE/` whose names start with `rich-issue-forms-` and that it wrote itself. Report the files it wrote or removed. If a text in one of them changed (`git diff`), show the maintainer the change, and say that the issue check can report existing issues that have the old text. If it exits with status 1, report its output; it has written nothing.

4. **Check the existing forms.** Run `LINT`. If `rich-issue-forms/cases/` exists, also run `CASES`, and, if any form has `emitIssueForm: true`, `PARITY`. Report the results. A new version can report what the old one did not. An error fails the workflow "Check forms" and, except for one about an emitted issue form, stops the deployment; a warning does neither, so an update with warnings is complete, although `LINT` exits with status 1. Say which of the two each finding is. Do not change the definitions to fix a finding.

5. **Report** the version change and the files, as `SCRIPT` printed them. Run `git status` and confirm that nothing outside `.github/` changed. Tell the maintainer that nothing is committed yet, which files to commit, new ones included, and that pushing them to the default branch redeploys the form site.

When a pull request by Dependabot changes the version instead, steps 3 and 4 still apply to its branch: the workflow "Check forms" reports an emitted issue form that has to be written again as `issue-form-outdated`.

## Update the skill

The user updates the skill in the way it was installed. Tell them which one applies, with `<version>` replaced by the release to get, and to ask again in a new conversation, so that you read the new instructions:

- `skills-lock.json` in the repository, or `~/.agents/.skill-lock.json`, names `rich-issue-forms`: `npx skills add aoshimash/rich-issue-forms@v<version>`, with `-g` if it is in the home directory. `npx skills update` stays at the version that was installed.
- The front matter of `SKILL.md` has `metadata` with `github-repo`: `gh skill update rich-issue-forms`.
- Neither: the directory was copied. Replace it with `skills/rich-issue-forms/` of the release's tag.
