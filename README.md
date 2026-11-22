# rich-issue-forms

Input forms on GitHub Pages that create GitHub issues, for what GitHub Issue Forms cannot express: validation while typing, branching, completion, multiple pages, and multiple languages.

> **Status: early implementation.** The form site renders navigation pages and forms from their definitions, and completing a form opens the repository's new-issue page with the title and body filled in. See [SPEC.md](SPEC.md).

## What it is

- A static form site, published with GitHub Pages from your repository.
- The requester fills in a form and creates the issue with their own GitHub account. No server, no tokens.
- The issue body has a human-readable part in the format GitHub Issue Forms produce, plus the same input as JSON in a collapsed block.
- An optional issue check tells whether an issue violates its form's rules, as a command or as a workflow that runs when an issue is opened or edited and shows the result in the run's summary ([docs/issue-check.md](docs/issue-check.md#the-issue-check-workflow)).
- Each form is one definition file.

## How it will be distributed

As an Agent Skill. The skill copies fixed, tested files into your repository and helps you write form definitions. Your repository has no runtime dependency on this project, and updating is optional.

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

A release is a pull request that sets `version` in `package.json`, runs `npm run build` and `npm run copy-release` (which copies the vendored files into `skills/rich-issue-forms/assets/`), and is tagged `v<version>` when merged. CI fails a pull request that changes the skill's assets unless they are a copy of the vendored files committed with them.

## Documents

- [SPEC.md](SPEC.md): what the project provides, for whom, and where it stops
- [docs/decisions.md](docs/decisions.md): technology choices and their reasons
- [AGENTS.md](AGENTS.md): rules for agents and contributors working in this repository
