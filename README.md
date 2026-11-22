# rich-issue-forms

Input forms on GitHub Pages that create GitHub issues, for what GitHub Issue Forms cannot express: validation while typing, branching, completion, multiple pages, and multiple languages.

> **Status: v1 feature-complete, not yet released as 1.0.0.** Every feature of [SPEC.md](SPEC.md) section 6 is implemented, and every flow of its section 7 passed the v1 acceptance ([docs/acceptance/v1.md](docs/acceptance/v1.md)). The latest release, `v0.2.0`, does not include the visual design of the form site. What has not been tried is listed in the acceptance record and in [SPEC.md](SPEC.md#12-open-questions).

## What it is

- A static form site, published with GitHub Pages from your repository.
- The requester fills in a form and creates the issue with their own GitHub account. No server, no tokens.
- The issue body has a human-readable part in the format GitHub Issue Forms produce, plus the same input as JSON in a collapsed block.
- An optional issue check tells whether an issue violates its form's rules, as a command or as a workflow that runs when an issue is opened or edited and shows the result in the run's summary ([docs/issue-check.md](docs/issue-check.md#the-issue-check-workflow)).
- Each form is one definition file.

## Install the skill

rich-issue-forms is distributed as an Agent Skill: the directory [`skills/rich-issue-forms/`](skills/rich-issue-forms) of a release tag. Copy it, unchanged, to where your coding agent loads skills. For Claude Code, that is `~/.claude/skills/` for every project on your machine:

```sh
git clone --depth 1 --branch v0.2.0 https://github.com/aoshimash/rich-issue-forms.git /tmp/rich-issue-forms
mkdir -p ~/.claude/skills
cp -R /tmp/rich-issue-forms/skills/rich-issue-forms ~/.claude/skills/
```

Claude Code also loads skills from a repository's `.claude/skills/` (kept out of git); setup and update were verified from both directories, and authoring from `~/.claude/skills/`. To install a newer release later, replace the directory with the one from the newer tag.

You need Node.js and git where the agent runs. Nothing is installed in your repository from a package registry, and after setup it has no runtime dependency on this project.

## Use the skill

In your repository, ask the agent to set up rich-issue-forms (in Claude Code, `/rich-issue-forms set up`).

- **Setup** copies the prebuilt files into `.github/rich-issue-forms/` and `.github/workflows/`, records their version in `.github/rich-issue-forms/version.json`, and creates `rich-issue-forms/site.yaml` with an example form. It warns you about what the Pages site makes public, asks whether to install the issue check workflow, and tells you what to change in **Settings → Pages**: it never changes repository settings, commits, or pushes on its own.
- **Update**: ask the agent to update rich-issue-forms after installing a newer skill. It replaces the files under `.github/rich-issue-forms/` and the `rich-issue-forms-*` workflows, writes the emitted issue forms in `.github/ISSUE_TEMPLATE/` again, never changes anything under `rich-issue-forms/`, and asks before overwriting a vendored file that was changed in your repository.
- **Add or change a form**: describe the form you need, in a paragraph, and ask the agent to add it (or describe the change to an existing one). The agent asks what your request leaves open in one round of questions, tells you what cannot be expressed and what to use instead, warns you before adding data or code that the Pages site publishes, and, before turning on the GitHub issue form, lists what that issue form drops. It starts a local preview and gives you its URL, writes the form definition, adds the form to the navigation, writes test cases for it, and runs the linter, the cases, and the parity test. Completing a form in the preview opens your repository's real new-issue page; nothing is created unless you submit it there. Commit and push to publish the form.

The skill carries the format references of its release in `references/`, which the agent reads while writing definitions; they are the files in [docs/](docs) of the same tag.

Verified with Claude Code on macOS. Other agent products and other operating systems have not been tried ([decision 36](docs/decisions.md#36-the-skills-setup-and-update-are-one-bundled-nodejs-script-setup-writes-starting-definitions-with-an-example-form), [decision 39](docs/decisions.md#39-the-skill-carries-a-byte-identical-copy-of-the-format-references-and-authoring-runs-the-vendored-commands)).

## Before you adopt

Form definitions and reference data are published with the Pages site. Unless your organization publishes Pages privately (GitHub Enterprise Cloud), assume the site is publicly readable, and keep internal information out of it.

## Try the sample

The sample form site is deployed at <https://aoshimash.github.io/rich-issue-forms/>.

This repository is laid out as a repository that uses rich-issue-forms ([decision 31](docs/decisions.md#31-layout-of-a-repository-and-how-the-vendored-files-are-packaged-and-released)): the sample definitions are in [rich-issue-forms/](rich-issue-forms), and the prebuilt files that the skill copies into a repository are committed in [.github/rich-issue-forms/](.github/rich-issue-forms). Its issue check workflow is installed too, so opening or editing an issue here starts a run whose summary shows the result. To generate the site yourself, with Node.js 26:

```sh
npm ci
npm run build        # the form site runtime, the site generator, the linter, and the issue check, into .github/rich-issue-forms/
npm run lint-sample  # lint the sample definitions (docs/lint-rules.md)
npm run check-sample # check a sample issue body (docs/issue-check.md)
npm run sample       # the sample form site, into dist/sample-site/
```

The forms open the new-issue page of the repository given as `<owner>/<name>`, by default the GitHub repository of the `origin` remote. To send them to another repository, such as a test repository of your own:

```sh
npm run sample -- <owner>/<name>
```

Serve `dist/sample-site/` with any static file server, at the root or under a sub-path, for example `python3 -m http.server -d dist/sample-site`.

### Preview while editing

```sh
npm run preview-sample
```

This serves the sample form site at the `http://127.0.0.1:<port>/` URL it prints. When the site definition, a form definition, reference data, or a custom check under `rich-issue-forms/` changes, it regenerates the site and the open page reloads. A definition error is shown in the terminal and in the page until it is fixed. Press Ctrl+C to stop.

- Completing a form opens the real new-issue page of the repository the preview prints. Nothing is created unless you submit the issue there.
- To choose the port: `npm run preview-sample -- --port 8000`. To choose the repository: `npm run preview-sample -- <owner>/<name>`.
- For other definitions, run the site generator directly: `node .github/rich-issue-forms/generate-site.js --preview <input-dir> [<owner>/<name>]`.

## Changing the source

The files in `.github/rich-issue-forms/` are build output and are committed. After changing anything under `src/`, the build configuration, or a vendored workflow (`.github/workflows/rich-issue-forms-*.yml`), run `npm run build` and commit the result; CI fails a pull request whose committed files differ from a build of its source.

A release is a pull request that sets `version` in `package.json`, runs `npm run build` and `npm run copy-release` (which copies the vendored files into `skills/rich-issue-forms/assets/` and the format references in `docs/` into `skills/rich-issue-forms/references/`), and is tagged `v<version>` when merged. The skill directory, including its instructions and script, changes only in a release. CI fails a pull request that changes the skill's assets or references unless they are a copy of the vendored files and format references committed with them.

## Documents

- [SPEC.md](SPEC.md): what the project provides, for whom, and where it stops
- [docs/decisions.md](docs/decisions.md): technology choices and their reasons
- [AGENTS.md](AGENTS.md): rules for agents and contributors working in this repository
