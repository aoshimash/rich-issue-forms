# Releasing

How to choose the version number of a release, and how to make the release. For whoever releases rich-issue-forms, agents included, and for maintainers who want to know what a new version can change in their repository.

## Which number to raise

Versions follow [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`. The question to ask is what happens in a repository that already uses rich-issue-forms when its maintainer merges the new version, for example from a pull request by Dependabot, without reading anything.

**Major: a form that worked stops working, or definitions, workflows, or automation that worked have to be changed.**

- A form that worked no longer works, or rejects input that it accepted.
- Definitions that passed the linter now get an error, for whatever reason. An error stops the deployment of the form site.
- The files under `rich-issue-forms/` have to be moved, renamed, or rewritten, even if the skill can do it.
- The workflows need more than the new version number: an action or an input is renamed or removed, or needs a new permission or setting.
- The URL of an unchanged form or navigation page changes.
- Issues that an unchanged form creates are written differently, so that automation reading the data block or the sections has to change, or issues created earlier no longer pass the issue check.
- An identifier, a member, or an exit status in the output of the issue check or the linter is removed or changes meaning.

**Minor: something new, and everything that existed keeps working.**

- A new input type, property, command, or action.
- A new linter **warning**. Warnings do not fail the workflow "Check forms" or stop the deployment.
- A new linter error or issue check rule that only a definition using a new feature can meet.
- A new look or arrangement of the form site.
- Emitted issue forms or metadata templates of unchanged forms are written differently. "Check forms" then fails with `issue-form-outdated` until they are [written again](docs/guide/set-up.md#update), so the release notes have to say so.

**Patch: only corrections.** A fix that makes the project do what its documents already say, a small correction to the look or the wording of the form site, and changes to the documents or the skill's instructions. A fix that meets a condition above is not a patch: if it makes the linter report an error it used to miss, it is major.

When a release holds several changes, the highest one decides. When it is unclear whether a change can break a repository, treat it as the higher of the two.

### Avoiding a major version for a new linter error

Add the rule as a warning in a minor version, and turn it into an error in the next major version. Maintainers then see the finding before it stops anything.

### Earlier releases

1.2.0 was released before these rules. It made the linter report errors that it used to miss, so by these rules it would have been a major version.

## Make a release

1. List the changes since the last release with `git log --first-parent v<last version>..main`, and choose the version as above.
2. Open a pull request that:
   - sets `version` in `package.json`;
   - sets the version in the `npx skills add` commands of the [README](README.md) and [the setup guide](docs/guide/set-up.md#install-the-skill) (`npm test` fails when they differ), and in the status lines of the README and [SPEC.md](SPEC.md);
   - runs `npm run build`, and then `npm run copy-release`, which copies the prebuilt files into `skills/rich-issue-forms/assets/` and the format references in `docs/` into `skills/rich-issue-forms/references/`;
   - has the release notes in its description, and says why the version is major, minor, or patch.
3. When it is merged, tag the merge commit `v<version>` and publish a GitHub Release from the tag with the release notes. The workflows that the skill writes name that tag, so the release works only once the tag exists. An agent creates the tag and the release only when the maintainer asks for it.

The skill's assets and references change only in a release. CI fails a pull request that changes them unless they are a copy of the prebuilt files and format references committed with them.

The release notes start with what breaks, if anything, and end with a section "Updating from `<last version>`" that says what a maintainer has to do, including changes to make in the workflows by hand: the skill's update changes only the version in them.
