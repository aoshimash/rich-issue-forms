# rich-issue-forms

Input forms on GitHub Pages that create GitHub issues, for what GitHub Issue Forms cannot express: validation while typing, branching, completion, multiple pages, and multiple languages.

> **Status: early implementation.** The form site renders navigation pages and forms from their definitions, and completing a form opens the repository's new-issue page with the title and body filled in. See [SPEC.md](SPEC.md).

## What it is

- A static form site, published with GitHub Pages from your repository.
- The requester fills in a form and creates the issue with their own GitHub account. No server, no tokens.
- The issue body has a human-readable part in the format GitHub Issue Forms produce, plus the same input as JSON in a collapsed block.
- An optional issue check tells whether an issue violates its form's rules.
- Each form is one definition file.

## How it will be distributed

As an Agent Skill. The skill copies fixed, tested files into your repository and helps you write form definitions. Your repository has no runtime dependency on this project, and updating is optional.

## Before you adopt

Form definitions and reference data are published with the Pages site. Unless your organization publishes Pages privately (GitHub Enterprise Cloud), assume the site is publicly readable, and keep internal information out of it.

## Try the sample

The sample form site is deployed at <https://aoshimash.github.io/rich-issue-forms/>.

The repository contains a sample site definition and form definition in [sample/](sample). To generate the site yourself, with Node.js 26:

```sh
npm ci
npm run build        # the form site runtime, the site generator, the linter, and the issue check, into dist/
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

This serves the sample form site at the `http://127.0.0.1:<port>/` URL it prints. When the site definition, a form definition, or reference data under `sample/` changes, it regenerates the site and the open page reloads. A definition error is shown in the terminal and in the page until it is fixed. Press Ctrl+C to stop.

- Completing a form opens the real new-issue page of the repository the preview prints. Nothing is created unless you submit the issue there.
- To choose the port: `npm run preview-sample -- --port 8000`. To choose the repository: `npm run preview-sample -- <owner>/<name>`.
- For other definitions, run the site generator directly: `node dist/generate-site.js --preview <input-dir> [<owner>/<name>]`.

## Documents

- [SPEC.md](SPEC.md): what the project provides, for whom, and where it stops
- [docs/decisions.md](docs/decisions.md): technology choices and their reasons
- [AGENTS.md](AGENTS.md): rules for agents and contributors working in this repository
