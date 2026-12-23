# rich-issue-forms

Input forms on GitHub Pages that create GitHub issues, for what GitHub Issue Forms cannot express: validation while typing, branching, completion, multiple pages, and multiple languages.

> **Status: 0.1.0, the first public version.** While the version starts with 0, a release that raises the second number can need changes in your repository ([RELEASING.md](RELEASING.md#which-number-to-raise)). Every feature of [SPEC.md](SPEC.md) section 6 is implemented, and every flow of its section 7 passed the acceptance ([docs/acceptance/v1.md](docs/acceptance/v1.md)). What has not been tried is listed in the acceptance record and in [SPEC.md](SPEC.md#12-open-questions).

![A form that checks the project name while it is typed, fills in the environment name from the project and the stage, filters the regions as you type, and lists only the zones of the chosen region](docs/images/demo.gif)

## What it is

- A static form site, published with GitHub Pages from your repository.
- The requester fills in a form and creates the issue with their own GitHub account. No server, no tokens.
- The issue body has a human-readable part in the format GitHub Issue Forms produce, plus the same input as JSON in a collapsed block.
- An optional issue check tells whether an issue violates its form's rules, as a command or as a workflow that runs when an issue is opened or edited and shows the result in the run's summary ([docs/issue-check.md](docs/issue-check.md#the-issue-check-workflow)).
- Each form is one definition file.

## What a form can do

Each sample form below is deployed at <https://aoshimash.github.io/rich-issue-forms/>, and its definition is in [rich-issue-forms/site/](rich-issue-forms/site), whose folders are the pages of the menu.

| Sample | What it shows |
| --- | --- |
| [Request a new environment](rich-issue-forms/site/infrastructure/new-environment.yaml) | Validation while typing, a value filled in from other fields, choices filtered by another field, a choice that excludes the others, a page shown only for production, a rule written in JavaScript |
| [Report a bug](rich-issue-forms/site/bug-report.yaml) | Steps required only when the bug can be reproduced, a browser asked only for the web app, a severity that cannot be "Critical" while a workaround exists |
| [Request access to a system](rich-issue-forms/site/access-request.yaml) | Choices from data files with type-ahead filtering, "Permanent" offered only for read access, an approver who must not be the requester |
| [DNS record change](rich-issue-forms/site/infrastructure/dns-change.yaml) | A form written in Japanese with English translations, a value checked against the chosen record type, a confirmation page shown only for a deletion |
| [Every input type](rich-issue-forms/site/field-types.yaml) | One field of each type, to try them |

A field can be a line of text, a longer text, or a choice of one or several from a list. [What each input type looks like](docs/guide/field-types.md) shows a picture of every type.

The requester starts from navigation pages that lead to the right form:

<img src="docs/images/navigation.png" alt="The top page of the sample form site, with the choices Infrastructure, Report a bug, Access, and Every input type" width="600">

Choices can come from data files in the repository, filtered by another answer. Here only the systems of the chosen team are listed:

<img src="docs/images/reference-data.png" alt="The access request form: with the team Data chosen, the System list shows only warehouse, etl-scheduler, event-stream, and data-lake" width="600">

A rule that the expressions cannot express is written as a small JavaScript file, and runs while the requester types. The requester can switch the form's language; here, the Japanese form rejects an IPv6 address for an A record:

<img src="docs/images/custom-check-ja.png" alt="The DNS record change form in Japanese, with an error under the new value 2001:db8::1 for the record type A" width="600">

## Get started

You set up rich-issue-forms, and write forms, by asking a coding agent that has its skill. The skill is in the open [Agent Skills](https://agentskills.io) format, and is not tied to one agent. In your repository, install it with [`skills`](https://github.com/vercel-labs/skills), which needs Node.js and asks which agents to install it for:

```sh
npx skills add aoshimash/rich-issue-forms@v0.1.0
```

Or with [GitHub CLI](https://cli.github.com/) 2.90.0 or later, which asks the same (`gh skill` is a preview feature):

```sh
gh skill install aoshimash/rich-issue-forms rich-issue-forms
```

You can also [copy the skill's directory](docs/guide/set-up.md#copy-the-directory). While this repository is private, each way needs a GitHub account that can read it.

Then ask your agent: "Set up rich-issue-forms in this repository."

Form definitions and reference data are published with the Pages site. Unless your organization publishes Pages privately (GitHub Enterprise Cloud), assume the site is publicly readable, and keep internal information out of it.

The guides explain the rest:

- [Set up rich-issue-forms in a repository](docs/guide/set-up.md): for the maintainer. Installing the skill for one repository or for all of yours, publishing the form site, and updating.
- [Write and change forms](docs/guide/write-forms.md): for the form author. Asking the agent for a form, the files a form is made of, what a form can do, and changing a form safely.
- [What each input type looks like](docs/guide/field-types.md): for the form author. A picture of every type of field.
- [Read and check issues](docs/guide/read-issues.md): for whoever reads the issues. The issue body, reading it in automation, and the issue check.

Setting up and writing forms are verified with Claude Code on macOS. Other agent products and other operating systems have not been tried ([decision 36](docs/decisions.md#36-the-skills-setup-and-update-are-one-bundled-nodejs-script-setup-writes-starting-definitions-with-an-example-form), [decision 39](docs/decisions.md#39-the-skill-carries-a-byte-identical-copy-of-the-format-references-and-authoring-runs-the-vendored-commands)).

## Try the sample

The sample form site is deployed at <https://aoshimash.github.io/rich-issue-forms/>.

This repository uses rich-issue-forms itself: the sample definitions are in [rich-issue-forms/](rich-issue-forms), and its workflows run the actions in [actions/](actions), as those of any repository that uses it do ([decision 51](docs/decisions.md#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files)). The actions run the prebuilt files, which are committed in [.github/rich-issue-forms/](.github/rich-issue-forms). Its issue check workflow is installed too, so opening or editing an issue here starts a run whose summary shows the result. To generate the site yourself, with Node.js 26:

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

This serves the sample form site at the `http://127.0.0.1:<port>/` URL it prints. When the site definition, a form definition, reference data, or a custom check under `rich-issue-forms/` changes, it regenerates the site and the open page reloads. The form keeps what you have entered, and marks the fields that changed. "Menu map" shows every page and form as one tree. A definition error is shown in the terminal and in the page until it is fixed. Press Ctrl+C to stop.

- Completing a form opens the real new-issue page of the repository the preview prints. Nothing is created unless you submit the issue there.
- To choose the port: `npm run preview-sample -- --port 8000`. To choose the repository: `npm run preview-sample -- <owner>/<name>`.
- To comment on the pages, add `--comments <file>`. Each comment is added to the file as one line of JSON, for a coding agent to read.
- For other definitions, run the site generator directly: `node .github/rich-issue-forms/generate-site.js --preview <input-dir> [<owner>/<name>]`.

## Changing the source

A new input type, or a setting that changes how an input looks, also goes into [What each input type looks like](docs/guide/field-types.md):

1. Add a field to [field-types.yaml](rich-issue-forms/site/field-types.yaml).
2. Add what the requester has done in the picture to `actions` in [scripts/field-images.ts](scripts/field-images.ts).
3. Run `npm run build`, and then `npm run field-images -- <name>` with the field's `name`. It needs the Chromium of the pinned Playwright version (`npx playwright-core install chromium`).
4. Add a section with the picture to the guide.

`npm test` fails when a field type, a picture, or a section is missing. It does not compare the pictures with the form site: after a change to the design, run `npm run field-images` for all of them.

The files in `.github/rich-issue-forms/` are build output and are committed. After changing anything under `src/` or the build configuration, run `npm run build` and commit the result; CI fails a pull request whose committed files differ from a build of its source.

The skill's assets and references change only in a release. [RELEASING.md](RELEASING.md) says how to make one and how to choose its version number.

## Documents

- [docs/guide/](docs/guide): how to set up, write forms, and read issues
- The format references in [docs/](docs), such as [docs/form-definition.md](docs/form-definition.md): what each file may contain, and what each command reports. The skill carries a copy of them from its release
- [SPEC.md](SPEC.md): what the project provides, for whom, and where it stops
- [docs/decisions.md](docs/decisions.md): technology choices and their reasons
- [RELEASING.md](RELEASING.md): which changes make a major, minor, or patch version, and how to release
- [AGENTS.md](AGENTS.md): rules for agents and contributors working in this repository

## License

[MIT](LICENSE). The prebuilt files and every form site include [SurveyJS Form Library](https://github.com/surveyjs/survey-library) and other software, whose licenses are in [public/licenses.txt](public/licenses.txt); a form site carries that file as `_assets/licenses.txt`. When you add or upgrade a dependency, check the license of the new version and of what it includes, and update the file.
