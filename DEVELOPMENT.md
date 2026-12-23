# Development

How to build this repository, try a change on the sample forms, and change the source. Readers: the maintainers and agents working here. To use rich-issue-forms, start with the [README](README.md); [AGENTS.md](AGENTS.md) has the rules for changes.

## Work with the sample forms

The sample definitions are in [sample/](sample), which is laid out as the root of a repository that uses rich-issue-forms. A pull request to this repository runs the actions in [actions/](actions) on them. The actions run the prebuilt files, which are committed in [.github/rich-issue-forms/](.github/rich-issue-forms). To work on them, with Node.js 26:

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

This serves the sample form site at the `http://127.0.0.1:<port>/` URL it prints. When the site definition, a form definition, reference data, or a custom check under `sample/rich-issue-forms/` changes, it regenerates the site and the open page reloads. The form keeps what you have entered, and marks the fields that changed. "Menu map" shows every page and form as one tree. A definition error is shown in the terminal and in the page until it is fixed. Press Ctrl+C to stop.

- Completing a form opens the real new-issue page of the repository the preview prints. Nothing is created unless you submit the issue there.
- To see the issue on a page of the preview instead, with nothing sent to GitHub: `npm run preview-sample -- --show-issue`.
- To choose the port: `npm run preview-sample -- --port 8000`. To choose the repository: `npm run preview-sample -- <owner>/<name>`.
- To comment on the pages, add `--comments <file>`. Each comment is added to the file as one line of JSON, for a coding agent to read.
- For other definitions, run the site generator directly: `node .github/rich-issue-forms/generate-site.js --preview <input-dir> [<owner>/<name>]`.

## Change the source

Before you commit, run what CI runs: `npm run lint`, `npm test`, `npm run build`, `npm run lint-sample`, and `npm run check-sample`.

### Build output

The files in `.github/rich-issue-forms/` are build output and are committed. After changing anything under `src/` or the build configuration, run `npm run build` and commit the result; CI fails a pull request whose committed files differ from a build of its source.

### A new input type

A new input type, or a setting that changes how an input looks, also goes into [What each input type looks like](docs/guide/field-types.md):

1. Add a field to [field-types.yaml](sample/rich-issue-forms/site/field-types.yaml).
2. Add what the requester has done in the picture to `actions` in [scripts/field-images.ts](scripts/field-images.ts).
3. Run `npm run build`, and then `npm run field-images -- <name>` with the field's `name`. It needs the Chromium of the pinned Playwright version (`npx playwright-core install chromium`).
4. Add a section with the picture to the guide.

`npm test` fails when a field type, a picture, or a section is missing. It does not compare the pictures with the form site: after a change to the design, run `npm run field-images` for all of them.

### The skill

`npm test` does not show whether an agent understands the skill's instructions. After changing them, run the [test cases of the skill](evals/README.md) with an agent.

The skill's assets and references change only in a release. [RELEASING.md](RELEASING.md) says how to make one and how to choose its version number.

### Dependencies

When you add or upgrade a dependency, check the license of the new version and of what it includes, and update [public/licenses.txt](public/licenses.txt), which the prebuilt files and every form site carry.
