# Releasing

How to choose the version number of a release, and how to make the release. For whoever releases rich-issue-forms, agents included, and for maintainers who want to know what a new version can change in their repository.

## Which number to raise

Versions follow [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`. The question to ask is what happens in a repository that already uses rich-issue-forms when its maintainer merges the new version, for example from a pull request by Dependabot, without reading anything. The answer is one of three kinds of change, and the kind decides the number:

| Kind of change | While the version starts with 0 | From 1.0.0 on |
| --- | --- | --- |
| Breaking | second number: `0.1.4` → `0.2.0` | first number: `1.2.3` → `2.0.0` |
| Addition | third number: `0.1.4` → `0.1.5` | second number: `1.2.3` → `1.3.0` |
| Correction | third number: `0.1.4` → `0.1.5` | third number: `1.2.3` → `1.2.4` |

When a release holds several changes, the highest kind decides. When it is unclear whether a change can break a repository, treat it as breaking.

So one number always tells a maintainer whether a release can break something: the second while the version starts with 0, the first afterwards. Semantic Versioning would allow any change in a version that starts with 0; this project keeps to the table.

1.0.0 is released when the maintainer decides that the definitions and the workflows are stable. No change requires it, and a breaking change before it does not lead to it.

**Breaking: a form that worked stops working, or definitions, workflows, or automation that worked have to be changed.**

- A form that worked no longer works, or rejects input that it accepted.
- Definitions that passed the linter now get an error, for whatever reason. An error stops the deployment of the form site.
- The files under `rich-issue-forms/` have to be moved, renamed, or rewritten, even if the skill can do it.
- The workflows need more than the new version number: an action or an input is renamed or removed, or needs a new permission or setting.
- The URL of an unchanged form or navigation page changes.
- Issues that an unchanged form creates are written differently, so that automation reading the data block or the sections has to change, or issues created earlier no longer pass the issue check.
- An identifier, a member, or an exit status in the output of the issue check or the linter is removed or changes meaning.

**Addition: something new, and everything that existed keeps working.**

- A new input type, property, command, or action.
- A new linter **warning**. Warnings do not fail the workflow "Check forms" or stop the deployment.
- A new linter error or issue check rule that only a definition using a new feature can meet.
- A new look or arrangement of the form site.
- Emitted issue forms or metadata templates of unchanged forms are written differently. "Check forms" then fails with `issue-form-outdated` until they are [written again](docs/guide/set-up.md#update), so the release notes have to say so.

**Correction: nothing new.** A fix that makes the project do what its documents already say, a small correction to the look or the wording of the form site, and changes to the documents or the skill's instructions. A fix that meets a condition of a breaking change is one: for example, if it makes the linter report an error it used to miss.

### Announcing a new linter error

Add the rule as a warning, which is an addition, and turn it into an error in the next breaking release. Maintainers then see the finding before it stops anything.

### Numbers from before the project was public

Before 0.1.0 the project had versions up to 2.0.0, which only its maintainer used. They do not count here ([decision 65](docs/decisions.md#65-the-public-versions-start-at-010)).

## Make a release

1. List the changes since the last release with `git log --first-parent v<last version>..main`, and choose the version as above.
2. If the skill's instructions changed (`SKILL.md` or `operations/`), run the [test cases of the skill](evals/README.md) on them and on those of the last release.
3. Open a pull request that:
   - sets `version` in `package.json`;
   - sets the version in the `npx skills add` commands of the [README](README.md) and [the setup guide](docs/guide/set-up.md#install-the-skill) (`npm test` fails when they differ), and in the status lines of the README and [SPEC.md](SPEC.md);
   - runs `npm run build`, and then `npm run copy-release`, which copies the prebuilt files into `skills/rich-issue-forms/assets/` and the format references in `docs/` into `skills/rich-issue-forms/references/`;
   - has the release notes in its description, and says which kind of change decided the version.
4. When it is merged, tag the merge commit `v<version>` and publish a GitHub Release from the tag with the release notes. The workflows that the skill writes name that tag, so the release works only once the tag exists. Never move a published tag or use its number again: repositories name it, and expect the same code. An agent creates the tag and the release only when the maintainer asks for it.

The skill's assets and references change only in a release. CI fails a pull request that changes them unless they are a copy of the prebuilt files and format references committed with them.

The release notes start with what breaks, if anything, and end with a section "Updating from `<last version>`" that says what a maintainer has to do, including changes to make in the workflows by hand: the skill's update changes only the version in them.
