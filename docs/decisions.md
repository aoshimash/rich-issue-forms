# Design decisions

How rich-issue-forms meets [SPEC.md](../SPEC.md), and why. The SPEC says what the project provides; this file records the choices behind it so that they are not re-argued without new information.

Each entry: the decision, the reason, and what would justify revisiting it.

**Version numbers in entries 1 to 64** are from before the project was public: it had versions 0.1.0 to 2.0.0, and then started again at 0.1.0. [Decision 65](#65-the-public-versions-start-at-010) lists their commits.

## 1. Form library: SurveyJS Form Library, definition format unchanged

Forms are rendered and their rules evaluated by [SurveyJS Form Library](https://github.com/surveyjs/survey-library). A form definition has the library's own structure; the project defines no format of its own.

**Why.** The library's documentation and examples apply as they are, so form authors and the skill have little project-specific material to learn. A prototype confirmed, in one definition: conditional choices, mutual exclusion, conditional fields, filtered selection, drafts derived from other fields, errors while typing, multi-field conditions, blocking submission while errors remain, page-level branching, and translated labels, annotations, choices, and page titles. Input values did not depend on display language, and the same definition could be evaluated against sample input in Node, without a browser.

**License.** The Form Library is MIT licensed (checked against its LICENSE file on 2026-11-22). The proprietary SurveyJS products (Survey Creator, PDF Generator, Dashboard) are not used. The license requires its text in every copy, and the npm packages do not contain it, so it is in this project's licenses file (decision 31).

**Revisit if** the library cannot express a feature the SPEC requires, or its license changes.

## 2. Definitions are written in YAML

Same structure as the library's JSON definition, written as YAML.

**Why.** Comments, and readable multi-line and multi-language text.

**Verified.** With the parser and settings of decision 18, `yes` and `no` are read as strings. The method and the test that keeps it so are recorded there.

## 3. One file per form; not layered on an Issue Template

**Why.** With pages, branching, languages, and annotations, a rules file layered on an Issue Template YAML would repeat nearly every field, which is harder to write and easier to break.

## 4. The requester creates the issue through a prefilled new-issue page

**Why.** No relay server and no token handling. Only people who can create issues in the repository can use a form, and the author is identified by their GitHub account.

**Measured.** A six-field prototype form produced a 725-character URL, without the machine-readable part.

## 5. Distribution as an Agent Skill that copies fixed files

**Changed** by [decision 51](#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files): the skill no longer copies the prebuilt files into the repository; the workflows run them through actions. That every repository gets the same files stands.

**Why.** A repository receives ordinary files, has no runtime dependency on this project, and can ignore updates. The form site, issue check, and workflows are copied unchanged, rather than written by the agent per repository, so that the issue format cannot drift between repositories and known defects do not come back.

## 6. Form identity is a fixed value, not a label

**Why.** Repositories use labels for their own purposes. In addition, a prefilled URL with `labels` returns 404 for requesters without permission to add labels (GitHub documentation, read 2026-11-22). A form can set labels through a template instead ([decision 52](#52-a-form-sets-labels-assignees-and-a-type-through-a-markdown-issue-template-that-the-new-issue-url-names)); they do not identify the form.

## 7. Two-part issue body; disagreement is a violation

**Why.** People read the heading-and-value part; machines read the JSON without parsing Markdown. Because an issue can be edited, the two parts can drift apart; the issue check reports that instead of choosing a side.

## 8. Reference data is files only

**Why.** Fetching data at input time, for example a list of teams, would need the requester's token and conflict with decision 4. Files also give the form site and the issue check the same data.

## 9. An explicit supported subset of the library

**Why.** The issue body format, the issue check, and the issue template output have to be defined for each question type and feature. The prototype showed that a "cannot select" constraint is applied only on screen and passes a browserless evaluation, so each feature needs deliberate handling in the issue check.

## 10. Issue Template output is per form and off by default

**Why.** The emitted template drops most of what the form offers. Emitting it should be a choice made knowing that.

## 11. Not tied to one agent product

The local preview below was agreed by the maintainer on 2026-11-22.

The local preview (SPEC 6.6) is a mode of the site generator: `generate-site --preview [--port <port>] <input-dir> [<owner>/<name>]`. It generates the form site into a new temporary directory, serves it on `127.0.0.1` with the Node.js built-in HTTP server, watches the input directory, and regenerates when the site definition, a form definition, reference data, or a custom check (decision 30) changes. Open pages reload through server-sent events, which browsers receive with `EventSource`. On a definition error it shows the findings in the terminal and in place of every page. It runs until it is stopped and then removes its temporary directories. An agent needs only to run a long-running command and to edit files; the form author watches the page in any browser.

**Why.**

- *Nothing product-specific.* Running a command and editing files is what every coding agent does. Confirming the page with browser automation is optional (SPEC 6.6).
- *A mode of the generator, not another script.* The generator already bundles the linter and the form library, about 3.3 MB (decision 16); a separate preview script would bundle them again and be one more vendored file to ship and update.
- *A new directory per regeneration.* The generator never writes into a directory that is not empty and writes nothing when a definition has an error. Serving the last good site would then show a stale page, so the preview shows the findings instead, and recovers on the next successful regeneration.
- *Additions while serving.* The reload script and the notice that completing a form opens the real new-issue page of the resolved repository are inserted into each HTML response, never written into the generated site, so a deployed form site cannot contain them.
- *Server-sent events.* The signal is one-way, the built-in HTTP server sends it without a library, and `EventSource` reconnects by itself. Each event carries a build number and a page reloads when it differs from the page's own, so a page loaded during a regeneration still reloads.
- *Loopback only, and only its own host name.* The server listens on `127.0.0.1` and answers only requests whose `Host` is `127.0.0.1:<port>` or `localhost:<port>`, so another web page cannot read it through a host name that resolves to the loopback address.

The Node.js 26 documentation (`fs.watch`, read 2026-11-22) states that recursive watching was added for Linux in v19.1.0 and that macOS watches directories with FSEvents. The watched path is the input directory, not each file, because a watch on a file follows its inode and misses an editor that replaces the file on save.

**Verified** on 2026-11-22 with Claude Code (desktop app) on macOS with Node.js 26.13.1, using the built `dist/generate-site.js`:

- Claude Code started the preview on a copy of the sample definitions as a background shell command, and changed the form title with a shell command. The page open in a browser reloaded by itself and showed the new title. The browser was the desktop app's built-in browser pane, which the agent used only to confirm the result.
- With a form definition property the linter rejects, the terminal printed the finding and the open page was replaced by the findings (HTTP 500). Removing the property brought the form back without a manual reload.
- Changing a reference data file under `data/` regenerated the site with the new label; a reference data error (`invalid-attribute-name`) was printed and replaced the page. The tests check that reference data findings are the same after earlier regenerations in the same process: generating the site never builds the form model, which is what registers reference data attributes (decision 26), so the linter's rule for names registered earlier does not apply in the preview.
- `SIGINT`, `SIGTERM`, and `SIGHUP` each stopped it and removed its temporary directory, also when started through `npm run`, which delivers `SIGTERM` to it twice. The preview also ran from a copy of the built script and runtime in a directory without `node_modules`.
- The preview tests, which change files and wait for the reload signal, pass on macOS and, with Node.js 26.13.1, in CI on `ubuntu-latest` (Linux, recursive `fs.watch`).
- Every import of the built script is a Node.js built-in module (`node:child_process`, `node:fs`, `node:http`, `node:module`, `node:os`, `node:path`, `node:url`, `node:util`), checked in the built file.

**Unverified:** use from a second agent product; Windows; network file systems and directories mounted into containers, where the Node.js documentation warns that file watching can be unreliable.

**Revisit if** live preview turns out to need a product-specific feature.

## 12. No rules shared with policy engines

Form rules cover input values and reference data. They are not generated from, or exported to, any policy engine. Evaluating Rego in the browser was considered and left out.

**Why.** Repositories that also enforce policy elsewhere use different tools. What can be shared between a form and such a policy is data (allow lists, naming patterns), not rules.

## 13. Site definition: one nested tree, URLs from identifiers

**Changed** by [decision 63](#63-the-folders-of-the-site-definition-are-the-menu): the tree is written as folders with one page file each, not nested in one file, and a page's identifier is its folder's name. The tree, the URLs, the identifier pattern, and the localizable strings stand.

The site definition nests each navigation page inside the choice that leads to it and refers to forms by form ID. A navigation page's URL path is the chain of page identifiers from the top page; a form's URL path is `forms/<form-id>/`. Navigation text uses the form library's localizable strings. The format and the URL rule are in [site-definition.md](site-definition.md).

**Why.**

- *Nesting instead of a flat list of pages that refer to each other.* SPEC 6.1 requires a tree. With nesting, the file cannot express a page with two parents, a cycle, an unreachable page, or a reference to a missing page, so a linter has none of these to report and a hand edit cannot introduce them. The cost is indentation, which grows by six spaces per level; navigation is expected to be a few levels deep (not measured).
- *Identifiers declared on pages, not derived from labels.* SPEC 6.1 forbids URLs that depend on labels, display order, or the display locale. An identifier is unique only among its siblings, because the path above it already distinguishes it.
- *Forms under a fixed `forms/` prefix, not under a navigation page.* SPEC 6.1 requires one canonical URL per form, independent of the choices that lead to it; a form under a navigation path would have one URL per choice. The prefix keeps form paths apart from navigation paths at the cost of one reserved identifier.
- *A restricted identifier pattern* (lowercase ASCII letters, digits, single hyphens). It needs no percent-encoding, means the same on case-insensitive file systems, and cannot produce `.`, `..`, or a leading `_`, which leaves those names free for the form site's own files.
- *The form library's localizable strings* (a plain string, or a mapping from locale code to text with a `default` key). SPEC 6.1 requires navigation pages to be localized the same way as forms, so one way of writing translations serves both files. A library definition has no property naming the locale of the `default` text (the library sets its fallback locale globally in code), so the site definition adds `defaultLocale`.

**Considered and left out.** A flat mapping of pages by identifier, with choices naming a page: easier to reorder by hand, but it needs a linter to prove the result is a tree. Identifiers on choices instead of pages: the identifier names the page, not the way to it. A locale segment in URLs: SPEC 6.1 makes URLs independent of the display locale.

**Revisit if** navigation pages need to be reachable from more than one parent, or a form definition's way of declaring its default locale and translations turns out to differ from the form library's localizable strings.

## 14. Vendored files are prebuilt; deploying the form site runs one of them with Node.js

**Changed** by [decision 51](#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files): the prebuilt files stay in this repository and are run through actions. That deploying runs a prebuilt script and installs nothing from a package registry stands.

The vendored files are:

- the form site runtime: the browser code and styles, with the form library and every other dependency bundled in;
- a site generator: a prebuilt Node.js script that reads the site definition, the form definitions, and the reference data, and writes the complete static form site; it also serves the local preview (decision 11);
- the linter and the issue check: one prebuilt Node.js script each;
- the code that these scripts share, in one file next to them that they import, with the form library and every other dependency bundled in (decision 31);
- the workflows that deploy the form site and, if the maintainer chooses it, run the issue check;
- the record of the version they came from.

A repository's deploy workflow checks out the repository, sets up the Node.js version of decision 15, runs the site generator, and publishes its output with GitHub Pages. It installs nothing from a package registry, and the repository has no package manifest or lockfile for rich-issue-forms.

**Why.** SPEC 6.6 requires no runtime dependency and unchanged copies. Installing packages per repository would give each repository its own lockfile to maintain, and could resolve to different versions in different repositories. A generation step at deploy time is needed because every navigation page and form needs a file at its own path (decision 19), and because definitions that fail to parse then fail the deploy instead of reaching a requester.

**Verified** on 2026-11-22 with this repository's deploy workflow (`.github/workflows/deploy-form-site.yml`), on a push to the default branch, with Pages enabled with GitHub Actions as the source (`build_type: workflow`):

- The job that runs the site generator and uploads its output installs nothing from a package registry. It checks out the repository, sets up Node.js 26, receives the prebuilt files, and runs the generator. A separate job, specific to this repository, builds the prebuilt files from source and hands them over as a workflow artifact, standing in for the committed vendored files.
- The deploying job needs only the `pages: write` and `id-token: write` permissions; the other jobs need only `contents: read`.
- Unauthenticated requests under the repository's sub-path return HTTP 200 for the top page, each navigation page, the sample form, and the form site's files under `_assets/`, which are served although the directory name starts with `_`. A path without the trailing `/` returns HTTP 301 to the path with `/`; a path with no file returns HTTP 404. The deployed runtime bundle is byte-identical to a local build of the same commit, and the sample form renders in a browser.

**Verified** on 2026-11-22 with the vendored deploy workflow (`.github/workflows/rich-issue-forms-deploy.yml`, decision 31) in a private test repository owned by a personal account, whose default branch is `main` and that holds only the vendored files of version `0.1.0-dev` (`.github/rich-issue-forms/`, the deploy workflow) and the sample definitions (`rich-issue-forms/`): no package manifest, no lockfile, no source. Each vendored file had the SHA-256 that `version.json` records.

- On a push to `main`, before Pages was enabled, the generating job checked out the repository, set up Node.js 26, ran the committed site generator, and uploaded the site; the deploying job failed with HTTP 404 ("Ensure GitHub Pages has been enabled"). After Pages was enabled through the REST API with GitHub Actions as the source (`build_type: workflow`, `"public": true`), re-running the failed job deployed the site.
- A manual run (`workflow_dispatch`) on `main` then ran and deployed the same commit.
- Unauthenticated requests under the repository's sub-path returned HTTP 200 for the top page, both navigation pages, the sample form, and both files under `_assets/`; HTTP 301 for the form's path without the trailing `/`; HTTP 404 for a path with no file. The deployed runtime bundle was byte-identical to the committed one, the form page named the test repository as the one whose new-issue page it opens (decision 29), and the sample form rendered in a browser.

The site of that test repository stays published and is public.

The vendored issue check workflow is verified in the same test repository, building nothing; see decision 34.

**Verified** on 2026-11-22 in a second private repository owned by a personal account, empty before the skill set it up (decision 36): the vendored files and deploy workflow of release `0.1.0` were placed by the skill, with the starting definitions, and the first push to `main` after Pages was enabled with GitHub Actions as the source deployed the site, installing nothing from a package registry. A later push that updated the vendored files redeployed it.

**Unverified:** a repository whose default branch is not `main`; the gating of the jobs on the default branch is verified with one whose default branch is `main` (decision 31).

**Revisit if** a repository has to publish the form site without GitHub Actions; the generated site would then have to be committed.

## 15. TypeScript on Node.js 26

The code is written in TypeScript and run on Node.js 26. This repository's development and CI, and the vendored workflows, use the same Node.js major version.

**Why.** The same code evaluates a form definition in the browser and in the issue check without a browser (SPEC 6.4), so one language for both. The form library is itself distributed with TypeScript type definitions. Node.js 26 is the Active LTS line: LTS from 2026-10-28, maintenance from 2027-10-20, end of life 2029-04-30 (Node.js release schedule, `nodejs/Release` repository, read 2026-11-22). Using one major version everywhere means the vendored scripts run on the version they were tested on.

**Revisit** when Node.js 26 enters maintenance (2027-10-20): move to the next LTS line.

## 16. Vite builds, Vitest tests, Biome lints; npm manages packages

- Bundler: Vite. It builds the browser bundle and the Node.js scripts.
- Test runner: Vitest. It reads the same configuration as Vite.
- Lint and format: Biome, followed by the TypeScript compiler's type check.
- Package manager: npm, which ships with Node.js. Versions are pinned exactly and locked.

**Why.** Vitest depends on Vite, so choosing Vite as the bundler adds no tool that the test runner did not already bring. Biome lints and formats with one tool and no plugins. npm needs nothing beyond Node.js. Lint, tests, and build are each one command, and one CI job runs all three on every pull request (recorded on the v1 readiness issue).

Versions and licenses at the time of the decision (npm registry metadata, read 2026-11-22): Vite 8.3.8 (MIT, Node.js `^20.19.0 || >=22.12.0`), Vitest 5.1.1 (MIT, Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`), Biome 2.6.8 (MIT OR Apache-2.0), TypeScript 7.0.2 (Apache-2.0). **Verified** by running lint, an empty test run, tests, and a build of the browser bundle on Node.js 26.13.1. **Verified** on 2026-11-22 for the site generator: Vite 8.3.8 builds it as one ES module script whose only imports are Node.js built-in modules (`node:fs`, `node:path`, `node:url`, `node:module`), and that script generates the sample form site on Node.js 26.13.1. **Verified** on 2026-11-22 for the linter, built separately with `vite build --mode linter` so that each program stays one file: Vite 8.3.8 builds it as one ES module script whose only imports are Node.js built-in modules (`node:fs`, `node:path`, `node:module`), checked in the built file; the CI run of the pull request that added it ran that script on the sample definitions on Node.js 26.13.1, with no finding. Both scripts include `survey-core`, since the site generator runs the linter's checks; each is about 3.3 MB. **Verified** on 2026-11-22 for the issue check, built separately with `vite build --mode issue-check`: Vite 8.3.8 builds it as one ES module script whose only imports are Node.js built-in modules (`node:fs`, `node:path`, `node:util`, `node:module`), checked in the built file, of about 3.4 MB; the CI run of the pull request that added it ran that script on a sample form body (`npm run check-sample`) on Node.js 26.13.1, with a pass.

**Changed** on 2026-12-22: the three scripts are built together with `vite build --mode node`, and the code that more than one of them uses goes into `shared.js` (decision 31). Before, each was built on its own and held all of its dependencies. The four files import only Node.js built-in modules and `./shared.js`; `src/vendored-programs.test.ts` runs the three scripts in a directory that holds only the vendored files and the definitions.

**Added** on 2026-12-23: `playwright-core` 1.63.0 (Apache-2.0), a development dependency that only `scripts/field-images.ts` uses, to take the pictures of `docs/guide/field-types.md`. The maintainer asked for a picture of every input type, and more types are being added, so the pictures are taken by a command and not by hand. `playwright-core` and not `playwright`, because the script needs neither the test runner nor a browser download on `npm ci`. CI does not take the pictures; `src/guide.test.ts` checks that none is missing.

**Revisit if** Vite cannot produce Node.js scripts for the site generator, the linter, and the issue check that need nothing but each other's files.

## 17. Forms are rendered with `survey-js-ui`

The form site uses `survey-js-ui`, the plain JavaScript renderer of the form library, together with `survey-core`. No UI framework is used.

**Why.** The form site has nothing to render besides forms and navigation pages, so a UI framework would be a dependency with no other use. The package's README describes it as the renderer for applications built "without a frontend framework" (npm, read 2026-11-22). It renders through Preact, which it bundles; a build of the form site runtime that imports it resolves every import into the bundle. Both packages are MIT licensed (npm registry metadata for version 3.2.7, read 2026-11-22).

**Revisit if** the navigation pages need enough interface of their own to justify a framework that has its own renderer (React, Angular, or Vue 3), or if `survey-js-ui` lags behind those renderers in features the SPEC requires.

## 18. YAML is parsed with `yaml`, YAML 1.2 core schema set explicitly

**Why.** The `yaml` package has no dependencies (ISC license, version 2.9.1, npm registry metadata, read 2026-11-22). The schema can be fixed for every parse, which keeps `yes` and `no` as strings whatever the file declares (below). Parsed documents carry source positions, which the linter needs to point at the offending line.

**Verified** on 2026-11-22 by parsing sample definitions with `yaml` 2.9.1 on Node.js 26.13.1:

- With default settings, `yes`, `no`, `on`, `off`, `y`, `n`, in any case, are strings. `true`, `false`, `True`, `FALSE` are booleans. A date such as `2026-11-22` is a string.
- A file that starts with a `%YAML 1.1` directive switches the default settings to YAML 1.1, where `yes` is `true`. Requesting the YAML 1.2 version alone does not prevent it. Setting the core schema explicitly does: `yes` stays a string.
- A test in this repository asserts the results with the chosen settings, so a parser update that changes them fails CI.

`js-yaml` 5.5.0 returned the same values for the same input without a directive.

**Revisit if** the parser's handling of these values changes, or a definition feature needs a YAML 1.1 type.

## 19. Every navigation page and form is a generated file at its own path

The site generator writes one HTML file for each navigation page and each form, as the directory index of that page's URL path, so the URL ends with `/`. Every link and asset reference in the form site is relative. The site has no base path setting. The URL paths are those of the site definition format ([site-definition.md](site-definition.md), decision 13): the top page at the base, a navigation page at the chain of identifiers from the top page, a form at `forms/<form-id>/`. Every one of them ends with `/`, and none contains `.` or starts with `_`, so the form site's own files cannot collide with a page.

**Why.** SPEC 6.1 requires that opening a navigation page's URL shows that page directly, at the root of a Pages site and under any sub-path, with no server-side component. A static host can only answer such a request with a file at that path. Relative references make the same output work at any base path, so the maintainer configures nothing.

**Verified** on 2026-11-22 against a public GitHub Pages project site served under a sub-path: a request for a directory path without the trailing `/` is answered with HTTP 301 to the same path with `/`; that path and the directory's `index.html` both return HTTP 200; a path with no file returns HTTP 404. A single page served as the fallback for unknown paths would therefore not be a file at the navigation page's path. **Unverified:** the status code GitHub Pages returns when it serves a repository's own 404 page.

**Revisit if** the form site must be served by a host that does not serve directory index files.

## 20. A form definition declares its form ID and default locale as two added survey properties

**Changed** by [decision 63](#63-the-folders-of-the-site-definition-are-the-menu): the form ID is the file's name, and `formId` is not written in the file. The linter adds it to the definition it hands on, so the library still knows the property.

A form definition is the form library's survey object with two more top-level properties: `formId` (the form ID) and `defaultLocale` (the locale of every `default` text in the file). They are registered with the library's own property registry (`Serializer.addProperty`), so the library reads the definition without reporting them as unknown.

**Why.** SPEC 6.2 requires the form definition to declare the form ID and its default locale, and the library's survey object has a property for neither: its fallback locale is a global setting in code (`surveyLocalization.defaultLocale`), as decision 13 records for the site definition. Adding properties through the library's registry keeps the rest of the definition unchanged (decision 1). `defaultLocale` has the same name and meaning as in the site definition. Without registration, the library reports each of them as a `JsonUnknownPropertyError` (observed with `survey-core` 3.2.7).

**Revisit if** the library gains its own property for either value, or the issue body format (SPEC 6.3) needs the form ID somewhere else.

## 21. The form site, not the definition, sets when rules are evaluated

Whatever a form definition says, the form site evaluates validation rules on every value change (`checkErrorsMode: onValueChanged`), updates text values while typing (`textUpdateMode: onTyping`), and blocks completion while any visible page has a validation error. The browserless evaluation builds the form with the same settings.

**Why.** SPEC 6.1 makes validation on every value change and completion gating requirements of the form site, so they cannot depend on each form author remembering a setting. With these settings the library validates only the current page when the requester completes the form (`validateOnNavigate` in `survey-core` 3.2.7 source; a test in this repository completes a form whose earlier page has an error), so the form site validates every page before it allows completion.

**Revisit if** a form needs validation at another time, or the library validates every page on completion by itself.

## 22. Input too long for a prefilled URL is handed over through the clipboard

Agreed by the maintainer on 2026-11-22.

When the new-issue URL carrying the complete body would be longer than 8,191 bytes, the form site does not put the body in the URL. On completion it writes the complete body to the clipboard, opens the new-issue URL with the `title` query parameter only, and tells the requester to paste into the body field. It also shows the complete body with a copy control, so the requester can copy it by hand if writing to the clipboard fails. When the URL fits, the form site opens it with `title` and `body` as in decision 4.

The form site compares the exact URL it would open against the limit. It does not estimate the length from the number of characters entered.

**Why.** SPEC 6.1 requires no server-side component, no access token, and no re-entry of input. The clipboard is not subject to the URL limit, and one paste is not re-entering input. The body written to the clipboard is the body that would have been in the URL, so if the paste arrives unchanged the issue check sees the same issue either way. Ways that keep the body in the URL (compressing it, dropping the data block, shortening the human-readable part) only move the limit, and dropping or shortening a part breaks SPEC 6.3.

**Measured** on 2026-11-22 against a private test repository on github.com whose `/<owner>/<repo>/issues/new` path is 46 characters. The length is the full URL, `https://github.com/` included, after percent-encoding; every character of such a URL is ASCII, so characters and bytes are the same count.

| Client | Longest URL that works | Shortest URL that fails | Failure | Source |
| --- | --- | --- | --- | --- |
| Chrome 157, macOS, signed in | 8,191 | 8,192 | HTTP 414, page "Your request URL is too long." | Browser |
| Safari 27.2, macOS, signed in | 8,191 | 8,192 | Page "Your request URL is too long." (status code not read) | Browser, manual check |
| Firefox 160.0, macOS, signed in | 8,191 | 8,192 | Page "Your request URL is too long." (status code not read) | Browser, manual check |
| curl, no cookies | — | 8,192 (HTTP 414) | See below | Unauthenticated HTTP request, not a browser |

- Chrome, method: bisection with `fetch` from a github.com page, which sends the session's cookies, reading the status code: single requests at 5,000, 6,000, 6,900, 7,000, 7,500, 8,000, 8,100, 8,191, 8,192, 9,000, and 16,000 bytes, then three requests at each of 8,150, 8,189 to 8,193, and 8,200 bytes; then real navigations at 8,191 and 8,192 bytes.
- Chrome, body integrity: at 8,191 bytes the new-issue page opened with the title prefilled and the body field equal to the expected text, for an ASCII body (5,578 characters) and a Japanese body (1,206 characters) with headings, line breaks, `&`, and quotes.
- Chrome, same boundary for an ASCII body and a Japanese body of the same encoded length, and when the padding was in `title` or in an extra query parameter instead of `body`. The limit applies to the URL as a whole, not to one parameter.
- Safari and Firefox, method: the maintainer opened four prepared URLs (ASCII and Japanese bodies, 8,191 and 8,192 bytes each) on 2026-11-22 and reported that each 8,191-byte URL opened the new-issue page with the title prefilled and the body ending with its end marker, and each 8,192-byte URL showed the page above. Versions are those of the applications installed on the test machine.
- Chrome: the URL with `title` only opens the blank new-issue page with the title prefilled and the body field empty.
- curl, no cookies: lengths up to 6,910 bytes returned HTTP 404 (the repository is private); 6,925 to 6,927 returned HTTP 404 or HTTP 500 varying between repeats; 6,928 to 8,010 returned HTTP 500 with an "Internal server error" page; 8,020 to 8,191 had the connection reset. 8,011 to 8,019 were not tested. Some repeats were rate-limited (HTTP 429). The signed-in browser did not show this; only the HTTP 414 boundary at 8,192 bytes was the same.
- Derived, not measured with a second repository: because the limit counts the full URL, the room left for `title` and `body` is 8,191 bytes minus the length of `https://github.com/<owner>/<repo>/issues/new?title=&body=`, which depends on the repository.

**Data block contribution**, measured on 2026-11-22 with a draft of both body parts (SPEC 6.3; the exact format is not decided yet, so these figures are re-measured once it is). Draft human-readable part: `### <label>`, a blank line, the value, a blank line between fields, choice labels in the default locale, a multi-select field as one `- [x]` / `- [ ]` line per choice. Draft data block: one line of compact JSON with the form ID and every field's name and value (the sample form has no fixed value besides the form ID), in a fenced `json` block inside `<details>`. Form: the sample form `new-environment` on its production path, where every page is shown (10 fields), with a free-text answer of 217 characters in English or 98 in Japanese.

| Free-text answer | URL, human-readable part only | URL, both parts | Data block adds |
| --- | --- | --- | --- |
| English, 217 characters | 976 | 1,806 | 830 |
| Japanese, 98 characters | 1,555 | 2,964 | 1,409 |

Every value appears in both parts, so each character entered costs its percent-encoded size twice: 2 bytes for an ASCII letter or digit, 6 for a space, 18 for a Japanese character. With this form, the URL reaches the limit when the free-text answer, sample text included, is about 2,500 characters of English (four-letter words separated by spaces, 2.8 bytes per character) or 388 characters of Japanese.

**Completion, verified** on 2026-11-22 in Chrome 157 on macOS, signed in, with a local build of the form site served from `http://localhost` whose repository argument (decision 29) was a private test repository. The form site writes the body to the clipboard and then opens the new-issue page in a new tab (`window.open`), both in the handler of the requester's click on the complete button.

| Browser | URL fits: page opens with title and body | Clipboard write and opening the page in one action | Pasted body equals the written body | Copy control with the Clipboard API refused |
| --- | --- | --- | --- | --- |
| Chrome 157, macOS | Yes; an issue created from it has a body equal to `writeIssue`'s output (read back through the REST API), and a 7,935-byte URL opened with its 5,655-character body | Both happen: the page opens with the title only and the form site reports the body as copied | Yes, an issue created from the pasted body (Japanese text, LF, `"`, `&`, `<`, `%`, `+`, `#`, trailing spaces normalized) equals `writeIssue`'s output, read back through the REST API | Yes: with `navigator.clipboard.writeText` replaced by one that rejects, the form site reports that the body could not be copied, the copy control copies the selected body (`document.execCommand("copy")`), and pasting it gives the whole body |
| Safari, macOS (v1 acceptance, maintainer's report) | Yes | Yes: the page opened with the title only and pasting gave a body | Not compared byte for byte | Not tried |
| Firefox, macOS (v1 acceptance, maintainer's report) | Yes | Yes: the page opened with the title only and pasting gave a body | Not compared byte for byte | Not tried |

**Deployed site, verified** on 2026-11-22 in Chrome 157 on macOS, signed in, on this repository's form site at `https://aoshimash.github.io/rich-issue-forms/`, deployed from the merge of the change that added completion. The sample form opens this repository's own new-issue page, so no issue was created; each check stopped at the prefilled page.

- URL fits: completing the sample form opened `https://github.com/aoshimash/rich-issue-forms/issues/new` in a new tab with the title prefilled and the body field equal to `writeIssue`'s output for the same values, compared in the page.
- URL too long (9,133 bytes with the body): the page opened in a new tab with the title only and the body field empty, and the form site reported the body as copied. Pasting into the body field gave text equal to `writeIssue`'s output for the same values, compared in the page.

**Verified in the v1 acceptance** on 2026-11-23 in Chrome 157 on macOS ([acceptance/v1.md](acceptance/v1.md#71-create-an-issue)): issues created from this repository's deployed form site on both paths (#78, URL fits; #79, a 12,388-byte URL handed over through the clipboard and pasted) and read back through the REST API are byte-identical to `writeIssue`'s output for the values entered.

The Safari and Firefox rows are the maintainer's report of a manual check of this repository's deployed form site on 2026-11-23 ([acceptance/v1.md](acceptance/v1.md#deferred-checks)); the browser versions were not recorded. Browsers other than Chrome are not checked further (decision 42).

**Browser history, verified** on 2026-12-23 in headless Chromium on Linux: after a completion whose URL fits, the history database of the browser had the whole new-issue URL, with the text of the issue in it. github.com was replaced by a local answer. The guides therefore tell form authors not to ask for secrets.

**Unverified:** in Chrome, a clipboard write that the browser itself refuses (the refusal was simulated); the limit for a repository whose owner and name have a different length.

**Revisit if** a browser fails below 8,192 bytes (the threshold becomes the lowest limit measured), a major browser does not allow the clipboard write on completion, or GitHub changes the limit.

**Changed by [decision 59](#59-the-page-says-what-to-paste-before-it-opens-github)** on 2026-12-23: the new-issue page is no longer opened on completion in this case, but on the requester's next click.

## 23. Issue body: hidden fields left out, empty values as `null`, compact JSON in a fenced block

Agreed by the maintainer on 2026-11-22.

SPEC 6.3 defines the issue body byte for byte. The human-readable part copies the layout captured from GitHub issue forms. The choices below are the ones the captures do not dictate.

Byte counts are of the text after `encodeURIComponent`, which is what the prefilled new-issue URL carries (decision 4; SPEC 10).

- **A field whose visibility condition is false appears in neither part.** The requester never saw it (SPEC 7.1), so a section for it would be noise for the reader and cost URL length. An issue created from an emitted issue form does have such sections, because that form has no conditional visibility; a reader treats them as absent when empty. *Considered:* a section with the empty placeholder, so that both paths produce the same sections; it spends length on every hidden field to match a path that is optional and off by default (decision 10).
- **An empty value of a shown field is `null` in the data block, not left out.** The data block then has a member for exactly the fields that have a section, so a consumer can tell "asked, no answer" from "not asked" without evaluating the form's rules, and the issue check compares two sets of the same fields. Costs 16 bytes plus the field name per empty field. *Considered:* leaving the member out, which is shorter but makes an empty field look like a hidden one.
- **The JSON is in a fenced `json` code block, inside the `<details>` layout that was captured.** In a code block GitHub displays every character as written. *Considered:* the captured variant with the JSON directly after `<summary>`, 34 bytes shorter; there the JSON is part of an HTML block, so a value containing a tag would be rendered as markup, an entity such as `&lt;` would be displayed as `<`, and a value containing `</details>` would end the element (expected from how HTML blocks are rendered; **Unverified**, the capture contained only `<`, `&`, and `"`). A fence cannot be closed early, because the JSON is one line and starts with `{`. A fence without the `json` info string (4 bytes shorter) was not captured.
- **Summary text is the fixed string `Form data`.** The data block is locale-independent and the issue check finds it by this exact line. *Considered:* a summary in the form's default locale, which the issue check would have to know per form, and a non-ASCII summary costs 6 to 12 bytes per character.
- **Compact JSON: objects written member by member, everything else by `JSON.stringify`.** The block is collapsed, so its readability matters less than its length; indentation would cost 18 bytes per field. `JSON.stringify` is fully specified and both the browser and Node.js have it, so two writers produce the same bytes. Objects are not passed to it whole, because ECMAScript orders integer-like property names (a field named `2`) before the others, which would break the declared order. Non-ASCII characters stay as themselves: escaping them as `\uXXXX` would not be shorter in the URL and would be unreadable.
- **Members `form`, `fields`, `fixed`; `fixed` only when the form declares fixed values.** The form ID has its own member because the form definition declares it as `formId`, apart from fixed values (decision 20); decision 6's point, that the association is not a label, is unchanged. Fields and fixed values are kept apart, so a field name cannot collide with a fixed value's name and the issue check can compare fixed values with the definition. *Considered:* one flat object, a few bytes shorter, but with one namespace for two kinds of name.
- **No format version member.** No consumer needs one yet (not measured). A later incompatible format can add a member; its absence then identifies this format. *Considered:* `"version":1`, 20 bytes in every issue.
- **Choice values in the data block, choice labels in the human-readable part.** Values are locale-independent (SPEC 6.3); labels are what GitHub issue forms write.
- **A boolean set is an array of the checked options' values.** Same shape as a multiple choice, and the unchecked options are in the definition. *Considered:* an object from every option to `true` or `false`, longer and redundant.
- **Multiple choices and boolean sets are written in definition order, not selection order.** The body then depends only on the set of choices, not on how the requester clicked, and selection order is not in the data block, so the human-readable part could not be rewritten from it. GitHub writes a multiple-selection `dropdown` in selection order (**Verified** on 2026-11-22, value capture in `fixtures/github-issue-forms/`); definition order is GitHub's output when the choices are selected in that order, so a written body is still one GitHub can produce. A reader of a body without a data block therefore accepts the chosen labels in any order. Kept by the maintainer on 2026-11-22 after the capture. *Considered:* selection order, which the form site would have to record and the data block to carry.
- **Text values are normalized: line breaks to LF, leading and trailing white space removed.** A trailing line break would otherwise be indistinguishable from the empty line that ends a section. The captured bodies contain LF only. GitHub does not trim an `input` or `textarea` value and writes a value of white space only as it is (**Verified** on 2026-11-22, value capture); for the trimmed value, GitHub's output and this format's are the same. A reader of a body without a data block trims a section's value before comparing it and reads white space only as empty. Kept by the maintainer on 2026-11-22 after the capture.
- **A code value follows GitHub: every ` ``` ` removed, then trimmed.** Agreed by the maintainer on 2026-11-22, replacing the earlier rule that kept the indentation of the first non-blank line. GitHub removes every ` ``` ` from a `textarea` with `render` value and removes leading and trailing white space including the first line's indentation (**Verified** on 2026-11-22, value capture). Keeping the indentation would make the same code value produce different bytes from this format and from GitHub, which breaks parity (SPEC 6.5). Cost: a code value loses its first line's indentation and any triple backticks. The order of the two steps in GitHub, and its handling of white space other than spaces and LF, are unverified. *Considered:* keeping the earlier rule, which keeps meaningful indentation but breaks parity.
- **The data block is the last matching occurrence in the body.** A value in the human-readable part can contain text that looks like a data block; the writer always puts the real one last.
- **Where SPEC 6.3 left a case open, the reader takes the narrowest reading.** Agreed by the maintainer on 2026-11-22, when the body module was written (issue #26), and stated in SPEC 6.3: the data block's last three lines are exact, and a block without them is malformed, even when an earlier well-formed block exists; only the LF that ends the `</details>` line is not text after the block, because every line ends with LF and an editor may add one at the end; only one empty line before the block is removed from the human-readable part, so a second is a disagreement; the human-readable part is written from the data block's values after normalizing them, and a value no writer can write is reported instead of compared; in a body without a data block, only the line breaks at either end of a choice section are removed, a label the field lacks or a repeated label is a violation, and `_No response_` in a text section is empty; included fields are decided on the normalized values and as the form library completes a form (decision 27), removing hidden fields' values until nothing more is removed. Each reading rejects or flags a body rather than guessing what it means, and each is pinned by a test of the body module. *Considered:* accepting any lines between the JSON text and `</details>`, which a body edited by hand could produce, but which leaves more than one way to read the same block.
- **A malformed data block cannot pass; text after it is a disagreement.** The body is untrusted input (SPEC 8); duplicate member names or unexpected structure could make the issue check and a consumer read different values, and ignored trailing text would let content bypass the check. A reader parses rather than compares bytes, so a hand-edited but well-formed block is still read.
- **Disagreement is detected by writing the human-readable part from the data block with the current form definition.** One rule instead of a Markdown parser for each kind. Consequence: changing a label or choice label makes older issues disagree when they are checked again; the issue check runs when an issue is opened or edited (SPEC 6.4), so only issues edited after the change are affected.

**Revisit if** GitHub changes the issue form layout or the rendering of `<details>` (both captured on 2026-11-22), a capture shows GitHub escaping values or changing how it normalizes values, or a consumer needs to tell body formats apart.

## 24. Supported field types and features

Agreed by the maintainer on 2026-11-22.

A form definition may use six field types (`text`, `comment`, `dropdown`, `checkbox`, and, since 2026-12-23, `tagbox`, decision 49, and `radiogroup`, decision 54; a `comment` can also hold code, decision 55) and the features listed in [form-definition.md](form-definition.md); anything else is unsupported. The form site clears a selected choice when it becomes disabled. A `checkbox` value is written as a multiple choice (SPEC 6.3: the chosen labels joined by `, `), so a choice label may contain neither `, ` nor be `None`, and field labels are distinct within a form.

**Why.**

- *Start from SPEC 6.1.* Decision 9 requires a subset because the issue body, the issue check, and the issue template output are defined per type and feature. Each feature in the list serves a "MUST support" item of SPEC 6.1; the coverage table in form-definition.md shows which. A feature no item needs is left out, because every supported feature costs a body representation, an issue check rule, and an issue template mapping, and because adding one later breaks nothing while removing one breaks existing forms.
- *The first four field types.* They yield the four kinds of value that GitHub issue forms also produce (single-line text, multi-line text, single choice, multiple choice), so each has a layout captured from GitHub (SPEC 10) and an issue form element for the issue template output (SPEC 6.5). Every SPEC 6.1 item can be met with them. `dropdown` alone meets type-ahead filtering, which is on by default. `tagbox`, added later, yields no new kind of value: it is a second control for a multiple choice.
- *Left out although a form author is likely to reach for it* (occurrences of a form that needed it: not measured; no form other than the sample exists):
  - `boolean`: a single choice that `dropdown` already yields; a second type would need the same body, check, and template rules again. `radiogroup` was left out for the same reason until decision 54.
  - `text` with `inputType: number` and other input types: no SPEC item needs a typed value. A number is written as text checked by `regex`, and its JSON value is a string. Since decision 57, `date`, `datetime-local`, and `number` are supported. Revisit if a consumer needs numbers in the data block.
  - `showNoneItem`: a choice with `isExclusive` expresses the same exclusion, also for choices other than "None", and keeps the value and label in the definition instead of a built-in item.
  - `defaultValue`, `readOnly`: `defaultValueExpression` with a literal and `enableIf: "false"` express them, so one property per feature.
  - Functions other than `iif`: none is needed by an SPEC item. Functions that read the current date (`today`, `currentDate`, `age`, and others) would give the issue check, run later, a different result than the form site.
  - `maxLength`, `min`, `max`, and validators other than `regex` and `expression`: those two express every rule the others express.
- *`checkbox` as a comma-separated multiple choice, not a task list.* SPEC 6.3 offers both kinds (multiple choice, boolean set). A multiple choice writes only what was chosen, which is shorter in the prefilled URL and reads as an answer; a task list writes every choice. A label containing `, ` would make the list ambiguous, and `None` is what an empty single choice renders as, so the linter reports both. Field labels must be distinct because, without a data block, a reader finds each field by its heading (SPEC 6.3); SPEC 6.3 does not require it.
- *Clearing a choice when it becomes disabled.* SPEC 6.4 requires the issue check to reject a disabled choice. The library keeps a selected choice when it becomes disabled, so without this setting an issue created through the form site could fail the check (the sample form did: select "Public endpoint" for staging, then switch to development). The library has the setting (`clearDisabledChoices`) but does not read it from a definition, so the form site sets it, as decision 21 does for when rules are evaluated.
- *A read-only field has no rule the issue check can enforce.* The constraint is that the requester cannot edit the field while it is read-only. The library keeps a value entered before the field became read-only, so the final values do not show whether the constraint was respected. The library also skips every rule of a read-only field, so the form site accepts whatever value it holds; the issue check does the same, because rejecting it would fail issues the form site created. Clearing the value when the field becomes read-only was not chosen: it would discard input the requester can no longer re-enter.
- *`clearInvisibleValues` is fixed by the form site.* The issue check rejects a value for a hidden field; the library removes such values on completion by default, but a definition can change that setting, so the form site sets it. Since decision 68, it sets the value that removes them as soon as they are hidden.
- *Losses beyond SPEC 6.5's list.* The issue template output also drops `defaultValueExpression` and the exclusion of an `isExclusive` choice, which SPEC 6.5 does not name; form-definition.md requires the skill's notice of the loss to include them.

**Verified** on 2026-11-22 by running `survey-core` 3.2.7 without a browser on Node.js 26.13.1, against small definitions. `src/supported-subset.test.ts` asserts each result, so a library upgrade that changes one fails CI. The corrections dated 2026-11-22 are pinned by the tests "isRequired: a choice field whose value has no choice it offers fails too", "defaultValueExpression: the first assignment fills a field that has no value yet; the next does not", and "assigning the same data again keeps a choice that the data hides or disables":

- Enforced on given values by `validate()`: `isRequired` (an empty array and text of only white space fail; so does a required `dropdown` or `checkbox` whose value has no element that is a choice it offers, corrected on 2026-11-22), `requiredIf`, the `regex` validator (an empty value passes), the `expression` validator (evaluated on an empty value too). None of these is applied to a hidden field, a field on a hidden page, or a read-only field.
- Not rejected by `validate()`: a line break in a `text` value, a value outside the choices, a hidden choice, a disabled choice, an exclusive choice with another choice, a value for a hidden field or a field on a hidden page.
- `setData()` reports a value outside the choices and a hidden choice (`invalidChoiceValue`), and an array for a `dropdown` (`invalidValueType`). It does not report a disabled choice, an exclusive choice with another choice, a repeated choice, a string for a `checkbox`, or a number for a `text` or a `comment`. When the value that hides a choice is assigned in the same call, it removes the selected choice without reporting it, unless `reportExpressionResultMismatches` is set.
- When a selected choice becomes hidden, the library clears it. When it becomes disabled, the library keeps it unless `clearDisabledChoices` is set; a choice set by `defaultValueExpression` stays even with it set. On completion, values of hidden fields are removed. A value entered before a field became read-only stays.
- `setData()` and assigning `data` share one code path. The first assignment of values to a new model fills a field that has no value yet from its `defaultValueExpression`; assigning the same values again leaves the field without a value. Assigning the same values again also keeps a choice that those values hide or disable, which the first assignment cleared. (Corrected on 2026-11-22; the earlier statement that assigning values does not fill a missing value held only for an expression whose result was already a value when the model was created.)

**Revisit if** a form needs a type or feature outside the list, or a library upgrade changes a result above.

## 25. A form definition declares the issue title and fixed values as two added survey properties

Agreed by the maintainer on 2026-11-22.

A form definition has two more top-level properties, registered with the library like `formId` and `defaultLocale` (decision 20): `issueTitle`, a string in the form's default locale in which `{name}` stands for a field's value, and `fixedValues`, a sequence of `name`–`value` pairs whose values are strings. On completion, each reference in the issue title is replaced by the field's rendered value in the human-readable part (SPEC 6.3), or by the empty string when the field is empty or not included, and the result is trimmed. [form-definition.md](form-definition.md) states the format.

**Why.**

- *Two added survey properties.* SPEC 6.2 requires the form definition to declare both, and the library's survey object has a property for neither. Registering them keeps the rest of the definition in the library's format (decision 1), as decision 20 did. Without registration, the library reports each as `Unknown property in class 'survey'`; registered, it keeps the value as written, a sequence of mappings included (observed with `survey-core` 3.2.7). `src/form.test.ts` pins both results.
- *The issue title may contain field values.* An issue list shows titles, so with one fixed title every request from a form looks the same in it. Forms that needed it: not measured; no form other than the sample exists.
- *References in a plain string, not an expression.* `New environment: {environmentName}` reads as the title it produces; the library's expression language (`'New environment: ' + {environmentName}`) needs every literal quoted and yields choice values rather than labels. The `{name}` syntax is the one expressions already use for a field.
- *The rendered value of the human-readable part.* A reference shows what the body's section for that field shows, so a choice appears by its label, not its value, and one rule serves both. `comment` is excluded because its value can contain line breaks, which a title cannot hold.
- *Not the library's text processing.* The library replaces `{name}` in its own text properties with the value as displayed, which for a choice is its label in the display locale; the issue title would then depend on the requester's locale.
- *Default locale, not localizable.* The issue title is read by issue consumers, like the human-readable part, which SPEC 6.3 writes in the default locale whatever the display locale. A localizable title would put titles in several languages into one issue list.
- *An empty reference becomes the empty string, not `None` or `_No response_`.* Those placeholders are layout for a body section; in a title they are noise. Trimming removes the white space left beside an empty reference at either end. The title cannot become empty, because text outside references is required.
- *Length is left to the form author.* The issue title is in the URL even when the body goes through the clipboard (decision 22), so an unbounded `text` value can make even that URL too long. A `regex` validator on the referenced field bounds it; truncating the title in the form site was not chosen, because GitHub's maximum title length is not known and a truncated title can mislead. Titles too long for the URL: not measured.
- *`fixedValues` is a sequence, not a mapping.* SPEC 6.3 writes fixed values in declared order. A YAML mapping is read into a JavaScript object, which puts integer-like names first: `{b: …, "2": …}` comes back as `{"2": …, b: …}` (observed, through the library as well). A sequence keeps the order for any name, at the cost of two lines per value.
- *Fixed values are strings.* Choice values are strings for the same reason (decision 24): YAML reads an unquoted `1`, `1.0`, `007`, `true`, or `null` as another type, and `1.0` and `007` would be written as `1` and `7`. A string is written by `JSON.stringify` exactly as declared, which SPEC 6.3 already allows, so SPEC needs no change. Consumers that needed a number or a boolean: not measured.
- *The issue check compares `fixed` with the definition.* SPEC 4 says the requester cannot edit a fixed value, and SPEC 6.4 requires enforcing constraints the form site applies only in the UI. The comparison is by name and value, not order, because a reader parses the JSON text rather than comparing bytes (decision 23).
- *The name `fixedValues`.* It is SPEC's term. `fixed`, the data block's member, would read as a boolean on the survey object.

**Revisit if** the library gains a property for either, a consumer needs typed fixed values, GitHub's maximum issue title length turns out to be shorter than titles forms produce, or a form needs a reference to a `comment` field.

## 26. Reference data is the form library's own choice format, in YAML files resolved at deploy time

Agreed by the maintainer on 2026-11-22.

A reference data file is a YAML file in `data/` with a `defaultLocale` and a sequence of rows. A row is a choice in the form library's format (`value`, localizable `text`) with string attributes added. A `dropdown` or `checkbox` names a file with `referenceData` instead of `choices`, and has the file's rows as its choices. Dependent choices are the library's `choicesVisibleIf` comparing another field with an attribute through `{$item.<attribute>}`. The site generator writes the choices into each form's page at deploy time; the issue check reads the same files when it runs. The format is in [reference-data.md](reference-data.md).

**Why.**

- *Stay with the library's format (decision 1).* The library's own documentation implements cascading dropdowns this way: choices carrying custom properties and a `choicesVisibleIf` such as `{college} = {$item.college}` ("Element Properties" in [design-survey-conditional-logic.md](https://github.com/surveyjs/survey-library/blob/v3.2.7/docs/design-survey-conditional-logic.md#element-properties), tag `v3.2.7`, read 2026-11-22). A row is therefore a library choice, and a field with `referenceData` means exactly the same field with `choices` set to the rows. Every rule of form-definition.md for choices, the issue body, the issue check, and the issue template output applies unchanged, and the issue check evaluates hidden choices with the library as it already does. The only additions are the `referenceData` property and the file's root mapping.
- *Attributes are restricted.* The library drops a choice key that is not a registered choice property, so the form site and the issue check register each attribute name as a property of the library's choice class (`Serializer.addProperty("itemvalue", …)`, the registration the library's example uses) before building the form. A name that is already a property or member of the choice object would change the choice itself, so the linter rejects it. The pattern `^[a-z][A-Za-z0-9]*$` keeps a name readable in `{$item.<attribute>}`, where a hyphen would be read as a minus. Attribute values are strings, because they are compared with a choice field's value, which is a string.
- *Rows have no conditions of their own.* A condition in a row would name fields of one form, so the file could not serve forms whose fields are named differently. Filtering belongs to the field that uses the data.
- *Resolved at deploy time.* The site generator already runs at deploy time and reads every input of the form site (decision 14). Writing the choices into each form's page means the form site makes no request at input time (SPEC 6.2, decision 8), and needs no fetch path that has to work at any base path (decision 19). The issue check reads the same files with the same code, so the two cannot disagree about the data of one commit. An issue is then checked against the data of the commit the check runs from, which SPEC 10 states: reference data is as current as the last commit that changed it.
- *`defaultLocale` in the file.* A file can serve several forms. The `default` text has to be in a known locale for the issue body to be in the form's default locale, and the linter can compare a declared locale but not the language of a text.
- *Labels distinct within the whole file.* The field's choices are all rows of the file, and decision 24 requires distinct labels among a field's choices: a reader of a body without a data block maps a label to a value before any condition can be evaluated (SPEC 6.3). The rules therefore hold across all rows, not only the rows one condition leaves.
- *Alternatives weighed.*
  - `choicesByUrl` pointing at a static JSON file on the form site: library-native, but a request at input time, and the issue check has no site to request it from; decision 24 already excludes it.
  - CSV files with columns for `value`, each locale's label, and attributes: compact for long lists and easy to export from a spreadsheet, but a second file format and parser (decision 18), and a column-naming convention for translations of the project's own. How often reference data is exported from a spreadsheet: not measured.
  - Rows with their own `visibleIf` naming another field: no new syntax, but ties the file to the field names of one form.
  - A project-specific filter declaration expanded into each choice's `visibleIf`: a syntax the library's documentation does not describe, for what `{$item.<attribute>}` already expresses.
  - The parent's value encoded in the choice value, filtered with `{item} contains {region}` (as in the sample form): no attributes, but constrains values and matches substrings (`north` in `northeast`).
  - A file that is a bare sequence of rows, its `default` text in the default locale of whichever form uses it: shorter, but a form with another default locale would write labels in the wrong language without any report.
- *Size.* Occurrences of a form that needed reference data: not measured; no form other than the sample exists. The verified size below is the one tested, not a limit chosen from use.

**Verified** on 2026-11-22 by running `survey-core` 3.2.7 without a browser on Node.js 25.8.1, with small definitions. `src/reference-data.test.ts` asserts the results that the format relies on, so a library upgrade that changes one fails CI:

- A choice key that is not a registered choice property is dropped from the choice. Once registered on `itemvalue`, it is kept on the choices of a `dropdown` (`choiceitem`) and of a `checkbox` (`checkboxitem`).
- `{$item.<attribute>}` in `choicesVisibleIf` reads it: with `{region} = {$item.region}`, the list is empty while `region` is empty and holds the rows of the chosen region after it is set, for a `dropdown` and a `checkbox`. Localized `text` is shown in the display locale.
- `setData()` reports a choice hidden by such a condition as `invalidChoiceValue`, as for any hidden choice (decision 24); `validate()` does not reject it.
- A `dropdown` has `searchEnabled` on by default; typing into it (setting `inputStringRendered` on its list model) narrows the choices the condition leaves visible, matching labels in the display locale and not the `default` text.
- Switching the other field clears a selected choice that it hides.

In one run, not kept as a test: one file of 10,000 rows referred to by a `dropdown` and a `checkbox` in one form, filtered by a field with 50 values. The condition left 200 rows, and typing narrowed them correctly. Building the form took about 0.3 s and a change of the filtering field about 0.1 s, in Node.js on an Apple M1 Pro; 1,000 rows took about 0.06 s and 0.02 s.

**Verified in a browser** on 2026-11-22. The form site implements this decision (#42). On the deployed sample form in Chrome, typing narrows the `region` list, and the `zone` list holds only the rows of the chosen region. The page requested nothing besides itself, `form-site.css`, and `form-site.js`.

The sample input was then changed and a site generated from it locally, not kept as a test: `regions` with 50 rows, and `zones` with 1,000, 10,000, or 50,000 rows spread evenly over them (20, 200, or 1,000 rows per region). The site was served from the same machine and opened in Chrome 157 on an Apple M1 Pro, in the Japanese display locale. Typing into the `zone` list narrowed the chosen region's rows correctly at every size:

| `zones` rows | Form page (raw / gzip) | Form shown (first contentful paint) | Open `region` | Type into `region` | Choose `region` (filters `zone`) | Open `zone` | Type into `zone` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1,000 | 0.10 MB / 12 KB | 0.12 s | 0.02 s | 0.04 s | 0.09 s | 0.04 s | 0.09 s |
| 10,000 | 0.96 MB / 90 KB | 0.25 s | 0.09 s | 0.08 s | 0.12 s | 0.05 s | 0.10 s |
| 50,000 | 4.9 MB / 0.43 MB | 0.62 s | 0.10 s | 0.07 s | 0.23 s | 0.11 s | 0.20 s |

Interaction times are the longest Event Timing duration of each step, which the browser rounds to 8 ms. "Form shown" excludes network time, since the server is local and `form-site.js` (3.2 MB) was cached. Up to 10,000 rows, every step stays near 0.1 s. At 50,000 rows, choosing a region and typing into the list take about 0.2 s, and the page is about 5 MB before compression.

**Unverified:** load time over a real network for pages this large; slower devices (browsers other than Chrome are out of scope, decision 42); whether GitHub Pages compresses the page; whether a GitHub issue form accepts a `dropdown` with that many options for the issue template output.

**Revisit if** a form needs a choice that belongs to several values of another field (an attribute holding a list), reference data has to be filtered by something other than another field's value, or a form site page with a form's reference data becomes too slow to load.

## 27. On completion, the form site evaluates rules on the normalized text values

Agreed by the maintainer on 2026-11-22.

On completion, before the validation that gates completion (decision 21), the form site replaces the value of each `text` and `comment` field with its normalized value (SPEC 6.3: CR LF and CR to LF, white space at either end removed), then validates and writes the body. While the requester edits a field, rules are evaluated on the value as typed. The body writer decides which fields are included fields on the normalized values too.

**Why.**

- *The form site and the issue check then see the same values.* The body carries normalized values, and the issue check evaluates those (form-definition.md, `validators`). Evaluated on the value as typed, a form could be completed and create an issue that fails the check, which SPEC 6.4 rules out ("An issue created through the form site already satisfies the form's rules"): a `regex` or `expression` validator that holds only with white space at either end or with CR, or a visibility condition that compares text, such as `{project} = 'web'` with `web ` typed, which hides a field in the form site that the issue check then finds included and empty. Occurrences: not measured; the sample form cannot produce the case, because its `regex` validators reject white space at either end.
- *On completion, not on every change.* Text values change while typing (decision 21), so normalizing on every change would remove a space as soon as it is typed at the end of a value, and the requester could not type one between words.
- *One normalization.* The form site and the body module use the same normalization function, so the value the form site validates is the value written.
- *Cost.* White space at either end disappears from the requester's value on completion, which SPEC 6.3 already does to the body. A validator that depended on it reports its error on the completion attempt rather than while typing; form-definition.md's advice that a validator SHOULD NOT depend on it stays.
- *Considered.*
  - Leaving the value as typed and relying on that advice: no change to the form site, but the gap above stays.
  - Validating a normalized copy without changing the requester's values: the form would show errors for values the requester does not see, and the visibility the requester sees would still follow the value as typed.

**Exception.** A custom check is given the normalized values while the requester types too, not the values as typed; the `regex` and `expression` validators keep the behavior above. Agreed by the maintainer on 2026-11-22 with decision 30, which gives the reasons.

**Changed on 2026-12-23** (decision 68): the form site also normalizes the values when the requester leaves a field.

**Revisit if** a form needs white space at either end of a value, or SPEC 6.3 stops normalizing text values.

## 28. The issue check is one command with a JSON result, distinct exit statuses, and lint-clean definitions

Agreed by the maintainer on 2026-11-22.

The issue check is a prebuilt script (decision 14), `check-issue.js`, built like the site generator and the linter. It takes the definitions directory and an issue body, or, with `--draft <form-id>`, field values. It prints one JSON object on standard output and a summary on standard error, and exits 0 for a pass, 1 for a fail, 2 when it could not run, and 3 for an unidentified form. It refuses to check against definitions that the linter reports an error for. [issue-check.md](issue-check.md) states the command and the output.

**Why.**

- *The result is read by automation.* Issue consumers and agents read it (SPEC 6.4, 7.5); the issue check workflow uses the exit status. JSON on standard output is the one stream a program parses; the summary goes to standard error so that a log shows it without breaking the JSON. No other format for programs was added: no program needs one (not measured). The Markdown job summary of decision 34 is for a person reading a workflow run.
- *Four exit statuses.* SPEC 6.4 requires an unidentified form to be distinct and never a pass; "could not run" is distinct too, so that automation can tell a broken setup from a broken issue. 2 is the linter's status for "could not run", so both commands mean the same by it. Only 0 is a pass, so automation that checks only for success never takes another result for a pass.
- *Lint-clean definitions only.* A definition with a lint error can use a feature outside the supported subset, and the evaluation can then pass a value that the form site would reject, or throw. The site generator already refuses such definitions, so a form that can be deployed can be checked. *Considered:* checking every definition that loads, which gives a result for forms whose definitions are broken, but a result the form site may disagree with.
- *Any error is "could not run".* The body is untrusted input (SPEC 8), and an error raised anywhere must not end as a pass; the command catches every error and reports it with exit status 2.
- *Identification by the data block only.* SPEC 6.3 associates an issue with its form by the data block's `form` member, and forbids labels. A body without a data block carries no form ID that SPEC defines (SPEC section 12), so it is unidentified, and its sections are not read; checking them is added when that question is answered, as no caller needs it before then (not measured). *Considered:* an option naming the form for such a body, for the same reason not added. *Since answered:* decision 33 defines the form ID section, and decision 37 states how the issue check reads such a body; a body without a data block and without that section is still unidentified.
- *A malformed data block is a fail, not an unidentified form.* Its form ID is not read (SPEC 6.3 parses nothing more of a malformed block), but the body is one written for a form and broken, which is what a fail reports. Either result is not a pass.
- *Draft mode evaluates the values as given, after normalizing text.* An agent preparing an issue learns about every value the form would not take, including one for a field that is not included, which the writer would silently leave out. Text is normalized first because the form site normalizes it on completion (decision 27). A pass is then the check of the written body, so it is the result the created issue gets.
- *A text value in a data block that is not normalized is a violation, `not-normalized`; the other rules are evaluated on its normalized value.* The writer writes only normalized values (SPEC 6.3), so such a value comes from editing the body. The human-readable part is written from the normalized value, and validators are evaluated on it (form-definition.md); a consumer that reads the data block would read the value as given, which the rules did not see, so the body does not pass. *Considered:* normalizing silently, which passes a value a consumer reads differently.

**Revisit if** a reader needs another output format, SPEC section 12 settles how an issue without a data block carries its form ID, or a writer needs to write text values that are not normalized.

## 29. The site generator receives the repository; the form opens the new-issue page in a new tab

Agreed by the maintainer on 2026-11-22.

The site generator takes the repository whose new-issue page the forms open, as `<owner>/<name>`, as its last argument (the third when it writes the site, the second in the local preview of decision 11), and checks its shape: an owner of letters, digits, and hyphens that does not start with a hyphen, a name of letters, digits, `.`, `_`, and `-` that is not `.` or `..`. The deploy workflow passes the repository it runs in (`github.repository`). Without the argument, the generator reads the `origin` remote of the git repository that holds the input directory, if it is a github.com URL. Definitions do not contain the repository. Every form page carries it, and the form site opens `https://github.com/<owner>/<name>/issues/new`.

On completion the form site opens that page in a new tab and shows, where the form was, a link to the same URL and, when the body goes through the clipboard (decision 22), the body with a copy control. When even the URL with the title only would be longer than 8,191 bytes, the form site opens the new-issue URL with no query parameter and shows the title with a copy control as well. Input with a lone UTF-16 surrogate, which a URL cannot carry, is reported to the requester as a character to remove; the form is not completed. The texts it shows are its own, in English and Japanese; another display locale falls back by base language, then to English.

**Why.**

- *The repository as an argument.* A renamed, forked, or transferred repository keeps working without editing a definition, and a stale value cannot send issues to another repository. The shape check keeps anything that could change the URL's path or add a query parameter (SPEC 8) out of the URL; it is not GitHub's complete naming rule.
- *A new tab.* When the body goes through the clipboard, the body and its copy control must stay visible while the requester pastes, so the form site page cannot be replaced. The fitting case behaves the same, so the requester sees one behavior. The link covers a browser that blocks the new tab.
- *Own texts in two locales.* The form library's texts cover its own interface only. The form site's texts are few; a form whose display locale has none of them still shows them, in English.
- *A write failure is shown, not hidden.* `writeIssue` throws only for a definition it cannot use or a value of the wrong kind, and the form produces neither for a definition that lints clean. The form site then does not complete the form, shows that the issue could not be written with the error message, and logs the error, so that the fault is reported rather than turned into a broken issue.

**Unverified:** GitHub Enterprise Server; the form site opens github.com only.

**Revisit if** a repository needs its forms to open another repository's new-issue page, or a browser blocks the new tab in a way the link does not cover.

## 30. A custom check is an ECMAScript module applied to a field as a `check` validator

Agreed by the maintainer on 2026-11-22.

A custom check is a file `rich-issue-forms/checks/<check-name>.mjs`, next to `forms/` and `data/` in the definitions directory of decision 31: an ECMAScript module with no import, whose default export is a synchronous function that receives the field's value and the values of the fields the validator lists, normalized as the data block holds them, and returns `true` or `false`. A form definition applies it to a field with a validator `{type: check, check: <name>, fields: [...], text: ...}`, which the vendored files register with the form library as a validator class, so it runs wherever and whenever the field's other validators run. A failure is the rule `check`, with the check name, and its message is the validator's `text`. The site generator publishes each check a form uses, unchanged, under `_assets/checks/`; the form site imports it before building the form, and the issue check imports the same file from the working tree, refusing any import from it, so that an `import` declaration fails the load. A check that throws or returns anything else blocks completion in the form site and makes the issue check's result `could-not-run`. The format is in [custom-checks.md](custom-checks.md).

**Why.**

- *One file, run unchanged in both places, with nothing to build.* An ECMAScript module is the one form of code that a browser loads with `import()` and Node.js loads with `import()`, with no build step, no package, and no wrapper; decision 14 rules out installing or building anything in the adopting repository. The site generator only copies the file, so the bytes the requester's browser runs are the bytes the issue check runs.
- *`.mjs`, published as `.js`.* Node.js reads a `.mjs` file as a module whatever the nearest `package.json` declares; a `.js` file with `export` fails under `"type": "commonjs"` and loads with a warning under a `package.json` without `type`. The site generator publishes it with `.js` because decision 14 verified that GitHub Pages serves the runtime `.js` as a module script; how it serves `.mjs` has not been checked.
- *No import.* The site generator copies one file per check, so a relative import has nothing to load in the form site, and an import of a package or a built-in module loads in Node.js but not in a browser. An import of a URL is worse: a browser loads it from the network at input time, a request of the kind that SPEC 6.2 rules out for reference data, while Node.js refuses it. Refusing, in Node.js, every import from a check makes every `import` declaration fail the load, so it is caught before a deploy, since the site generator lints first. It does not catch an `import()` whose failure the module handles, at the top level or in the function; that is a request like `fetch`, which nothing prevents either (see *Determinism is not enforced*).
- *A validator, not a separate list of checks.* The form library runs a field's validators on value change, not on a hidden or read-only field, and not after `isRequired` fails, and shows the message on the field; the form site makes it validate every page on completion (decision 21), after normalizing the text values (decision 27). A `check` validator inherits all of it, and the issue check's existing evaluation reports it like a `regex` or `expression` validator. Registering a validator class through the library's own registry is the same kind of addition as decision 20's two survey properties; the rest of the definition keeps the library's format (decision 1).
- *`fields` declares what the check reads.* The library re-runs an `expression` validator when a field it refers to changes, and shows a new error only on a field that has a value (observed in the prototype). It cannot see what a function reads, so without `fields` a check's error stays after the other field changes: in the prototype, an error for `10.20.0.0/24` with the stage `production` stayed after the stage was switched to `staging`. With `fields`, the form site re-runs the check as the library does for an expression, the linter checks the names, and `values` holds only the fields the definition names; the function can still read the page in the form site.
- *Normalized values, `null` for an empty or not included field: an exception to decision 27 for custom checks only.* Decision 27 evaluates rules on the value as typed while the requester edits, and normalizes only on completion; it considered and did not choose validating a normalized copy, because the form would show errors for values the requester does not see and the visibility the requester sees would still follow the value as typed. For a custom check this decision takes that alternative, and `regex` and `expression` validators keep decision 27's behavior. The values are those of the data block (SPEC 6.3), so a check's result depends only on what the issue carries, and it is the same while the requester types, on completion, and in the issue check. Decision 27's objections weigh less here: a check changes no visibility, and the only values it sees differently from the requester differ by line breaks and white space at either end, which the body drops anyway. The cost is that a `regex` validator and a `check` validator on the same field can disagree while typing about a value with white space at either end; on completion they agree. A hidden field's value is still held by the library until completion, so passing it would let a check pass in the form site on a value that the body does not carry.
- *A boolean, and the message in the definition.* The definition already holds every text in every locale (localizable strings), and the issue check reports identifiers, not messages. A check that returned messages would put translations in code, and the issue check would have to decide which message is the rule.
- *Faults are not a pass and not a violation.* A check that throws or returns something else has a defect; SPEC 6.4 rules out a pass, and reporting a violation would blame the input. In the issue check it is `could-not-run`, as any error is (decision 28). In the form site the field shows the form site's own message and completion is blocked, because the issue would otherwise be created and then not checkable. A form whose checks cannot be loaded is not shown at all, so a requester never completes a form with a rule missing.
- *What is not bounded.* A check that never returns stops the page and the issue check. Running checks in a Web Worker and a worker thread with a time limit would bound both, but the library's validators are synchronous, so checks would have to become asynchronous validators, and the two places would bound time differently. Occurrences of a check that did not return: not measured; none exists.
- *Determinism is not enforced.* Isolating checks from the clock, randomness, and the network would need a separate realm in the browser (an iframe or a worker) and in Node.js (`vm`), each with its own way of exposing values; and the issue check would still run repository code. The format states the rule, and refusing `import` declarations is the part that loading can enforce.

**Alternatives weighed.**

- *The form library's custom functions* (`FunctionFactory.Instance.register`), called from an `expression` validator. Library-native, and expressions would stay the one rule language. But a function is usable in every expression: `visibleIf`, `enableIf`, `choicesVisibleIf`, `defaultValueExpression`, so repository code would decide visibility and computed values, which the body writer and the issue check would then have to reproduce; a failure would be reported as `expression`, not as which check; the linter would have to find function names in expressions; and decision 24 excludes functions other than `iif` because no SPEC item needs one and those that read the current date would give the issue check a different result. A function would also still need a file loaded in both places, which is this decision's file.
- *A declarative extension*: new validator types or operators in the vendored files for each kind of rule (CIDR, dates, checksums). No repository code runs, and the linter can check every use. But each new kind of rule needs a release of this project, and SPEC section 4 defines a custom check as the place for rules the expression language cannot express, which a fixed set of additions does not cover. Occurrences of a rule that needed a custom check: not measured; no form other than the sample exists.
- *WebAssembly.* Runs in both places with the same semantics and no access to the page unless granted. But a module is compiled from source, so the repository needs a compiler and a build step (decision 14), or commits a binary that a reviewer cannot read; values have to cross into linear memory, and the form library's validators would still need a JavaScript wrapper.
- *A separate rules language* (CEL, JSONLogic, or Rego, which decision 12 already left out): one interpreter bundled into both places, deterministic by construction. But it adds a second rule language next to the library's expressions for form authors and the skill to learn, its interpreter to both bundles, and it is still bounded by what that language can express.
- *TypeScript checks.* Node.js 26 can strip types, a browser cannot, so the form site would need a build step.
- *A classic script that registers the check on a global* (`globalThis.…`). Loads with `<script src>` in a browser, but Node.js would need `vm` to run it, so the two places would run it differently.
- *The check's source inlined into each form page by the site generator.* Saves a request, but the page would need the source escaped inside a `<script>` element, and errors would point at the page instead of the file.
- *All included values instead of `fields`.* Simpler to write, but the form site cannot know when to re-run the check, and the linter cannot check what it reads.

**Verified** on 2026-11-22 with a prototype on the branch `prototype/43-custom-checks` (not merged): the check of the example in custom-checks.md, in the sample form, with the format implemented in the site generator, the form site runtime, the issue check, and the linter.

- *Form site.* The page built by the site generator, served by a static HTTP server under `/some/base-path/` and at the root, in Chromium 156: the runtime imported `_assets/checks/network-range.js` by `import()` of the URL in the page data resolved against `document.baseURI`, at both base paths. The published file was byte-identical to `checks/network-range.mjs`. The Japanese `text` was shown for a failing value. Switching the stage re-ran the check (with the `fields` re-run of the prototype). Completion was blocked while the check failed, and the form moved to the field's page; with `  10.20.0.0/22  ` typed, it completed and the body carried `10.20.0.0/22`. A check that threw, or returned a string, showed the form site's message on the field and logged the error. A missing file, a syntax error, an error thrown at the top level, and an import of the package name `lodash` made `import()` reject, and the form was not shown. An import of an `https:` URL loaded from the network, and the form was shown.
- *Issue check.* `check-issue.js` built as a single bundle by Vite, on Node.js 25.8.1 and 26.13.1, imported `checks/network-range.mjs` by its file URL. A resolve hook registered with `module.registerHooks` refused an `import` declaration of a relative path, of `node:fs`, and of an `https:` URL, each as `could-not-run`. It also refused an `import()` called in the function and one at the top level whose rejection the module handles, but neither made loading fail: both checks loaded. An unhandled rejection from an `import()` in the function printed `pass` and then ended the process with exit status 1, which custom-checks.md requires the issue check to prevent. A throw, a returned string, `undefined`, and a module without a default export were `could-not-run`.
- *Same result.* Nine sets of values (stage and network range, including a range with white space at either end and an empty one) gave the same `check` result in the page and in `check-issue.js --draft` on both Node.js versions. The body the page wrote on completion passed `check-issue.js`; the same body with the range changed to `/24` in both parts failed with `check` on `networkRange`.
- *Node.js module type.* A file with `export` loaded by `import()` from another directory: `.mjs` loaded under no `package.json`, a `package.json` without `type`, `"type": "commonjs"`, and `"type": "module"`; `.js` failed under `"type": "commonjs"` (`Unexpected token 'export'`) and loaded with a `MODULE_TYPELESS_PACKAGE_JSON` warning under a `package.json` without `type`.
- *The library's re-run.* With the form site's settings, setting the stage from `staging` to `production` gave `instances` = `1` an `expression` error and setting it back removed it, while an empty `instances` that the requester had not touched got no error.

**Readings of the format agreed with the implementation** by the maintainer on 2026-11-22 (issue #60), now stated in custom-checks.md, lint-rules.md, fixture-tests.md, and issue-check.md: a case file expects a `check` violation with a `check` member; a check's `console` output goes to standard error in the issue check; an error left behind that no check file can be named for is a load failure reported at the `checks` directory; a top-level `await` that never settles is a load failure; only regular files of the `checks` directory are read; a `checkbox` value is given as the field's declared choices, in choice-list order; a check also re-runs when a field it names becomes included or not included. With them, the sample form gained the required field `networkRange` with the check, and a check that ends the process with `process.exit` is handled as below.

- *`process.exit` from a check.* The issue check, the linter, and the site generator handle the process's `exit` event: ended before their result, they end with a status that is not a success (`could-not-run` and 2, 2, and 1), whatever status the check passed. `process.reallyExit` and signals skip that event, so the issue check workflow also refuses exit status 0 or 3 unless the last line of standard output is the matching result. Repository code can still forge a result line or replace `process.stdout.write`; an issue author cannot. Considered: running each check in a child process or worker thread, which would bound it but makes checks asynchronous (see *What is not bounded*).

**Verified** on 2026-11-22 with the implementation (issue #60), the vendored files built from it, and the sample form's check `network-range`:

- *Form site, local build.* The site generated into `/some/base-path/` and served by a static HTTP server, in the Chromium 156 of the Claude desktop app's browser pane: the page data listed the check, the runtime imported `_assets/checks/network-range.js` from the sub-path, and the published file was byte-identical to `rich-issue-forms/checks/network-range.mjs`. With `10.20.0.0/24` typed into the field, switching the stage to `production` showed the validator's `text` and switching back removed it. `  10.20.0.0/22  ` typed with the stage `production` showed no error while typing, the form completed, and the body carried `10.20.0.0/22`. A published check that threw, or returned a string, showed the form site's own message on the field in Japanese, completion was blocked, and the fault was logged. A syntax error, an import of a missing relative module, and a default export that is not a function each showed the load failure message with the error instead of the form.
- *Same result.* Ten sets of stage and network range, including the table of custom-checks.md, `010.0.0.0/16`, `10.0.0.0/15`, and a value with white space at either end, gave the same result in the page and in `check-issue.js --draft` on Node.js 26.13.1. The body the page wrote passed `check-issue.js`; the same body with `/24` in both parts failed with `{"type":"violation","field":"networkRange","rule":"check","check":"network-range"}`.
- *Node.js 26.13.1.* The committed linter, issue check, and site generator, run as processes by `src/custom-check-process.test.ts`: an `import` declaration of a relative path, `node:fs`, a package, an `https:` URL, and a `data:` URL, and an awaited top-level `import()`, were refused by the resolve hook and reported as `check-load-failure`; a handled top-level `import()` loaded. A rejection left unhandled by top-level code, a timer that throws later, a rejection with a non-error value, and a top-level `await` that never settles were each reported in the check's file, and the linter ended with exit status 1, not a crash. In the issue check, an `import()` left unhandled in the function and a timer that throws after the function returned each made the result `could-not-run` with exit status 2, printed once; the prototype printed `pass` and ended with exit status 1. A check's `console.log` went to standard error. Node.js names a module by its real path, so the hook compares the importing module's URL with the real path of each check file (on macOS, `/var` is a symbolic link to `/private/var`).
- *The order of a `checkbox` array* given to a check is the choice-list order, each choice once, without elements that are not choices (`src/custom-check.test.ts`).

- *Deployed, in a test repository.* The vendored files of this change and the sample definitions, pushed to a private test repository owned by a personal account and deployed by the vendored deploy workflow: in Chrome 157, the form page under the repository's sub-path imported `_assets/checks/network-range.js` (HTTP 200) and showed the form.

- *This repository's deployed site.* After pull request #69 was merged, the deploy run on the merge commit `602117a` published the form site. In Chrome 157, https://aoshimash.github.io/rich-issue-forms/forms/new-environment/ imported `_assets/checks/network-range.js` from the repository's sub-path. The ten sets of stage and network range of the local check gave the same result in the page as `check-issue.js --draft` built from that commit gave on Node.js 26.13.1: four passed and six failed the check, the failures each `{"type":"violation","field":"networkRange","rule":"check","check":"network-range"}`. Switching the stage from `production` to `staging` removed the error on `10.20.0.0/24` and switching back showed it again. With `10.20.0.0/24` and the stage `production`, completion was blocked; with `  10.20.0.0/22  `, the form completed. The body it wrote was byte-identical to the one the local build wrote and passed `check-issue.js`, and the same body with `/24` in both parts failed with the `check` violation. The new-issue page was not opened: `window.open` was replaced to capture its URL.

Safari and Firefox are not checked (decision 42).

**Revisit if** a form needs a rule that depends on reference data inside a check, a check has to run asynchronously, or a check that did not return is observed.

## 31. Layout of a repository, and how the vendored files are packaged and released

**Changed** by [decision 63](#63-the-folders-of-the-site-definition-are-the-menu): `site/` replaces `site.yaml` and `forms/`.

**Changed** by [decision 51](#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files): a repository has the workflows and its definitions, and no `.github/rich-issue-forms/` or version record. The layout of the definitions, the build, and the release stand; the version record lists the prebuilt files only.

Agreed by the maintainer on 2026-11-22.

### Layout of a repository

```
.github/
  workflows/
    rich-issue-forms-deploy.yml        vendored
    rich-issue-forms-issue-check.yml   vendored, only if the maintainer chooses it
  rich-issue-forms/                    vendored, replaced as a whole on update
    version.json                       the version record
    generate-site.js
    lint-definitions.js
    check-issue.js
    shared.js                          the code the three scripts share
    form-site/
      form-site.js
      form-site.css
rich-issue-forms/                      the repository's own; update never writes here
  site.yaml                            the site definition
  forms/<form-id>.yaml                 form definitions
  data/<name>.yaml                     reference data (decision 26)
  checks/<check-name>.mjs              custom checks (decision 30)
  ...                                  fixture test cases (issue #46), in their own subdirectory
```

Every path is fixed. Neither directory, nor any workflow file name, is a setting.

**Why.**

- *Two disjoint directories.* SPEC 6.6 requires update to replace the vendored files without modifying the site definition, form definitions, custom checks, or reference data. With the vendored files in a directory of their own, update replaces that directory and the vendored workflow files, and writes nothing under the definitions directory, whatever a later version adds to either. Custom checks and fixture test cases are the repository's own files too (issues #43 and #46), so whatever form those decisions give them, they go under the definitions directory; their subdirectory names are theirs to decide.
- *The definitions directory at the root, named `rich-issue-forms/`.* Form authors edit it by hand (SPEC 6.2), so it is where they look first. The name says what it belongs to and is unlikely to collide with a directory a repository already has, as `forms/` or `data/` would. It holds exactly what the site generator, the linter, and the issue check already read from their definitions argument (`site.yaml`, `forms/`, `data/`).
- *The vendored scripts under `.github/rich-issue-forms/`.* They are run only by the workflows, by the skill, and during authoring through the skill, not edited, so they sit next to the workflows rather than next to the definitions. The directory keeps the layout of the build output (`form-site/` next to `generate-site.js`), because the site generator finds the runtime relative to itself.
- *One file for the code the scripts share.* Agreed by the maintainer on 2026-12-22. The site generator, the linter, and the issue check all contain the linter and `survey-core`. With a copy in each, 99% of each script was the same code. The scripts keep their names and command lines, and nothing runs `shared.js` directly. Cost: a script no longer runs when it is copied out of the directory alone. Setup and update copy every file that the version record lists, and the skill's `status` command reports a missing one. Its name has no content hash, so that a new release changes the file and does not add and remove one. The size of another bundle, which decisions 11, 32, 35, and 38 give as a reason for a mode of an existing script over a new script, no longer counts; their other reasons still do. *Considered:* a second shared file with only the dependencies, which saves nothing more and adds a file.
- *Workflow files directly in `.github/workflows/`, prefixed `rich-issue-forms-`.* GitHub reads workflows only from that directory: "You must store workflow files in the `.github/workflows` directory of your repository." (GitHub Docs, "Workflow syntax for GitHub Actions", read 2026-11-22). The documentation says nothing about subdirectories; a workflow in `.github/workflows/sub/` was not registered and did not run on a push (**Verified** on 2026-11-22 in a private test repository: the workflow list held only the workflow at the top level). The directory is shared with the repository's own workflows, so the prefix keeps the names from colliding and shows which files are vendored.
- *Fixed paths, not settings.* `on.push.paths` takes glob patterns, and the documentation shows no expression or variable in it (GitHub Docs, "Workflow syntax for GitHub Actions", read 2026-11-22), so a definitions path that varied per repository could not be named in the deploy workflow's trigger; the workflow would have to run on every push. A fixed path also leaves the skill nothing to ask and nothing to record. Repositories that need the definitions elsewhere: not measured; no repository other than this one uses the project.

**Considered and left out.**

- One directory with a vendored subdirectory (`rich-issue-forms/vendor/`): everything in one place, but update writes inside the directory form authors edit, and replacing "the directory" by mistake would delete the definitions.
- A hidden top-level directory (`.rich-issue-forms/`) for the vendored files: equally disjoint, but a second hidden directory at the root where `.github/` already holds repository automation.
- A configurable definitions path, as a repository variable: costs the path filter of the deploy trigger, as above.

### What marks a file as vendored, and the version record

A file is vendored if and only if the version record lists it. The version record is `.github/rich-issue-forms/version.json`, a JSON object with two members: `version`, the release it came from (below), and `files`, an object from each vendored file's path relative to the repository root to the SHA-256 of its content in lowercase hexadecimal. It lists the files installed in that repository and not itself. Each vendored workflow also starts with a comment saying that it is vendored, must not be edited, and where the version is recorded.

**Why.**

- *A list, not only a directory.* The workflows cannot live in the vendored directory, and the issue check workflow is installed only if the maintainer chooses it (SPEC 6.6). The list says which files update replaces, which file a later release no longer ships and update removes, and whether the issue check workflow is installed.
- *Hashes.* AGENTS.md requires the vendored files to be copied unchanged. With the hash of each copied file, the skill and a reviewer can tell an edited vendored file from an unchanged one before update replaces it. Vendored files edited in a repository: not measured. The record is written by the skill at setup and update, not maintained by hand, so it adds no recurring cost.
- *JSON.* The record is written and read by programs; nothing in it needs a comment.
- *A comment in each workflow.* A workflow is the vendored file most likely to be opened and edited by someone who has not seen the record.

**Considered and left out.** A version string alone (a `VERSION` file): it cannot say which workflows are installed. A comment header in every vendored file as the only mark: it needs no record, but the scripts would have to be read to find their version, and an edited file would not be detectable.

### Differences between repositories without editing a vendored file

| Difference | How it is expressed |
| --- | --- |
| Default branch | The deploy workflow runs on a push to any branch that changes `rich-issue-forms/**` or the workflow itself, and on `workflow_dispatch`; its jobs run only if `github.ref_name` equals `github.event.repository.default_branch` |
| Definitions path | None: the path is fixed (above) |
| Whether the issue check workflow is installed | Whether its file exists, as recorded in the version record |
| The repository the forms open | `github.repository`, passed to the site generator (decision 29) |
| Base path of the Pages site | None: every reference is relative (decision 19) |

**Why.** A trigger's `branches` filter takes glob patterns only (GitHub Docs, "Workflow syntax for GitHub Actions", read 2026-11-22), so a literal branch name would be right for some repositories and wrong for others, and the skill would have to edit the file. The documentation does not name `repository.default_branch` in the `push` or `workflow_dispatch` payload; it says only that payloads contain the `repository` object. **Verified** on 2026-11-22 in a private test repository whose default branch is `main`, with a workflow triggered by `push` without a branch filter and by `workflow_dispatch`: `github.event.repository.default_branch` was `main` for a push to `main`, a push to another branch, and a manual run on each; a job with the condition above ran for both events on `main` and was skipped for both on the other branch. Cost: a push to another branch that changes the definitions starts a run whose jobs are skipped.

**Considered and left out.** The skill writing the branch name into the workflow at setup: the workflow would then differ per repository, which AGENTS.md rules out. Relying on the `github-pages` environment's protection rules alone: GitHub recommends a rule "so that only the default branch can deploy" but the default rules are not documented ("Configuring a publishing source for your GitHub Pages site", read 2026-11-22), and a rejected deployment would fail the run instead of skipping it.

### How this project produces the prebuilt files, and where the skill takes them from

- This repository is laid out as a repository above. `npm run build` writes the prebuilt files into `.github/rich-issue-forms/`, and they are committed. The CI job builds them on every pull request and fails if the result differs from the committed files. This repository's deploy workflow is the vendored deploy workflow itself, so it runs here exactly as it runs in any repository, building nothing.
- The skill is the directory `skills/rich-issue-forms/` in this repository, in the Agent Skills format: a `SKILL.md` and supporting files. Its `assets/` holds the files of the latest release: the vendored files and the release's version record listing every one of them. They change only in a release. Its `references/` holds the format references of the same release (decision 39).
- A release is a pull request that sets the version, rebuilds, and copies the vendored files and version record into the skill's `assets/`. CI fails a pull request that changes the skill's `assets/` unless they are identical to the vendored files committed in the same commit, and likewise for `references/` and the format references (decision 39). The merge commit is tagged `v<version>`, and a GitHub Release is published from the tag (decision 44).
- Until the first release, `package.json` had the version `0.1.0-dev`, the version record carried it, and the skill directory did not exist: an empty `assets/` cannot be committed. The first release, `0.1.0`, created it with the instructions and script for setup and update (decision 36).

**Measured** on 2026-11-22 with a build of commit `14bd3c2`:

| File | Bytes | gzip -9 |
| --- | --- | --- |
| `generate-site.js` | 3,331,005 | 679,956 |
| `lint-definitions.js` | 3,325,331 | 677,999 |
| `check-issue.js` | 3,353,590 | 685,314 |
| `form-site/form-site.js` | 3,194,400 | 693,987 |
| `form-site/form-site.css` | 571,016 | 55,406 |
| Total | 13,775,342 | 2,792,662 |

- *Size in git history.* The five files committed to an empty repository packed to 1.39 MiB after `git gc --aggressive`. Committing the build of commit `079885e` on top of them, 21 source files and about 2,000 changed lines earlier, left the pack at 1.39 MiB (1,425 KiB before, 1,426 KiB after): the bundles are not minified, so a change in the source is a small change in the bundle and git stores it as a delta. A release adds no blobs for the bundles, because the files copied into `assets/` are identical to the committed vendored files.
- *Reproducibility.* Two builds of the same commit on macOS with Node.js 25.8.1 were byte-identical, and identical to the build of the same source made by this repository's deploy workflow on GitHub Actions (`ubuntu-latest`, Node.js 26), downloaded from run 44989508907 (commit `63664eb`, whose source differs from `14bd3c2` only in `docs/`). The CI comparison therefore has no false difference from the build machine.

**Measured** on 2026-12-22, with the shared code in one file and `form-site/` unchanged:

| File | Bytes | gzip -9 |
| --- | --- | --- |
| `generate-site.js` | 18,090 | 5,927 |
| `lint-definitions.js` | 1,047 | 564 |
| `check-issue.js` | 41,258 | 10,967 |
| `shared.js` | 3,415,761 | 700,937 |
| Total with `form-site/` | 7,266,959 | 1,474,998 |

The build of the same source with a script each was 14,058,555 bytes in total. The files are smaller in the working tree, not in git history: each set, committed to an empty repository, packed to 1.4 MiB, since git already stored the three scripts as deltas of one another.

**Why.**

- *Committed build output in the skill directory.* An agent that has installed the skill has the files to copy, with nothing to download, build, or install at setup, which is what decision 14 asks of a repository after setup and what keeps setup working in an agent that may not download or run arbitrary code. The Agent Skills specification allows any files in a skill directory and names `assets/` for static resources ("templates, resources", agentskills.io/specification, read 2026-11-22). Claude Code copies an installed plugin into its cache and does not copy files outside the plugin directory ("Plugin loading reference", Claude Code docs, read 2026-11-22), so the files have to be inside the skill directory.
- *The skill directory changes only in a release.* An agent product that installs a skill from a repository takes the directory as it is on the branch it reads; in Claude Code, a relative-path plugin source resolves inside the marketplace's own files, and a marketplace added from a repository is read at a ref that "Defaults to the repository's default branch" ("Marketplace reference", Claude Code docs, read 2026-11-22). Whoever installs from the default branch therefore gets a release, not work in progress.
- *This repository commits its own vendored copy.* Its deploy workflow is then the vendored file, not a variant of it, so every deploy here checks the workflow in a repository that builds nothing (the unverified item of decision 14), and the release copies files that this repository already deploys. Cost: a contributor who changes the source runs the build and commits its output, and the CI job adds one comparison step. Who needs it: the maintainer, so that a release ships what was deployed and tested. Occurrences of a vendored workflow failing in a repository that builds nothing: not measured; no such repository exists yet.
- *Two comparisons, both in the existing CI job.* One ties the committed vendored files to the source; the other ties a release's `assets/` to those files. Releases whose files differ from their source: not measured; there has been no release.
- *Identified by a SemVer version and a `v<version>` tag.* The version is the one string that the version record, the tag, and the skill's `assets/` share; a repository's record shows which tag its files came from. A version number rather than a commit hash lets a maintainer tell an update from a downgrade.
- *Skill format and location.* `skills/rich-issue-forms/` satisfies the specification's naming rule ("Must match the parent directory name"; 1 to 64 lowercase letters, digits, and single hyphens). The specification does not say where a skill is installed; its integration guide names `.agents/skills/` as "a widely-adopted convention for cross-client skill sharing" (agentskills.io/integrate-skills, read 2026-11-22), and Claude Code reads `~/.claude/skills/<name>/` and `.claude/skills/<name>/`, or a plugin's `skills/<name>/` ("Skills", Claude Code docs, read 2026-11-22). Any of these takes the skill directory unchanged, so the directory is the unit every product installs; product-specific packaging, such as a Claude Code marketplace file that lists it, only points at it (decision 11).

**Considered and left out.**

- A release asset downloaded by the skill at setup: no build output in git, but setup needs the network and a download from a URL, the installed skill is incomplete by itself, and the skill must check the archive against a hash it carries.
- A package on a registry (npm), fetched at setup: needs a registry account and publishing credentials, and setup depends on the registry and runs a package manager.
- The skill building the files from source at setup: needs this project's development dependencies in the repository's environment, and two setups could produce different files.
- Git LFS for the bundles: Claude Code does not download LFS content when it installs from a repository; "LFS-tracked files arrive as pointer files" ("Host and maintain a marketplace", Claude Code docs, read 2026-11-22).
- The build output only in the skill's `assets/`, with this repository's deploy workflow building from source as it does now: no second committed copy, but this repository's deploy workflow stays a variant of the vendored one, and the vendored workflow would run unchanged only in other repositories.
- Committing the build output to the skill's `assets/` on every pull request: one copy, but whoever installs from the default branch gets unreleased files.

**Changed** on 2026-12-23: the prebuilt files include `form-site/licenses.txt`, and the site generator copies it into every form site. It has the license texts of this project, of the packages bundled in the prebuilt files, and of what those packages include themselves (Preact in `survey-js-ui`; Signature Pad and tslib in `survey-core`, as their source maps list). It is written by hand in `public/`, because a license report of the build cannot find them: the SurveyJS packages have no license file, and `survey-js-ui` includes Preact without its notice (npm packages 3.2.7, read 2026-12-23). A test names each dependency's version in it, so that an upgrade fails until somebody has looked at the licenses again. The skill directory has a copy of `LICENSE`, since it is installed alone.

**Verified** on 2026-11-22 with Claude Code: the skill directory copied unchanged into a repository's `.claude/skills/rich-issue-forms/` was loaded and used for setup and update, and the files it placed from `assets/` had the SHA-256 that the release records (decision 36).

**Verified in the v1 acceptance** on 2026-11-23 ([acceptance/v1.md](acceptance/v1.md#73-set-up)): Claude Code loads the skill copied unchanged into its personal skills directory `~/.claude/skills/`, and setup and update run from there.

**Unverified:** installing the skill with any second agent product, or as a Claude Code plugin; whether every installer copies the skill's files unchanged (Claude Code's documentation does not say how it treats dotfiles; the skill's `assets/` therefore holds the files under names without a leading dot, and the skill places them). The deploy workflow in a repository that holds only the vendored files and definitions is verified in decision 14.

**Revisit if** a repository needs its definitions at another path, an agent product cannot install a skill directory of this size, the build stops being reproducible across machines, or the committed bundles grow the repository much faster than measured above.

## 32. Fixture tests are case files run by the issue check's `--cases` mode, compared as exact sets

Agreed by the maintainer on 2026-11-22.

A repository keeps sample inputs for a form as YAML case files: each case has a name, field values in the shape of draft mode's input, and `expect`, which is `pass` or the violations by field and rule. `check-issue --cases <definitions-dir> <cases-path>` runs every case through draft mode and reports each case whose result differs, with the case name, the expected result, and the actual result; it exits 0 when every case is as expected, 1 for a difference or an invalid case file, and 2 when it could not run. Expected violations are an exact set, in any order. A case does not state the issue title or body. [fixture-tests.md](fixture-tests.md) defines the case file format; [issue-check.md](issue-check.md#fixture-test-mode) the mode and its output.

**Why.**

- *A mode of the issue check, not a separate script.* The fixture tests must be the issue check's own evaluation (SPEC 6.6, "given sample inputs, the rules produce the expected results"), and the draft path is already in `check-issue.js`. A separate script would bundle the same code, `survey-core` included, as another prebuilt file of about 3.4 MB to ship and update (decision 14), for a run that needs nothing else. One script also means one lint step and one definitions loader, so the cases and the issue check cannot refuse different definitions. *Considered:* a separate `test-cases.js`, which keeps `check-issue`'s argument list shorter but doubles the bundle; and a test file for the project's own test runner, which an adopting repository does not have (it has no package manifest, decision 14).
- *Three exit statuses, matching the issue check's meanings.* 0 is the only pass, 2 is "could not run" as for the linter and the issue check, so automation reads the statuses of every vendored command the same way. An invalid case file is a 1, not a 2: the definitions and the other cases were checked, and the problem is in one file the author can fix, as a difference is. `unidentified-form` (3) does not occur: a case file names its form, and an unknown one is an error in that file.
- *Exact sets, not subsets.* The point of a case is to notice when a rule change alters what the form accepts or rejects. With a subset, a change that adds a violation to a failing case goes unnoticed. The issue check reports each field and rule at most once and the identifiers do not change meaning (issue-check-rules.md), so an exact set is stable. The cost is that a case lists every violation an input gives, including pairs the form library produces together (`required` with `hidden-choice` on a required field), which the sample's cases show. Order is not compared, because it follows the definition's field order, which a form author may rearrange without changing any rule.
- *No title or body in a case.* SPEC 6.6 asks that the rules produce the expected results; the title and body are written by the vendored writer, which this project's own tests and fixtures cover, and the parity test (SPEC 6.6 (c)) compares bodies. No form author has asked to pin a title (not measured). A member can be added later without changing the meaning of existing case files.
- *YAML files, given by path.* Form authors already edit definitions in YAML (decision 2), and comments explain what a case is for. A repository keeps them in `cases/` in its definitions directory, next to `forms/` and `data/`, where update never writes (decision 31); the name says what the files are, and this repository keeps the sample's cases in `rich-issue-forms/cases/`. The runner still takes a file or a directory rather than reading `cases/` itself, so that a repository can run one file while editing it.
- *Invalid case files are findings.* A typo in a case file must not stop the other cases or crash the run, and must not pass: each problem is reported with its path in the file, and the other cases still run. A case naming a field the form does not declare can never be produced, so it is reported rather than left to fail forever.
- *Values passed as written.* An unquoted `3` in YAML is a number, which draft mode reports as `value-type` for a `text` field; converting it would hide the same mistake in a draft an agent prepares. fixture-tests.md tells authors to quote values.

**Revisit if** a form author needs to pin the title or body.

## 33. A body without a data block names its form in a `Form ID` section from a one-option `dropdown`

Agreed by the maintainer on 2026-11-22.

The emitted issue form ends with a single-selection `dropdown` labeled `Form ID`, whose only option is the form ID and whose `default` is `0`. The created issue then ends with the section `### Form ID` and the form ID, and a reader takes the form ID of a body without a data block from that section (SPEC 6.3, 6.4, 6.5). `Form ID` is a reserved label. The form site never writes the section.

**Why.**

- *A `dropdown` with one option and a default.* An issue form has no hidden or read-only element and its `markdown` is not submitted (SPEC 10), so the form ID has to be the value of an element. This is the one value that the requester cannot change in the form: the menu lists only that option, and clicking it keeps it selected (**Verified** on 2026-11-22, form ID capture in `fixtures/github-issue-forms/`). The form author does nothing, because the emitter adds it. Cost to the requester: one extra section in the form and the issue. A requester can still delete it by editing the body after creation, and the issue is then unidentified, as every such body was before.
- *Last, with a fixed English heading.* Last, so that the sections of the fields are read as before and the form ID section is found from the end of the body. Fixed, like the summary `Form data` of the data block (decision 23), so that a reader finds it without knowing the form's default locale.
- *Read only in a body without a data block.* The data block stays the one association for bodies the form site writes. A form ID section there is text the writer does not write, so it is a disagreement.
- *The same forgeability as the data block.* Anyone can write either, and a pass concerns the input, not the author (SPEC 8).
- *The parity test covers the fields' sections only.* The form ID section exists only in the emitted path; writing it from the form site too would add length to every prefilled URL (SPEC 10) for an optional path that is off by default (decision 10).
- *The reason `no-data-block` is kept* for a body with neither a data block nor a form ID section, so the issue check's output format does not change (decision 28).

*Considered:*

- *A `checkboxes` option labeled with the form ID.* Also written without requester action, checked or not. Rejected: it shows as an unchecked box in the form and a task-list item in the issue, which asks to be clicked and reads as a question.
- *A prefix in the top-level `title`.* The requester can delete or overwrite it, and the issue check's input would have to become the title and the body.
- *Matching the sequence of section headings against every form definition.* Nothing extra for the requester. Rejected: two forms with the same labels in the same order cannot be told apart, and changing a label makes older issues unidentified.
- *Keeping every body without a data block unidentified.* Issue template output (SPEC 6.5) would then be of no use to the issue check.
- *Labels, `projects`, `type`, `assignees`, the template name.* Labels are excluded by decision 6 and `projects` needs write permission (SPEC 8). `type` is one of the issue types of the repository's owner and `assignees` names people, so neither is a per-form value. GitHub stores the template's name nowhere an API returns (**Verified**, form ID capture).

This answers the trigger of decision 28 (how an issue without a data block carries its form ID). The issue template output and the linter's rule for the reserved label implement it (decision 35), and the issue check reads the form ID section (decision 37).

**Revisit if** GitHub adds a hidden or read-only element to issue forms, lets the requester clear a `dropdown` with a default, or records the template an issue was created from.

## 34. The issue check workflow runs on opened and edited issues, reads the body from the event payload, and fails only for `fail` and `could-not-run`

**Changed** by [decision 51](#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files): the steps after the checkout are the action `check-issue`. What the workflow does, its permissions, and its triggers stand.

Agreed by the maintainer on 2026-11-22.

The vendored workflow `.github/workflows/rich-issue-forms-issue-check.yml` (decision 31) runs on the `issues` event's `opened` and `edited` activity types. It checks out the default branch, sets up Node.js 26, writes the issue body from the event payload file to a file, and runs `check-issue.js --job-summary "$GITHUB_STEP_SUMMARY" rich-issue-forms <file>` with workflow commands stopped. The run fails for `fail` (1) and `could-not-run` (2), and succeeds for `pass` (0) and `unidentified-form` (3). Its one job has `contents: read` and no other permission. [issue-check.md](issue-check.md#the-issue-check-workflow) states the behavior.

**Why.**

- *`opened` and `edited` only.* SPEC 6.4 names "when an issue is opened or edited"; those are the two activity types that give the issue a body it has not been checked with. *Considered:* `reopened`, which would re-check an issue against definitions that may have changed while it was closed; no maintainer has asked for it (not measured), and the same staleness applies to every open issue whenever a definition changes, which no trigger covers. A title-only edit also starts a run; it is not filtered out, because that would need a condition on `github.event.changes`, and the run costs a few seconds.
- *The default branch.* For the `issues` event, `GITHUB_SHA` is the "Last commit on default branch" and `GITHUB_REF` the "Default branch", and the event "will only trigger a workflow run if the workflow file exists on the default branch" (GitHub Docs, "Events that trigger workflows", read 2026-11-22). `actions/checkout` checks out "the reference or SHA for that event" by default (its `action.yml`, read 2026-11-22). So the run checks against the definitions and vendored files that the form site was deployed from, and nothing in the issue selects another commit.
- *`contents: read` only.* `actions/checkout` recommends `contents: read` (its README, read 2026-11-22); "If you specify the access for any of these permissions, all of those that are not specified are set to `none`" (GitHub Docs, "Workflow syntax for GitHub Actions", read 2026-11-22). The body comes from the payload file, so `issues: read` is not needed, and without `issues: write` the run cannot comment on, label, or close the issue even if a later change tried to (SPEC 6.4). No secret is used.
- *The body from the payload file, not an expression.* GitHub calls context values that end in `body` or `title` untrusted, and an expression inside `run:` is substituted into the script before the shell runs it (GitHub Docs, "Script injections", read 2026-11-22). Its recommended alternative, an intermediate environment variable, keeps the body out of the script but puts it in the step's environment; reading `$GITHUB_EVENT_PATH` ("The path to the file on the runner that contains the full event webhook payload", GitHub Docs, "Variables reference", read 2026-11-22) with a fixed script keeps it out of both. The command reads the body from a file, so it never appears on a command line either. The run's name uses only the issue number.
- *Workflow commands stopped while the command prints.* The runner parses standard error as well as standard output for workflow commands, matches `::` after leading white space, and matches the legacy `##[command]` form anywhere in a line; `set-output` is still processed (actions/runner source: `ScriptHandler.cs`, `OutputManager.cs`, `ActionCommand.cs`, `ActionCommandManager.cs`, read 2026-11-22). JSON strings keep a name on one line but do not escape `##[`, so the workflow wraps the command in `::stop-commands::` with a token from `crypto.randomBytes`, as GitHub requires ("Make sure the token you're using is randomly generated and unique for each run", GitHub Docs, "Workflow commands for GitHub Actions", read 2026-11-22), and merges standard error into standard output so that both are read in order after the stop command.
- *A Markdown summary written by the command.* The result must be visible in the run without opening the log (issue #48), and job summaries "support GitHub flavored Markdown" with "a maximum size of 1MiB" per step (GitHub Docs, "Workflow commands for GitHub Actions", read 2026-11-22). Writing it in the vendored command keeps the escaping in tested code rather than in a script in the workflow, and the JSON object on standard output is unchanged. Decision 28 left out a second format for programs; this one is for a person reading the run. Escaping as numeric character references relies on CommonMark: "Entity and character references cannot stand in place of special characters that define structural elements in CommonMark" (CommonMark Spec 0.31.2, "Entity and numeric character references", read 2026-11-22); GitHub's sanitizing of HTML in a job summary is not documented and is not relied on.
- *`unidentified-form` does not fail the run.* Every issue without a data block is an unidentified form: every issue not created through the form site, and, until the form ID section is read (decision 33), every issue created from an emitted issue form. *Since answered:* the issue check reads the form ID section (decision 37); an issue without a data block and without that section is still unidentified, so the reason stands. So in a repository that also accepts ordinary issues, failing the run would mark every such issue's run as failed in the Actions list, and a failed run would no longer single out the issues that broke a form's rules or a broken setup. The job summary still says that the issue was not checked and is not a pass, so SPEC 6.4's "MUST NOT report a pass" holds for the result the workflow reports; the run's conclusion is not a result. Cost: a body whose data block was removed gives a successful run. *Considered:* failing for every status but 0, which matches decision 28's "only 0 is a pass" for the run's conclusion too, at the cost above. Repositories that accept ordinary issues alongside forms: not measured.
- *A 10-minute time limit.* The default is 360 minutes; a check takes seconds, and custom checks (decision 30) can loop forever.

**Verified** on 2026-11-22 in a private test repository owned by a personal account, holding the vendored files of this change (`0.1.0-dev`) and the sample definitions, with the workflow installed:

- An issue created by completing the form on the deployed form site (with values for the `development` stage) and submitting the prefilled new-issue page started a run that succeeded, with "Pass" and the form in the job summary. Its log shows the JSON result between `::stop-commands::***` and `::***::`: the runner masks the token.
- Editing the data block's `project` to `Web` started a run that failed, with the disagreement `parts-differ` and the violation `regex` on `project` in the job summary. Editing only the human-readable part (the region's label) failed with `parts-differ`.
- A plain issue succeeded with "Unidentified form (`no-data-block`)" in the job summary.
- An issue whose title and body held `$(touch PWNED)`, backticks, `::set-output`, `::warning::`, `##[warning]`, `${{ github.token }}`, `<script>`, `<img onerror>`, `|`, and Markdown, in the prose and as field names in the data block, failed with each name listed as `unknown-field`; the job had no annotation but the one for the exit status, and every step ran as written. The rendered job summary had one table with one row per finding, no `img`, `script`, or link element, and showed each name as written. The same strings as a form ID gave a successful run with the form ID shown as text.
- With only `contents: read`, the body was read from the payload.
- Creating an issue through the REST API with a body of 65,537 characters was refused with HTTP 422, "body is too long (maximum is 65536 characters)"; the summary's bound on its size rests on that limit. After each run, the issue's title, body, state, labels, assignees, comment count, and timeline were the same as before it.

**Unverified:** who receives the notification of a failed run started by an `issues` event when the issue author is not a collaborator (in a private repository only collaborators can open issues, and every test repository is private; left untested in the v1 acceptance by the maintainer's choice); a repository whose default branch is not `main`.

**Verified with custom checks** (decision 30) on 2026-11-22 in the same test repository, with the vendored files of issue #60 and a check that writes its `value` and `values` with `console.log` and `console.error`: an issue whose network range was `::error title=injected::from the issue ##[warning]legacy` started a run whose log shows those lines, each starting with `::error`, between `::stop-commands::***` and `::***::`. The run's only annotation was "Process completed with exit code 1."; the job summary showed "Fail" with the one `check` finding. An issue with a valid network range passed. The job kept `contents: read`, no secrets, and its 10-minute limit.

Since custom checks can end the command early, the workflow also counts exit status 0 or 3 only when the last line of the command's standard output is the matching result (`pass`, `unidentified-form`); otherwise the run fails with exit status 2 and the job summary says it could not run (issue #60, agreed by the maintainer on 2026-11-22). The command's standard output goes to a file, which the workflow prints inside the stop-commands region after the summary. Verified on 2026-11-22 in the same test repository: with a check that prints `{"result":"fail"}` and calls `process.reallyExit(0)` for one value, the run for an issue with that value failed with exit status 2 and the message above, after `::***::`; an issue with a valid value passed, its JSON object the last line before `::***::`.

**Revisit if** the permissions, secrets, or time limit of the job change (the run executes custom checks, repository code from the default branch), maintainers ask for runs on `reopened`, or a repository needs failed runs for unidentified forms.

## 35. An emitted issue form is a committed file, written by a command and checked by the linter

**Changed** by [decision 52](#52-a-form-sets-labels-assignees-and-a-type-through-a-markdown-issue-template-that-the-new-issue-url-names): a form can also emit a metadata template, written and checked in the same way, and its issue form sets the same labels, assignees, and type.

**Changed** by [decision 51](#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files): the emitted file and the linter name the command without its directory.

Agreed by the maintainer on 2026-11-22.

A form opts in with `emitIssueForm: true`, a fifth survey property registered like those of decisions 20 and 25; absent is `false`. `generate-site.js --issue-forms rich-issue-forms` writes `.github/ISSUE_TEMPLATE/rich-issue-forms-<form-id>.yml` for each form that opts in and removes the ones it wrote for forms that no longer do; the form author commits the result. A file is the emitter's only if its name has that prefix and its first line is a fixed marker comment. The linter's command reports a missing, outdated, or orphaned emitted file and a file in the way; the site generator does not. [issue-template-output.md](issue-template-output.md) states the format and lists everything the emitted issue form drops.

**Why.**

- *A file the author commits, written by a command (option a).* GitHub reads an issue form only as a file in `.github/ISSUE_TEMPLATE/` of the repository ("You can create custom issue forms by adding a YAML form definition file to the /.github/ISSUE_TEMPLATE folder in your repository", GitHub Docs, "Syntax for issue forms", read 2026-11-22), so unlike the form site it cannot be produced at deploy time. Written by a command and committed by the author, it needs no permission beyond what the author already has, no workflow change, and nothing at deploy time, and update still writes nothing the repository owns (SPEC 6.6). The skill runs the command during authoring (SPEC 6.6, Authoring), so for an author working through the skill the cost is one more file in the commit. An author editing a definition by hand (SPEC 6.2) has to run it, and the linter says so, with the command in the message.
- *The command is a mode of the site generator.* The generator already derives every output of the form definitions; a separate script would bundle `survey-core` again, another prebuilt file of about 3.4 MB (decision 32 made the same choice for fixture tests).
- *Checked by the linter, not by the deploy.* The linter's command is what the skill's verification runs, and in this repository CI runs it (`npm run lint-sample`), so an outdated file fails a pull request here. The site generator, which the deploy job runs, does not compare the files: failing the deploy would hold back the form site while the issue check workflow, which reads the definitions on the default branch (decision 34), already checks against the new ones; the form site and the issue check would disagree for every requester of the primary path because of a secondary one. Occurrences of an outdated emitted file: not measured; none exists yet.
- *The marker and the prefix.* The prefix keeps the names apart from the repository's own templates, as the workflow prefix does (decision 31). The marker is what makes a file the emitter's: a repository may already have a file named with the prefix, and the emitter must never overwrite or remove a file the repository wrote (issue #61). A file at an emitted file's path without the marker stops the command and is reported.
- *Derived, neither vendored nor the repository's own.* Decision 31 makes a file vendored if and only if the version record lists it, and vendored files are the same in every repository; an emitted file differs per repository, so it is not listed and update does not replace it from the skill's `assets/`. It is not one of the files SPEC 6.6 forbids update to modify (site definition, form definitions, custom checks, reference data): it is output of the vendored command over those files. A new version of the command can change it, so the skill's update runs the command again and the result is part of the update's commit (for issue #62). This repository's layout gains `.github/ISSUE_TEMPLATE/rich-issue-forms-<form-id>.yml`; decision 31's table is not changed.
- *Each field's `name` as its element's `id`.* Without an `id`, GitHub derives one from the label with Rails' `parameterize`, and two distinct labels can collide ("Labels are too similar", GitHub Docs, "Common validation errors when creating issue forms", read 2026-11-22); an issue form with such an error is not offered at all. Field names are unique within a form, so ids from names never collide, and a refused name is reported by the linter (`issue-form-field-id`) instead of a template GitHub silently drops. The id does not appear in the body ("id attributes are not visible in the issue body", same page). Cost: a form that opts in cannot use other characters in field names; forms that needed them: not measured.
- *Required only when nothing can hide the field.* The issue form shows every field. Requiring a field that the form can hide would, in a public repository, make the requester enter a value for it, and the issue check rejects a value for a field that is hidden under the given values (SPEC 6.4). This deviates from form-definition.md's earlier line "`isRequired: true` becomes `validations: required: true`", which is updated. *Considered:* emitting `required` as written, which keeps the mapping one-to-one but makes the emitted path produce failing issues for every form with a conditional required field, the sample included.
- *Strings double-quoted by the YAML library.* Labels and choices come from form authors. GitHub reads YAML 1.1, where `Yes` and `on` are booleans, and refuses an option that is a boolean ("options must not include booleans", same page); a double-quoted scalar is a string in every YAML version, and the library escapes what needs escaping, so no value can add a key or an element. A test parses hostile values back as YAML 1.1 and 1.2.
- *`none` is reserved in any letter case.* GitHub documents "None" as reserved; in a test repository it also refused `none` in lowercase, with and without `default` (**Verified** on 2026-11-22, SPEC 13). The form ID is the only option of the `Form ID` element, so a form ID `none` is refused too. The linter reports both (`issue-form-reserved-option`).
- *No `markdown` element pointing to the form site.* It would be useful, but GitHub does not submit it (SPEC 10) and nothing requires it; not added (requests: not measured).

*Considered:*

- *A workflow that commits the emitted file (option b).* No step for the author, but the job needs `contents: write`, commits to the default branch as a bot (which branch protection commonly refuses), and changes the repository's files from automation; the deploy job today needs only `pages: write` and `id-token: write` (decision 14).
- *Writing the files from the local preview.* The author would never forget, but a preview that writes into `.github/` on every keystroke is surprising, and an author who edits without the preview is not covered.
- *A check job in the vendored deploy workflow* that fails the run, after the site is published, when an emitted file is outdated. It would catch hand edits in repositories without CI of their own, at the cost of a job on every push to the definitions. Left out until an outdated emitted file is found in a repository (not measured).
- *A pre-commit hook.* Needs tooling installed in each clone; the project installs nothing in a repository (decision 14).

**Verified** on 2026-11-22 in a private test repository owned by a personal account: the sample's emitted issue form was offered in the template chooser as "Request a new environment" and submitted through the web UI in Chrome; the body read back ends with the form ID section `### Form ID` / `new-environment` and has no data block (`fixtures/github-issue-forms/issue-template-output/`). Required single-selection `dropdown` elements were shown with their first option selected.

**Verified in the v1 acceptance** on 2026-11-23 ([acceptance/v1.md](acceptance/v1.md#71-create-an-issue)): in this repository (private), an issue created from the emitted issue form through the web UI in Chrome ends with the form ID section and passes the issue check workflow (#80).

**Unverified:** that `required` and the rest of the issue form behave the same in a public repository (GitHub applies `required` only there; every repository used is private, and the v1 acceptance left it untested by the maintainer's choice); GitHub's behavior when an emitted issue form has the same `name` as a template the repository wrote itself; the words GitHub forbids in labels, which it does not list.

**Revisit if** GitHub can offer an issue form from somewhere other than a file in the repository, an outdated emitted file is found in a repository, or GitHub changes its validation of issue forms.

## 36. The skill's setup and update are one bundled Node.js script; setup writes starting definitions with an example form

**Changed** by [decision 51](#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files): the script is `scripts/installation.mjs`; setup writes workflows, and update changes the version they name or replaces copied files. That a script does the mechanical part, the starting definitions, and the questions stand.

Agreed by the maintainer on 2026-11-22.

The skill (`skills/rich-issue-forms/`, decision 31) has a `SKILL.md` with the instructions for setup and update, and one script, `scripts/vendored-files.mjs`, run as `node <skill-directory>/scripts/vendored-files.mjs status | setup --issue-check-workflow yes|no | update [--overwrite-modified] [<repository>]`. The script does everything mechanical: it checks every asset against the release's version record, copies the vendored files, writes the repository's version record, compares the installed files with it, and replaces and removes vendored files on update. The instructions do what needs a conversation: the warnings of SPEC 6.6, the question about the issue check workflow, the confirmation before a locally modified vendored file is overwritten, and the steps the maintainer takes in the repository's settings.

- **Setup** refuses if the version record exists (the repository is installed; use update) or if any vendored path exists without one, and writes nothing in either case. It requires an explicit answer about the issue check workflow. If `rich-issue-forms/` does not exist, it copies the skill's `templates/rich-issue-forms/`: a site definition whose top page has one choice, and an example form definition, `forms/example.yaml`, that the choice leads to.
- **Update** refuses a repository without a version record and a downgrade (SemVer precedence). It lists every vendored file whose content differs from the record or that is missing, and every file in `.github/rich-issue-forms/` that the record does not list, and writes nothing unless it is given `--overwrite-modified`. It then removes the vendored files the release no longer ships and the unlisted files, copies the release file by file, keeps the issue check workflow installed exactly if the old record lists it, writes the new record last, and prints the version change and the replaced, added, removed, and unchanged files. It never opens a path under `rich-issue-forms/`.
- Every path in the repository's version record must be a file under `.github/rich-issue-forms/` or one of the two vendored workflows, with no `.` or `..` segment, and none of `.github/`, `.github/workflows/`, and `.github/rich-issue-forms/` may be a symbolic link; otherwise the script stops before writing anything. A symbolic link at a vendored file's path is replaced, not written through.
- Exit statuses: 0 done or nothing to do, 1 refused with nothing written, 2 usage error, a repository directory that is not the root of a git working tree, or a damaged skill.

**Why.**

- *A script, not prose.* Hashing, comparing against the record, and copying a dozen files are what an agent re-derives differently each time, and a slip leaves a repository whose files differ from the release, which decision 5 exists to prevent. A script makes the result the same whichever agent runs it. Running a command is a capability every coding agent has (decision 11).
- *Node.js, not a POSIX shell.* Node.js is already required: the vendored scripts run with it in the deploy workflow and locally for lint and the preview. A POSIX shell has no standard SHA-256 command (`sha256sum` on Linux, `shasum -a 256` on macOS) and no JSON parser, so the record would be read and written with text tools. The script imports only Node.js built-in modules and is plain JavaScript (`.mjs`), so it runs without the type stripping of decision 15 and installs nothing.
- *Refusing instead of asking inside the script.* The script never prompts; it exits with status 1 and a list, and the agent asks the maintainer in the conversation. An interactive prompt would need a terminal that not every agent gives a command.
- *The record is written last, and nothing is deleted as a whole directory.* If an update stops part way (a file that cannot be written), the old record still describes the installation, `status` lists what differs from it, and update with `--overwrite-modified` completes it. Deleting the directory first would delete the record too and leave files that neither setup nor update accepts.
- *An unlisted file in the vendored directory counts as a local change.* Decision 31 replaces the directory as a whole; deleting a file the maintainer put there without saying so would lose it.
- *An example form at setup.* The site definition requires a non-empty `choices` on the top page, and every choice leads to a form or a navigation page that itself has choices, so a site definition alone fails lint and the deploy. An example form lets the first push deploy a working site with no change to the format or the vendored files. Agreed by the maintainer on 2026-11-22 (issue #62).
- *Emitted issue forms are written again after the vendored files.* Decision 35 makes them output of the vendored command over the form definitions, neither vendored nor the repository's own, and leaves it to update to run the command again. The instructions run it after the script, because it reads the definitions, which the script never opens, and its result belongs in the update's commit.
- *The issue check workflow stays as chosen.* Decision 31 makes the record say whether it is installed; update reads that rather than asking again.
- *Pages settings are the maintainer's.* The skill tells the maintainer to set the Pages source to GitHub Actions and never changes it, so setup needs no token with administration permission, and a repository's settings change only by its maintainer's hand.

**Considered and left out.**

- Writing the starting site definition from instructions, with the format read from `docs/site-definition.md`: the docs are not in the installed skill, and a fixed template lints the same way every time.
- A Claude Code marketplace file (`.claude-plugin/marketplace.json`) so that the skill installs with `/plugin install`: one more maintained file for one product; maintainers asking for it: not measured. The skill directory copied as it is works in every product that reads skill directories (decision 31).
- Detecting an existing Pages site in the script from local files: a site published from a branch leaves no file to find. The instructions use the REST API through the GitHub CLI when it is available, and otherwise ask the maintainer.

**Verified** on 2026-11-22 with Claude Code 2.1.327 (`claude -p` with `--resume`, model Opus) on macOS with Node.js 25.8.1, in a new private repository owned by a personal account (`aoshimash/rich-issue-forms-skill-test`). The skill directory of the release commit (with custom checks and issue template output) was copied unchanged into the repository's `.claude/skills/rich-issue-forms/`, excluded from git. Before setup, every file of the repository had been removed in a commit; Pages had been enabled through the REST API with GitHub Actions as the source (standing in for the maintainer) during an earlier run of the same check.

- *Setup.* Asked to set up rich-issue-forms, Claude Code loaded the skill, ran `status`, found the existing Pages site through `GET /repos/{owner}/{repo}/pages`, gave both warnings, and asked whether to continue and whether to install the issue check workflow, before writing anything. After the answer it ran `setup --issue-check-workflow yes` and the linter, and listed the settings step, the push, and what to do if the deploy job failed. Every vendored file had the SHA-256 that the release records. In the earlier run, in the same repository while it was empty and before Pages was enabled, the API answered HTTP 404 and only the public-exposure warning was given.
- *Deploy.* Committing and pushing the files to `main` started "Deploy form site", which succeeded; its steps were checkout, `setup-node`, the committed site generator, the Pages artifact upload, and the deployment, with no package installed. Unauthenticated requests returned HTTP 200 for the top page, the example form, and `_assets/form-site.js`, which was byte-identical to the release. Replacing the starting definitions with this repository's sample (a custom check in `checks/`, reference data, cases, and a form that emits an issue form), writing its emitted issue form, and pushing deployed again.
- *Update.* Newer releases were simulated by building the release commit with the version `0.1.1` (a changed comment in the deploy workflow) and then `0.1.2` (a changed line in every emitted issue form), each followed by `copy-release`, and replacing the installed skill directory. With one line appended to the installed `generate-site.js`, Claude Code, asked to update, reported the modified file and asked before overwriting, with nothing written; after the answer it ran `update --overwrite-modified` and reported "from 0.1.0 to 0.1.1". For `0.1.2` it reported "from 0.1.1 to 0.1.2", wrote the emitted issue form again with the changed line, ran the linter and the 16 cases, and confirmed that only `.github/` changed. The SHA-256 of every file under `rich-issue-forms/`, the custom check included, was the same before and after both updates, and each push of an update redeployed the site.
- The script's behavior, including the refusals and the record path check, is covered by `src/skill-script.test.ts`, which runs it against the skill's own assets.

**Unverified:** setup and update from an agent product other than Claude Code (SPEC 12); Claude Code loading the skill from a plugin (the personal directory `~/.claude/skills/` was verified in the v1 acceptance, [acceptance/v1.md](acceptance/v1.md#73-set-up)); Windows and Linux as the maintainer's machine; Node.js versions other than 25.8.1 (local) and 26 (the tests in CI) for the script.

**Revisit if** a second agent product cannot run a Node.js script from a skill, maintainers need to add or remove the issue check workflow after setup, or vendored files edited in repositories turn out to be common.

## 37. The issue check reads a body without a data block with the readings of SPEC 6.3 and rejects what they leave open

Agreed by the maintainer on 2026-11-22.

For a body without a data block, the issue check takes the form ID from the form ID section, reads the fields' sections with the same reader the body module already has, leaves out empty sections, and evaluates the values with the same evaluation as a data block's values. [issue-check.md](issue-check.md) states the results and [issue-check-rules.md](issue-check-rules.md) the two rules added. The choices below are the ones SPEC 6.3 and 6.4 do not dictate.

**Why.**

- *One reader and one evaluation.* The sections are read by the function the body module tests against GitHub's captured output, and evaluated by the function a data block's values go through, so a value gets the same violations whichever part it came from. The composition is the one pull request #38 wrote and removed as unreachable.
- *Empty sections are left out before the rules are evaluated.* Whether a field is included depends on all values, so an empty section of a hidden field cannot be told apart before the evaluation; leaving every empty section out reads it as absent (SPEC 6.3), and for an included field an absent value and an empty one are evaluated alike. A non-empty section of a hidden field reaches the evaluation and is `not-included`, as SPEC 6.3 requires.
- *A field without a section has an empty value.* SPEC 6.3 finds sections by searching and does not say what a missing one is. Read as empty, a missing required field is `required`, and an issue created from an older emitted issue form, without a field added since, is reported for what it lacks. *Considered:* a separate finding for a missing section; it would duplicate `required` for required fields and fail optional ones that the form would accept empty.
- *`unknown-label` and `repeated-label` are rules of the field.* SPEC 6.3 calls such a rendered value a violation, and a violation names a field and a rule (SPEC 6.4). The field is then evaluated as empty, so a required field also gets `required`; the form library does the same for a data-block value that is not a choice it offers (issue-check-rules.md, `required`).
- *Text before the first section is a finding, `unread-text`.* SPEC 6.3 does not say what text before the first section is. Ignoring it would let a body carry text that a reader sees and the issue check does not, which is why text after a data block is a disagreement (decision 23). An emitted issue form writes nothing there: GitHub does not submit a `markdown` element (SPEC 10). White space alone is not reported. *Considered:* ignoring it, which passes the body with text the check never read.
- *A form ID section whose value is not a form ID has its own reason, `invalid-form-id-section`.* SPEC 6.4 requires such a body to be an unidentified form; the reason tells the form author that the section was found but misplaced or edited, rather than missing (`no-data-block`) or naming a form that does not exist (`unknown-form`). `form` is `null`, because the value is not a form ID and can be any text. The value is matched against the form ID pattern of SPEC section 4 before it is looked up.
- *The last `### Form ID` line is the section, even when an earlier one exists.* This is SPEC 6.3's wording. An earlier line is text of the section before it and is checked as such; treating a repeated section as unidentified instead would let any requester skip the check by typing `### Form ID` into a field, because an unidentified form does not fail the workflow (decision 34).
- *Custom checks receive the values read from the sections.* They go through the same evaluation as a data block's values, so a check gets the same input, and gives the same result, whichever part of the body the values came from (decision 30). No separate path for checks was added.
- *Fixed values are not checked.* Such a body cannot carry them (SPEC 6.3: they appear only in the data block), and every issue created from the sample's emitted issue form would otherwise fail. A consumer takes them from the form definition.
- *No result says that the form definition changed.* Nothing in the body records the version of the form definition it was created from, so a renamed label shows as the violations it causes; decision 23 accepts that renaming a label makes older issues unreadable.

**Verified** on 2026-11-22 in a private test repository owned by a personal account, with the vendored files of the pull request for issue #63 and the sample form: an issue created in Chrome through the web UI from the sample's emitted issue form (stage Development, services Cache, the approval page's sections left `_No response_`) passed the issue check workflow; edited through the REST API to make the number of instances `11`, it failed, and the job summary listed `instances` and `regex`. After main with custom checks was brought in, the same issue, edited to add a `### Network range` section, passed with `10.20.0.0/24` and failed with `8.8.8.0/24` (`networkRange`, `check`, `network-range`). The issue's labels, comments, state, and body were unchanged by every run.

**Revisit if** GitHub writes text before the first section of an issue created from an issue form, an issue consumer needs to tell a missing section from an empty one, or GitHub records which template an issue was created from.

## 38. The parity test compares the form site's writer with a model of GitHub's output tied to the captures, on the fixture-test cases, as a mode of the issue check

Agreed by the maintainer on 2026-11-22.

`check-issue --parity <definitions-dir> <cases-path>` runs the parity test of SPEC 6.6 (c). For each form that emits an issue form and for the values of each of its fixture-test cases, it writes the form site's sections with the body writer, computes the sections GitHub writes for the same values through the committed emitted issue form with a model of GitHub's output, and reports each field whose sections differ, each mismatch between the emitted issue form's elements and the fields, and each emitting form without a case. The model reproduces only what the captures in `fixtures/github-issue-forms/` show, and a test compares it with every capture it covers byte for byte. [parity-test.md](parity-test.md) states what is compared and what the test can and cannot show; [issue-check.md](issue-check.md#parity-test-mode) the mode and its output.

**Why.**

- *A model of GitHub's output, tied to the captures.* A repository cannot submit a GitHub issue form from a test: GitHub composes the body in the requester's browser (SPEC 10), and the skill's verification runs without GitHub. So "the sections GitHub writes" is computed, and the only evidence of what GitHub writes is the captures. The model writes nothing the captures do not show, refuses every element they do not cover (`textarea` with `render`, `checkboxes`, `upload`) instead of guessing, and a test of this project fails if it stops reproducing any capture, including the issue created from the emitted sample form, which it reproduces whole. Cost: the test is only as true as the captures, and parity-test.md says so; a change in GitHub's layout is noticed by the issue check on real issues and by a new capture, not by this test. The model is separate code from the body writer by necessity (about 150 lines without comments); the form site's sections come from the writer itself (`writeSections`), so there is one implementation of them.
- *Values from the fixture-test cases.* A form author already writes cases for the fixture tests (decision 32), and the skill writes them; one set of inputs serves both, and a case that exercises a branch of the form's logic also exercises its sections. A form that emits an issue form and has no case, or only cases whose values the form site cannot write, is a finding, not a pass, because nothing about it was compared. Cases whose values the form site cannot write are counted and skipped: no path writes them, so there is nothing to compare.
- *Entering the values so that the intended differences do not occur.* Selection order, untrimmed text, sections of fields that are not included, and the `Form ID` section are differences the format accepts (SPEC 6.3, 6.5, decisions 23 and 33). Choices are selected in the order of the choice list and text is entered as the form site writes it, the inputs for which both paths write the same text; a field that is not included is left empty and not compared; the `form-id` element is skipped. Reporting them would make every run fail and teach authors to ignore the result.
- *Choices are matched by label, elements by id.* The requester picks the option whose label the form site shows. What matters for parity is the bytes of the section, so a reordered option list is not a difference, while a renamed or missing option is. Elements are matched by `id`, which the emitter sets to the field's name (decision 35); an element that is not a field, a missing one, and a different order are reported, because each changes how a reader finds the sections (SPEC 6.3).
- *The committed emitted file, not a fresh emit.* GitHub offers the committed file; comparing what the emitter would write now would miss a hand edit. Whether the committed file is what the emitter writes now is the linter's check (decision 35), so the two checks do not overlap.
- *A mode of the issue check, not a new script.* It needs the body writer, the case file reader, and the definitions loader, all already in `check-issue.js`; a separate script would bundle them and `survey-core` again, another prebuilt file of about 3.4 MB to ship and update (decision 14), as decisions 32 and 35 found. Exit statuses follow the issue check's: 0 pass, 1 a finding, 2 could not run. *Considered:* folding it into `--cases`, so that one command runs both; it would change `--cases`'s output, which automation reads (decision 32), and mix two kinds of result. The skill runs both modes.

*Considered:*

- *Comparing structure only* (the emitted labels, options, and types against the definition, with no model of values). Simpler and independent of the captures, but it checks the emitter against itself: it cannot find a difference in how a value is rendered, which is what SPEC 6.5 requires to be the same.
- *Requiring captured issues per form.* The strongest evidence, but every form author would have to create issues by hand in GitHub's web UI for each change, and the skill cannot do it without a browser signed in to GitHub (SPEC 6.6 forbids requiring product-specific capabilities). Captures stay a project-level activity, done when GitHub's behavior is in question.
- *Generating inputs for every choice of every field.* It would cover choices no case selects, but generated values meet the form's conditional logic: a value can make its own field hidden, so the generator would need to search for values that include each field. Not added; parity-test.md names the gap (occurrences of a choice label that differs only in an unused choice: not measured).

**Verified** on 2026-11-22: the model reproduces every section of `input`, `textarea` without `render`, `dropdown`, and `dropdown` with `multiple` in `bodies/*.md` and `form-id/*.md`, and `form-id/issue-type.md` and `issue-template-output/sample-web-ui.md` whole (`src/github-issue-form.test.ts`). It also reproduces the pre-filled `value`, the `default` of a `dropdown`, and the first option preselected in a required single-selection `dropdown`, as `form-id/*.md` and `sample-web-ui.md` show them. For the sample form, every case gives no difference; a label or an option edited by hand in the emitted file, a multiple choice emitted as a single selection, a `default` or `required` added to an optional `dropdown`, a missing, extra, or reordered element, and a `render` added to an element are each reported with the field (`src/parity.test.ts`). Since decision 55, the model also reproduces every section of a `textarea` with `render` in these captures.

**Revisit if** a capture shows GitHub writing a section the model does not reproduce, the emitter starts writing an element the model refuses, or a form author needs to compare values that no case gives.

## 39. The skill carries a byte-identical copy of the format references, and authoring runs the vendored commands

**Changed** by [decision 51](#51-a-repository-runs-the-actions-of-a-release-instead-of-copied-files): authoring runs the programs in the skill's `assets/`, which were the source of the vendored copy. The references stand.

Agreed by the maintainer on 2026-11-23.

The skill directory has `references/`, a copy of the format references of the release: every Markdown file directly in `docs/` except this file. `npm run copy-release` writes it with the assets, `npm run check-release` reports a copy that differs, is missing, or is not a format reference, and CI runs `check-release` when a pull request changes the skill's assets or references. The authoring instructions in `SKILL.md` point to the references and do not restate them. Every mechanical step of authoring is a command of the vendored files (the linter; the issue check's `--cases`, `--parity`, and `--draft`; the site generator's `--issue-forms` and `--preview`); the bundled script gains no command.

**Why.**

- *An agent in an adopting repository needs the formats, and `docs/` is not there.* Authoring writes form definitions, the site definition, reference data, custom checks, and case files, and their formats are defined only in the format references, which are the source of truth for them (issue #65). The installed skill directory is the unit an agent product installs (decision 31; installing it with a product other than Claude Code is still Unverified there), so the references go in it, for the same reasons as the assets: nothing to download, and the skill complete by itself.
- *The release's references, not the latest.* The copy is made in the release pull request, so the references an agent reads describe the vendored files the same skill installs. A reference changed on `main` after a release reaches adopting repositories with the next release, as the vendored files do.
- *Byte-identical and checked.* A copy that CI compares cannot drift from `docs/` at a release, and needs no step beyond the `copy-release` a release already runs. The cost is in the links: a reference links to `SPEC.md`, `decisions.md`, `src/`, `fixtures/`, and the sample definitions by relative path, and those links do not resolve in an installed skill. `SKILL.md` says that they point into the project's repository and are not needed for authoring.
- *`references/` is the directory the Agent Skills specification names for this.* It "Contains additional documentation that agents can read when needed", and "Agents load these on demand" (agentskills.io/specification, read 2026-11-22). An agent reads only the references a request needs; `SKILL.md` names which one for which file and requires `form-definition.md` in full before a form definition is written, because its "Not supported" table is what keeps the agent from writing features the form library has and the format does not.
- *Commands, not prose.* What lint, the cases, the parity test, the emitter, the preview, and draft mode decide is implemented once in the vendored files (decision 5); an agent that reasoned out a result instead would differ from them. They already exist, so authoring adds no code.
- *Size.* The ten references are 163,669 bytes, against 13,925,452 bytes of assets in this release (measured on 2026-11-22). `form-definition.md` alone is about 37 KB, which an agent reads at the start of each authoring session.

**Considered and left out.**

- *Linking to the references on GitHub at the release tag.* No copy, and the links between references would work. An agent then needs network access and a tool that fetches pages, which not every agent has and SPEC 6.6 does not allow the skill to require; some fetch tools return a model's summary of a page rather than its text, which can change the wording of a rule.
- *Restating the formats in `SKILL.md`.* A second source of truth for every rule, which drifts the first time a reference changes.
- *Installing the references into the adopting repository at setup, as vendored files.* A form author editing by hand would find them next to the definitions, but every repository would commit about 160 KB of documentation and every update would replace it; the references are readable on GitHub for anyone with a browser. Adopters asking for them in their repository: not measured.
- *Rewriting the outward links to the project's repository at the release tag while copying.* The links would work, but the copy would no longer be byte-identical, and `check-release` would have to repeat the rewriting. Readers who need those links from an installed skill: not measured.
- *A `verify` command in the bundled script that runs the linter, the cases, and the parity test.* One command instead of three, but the script would then depend on the vendored files' command lines, and each command's own result is what the agent has to read and act on.

**Verified** on 2026-11-22 with Claude Code 2.1.327 (`claude -p` with `--resume`, model Opus) on macOS with Node.js 25.8.1, in a clone of the private test repository `aoshimash/rich-issue-forms-skill-test`, with the skill directory of this release copied unchanged into `.claude/skills/rich-issue-forms/` and excluded from git. The instructions were corrected during the check, as listed below; the issue template output run was repeated with the corrected instructions. After the check, a review corrected the wording of four statements in `SKILL.md` (where the preview prints its URL, what the linter warns about for an issue title, how to write an empty value in a case, which links leave `references/`); those were not run again. The test repository had the sample form, its reference data, and its custom check, with 0.1.2 installed (decision 36).

- *Update.* Asked to update, the agent updated 0.1.2 to 0.2.0, wrote the emitted issue form again, and ran the linter, the 16 cases, and the parity test.
- *A new form from one paragraph.* Asked for a form to borrow equipment from a device pool (an office, then a pickup point in that office, from data the requester's team maintains; a device kind with a description only for "other"; a permanent or temporary loan, with 1 to 12 weeks for a temporary one and an approving manager above 4 weeks; phones lent only permanently), the agent read `references/form-definition.md` and `references/reference-data.md`, ran the linter and the existing cases, and sent one message with its proposed design, the exposure warning, and four decisions, among them disabling "Temporary" while the device is a phone rather than reporting an error. After the answers, it started the preview in the background before writing, wrote two reference data files with dependent choices (`choicesVisibleIf` over an attribute, the dependent field shown once an office is chosen), the form definition, the choice on the top page, and 22 cases (6 passing, 16 failing), ran the linter, the cases, the parity test, and draft mode, and gave the preview URL, the form's URL, the notice about the real new-issue page, and four scenarios to try. The form linted clean, its cases passed, and the top page and the form showed in the preview in a browser, where choosing an office narrowed the pickup points to that office.
- *A change, in a new session.* Asked to add tablets (lent only permanently, like phones) and to rename "Pickup point" to "Collection point", the agent explained, before writing, that renaming the label makes existing issues fail the issue check with `parts-differ` and that renaming the field's `name` would be worse, proposed keeping the `name`, extended the choice's `enableIf`, added two cases, and verified.
- *Issue template output, in a new session.* Asked to offer the form on the new-issue page, the agent showed every row of "What an emitted issue form drops", marked the rows that apply to the form, and waited for a confirmation. It then set `emitIssueForm: true`, ran the emitter, and the linter, the 37 cases, and the parity test passed.
- *The dependent-field rule, after decision 41 was merged* (on 2026-11-23, with the release rebuilt from that commit and the test repository reset to 0.1.2 and updated). The same one-paragraph request, in a new session: the agent reported the sample form's existing `dependent-field-not-hidden` warning and proposed leaving it out of scope, and designed the new form by the rule without being asked: the pickup point hidden until an office is chosen, and the loan type, whose "Temporary" choice depends on the device, hidden until a device is chosen; the approving manager's condition starts with `{weeks} notempty`. The linter reported no finding in the new form (only the sample's existing warning), its 24 cases and the parity test of the other form passed, and the preview showed only the office and the device before anything was chosen.

What the agent got wrong, and the instruction that was changed for each:

- *The draft body described, not shown.* In the first two runs it summarized the body, or showed it without its blank lines and data block. The step now requires the whole body verbatim. In the last run it showed it verbatim.
- *The parity test skipped when the changed form did not emit.* The repository's other form emits, and the instructions said to run it when "any form" emits; the step now says that it runs whether or not the changed form emits.
- *Cases that the emitted issue form cannot be given.* Following the instruction to write a failing case for each required field, the agent wrote cases leaving required single-choice fields empty; once the form emitted an issue form, the parity test reported them, because GitHub shows such a `dropdown` with its first option selected (parity-test.md). The agent stopped and asked rather than guessing. The case step now says not to write such cases for a form that emits an issue form and to remove them when it starts to; in a new session with that instruction, the agent proposed removing the three cases together with the list of losses, and the parity test passed.
- *The preview stopped by a time limit on background commands* in the first session. The agent noticed and restarted it on a new port; the instructions now say to do so.

**Verified in the v1 acceptance** on 2026-11-23 ([acceptance/v1.md](acceptance/v1.md#72-add-or-change-a-form)): a form authored through the skill's Authoring steps, then changed to emit an issue form, passed LINT, CASES, and PARITY, was pushed, deployed by the vendored deploy workflow, and created an issue that passed the issue check workflow. (The form written in the check above was not pushed.)

**Unverified:** authoring from an agent product other than Claude Code (SPEC 12); an agent product that cannot run a command in the background, for which the instructions give the form author the command to run.

**Revisit if** an agent product does not install a skill's `references/`, an agent needs a target of an outward link to author a form, or adopters ask for the references in their repository.

## 40. One design for every page, with the form library themed through its design tokens

Agreed by the maintainer on 2026-11-23. **Changed** on 2026-12-23 by decision 50: the layout, the sizes, the neutral colors, the fill of the controls, and the look of the buttons. What this entry says about those is the state before that change; the rest holds.

Every page type of the form site has one design: navigation pages, form pages, the completion outcome, the page shown when a custom check cannot be loaded, and the local preview's notice and error page. The direction was agreed by the maintainer on 2026-11-22 (#73): neutral and restrained, system fonts, white and grey surfaces, one accent. On 2026-11-23 the maintainer found the forms too bulky and asked for GitHub's design, with an accent that is not GitHub's so that the form site is not mistaken for a GitHub page.

- **GitHub's density and neutrals, a teal accent.** Text is 14px on a 20px line; controls and buttons are 32px tall; controls are filled grey (`#f6f8fa`) and white while focused; the page is white. The neutral colors are GitHub's. The accent is teal (`#0f766e`), which is neither GitHub's link blue nor its button green, and a 4px accent bar runs along the top of every page.
- **Fields are stacked without a card around each** (`isPanelless: true` in the theme), with the error message below its field (`questionErrorLocation: "bottom"` on the model) as red text without a filled box. Above the title, the default for a panelless form, the message reads as belonging to the field before it.
- **The navigation, previous, and complete buttons are filled with the accent.** The library gives the three the same tokens, so the previous button cannot be styled apart without a class rule.

- **One set of tokens.** The design tokens are CSS custom properties (`--rif-*`) on `:root` in the form site's stylesheet: colors, type sizes, spacing, radius, column width. This project's pages use them directly. The form library's theme sets the library's own design tokens (`--sjs2-*`) to references to them (`var(--rif-accent)`), so a change to a token changes both.
- **The library is themed through its documented mechanism.** For `survey-core` 3.2.7 the documented way to theme a form is a theme object passed to `SurveyModel.applyTheme`, whose `cssVariables` override the library's design tokens over the Default Light theme in `survey-core.css` (SurveyJS documentation "Themes" and "Design Tokens — CSS-Based Customization", read 2026-11-22; `applyTheme` in `survey-core.mjs` 3.2.7). The theme sets semantic tokens (brand, basic, alert colors, the survey surface, type, radius) and the component tokens of the question panel, input field, validation message, dropdown list, and page and survey layout. Each token set was checked to exist in `survey-core.css` 3.2.7.
- **The page header is this project's, on every page.** The title and the locale switcher are in one header row, and the description below it, on navigation and form pages alike. On a form page the library's own title is hidden (`showTitle`), and the header shows the form's title and description, from the same localized strings. The site generator writes the header, title, and description in the default locale into each page, and an empty form area with a fixed height into a form page, so a form page is never empty while the runtime loads; the runtime redraws them in the display locale.
- **The form fills the page's column** (`widthMode: "responsive"`, and the library's page and footer paddings set to zero through their tokens), so the form and a navigation page have the same width and left edge.
- **Text direction.** The document's `dir` is set with `lang`, from the library's bundled locales by base language (Arabic, Hebrew, and Persian are right to left). Where the page keeps text in the default locale while the document is in another (the page shown when a custom check cannot be loaded), that text is marked with the default locale's `lang` and `dir`. The stylesheet uses logical properties where a side matters, so the header and the outcome mirror with the form.

**Why.**

- *Tokens, not class overrides.* A rule that targets the library's internal class names depends on markup the library does not promise to keep. Even the tokens changed in 3.x: 3.2.7 names them `--sjs2-*` and maps the older `--sjs-*` names to them (`legacyCssVariables` in `survey-core.mjs` 3.2.7). Design tokens are the interface the library documents for theming. A token that a later version renames falls back to the library's default value, which looks wrong but does not break the form.
- *Neutral and restrained.* The requester ends on GitHub's new-issue page; a neutral look makes that step less of a jump, and a look of the project's own does not follow the library's default theme across upgrades. Per-repository colors were not added: nobody has asked for them (not measured).
- *GitHub's density, not its identity.* The library's defaults (16px text, a card per field, 48px controls) put the next button of the sample's first page about 740px from the top of a 1280px-wide window; with GitHub's sizes it is about 520px (measured from screenshots in Chrome, 2026-11-23). The form site still asks the requester to leave it for the real new-issue page, so it must not look like that page: the accent and the bar at the top are what tell them apart.
- *Header in the generated HTML.* The runtime renders the form after the module loads; before this change a form page was empty until then, and the maintainer saw it on the deployed sample (2026-11-22). The header costs no script and makes the page recognizable at once; the fixed-height form area keeps the layout from jumping when the form appears.

**Accessibility.** Contrast ratios (WCAG 2.1 relative luminance) on white, and on the page background `#f6f8fa`: text `#1f2328` 15.8:1 and 14.8:1; muted text `#59636e` 6.1:1 and 5.7:1; accent `#0f766e` 5.5:1 and 5.1:1, and white on the accent 5.5:1; danger `#cf222e` 5.4:1 and 5.0:1; control border `#818b98` 3.5:1 and 3.2:1 (WCAG 1.4.11, 3:1 for component boundaries). On the fill of read-only and disabled controls, `#eff2f5`: text 14.1:1, muted text 5.4:1, control border 3.1:1. The library's secondary and placeholder text are translucent by default (below 4.5:1 on white) and are set to the muted text color. Keyboard focus is a 2px accent ring on every control: this project's controls draw an outline, and the library's ring is set to the same color and width through its tokens (its default is a translucent light blue). Errors are shown as text in the library's message and the outcome panel, not by color alone.

**Exceptions to the documented mechanism**, each with what a library upgrade could break:

- `fitToContainer = false` on the model. The property is not in the 3.2.7 API reference. With its default, the library's root scrolls its own content (`overflow: auto`), which clips the hairline and the focus ring of anything at the column's edges once the paddings are zero. If a later version drops the property, those outer 1 to 2 pixels are clipped; nothing else changes.
- `surveyLocalization.localeDirections` for the document's text direction. It is exported, and filled from the documented `rtl` flag of a locale, but not itself documented. If it disappears, every page is left to right; the form's own root still takes its direction from the library.

No rule in the stylesheet targets a class name of the library. Where a part has no design tokens (the entries of a `tagbox`, decision 49), the runtime gives it a class of this project through the documented event `onUpdateQuestionCssClasses`, and the stylesheet targets that class.

**Verified** on 2026-11-22 with a local build in headless Chrome, in English and Japanese at 1280 and 360 px wide, and in Japanese at 320 px for navigation pages, the third form page, and the clipboard handover: navigation pages, every page of the sample form, validation errors, a choice that cannot be selected, the dropdown open and filtered, the completion outcome with a fitting URL and with the clipboard handover, the failure message, and the page shown when a custom check cannot be loaded; and, with Arabic strings added to a copy of the sample definitions, the same pages right to left. The pages requested nothing from another origin; the built stylesheet contains no `@import` or `url()`.

**Verified** on 2026-11-23 with the local preview of a local build in Chrome, after the change to GitHub's density and the teal accent, in Japanese at 1280 and 360 px wide: the navigation page, every page of the sample form, validation errors below their fields, the dropdown open, a choice that cannot be selected, and the completion outcome. Text inputs, dropdowns, and the navigation buttons measured 32px tall. Not checked again after this change: the clipboard handover, the failure message, the page shown when a custom check cannot be loaded, and right-to-left pages.

**Revisit if** a library upgrade renames the tokens set here (the form then shows the library's defaults), or the library documents a way to fit a form to its container or to read a locale's direction.

## 41. A field is hidden until the fields it depends on are answered: a rule for form authors, checked by a lint warning

Agreed by the maintainer on 2026-11-23.

A field that depends on another field of its page, through `choicesVisibleIf`, a choice's `visibleIf` or `enableIf`, `defaultValueExpression`, `requiredIf`, an `expression` validator, or a `check` validator's `fields`, SHOULD have a `visibleIf` that is false while that field is empty; only dependencies with `isRequired: true` count. A dependency on a later page SHOULD NOT exist. The linter reports the first as `dependent-field-not-hidden` and the second as `dependency-on-later-page`, both warnings, deciding from how the `visibleIf` is written. [form-definition.md](form-definition.md#dependent-fields) states the rule, the conditions accepted, and the pattern.

**Why.**

- *A rule for authors, not automatic hiding.* Agreed in issue #74: hiding fields in the form site from the expressions would change what an included field is (SPEC 6.3), and with it the issue check, the fixtures, and the issue template output. `visibleIf` already exists and already has all of those defined.
- *A warning.* An author may have a reason to show a field early, and the site generator and the issue check refuse definitions with lint errors (decision 28). A warning still makes the linter exit with status 1, so in this repository's CI and in the skill's verification it has to be resolved; that is why the rule is narrowed below to cases where hiding is right.
- *Which references count.* Each counted reference changes something the requester would read or fill in: the choices offered, the value, whether a value is required, whether it is accepted. An `expression` validator and a `check` validator's `fields` count because SPEC 10 already names the problem they cause: an error shown on a field the requester filled in before the field it is compared with. `enableIf` does not count: a read-only field takes no input, and conditional enablement is what SPEC 10 recommends instead of a cross-field rule; counting it would make every `enableIf` that reads a field a visibility condition too. The field's own `visibleIf` is how it waits.
- *Only required dependencies count.* A field that waits for an optional field is never shown when the requester leaves that field empty, and its value then never reaches the issue. That is over-hiding, and as a warning it could not be silenced. With `isRequired: true` the requester has to answer the dependency before completing, so waiting for it hides the field only for as long as it would be premature. *Cost:* a field that depends on an optional field is not checked; the author MAY still hide it.
- *Same page only; a later page has its own warning.* A dependency on an earlier page is answered first, because pages are completed in order. A dependency on a later page is the reverse order, and `visibleIf` cannot fix it: the field would appear on a page the requester has already left. Without its own finding, moving the dependency to a later page would silence `dependent-field-not-hidden` and make the order worse. Occurrences: none in the sample; not measured elsewhere.
- *Decided from how the condition is written.* The linter parses expressions and does not evaluate them (as for every other check in [lint-rules.md](lint-rules.md)). It accepts the shapes that are false for every empty value of the dependency, which `src/supported-subset.test.ts` pins against the library (absent, `''`, and `[]`), and reports any other shape. Reporting rather than accepting what it cannot decide errs toward a warning that `{a} notempty and` always resolves, rather than toward a field shown early without notice. `{a} = ''` is not accepted: with the library it is true for an absent text value and false for an empty array.
- *Direct dependencies only.* When each link of a chain waits for the field it reads, the chain is ordered. Following chains transitively would duplicate conditions without adding order.

**Verified** on 2026-11-22 by running `survey-core` 3.2.7 without a browser on Node.js, and in a browser on a local build of the sample form site: a field hidden by `visibleIf` until the fields its `defaultValueExpression` reads are answered is filled in from them when it becomes visible; it follows later changes to them until the requester edits it; hidden again while one of them is cleared, it is filled in again when that field is answered; an edited value is kept while it is hidden and shown again. Pinned by the test "defaultValueExpression: applied when its field becomes visible, and recomputed until the requester edits it" in `src/supported-subset.test.ts`. This adds to decision 24, which records defaults on assignment of values, not on becoming visible.

*Cost to a form author:* one `visibleIf` per dependent field, and, in a form that emits an issue form, the loss of `required` for that field in the emitted issue form (decision 35), as for the sample's `environmentName`. Definitions in this repository's own tests had to be adjusted in three places.

*Where it can over-hide:* a field that depends on a required field through an `expression` validator alone, whose rule is useful to see while that field is still empty (for example, a field whose rule is mostly about its own format); and a requiredness that the author wants visible early as a hint. In both the author can either keep the warning out by restructuring or accept it.

*Considered:*

- *An error.* Rejected in issue #74 (decision 28).
- *Counting optional dependencies.* Over-hides, as above.
- *Counting `enableIf`.* Makes read-only fields hidden too; SPEC 10 prefers enablement.
- *Evaluating the condition* for empty and non-empty values of each dependency to decide whether it waits. More conditions would pass, but the linter would depend on evaluating definitions, which no other check does, and the result would depend on the values tried.

**Revisit if** a form needs a field that depends on a required field to be shown early, an author is found suppressing the warning by restructuring forms against their intent, or a library upgrade changes a pinned result.

## 42. Behavior in a browser is verified in Chrome only

Agreed by the maintainer on 2026-11-23.

Checks of the form site in a real browser (completion, the clipboard handover, the visual design, display locale, the local preview) are made in Chrome on macOS. Other browsers are not part of verification: a check is not repeated in them, and their absence is not listed as Unverified. Results already recorded for Safari and Firefox (decision 22) stay as they are.

**Why.**

- *Checks in other browsers need the maintainer.* The agents that do the verification drive Chrome; Safari and Firefox were checked only by the maintainer by hand, once for the URL limit (decision 22) and once in the v1 acceptance ([acceptance/v1.md](acceptance/v1.md)). Every check made in them agreed with Chrome: the same 8,191-byte limit, and completion on both paths with the design intact (2 manual checks, 0 differences found).
- *The form site uses no browser-specific feature beyond what Chrome already exercises.* It is static HTML, CSS, and the form library, with `window.open`, the Clipboard API, and `document.execCommand("copy")` as a fallback (decision 22).

**Revisit if** a requester reports a problem in another browser, or the form site starts to depend on a browser feature that is not available in every current browser.

## 43. Data block names and declared values are ASCII, in every form

Agreed by the maintainer on 2026-11-23.

Field names and fixed value names consist only of ASCII letters, digits, `-`, and `_`. Choice values, row values of reference data, and fixed values consist only of printable ASCII characters (U+0020 to U+007E). Both are lint errors (`invalid-name`, `non-ascii-value`), in every form, not only in forms with `emitIssueForm: true`. SPEC 6.2 states the requirement; [form-definition.md](form-definition.md) and [reference-data.md](reference-data.md) state the rules.

**Why.**

- *The data block is read by tools, including AI agents, across repositories.* SPEC 6.3 already makes its keys and choice values independent of the display locale, but not of the default locale: a form author writing in Japanese could declare `name: 環境名` or a choice `- 本番`, whose value is also its label. A consumer would then need to know each form's language to read its data block, which is the per-repository variation that AGENTS.md rules out for the issue format.
- *ASCII, not English.* A linter can decide whether a string is ASCII; it cannot decide whether it is English. ASCII rules out the case that occurs in practice, a name or value written in the form's own script, and leaves the choice of words to the form author.
- *Names: GitHub's `id` characters.* The rule already applied to forms with `emitIssueForm: true` (decision 35). Applying it to every form means turning the option on later never requires renaming a field, which would change the data block's keys.
- *Values: printable ASCII.* Choice values are not identifiers and need characters such as `.`, `/`, and spaces (the sample has none, but a network range or a path as a value is plausible). Control characters are excluded; a line break in a value written as a string would also break its label (`label-line-break`).
- *Fixed values are included.* They are written into the data block like choice values, and the form author writes them, so the same rule applies.
- *Values the requester enters are not covered.* Free text is the requester's own; no rule in a definition can decide its language.
- *An error, not a warning.* The rule is part of the issue format, which SPEC states with MUST; a warning would let repositories with non-ASCII keys remain, and the site generator would still deploy them. It is introduced before 1.0.0, so that the incompatible change happens before the first stable release.
- *`issue-form-field-id` keeps only `form-id`.* Its character condition is now `invalid-name` in every form; reporting both for one name would say the same thing twice.

*Occurrences:* none in this repository's sample definitions and tests (checked on 2026-11-23); not measured elsewhere. Repositories set up from `v0.2.0` with non-ASCII names or values will get errors after updating, and the site generator will stop until they are fixed.

*Cost to a form author:* a label in another script needs a `text` with an ASCII `value`, two more lines per choice than a choice written as a string.

*Considered:*

- *A warning.* Rejected above.
- *Only names, not values.* Choice values are what a consumer compares, so they matter as much as keys.
- *Names restricted further,* for example to `^[A-Za-z][A-Za-z0-9]*$` so that every key is a JavaScript identifier. Would rename existing fields with `-` or `_`, for no consumer that needed it (not measured).

**Revisit if** a consumer needs non-ASCII values, or a repository needs a name with a character GitHub's `id` does not allow.

## 44. The README installs the skill with `gh skill install`; each release is published as a GitHub Release

Agreed by the maintainer on 2026-11-23.

**Changed by [decision 62](#62-the-readme-installs-the-skill-with-npx-skills-at-a-version-and-names-gh-skill-as-the-alternative)** on 2026-12-23: the README gives `npx skills add` first and `gh skill install` second, and neither names an agent. That each release is a GitHub Release stays.

The README's install command is `gh skill install aoshimash/rich-issue-forms rich-issue-forms --agent claude-code --scope user`, without a version. Copying the directory from a release tag with `git clone` stays in the README as the way without GitHub CLI. Every release tag `v<version>` is published as a GitHub Release, so that the command resolves to it.

**Why.**

- *One command instead of three.* The earlier instructions cloned a tag, created the skills directory, and copied the skill directory into it.
- *Not tied to one agent product (decision 11).* `--agent` installs the same directory for Claude Code, Codex, Cursor, GitHub Copilot, and other agents; only the flag value differs.
- *A release without naming one.* `gh skill install --help` (GitHub CLI 2.105.0, read 2026-11-23) states that a skill name without a version resolves to the latest tagged release in the repository, then to the default branch HEAD. With tags only and no GitHub Release, it took the default branch: run on 2026-11-23 against this repository, which had the tags `v0.1.0` and `v0.2.0` and no GitHub Release, it reported `Using ref main`. A GitHub Release per tag is therefore what makes the command install a release.
- *Update with one command.* `gh skill update` compares the installed tree with the repository; the help states that a skill installed with `--pin` is skipped.

**Verified** on 2026-11-23 with GitHub CLI 2.105.0 on macOS:

- `--agent claude-code --scope user` installed the skill into `~/.claude/skills/rich-issue-forms/` (run with `HOME` set to a scratch directory).
- The installed directory had the same 22 files as `skills/rich-issue-forms/`; every file except `SKILL.md` was identical (`diff -r`). In `SKILL.md`, GitHub CLI rewrote the frontmatter in a different key order and added a `metadata` map with the source repository, ref, path, and tree SHA. The skill's script reads only `assets/` (decision 36), so the vendored files it places are unchanged.
- Claude Code (CLI, `claude -p`) listed a skill installed this way into a repository's `.claude/skills/`, with the rewritten frontmatter.
- After the GitHub Release `v0.2.0` was published on 2026-11-25, the same command resolved to the tag: the installed `SKILL.md` recorded `github-ref: refs/tags/v0.2.0`.

**Unverified:** setup, update, and authoring run from a skill installed with `gh skill` (the files they use are identical to those of a copied directory, which is verified in decisions 31 and 36); `--agent` values other than `claude-code`; installation from a public repository by a user without access to this one (the repository is private at the time of writing).

**Considered:**

- *`npx skills add` (vercel-labs/skills).* Also one command and several agents, but it runs a third-party package from the npm registry, symlinks by default, and resolves to the default branch unless a tag is named. Not tried.
- *A Claude Code plugin marketplace.* Two commands, Claude Code only, and the skill is invoked as `/rich-issue-forms:rich-issue-forms`; Claude Code copies the whole plugin directory, which would be the repository root. Not tried.
- *Pinning the README command to the current tag.* Correct without a GitHub Release, but `gh skill update` skips a pinned skill, so every user would reinstall for each release.

**Revisit if** `gh skill` leaves preview with incompatible changes, or rewrites files other than `SKILL.md`.

## 45. A form definition MAY name a JSON Schema whose rules apply in addition to its own

Proposed on 2026-12-17 (issue #87 of this repository); pending the maintainer's agreement.

A form definition names a JSON Schema file in the input directory's `schemas` directory by name (`schema: <name>`, the file `schemas/<name>.json`). The linter reads a small subset of keywords, reports every other one, and checks the form against the schema; the form definitions it returns have the schema's rules merged into their fields, which the form site and the issue check then apply like any other rule. [json-schema.md](json-schema.md) is the format reference.

**Why.**

- *One source for a rule that two tools check.* A form's values are often checked again against a JSON Schema for the data they become. Restating the schema's `required`, `pattern`, and `enum` as form rules lets the two drift: a form that accepts what the schema rejects, or the other way round. Reading the schema removes the restatement. *Occurrences:* not measured; the need was stated in issue #87.
- *In addition to the form, not instead of it.* JSON Schema cannot express pages, conditional logic, choice labels, translations, reference data, cross-field expressions, or custom checks. The form definition stays the single source of truth for the form (SPEC 6.2), and the schema only adds rules.
- *Both hold; the form cannot loosen.* A value has to satisfy both, so neither tool accepts what the other rejects. A form rule that would loosen a schema rule (a choice outside `enum`, `requiredIf` on a required field) is a lint error rather than a silent override.
- *A small subset, the rest reported.* `required`, `pattern`, `enum`, `minLength`, and `maxLength` cover the rules issue #87 names and map onto the existing field types. A keyword outside the subset is an error, so that the form never appears to apply a rule it ignores. Annotations carry no rule and are accepted.
- *Choice fields are checked by the linter, not at run time.* The issue check already rejects a value that is not a choice ([`dropdown`](form-definition.md#dropdown)), so checking each choice (and each reference data row) against `enum`, `pattern`, and the lengths once is enough. A form MAY offer fewer choices than `enum`, which is still both rules holding.
- *Text rules are a validator of the library's.* `pattern`, `minLength`, and `maxLength` on a `text` or `comment` field become an internal validator class, registered with the form library like the `check` validator (decision 30), so that they run where and when the field's other validators run, are skipped on a hidden or read-only field like every rule, and are reported by the issue check as the rules `pattern` and `length`. The library's own `regex` validator compiles without the `u` flag and counts length in UTF-16 code units; JSON Schema reads a pattern as ECMA-262 in Unicode mode and counts code points, so the library's validators would accept or reject different values from a schema validator.
- *Hidden fields follow the form.* A required field that the form hides is not an included field, and its rule does not apply, as for `isRequired`. A lint warning for a schema-required field with `visibleIf` was considered and left out: decision 41 asks for `visibleIf` on every field that depends on a required field, so such a warning would fire on forms that follow that rule. The data made from such an issue can fail the schema; its check is the consumer's.
- *A file in the input directory, by name.* Like reference data and custom checks, the file is named, not given as a path, and lives in the input directory: the vendored deploy workflow runs on changes under `rich-issue-forms/`, and the preview reloads on changes there, so a schema elsewhere in the repository would leave the form site stale. A schema shared with another tool is kept in `rich-issue-forms/schemas/`, and the other tool reads it there.
- *Messages from the form.* A schema has no localizable message. `patternText` on the field gives one for `pattern`; otherwise the form site shows a generic message of its own, in English with a Japanese translation like its other texts.
- *Top-level properties only.* The data block's `fields` holds strings, arrays of strings, and `null` (SPEC 6.3); nested objects and arrays of objects have no field to map to (repeating groups are in SPEC 11, Later).

**Considered:**

- *The schema as the form definition* (generating fields from properties). Loses everything JSON Schema cannot express; the issue asks for the opposite.
- *Mapping `pattern` onto the library's `regex` validator.* Differs from JSON Schema in Unicode mode, above.
- *A path relative to the form definition* (issue #87's example, `../schemas/request.schema.json`). Allows a file outside the input directory, which neither the deploy workflow nor the preview watches.
- *`enum` as the source of a choice field's choices.* Would need labels and translations that a schema does not have; the form lists its choices, and the linter checks them.

**Revisit if** a form needs a keyword outside the subset (`const`, `format`, `minItems`), or a schema that cannot live in the input directory.

## 46. A form that changes a record starts at its current values and writes only the changes

Agreed by the maintainer on 2026-12-21 (issue #90 of this repository).

A form definition names the field that selects a record (`recordField`), and each field that shows a value of the record names the attribute it comes from (`currentValue`). The form site fills in the current values, marks what the requester changes, and writes only the changed fields. In the issue, a field with a current value that is absent is a request for no change, `null` a request to empty it, and a value a request to set it. [form-definition.md](form-definition.md#record-forms) is the format reference.

**Why.**

- *Current values in the form.* With a blank form, the requester copies every setting they want to keep. With fixed defaults, a setting that nobody meant to change is overwritten with a valid value, which no rule reports. *Occurrences:* not measured; the need was stated in issue #90, with forms of 20 or more fields.
- *Only the changes in the issue.* A reader looks for what to do, and a request that repeats an unchanged value would overwrite a change made to the record in the meantime. The issue does not hold previous values, because the record does.
- *Every field open for editing, changes marked.* Requesters often decide what to change while looking at the values, so the form cannot ask first which fields to change.
- *Two properties of the project's own.* `defaultValueExpression` with an attribute of the selected row would repeat the record field on every field, keep edits after another record is selected, and make the contents of the issue depend on how an expression is written. `recordField` states once that the form changes a record.
- *A hidden field holds no value.* The form site sets the library's `clearInvisibleValues` to `onHiddenContainer` for these forms. With the default, the values of hidden fields are removed on completion, which can show or hide other fields after the requester has finished. In a prototype, such a form wrote a request to empty a field that the requester had not touched.
- *The rules apply to unchanged fields.* The request results in a complete record, which has to satisfy the form's rules. A current value that breaks one has to be corrected first.
- *The issue check reports only what the request causes.* For a field that the issue leaves out, a violation that the record already has is not reported. Otherwise an issue would fail because of a field it does not mention, and would start to fail when someone else changes the record.
- *A value equal to the current value is not itself a violation.* After a request has been applied, every requested value equals the current value, and the workflow checks an issue again when it is edited.
- *A current value that cannot be selected starts the field empty and unchanged.* A retired choice, or one that contradicts the record's other values, would otherwise be cleared by the library and be written as a request to empty the field. Whether it can be selected is decided on the values of the form at that moment, because a field without a current value can decide which choices are offered, such as a service that filters both the records and the zones. The issue states those values, so the issue check decides the same. An empty field is a request to empty it only when the requester's own changes rule out a current value that could be selected without them; the form site and the issue check both compute that from the values, not from the order of the edits. The cost: the requester cannot ask in the form to empty such a field, only select another choice.
- *No `checkbox`, and no `tagbox`.* A reference data attribute is a string. *Occurrences:* not measured; no form has asked for it.
- *No issue template output.* An issue form cannot show a record's values, and every empty section of an issue created from one would read as a request to empty the field.

**How it relates to earlier entries.**

- Decision 23 writes an empty value of a shown field as `null` and leaves out only hidden fields. That still holds for a field without a current value. For a field with one, an absent member means no change, and it does not say whether the field was shown.
- Decision 24's setting for hidden fields differed for these forms only, as above, until decision 68 took it for every form.
- Decision 27's completion gate also stops a record form without a change.
- Decision 41 counts a current value as depending on the record field.

**Verified** on 2026-12-21, without a browser, on `survey-core` 3.2.7: for forms with random conditions, rules, records, and edits, every issue that the form site's model writes passes the issue check and states exactly the changed fields ([`src/record-form.test.ts`](../src/record-form.test.ts)). In Node.js, with 24 fields that have a current value, selecting a record took about 25 ms with 300 records and about 380 ms with 10,000. A change of one field took as long as without current values (single runs, one machine).

**Verified** on 2026-12-21 in a browser (Chromium, at 1280 by 800 and at an emulated 375 by 812): in a form with 24 fields that have a current value, marking a field moves no other field, the note and its undo button are visible below the field at both widths, and the created issue passes the issue check. The notice for a choice that cannot be selected, a note next to an error message, a long current value, the message for a form without a change, and switching the display locale were viewed as well.

**Unverified:** reading by a screen reader, and a file of thousands of records in a browser.

**Considered:**

- *Asking first which fields to change*, or *reading an empty field as no change.* The first does not fit how requesters decide; the second leaves no way to empty a field.
- *Writing previous values next to the new ones.* Lengthens the URL (decision 22) and goes stale; the record holds them.
- *Restoring a dependent field when the change that emptied it is undone.* The form site would have to remember which change emptied which field; the field's own undo button does the same in one click.

**Revisit if** a form needs a multiple choice with a current value, or issue consumers need the values the requester saw.

## 47. A page shows the pages that lead to it, from the site definition alone

**Changed** by [decision 63](#63-the-folders-of-the-site-definition-are-the-menu): a form shows the page whose folder holds it and the pages above that one, whichever and however many choices target it.

Every navigation page but the top page, and every form that a choice targets, has a breadcrumb trail above its title (#99): the pages that lead to it, from the top page down, each a link, then the page itself. A form that several choices target shows the top page only. A form that no choice targets shows no trail. The rule for each page is in [site-definition.md](site-definition.md#breadcrumb-trail).

**Why.**

- *A trail, not a back link.* Consecutive navigation pages look alike, so a requester could not tell whether a click had moved them forward or back. A trail answers both where the page is and how to leave it; a link to the parent answers only the second. *Occurrences:* reported by one user of a deployed form site; not measured.
- *Derived, without a key.* The nesting of the site definition is the tree (decision 13), so the trail of a navigation page is always known and cannot be wrong.
- *The top page only, for a form with several trails.* A form has one URL and one generated file (decision 19), so the page does not know which choice was followed. Showing one of its trails would tell some requesters that they came another way. Passing the way in the URL would give the form several URLs, which SPEC 6.1 excludes. Reading it from the browser's history or session storage would show different trails for one URL, and none to a requester who opens a link to the form.
- *Written into the page, and drawn again by the same function.* The site generator and the runtime both take the trail's HTML from `src/page-header.ts`, so the title does not move when the runtime loads.
- *On a form, the texts of the site definition in the form's display locale.* The two files can have different default locales, so the page data carries the site definition's, for the fallback of a title without a translation.

**Verified** on 2026-12-23 in headless Chromium, with a site served under a sub-path, at 1280 px wide in English and at 320 px in Japanese and Arabic: every link opens the page it names, the trail of the generated page and that of the runtime are the same HTML in the default locale, the title's position does not change when the runtime loads (1280 px), the trail follows the display locale and runs right to left in Arabic, and no page scrolls sideways. A test resolves every link at the root of a site and under a sub-path.

**Unverified:** reading by a screen reader.

**Considered and left out.** Page transition animations, and progress inside a form with several pages, which decision 50 added.

**Revisit if** form authors ask for a form with several trails to show more than the top page.

## 48. A page's description is a small subset of Markdown, read by the project's own parser

The description of a navigation page and of a form can have headings, paragraphs, and bulleted lists (#102). The syntax is in [site-definition.md](site-definition.md#descriptions). The descriptions of a field and of a choice stay plain text.

**Why.**

- *A subset of Markdown.* Form authors and agents know it, and a description stays one string per locale, as the form library's localizable strings are (decision 13). Structure in YAML would be a second way to write a localizable text. Paragraphs alone would not show a list as one. *Occurrences:* reported by one maintainer; not measured.
- *Headings, paragraphs, and bulleted lists only.* Those are what the reported description needed. Links, emphasis, inline code, and numbered lists were not asked for; adding one later breaks only descriptions that already contain its characters, and without links there is no URL to check.
- *Only the start of a line has a meaning.* The characters of the syntax have to be followed by a space, so `#general` or `-1` in an existing description stays text. An existing description with a line that starts with `- ` or `# ` changes; it was most likely meant that way, and a backslash gives the character back.
- *The project's own parser.* Three rules about the start of a line are about 50 lines of code. A Markdown library would have to be bundled into the runtime and the generator, with everything but these rules, and raw HTML, turned off.
- *Every text is escaped, and one function writes the HTML* for the site generator and the runtime (`src/description.ts`), so a description cannot add HTML to the page, and the page does not change when the runtime loads.
- *`#` and `##` are the same heading.* The page's title is its only top heading. Authors write either for their first heading, and with both directly below the title neither skips a level.
- *Not on a choice.* A choice's description is inside the link that the choice is, where a heading or a list would become part of the link's name. *Not on a field:* the library draws it, line breaks included, and nobody has asked for more. GitHub does show the `description` of an issue form's element as Markdown, so a field's help text with such characters looks different in an emitted issue form. It is passed on as written: escaping it would show backslashes wherever GitHub shows the text without Markdown (**Unverified**), and nobody has reported it.
- *An emitted issue form gets the first paragraph.* GitHub documents the top-level `description` as the text of the template chooser (["Syntax for issue forms"](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms), read 2026-12-23), one line per template, and shows it as plain text on one line (below). A `markdown` element at the start of the form could hold the rest; it was left out because no form needs it yet.

**Verified** on 2026-12-23 in headless Chromium with a site that has a heading of each level, two paragraphs, a list, and HTML in its descriptions: the generated page and the runtime show the same structure, the headings come after the title in the heading order, HTML is shown as text and no script runs, each translation shows its own structure, and at 320 px wide nothing scrolls sideways, in English, Japanese, and Arabic (right to left). A field's description shows its line breaks and shows Markdown and HTML as typed.

**Verified** on 2026-12-23 on github.com, in the preview of an issue form file with Markdown in its descriptions (Chrome): the top-level `description` is shown as plain text, its line breaks as spaces and `**`, `##`, and `- ` as typed; an element's `description` is shown as Markdown, with a heading, a list, bold text, and line breaks, and `<b>` as bold. **Unverified:** the same text in the template chooser and in the form itself, which GitHub offers only for a file on the default branch.

**Revisit if** a description needs a link, or a form that emits an issue form needs its whole description there.

## 49. A list is built with `tagbox`, a second control for a multiple choice

The field type `tagbox` lets a requester build a list one entry at a time (#101): typing lists the matching choices, selecting one adds it, and the field shows the entries added so far, each with a button that removes it. It has the properties, value, issue body, issue check, and issue template output of a `checkbox`. Only entries of the choice list can be added.

**Why.**

- *The library's own control.* The library's `tagbox` finds, adds, and removes entries, and was already in the built runtime. The rest of the project reads it as a `checkbox`, through one function (`isMultipleChoice` in `src/definition.ts`), so it costs no new body representation, rule, or mapping, which is what decision 24 limits field types for. *Occurrences:* a list typed as lines in a text area was reported by one maintainer; how often a mistake results is not measured.
- *A field type of its own, not an option of `checkbox`.* It is one in the library, and a form definition is the library's format (decision 13). The two suit different lists: a few choices to compare, and a list too long to read.
- *Not type-ahead filtering on `checkbox`.* The choices would still fill the page (about 10,800 px for 350 rows, measured in #101), and what is selected would be spread among them.
- *Not text inputs with "add" and "remove".* That is the only way that accepts an entry outside a prepared list, but it needs a new kind of value, suggestions, and a mark for unknown entries. No form has asked for unlisted entries in a list whose entries are known.
- *Text outside the list cannot be added*, rather than being added with a mark. The issue check then has one rule for every multiple choice, and a wrong name is noticed while it is typed: the list says that nothing matches. The text is cleared without a further message, because the entries that were added are in view.
- *The list closes when an entry is added* (`settings.tagboxCloseOnSelect`, a documented setting), and opens again on typing. With the library's default it stays open with its first choice in focus, and Tab selects the choice in focus: a requester who typed a name, pressed Enter, and moved on with Tab got an entry they had not asked for, and after an exclusive choice, that entry replaced it.
- *Entries drawn with this project's classes.* The library has no design tokens for them, and its defaults do not fit a control 32px tall (decision 40).
- *No current value in a record form.* As for a `checkbox` (decision 46), and for the same reason. It can be added without breaking a form, once a form needs it and the way to write a list in an attribute is decided.

**Verified** on 2026-12-23 in headless Chromium with 350 rows of reference data: the page is 716 px tall; an entry is found by part of its label, added, and removed by mouse, by keyboard, and by touch; text that matches nothing is not added; Tab after an entry adds nothing; an exclusive choice clears the others and the reverse; and in Japanese (touch) and Arabic (right to left) at 320 px wide nothing scrolls sideways. `src/tagbox.test.ts` compares the results of the issue check and the issue template output with those of a `checkbox`.

**Known limitation.** The library's button that removes an entry can be focused and pressed with the keyboard, but it is a `div` without a role or a name. An entry can also be removed with Backspace in the field, the last one first, or by selecting it again in the list.

**Unverified:** reading by a screen reader, and lists of thousands of rows.

**Changed by [decision 56](#56-one-setting-lets-any-choice-field-take-a-value-that-is-not-in-its-list)** on 2026-12-23: with `allowCustomChoices: true`, text outside the list can be added.

**Revisit if** a form needs a list with a current value.

## 50. Every page has a guide and a work area, and a form shows the steps to the issue

Agreed by the maintainer on 2026-12-23, who asked for a more modern and consistent design with less friction and chose this one from rendered pages of three.

Every page has two parts. The *guide* says where the requester is: the breadcrumb trail, the title, the description, the locale switcher, and, on a form, its steps. The *work area* holds what the requester does there: the choices, the form, or what comes after it. In a window of at least 68rem (1088px at the default font size) the guide is a tinted column that stays in view next to the work area; in a narrower one it is above it.

- **The steps of a form** are the pages it has for the current answers, then "Create the issue on GitHub". Every step before the current one opens its page.
- **After completion**, the page says that the issue is still to be created, and the requester can return to the form with the values they entered.
- **The button that completes a form** says "Continue to GitHub" in English and Japanese. In other languages it keeps the form library's text, because the form site has no text of its own in them (`src/messages.ts`).
- **One primary button at a time.** The next and complete buttons are filled with the accent; the previous button and every other button have a border only. **Changed** by decision 53: the link to the new-issue page after completion was filled as well.
- **Sizes.** Controls and buttons are 36px tall with 14px text. On a device whose main pointer is a finger they are 44px tall with 16px text.
- **Controls are white**, and the grey fill is left to those that cannot be edited. An error message is directly below its control.

**Why.**

- *One frame for every page type.* Before, a form with several pages looked the same on each, and the page after completion was nearly empty. The guide keeps the same place and content from the first choice to the handover.
- *The creation of the issue is a step.* Completing the form opens a page on GitHub, and the issue exists only once the requester submits it there. A button named "Complete" says otherwise. *Occurrences* of forms completed without an issue: not measured.
- *Returning to the form.* A mistake noticed on the new-issue page could be corrected only by editing the generated body by hand, which can break it, or by filling in the form from the start. *Occurrences:* not measured.
- *Side by side only from 68rem.* Below it the work area would be narrower than 600px, where the form library lays out a form for a phone, with buttons as wide as the form.
- *The accent stays*, and so does the bar in its color, now along the side of the guide in a wide window: they tell the form site from GitHub (decision 40).
- *No new dependency.* The maintainer allowed some. An icon package would have been installed for five icons, which are written in the stylesheet instead. A web font cannot cover Japanese without several megabytes, so the text would have two unrelated styles; system fonts stay. A component library would have to draw every field in place of the form library's renderer (decision 17).

**Mechanism.** The library's navigation buttons get this project's classes through the documented `css` property of the survey, which adds to decision 40's way for the entries of a `tagbox`. Returning to the form is the documented `clear(false, false)`.

**Exception to the documented mechanism.** The library puts the gap between the parts of a form also above its first part, without a design token of its own. The stylesheet takes it back with a negative margin of the same token. If a later version drops that space, the top of a form moves up by 32px.

**Accessibility.** Contrast ratios on white, and on the guide's tint `#f0f5f4`: text `#17211f` 16.5:1 and 15.0:1; muted text `#55635f` 6.3:1 and 5.7:1; accent `#0f766e` 5.5:1 and 5.0:1, and white on the accent 5.5:1; danger `#cf222e` 5.4:1 on white; control border `#7d8b88` 3.6:1 and 3.2:1. On the fill of controls that cannot be edited, `#e9eeed`: text 14.1:1, muted text 5.4:1, control border 3.0:1. The steps are a labeled navigation landmark with an ordered list, the current one marked with `aria-current`. When an action of the steps or of the page after completion removes its own control, the focus moves to the current step.

**Verified** on 2026-12-23 in headless Chromium with the built sample site and a site made for the test: navigation pages, every page of the sample form, errors, the dropdown open, a record form with changed fields, a `tagbox`, the handover by URL and by clipboard, the message when nothing was changed, returning to the form by the button and by a step and completing it again, in English and Japanese, and in Arabic (right to left); at 1920, 1280, 1088, 1000, 375, and 320 px wide nothing scrolls sideways; with an emulated iPhone the controls and buttons measured 44px with 16px text; and the pages requested nothing from another origin but the new-issue page. The stylesheet's icons are `data:` URLs.

**Known limitation.** In a forced-colors mode (high contrast), the form library draws its text controls and checkboxes without a border. This is not new; the project's own controls have one.

**Unverified:** reading by a screen reader, Safari and Firefox, and that 16px text keeps a phone from zooming in on a control that gets the focus, which is why it was chosen.

**Considered and left out.** The same changes in one column, which leaves no room for the names of the steps; the guide in a dark color; a dark color scheme, which nobody has asked for.

**Revisit if** the description of a form is so long that its steps are out of view, or a dark color scheme is asked for.

## 51. A repository runs the actions of a release instead of copied files

**Changed** by [decision 65](#65-the-public-versions-start-at-010): update no longer replaces files that a version before the public ones copied.

Agreed by the maintainer on 2026-12-23, who asked whether some dependency on this project could make it easier to use, and chose this from three options.

A repository's workflows call `aoshimash/rich-issue-forms/actions/<name>@v<version>`. There are three composite actions: `generate-site`, `check-definitions`, and `check-issue`. Each sets up Node.js and runs the prebuilt files of its own commit, from `.github/rich-issue-forms/` of this repository. The skill writes the workflows from `templates/workflows/`, with the version of its release. The programs for authoring are the copy in the skill's `assets/`.

**Why.**

- *What the copy cost.* A repository committed 7.3 MB of build output, and an update was an agent run per repository, with a diff nobody can review. Nothing told a maintainer that a newer release existed. *Occurrences* of a repository left on an old version: not measured; the only repositories that use the project are the maintainer's.
- *What the dependency costs.* Deploying, the check of a pull request, and the issue check need this project to be reachable. The deployed form site does not: it is static and loads nothing from here, so requesters are not affected. A malicious version could change the generated site and read the repository, so the action runs in a job with `contents: read` and no secret, and the job that writes to Pages runs only GitHub's action.
- *Composite actions, not a reusable workflow.* A reusable workflow would make a repository's file shorter, but its jobs need `pages: write` and `id-token: write`, which would hand both to this project's code. What it would add is that a change to the workflow reaches repositories with the version; the two workflows did not change between v0.2.0 and v1.2.0.
- *An exact version, not a moving `v2` tag.* A moving tag would change every repository at once, unreviewed. Dependabot proposes the next exact version, and "only supports updates to GitHub Actions using the GitHub repository syntax" (GitHub Docs, "Dependabot supported ecosystems and repositories", read 2026-12-23), which this is.
- *The workflows belong to the repository.* Dependabot edits them, and so may the maintainer, so there is no record of their hashes, and update changes only the version in them. A change to the templates in a later release therefore does not reach existing repositories; the release notes have to say what to change.
- *A check on pull requests.* An update now arrives as a pull request without an agent, and somebody who edits a definition by hand has no linter in the repository any more. The workflow runs only when the forms, the issue templates, or its own files change. Warnings do not fail it (`--allow-warnings`): a new version may add a warning, which must not hold back the update. The skill still treats a warning as a finding.
- *One way, not two.* Keeping the copy as an option would mean two setups to document, test, and update. A repository that must not depend on this project can fork it and name the fork.
- *This repository runs the actions of its own commit* (`$/actions/<name>`), so that a change to them is tested before a release. Since [decision 66](#66-the-sample-forms-are-tried-on-the-users-computer-and-this-repositorys-form-site-is-for-debugging), only on pull requests, in `ci.yml`. "`$/` always resolves against the repository of the file it appears in" (GitHub Docs, "Workflow syntax for GitHub Actions", read 2026-12-23). A test compares its deploy workflow with the template.

**Private repository.** While this repository was private, its actions could be used only by private repositories of the same owner, after its Actions settings allowed it: "Access is allowed only from private repositories" (GitHub Docs, "Managing GitHub Actions settings for a repository", read 2026-12-23). It is MIT licensed since 2026-12-23, as the form library is.

**Considered and left out.**

- *An npm package run with `npx`.* To pin what runs at deploy, a repository would need a package manifest and a lockfile (decision 14), and the project a registry account. It could still be added for use on a maintainer's machine; nobody has asked for it.
- *A workflow that opens update pull requests with the copied files.* It adds no dependency, but `GITHUB_TOKEN` has no permission that covers workflow files (none is in the list of its permissions, GitHub Docs, "Workflow syntax for GitHub Actions", read 2026-12-23), it needs write access to the repository, and the diff stays unreviewable.
- *Loading the form site runtime from this project's site.* A fix would reach every form at once, and so would an outage or a malicious change.

**Verified** on 2026-12-23 in a private test repository of the same owner, with actions of a trial commit:

- Before this repository's Actions settings allowed access, the run failed with "Unable to resolve action, repository not found". After, all three actions ran.
- The generated site was byte-identical to one generated locally from the same commit, and a push to the default branch deployed it.
- The issue check started by editing the title of a real issue passed a valid issue, and failed one that breaks a custom check.
- A pull request that changed a form was checked, and failed for a case that no longer matched.

**Verified** on 2026-12-23 with release 2.0.0:

- "Check forms" passed in the same test repository with `check-definitions@v2.0.0`.
- Two agents (Claude Code) that had only the skill directory and a request followed the skill in local clones. One updated an installation of 0.1.2 as copied files; one set up an empty repository and wrote a form with a condition. Both ended with `Installed: 2.0.0`, no error from the linter, and passing cases. Nothing was pushed, so no workflow ran from these clones.
- Both reported that the instructions did not say how to find out whether the repository is private, and what to do when a request to GitHub is refused. The agent that updated also reported that the notice before an update left out the new workflow and the rewriting of the others. The instructions were changed after this, and have not been followed by an agent since.

**Unverified:** a pull request by Dependabot; a repository of another owner.

**Revisit if** a repository that cannot depend on this project wants to use it, or the templates change often enough that maintainers have to edit their workflows.

## 52. A form sets labels, assignees, and a type through a Markdown issue template that the new-issue URL names

Agreed by the maintainer on 2026-12-23, who asked for it for issues created from the form site, and only if GitHub applies them when the issue is created.

A form definition can declare `issueMetadata` with `labels`, `assignees`, and `type`. `generate-site.js --issue-forms` writes `.github/ISSUE_TEMPLATE/rich-issue-forms-<form-id>.md`, a Markdown issue template with these in its front matter and no text, and the form site adds `template=<that file>` to the new-issue URL. A form that emits an issue form sets the same three there. The linter checks the file as it checks an emitted issue form (decision 35).

**Why.**

- *A template, not the `labels` and `assignees` parameters.* "You must have the proper permissions for any action to use the equivalent query parameter", and without them "the URL will return a `404 Not Found` error page" (GitHub Docs, "Creating an issue", read 2026-12-23). A requester with the Read role can open issues but not label or assign them (GitHub Docs, "Repository roles for an organization", read 2026-12-23), and would lose the way to the new-issue page after filling in the form. The `template` parameter needs no permission. The documentation also lists no `type` parameter.
- *A Markdown template, not the emitted issue form.* With an issue form in `template`, GitHub ignores `body` (SPEC 10), so the form site could not hand over the issue.
- *When the issue is created, not by a workflow afterward.* A workflow could set values that depend on the answers, and would need `issues: write`. The project ends when the issue exists (SPEC 9), and the maintainer decided against it.
- *Three keys.* These are what a Markdown template can set besides the title (GitHub Docs, "Configuring issue templates for your repository", read 2026-12-23). `projects` exists for issue forms only, and "The person opening the issue must have write permissions for the specified projects" (GitHub Docs, "Syntax for issue forms", read 2026-12-23). No template has a key for a milestone.
- *The same command and the same linter rules as emitted issue forms.* It is the same kind of file: derived from the definition, read by GitHub from the default branch, committed by the form author. A second command would be one more to forget. The rule identifiers keep their names, which adopters may already know.
- *A name made from the form ID.* The new-issue page tells GitHub the template's `name`, not its file (`fixtures/github-issue-forms/form-id/issue-type.request.json`), so two templates with one name could be confused. The form's title is already the name of the emitted issue form.
- *No text in the template.* A body in the URL replaces the text, but when the issue goes through the clipboard (decision 22) the URL has no body, and the requester would have to delete the text before pasting.

**Cost.** Each form with `issueMetadata` adds an entry to the repository's template chooser that is of no use there. Its `about` sends the requester to the form site. The `template` parameter takes 30 bytes of the URL's 8,191, and the length of the form ID.

**Verified** on 2026-12-23 in a private test repository owned by a personal account, by its owner (`fixtures/github-issue-forms/README.md`, With a Markdown issue template): the created issues had the title and the body of the URL, unchanged, and the labels, assignee, and type of the template, whether or not the template had text. The issue check passed both.

**Unverified:** a requester with only the Read role. GitHub's documentation says that the labels "will automatically be added to issues created with this template" and states a permission requirement for `projects` alone (GitHub Docs, "Syntax for issue forms", read 2026-12-23), so they are expected to be applied; if they are not, the issue is expected to be created without them. Also not tried: what the new-issue page shows when `template` names a file that is not on the default branch, or when the template has a label or a type that does not exist.

**Revisit if** GitHub does not apply the metadata for requesters with the Read role, or documents a way to keep a template out of the chooser.

## 53. After completion, the page says that it can be closed, and has no primary button

Agreed by the maintainer on 2026-12-23, who saw that a requester coming back to the page after creating the issue could take it for unfinished and create the issue a second time.

Completing a form opens the new-issue page in a new tab, and the form's page stays open behind it. Its heading now says that the page can be closed once the issue is created. Below that, and below the body to paste when there is one (decision 22), a separate part for an issue that is not created yet holds the link that opens the new-issue page again and the button that returns to the answers. Neither is filled with the accent.

**Why.**

- *The page is read mostly after the return.* The new tab takes the requester away as soon as the form is complete. What they found on return was a filled button that opens the new-issue page, under a heading that told them to create the issue. *Occurrences* of issues created twice: not measured.
- *The page cannot tell whether the issue exists.* It has no access token (SPEC 6.1), and the new tab is on another origin. So it states the condition and lets the requester judge.
- *The link stays.* A browser can block the new tab, and a requester can close it before creating the issue. Without the link, the only way back would be to complete the form again.

**Considered and left out.** Showing the link only when the new tab was blocked: the page opens it with `noopener`, for which `window.open` returned `null` in Chromium although the tab opened.

**Verified** on 2026-12-23 in headless Chromium with the built sample site and a site made for the test: the handover by URL in English and Japanese and by clipboard in English; the link opens the new-issue page again; the button returns to the form with its values; at 1280, 390, and 320 px wide nothing scrolls sideways.

**Unverified:** Safari and Firefox, and reading by a screen reader.

**Changed by [decision 59](#59-the-page-says-what-to-paste-before-it-opens-github)** on 2026-12-23: while the requester still has to open the new-issue page to paste, the button that opens it is the primary one.

## 54. `radiogroup` is a second control for a single choice, and the form author chooses it

The field type `radiogroup` shows every choice of a single choice with a radio button. It has the properties, value, issue body, issue check, and issue template output of a `dropdown`. The four types with a choice list then follow from two questions, and nothing else distinguishes the types of a row:

| The requester selects | A few choices, all in view | A long list, filtered while typing |
| --- | --- | --- |
| One | `radiogroup` | `dropdown` |
| Several | `checkbox` | `tagbox` |

**Why.**

- *One click, and every choice in view.* A `dropdown` takes one click to open and one to select, and hides the choices until then. *Occurrences:* 14 of the 18 `dropdown` fields in the sample and acceptance forms had five fixed choices or fewer. Filling in the sample bug report took 18 clicks with a `dropdown` for its five single choices and takes 13 with a `radiogroup`. How often requesters select a wrong choice or give up is not measured.
- *The form author chooses, field by field*, agreed by the maintainer on 2026-12-23. Showing a short `dropdown` as radio buttons automatically was proposed and rejected: which one suits a field also depends on the page around it and on whether the list will grow, which the number of choices does not tell. The skill suggests the type and says why.
- *It replaces what decision 24 says of `radiogroup`.* That decision left it out because a second type for a single choice would need the same rules again. As for `tagbox` (decision 49), it does not: the rest of the project asks one function (`isSingleChoice` in `src/definition.ts`).
- *No breaking change.* A `dropdown` stays as it is. Changing a field from one type to the other changes neither its issues nor how existing issues are read.
- *An optional `radiogroup` has a "Clear" button.* Unlike a list, radio buttons cannot be emptied once one is selected, and an optional field may stay empty. The form site sets the library's `allowClear` for it, so it is not a property of the definition.

**Verified** on 2026-12-23 in headless Chromium: the sample bug report from the first field to the prefilled GitHub URL; selection by mouse and by keyboard (Space, arrow keys, Tab); "Clear" by keyboard; a disabled choice, which is also cleared when it becomes disabled; a read-only field; a record form, with the change marked and only the change in the issue; and in Japanese at 390 px and Arabic (right to left) at 320 px wide nothing scrolls sideways. `src/radiogroup.test.ts` compares the results of the issue check and the issue template output with those of a `dropdown`.

**Known limitation.** "Clear" is the library's text, and its Arabic translation is the adjective ("clear, obvious"), not the verb.

**Unverified:** Safari, Firefox, a real phone, and reading by a screen reader.

**Revisit if** form authors keep choosing the type that the table does not suggest.

## 55. A `comment` with `codeLanguage` is written as a code block

Agreed by the maintainer on 2026-12-23, who asked for the input types that common form services have and rich-issue-forms lacks, and chose code, dates, numbers, and attachments from a comparison of Google Forms, Microsoft Forms, Typeform, Jira, and GitHub issue forms.

A `comment` field may have `codeLanguage`, a language identifier. Its value is then of the kind *code* of SPEC 6.3: it is written as a fenced code block in the human-readable part, and as a plain string in the data block.

**Why.**

- *Pasted text is read as Markdown.* In a `comment`, a log line that starts with `#` becomes a heading and indentation is lost. GitHub issue forms have `render` for this. *Occurrences:* before this change, of the 8 `comment` fields in the forms of this repository, the sandbox, and the acceptance repository, 1 takes logs (`logs` of the bug report); the others take prose.
- *The kind was already defined.* SPEC 6.3 states how a code value is normalized, written, and left empty, from captures of a `textarea` with `render`. Only a field that yields it was missing.
- *A property of `comment`, not a field type.* The control and the JSON type are those of a `comment`. A type of its own would be one that the form library does not have, against decision 1.
- *The name `codeLanguage`, not `render`.* It says what the value is. `render` is GitHub's word, and in a definition for the form library it reads as an instruction to the form.
- *The language is required to have a code block*, with `text` for none. The captured layout has an identifier, and GitHub's output without one was not captured.
- *Only the characters of the identifier are checked.* A list of the languages GitHub knows would have to be kept up to date. An unknown one costs the coloring in an issue. *Unverified:* whether GitHub accepts an issue form whose `render` it does not know.
- *No current value in a record form.* Whether a value was changed is decided on its normalized text, which for code also lacks ` ``` `. No form needs it, and it can be added without breaking one.
- *A code value without its code block is read as it is*, in a body without a data block. Such a body is written by hand, and the value is still legible; the form's rules decide whether it passes.

**Verified** on 2026-12-23: the model of GitHub's output, with the same normalization, reproduces every captured section of a `textarea` with `render` byte for byte: white space at the ends, white space only, ` ``` ` and four backticks in the value, a pre-filled value, and empty (`src/github-issue-form.test.ts`). In Chromium, on the sample bug report, a log with an indented first line, a ` ``` ` line, and a line that starts with `#` was typed into `logs`; the prefilled body has it in one ` ```text ` block without the ` ``` ` line, and the issue check passes it.

**Unverified:** Safari, Firefox, and a real phone.

**Revisit if** a form needs a code block whose language the requester chooses.

## 56. One setting lets any choice field take a value that is not in its list

`allowCustomChoices: true` on a `dropdown`, `radiogroup`, `checkbox`, or `tagbox` lets the requester enter a value that is not among the choices. A `tagbox` with it may have no choices at all. With `text`, every combination of one or several values and of choices only, choices or own entries, and own entries only can then be written ([Custom entries](form-definition.md#custom-entries)).

**Why.**

- *Every combination*, asked for by the maintainer on 2026-12-23. Until then, a choice "Other" needed a second field with a condition, and a list of values without a prepared list was a `comment` with one value per line, where a rule could not point at one value. *Occurrences* of such fields: not measured.
- *A setting, not new types.* It answers a third question, independent of the two that decision 54 names, so types would double the table. A field without the setting is unchanged, and so is every issue it has written.
- *The library's name.* The form library has `allowCustomChoices` for a `dropdown` and a `tagbox`, with the same meaning. For a `radiogroup` and a `checkbox` it has another mechanism, the choice "Other" with a text field, which the form site uses for them. A form author writes one name for all four.
- *The entry is the value.* The data block holds the text where the `value` of a choice would be, with no mark. The definition tells which values are choices, and a consumer that does not care reads one string or one array.
- *A text that names a choice is that choice*, by value or label, whatever its letter case. Otherwise `firefox` typed next to the choice `Firefox` would be a second value for the same thing. It also closes a way around a hidden or disabled choice.
- *The layout of an `input` element.* A GitHub issue form has no element that shows a list and also takes a text. The emitted issue form therefore has a text field, and an issue from either form is read alike. GitHub writes an empty `input` as `_No response_`, not as the `None` of a `dropdown`, which could also be an entry.
- *No `, ` in an entry of a list.* It separates the values in the human-readable part, as for the labels of choices. A `tagbox` splits a pasted `a, b` into two entries.
- *Leaving the field keeps the typed text.* The library drops it, and a requester who does not press Enter would lose it without a message.
- *A `regex` validator matches each value of a list on its own.* The library also matches the list as one text joined by commas, which a rule for one value fails as soon as there are two. The form site and the issue check share the replacement (`src/regex-validator.ts`). A field without the setting is affected too: a `checkbox` or a `tagbox` with a `regex` can now pass with several values where it failed.

**Limits that come from the library.** A `checkbox` takes one own entry; a `tagbox` takes any number. The library stores `other` for the choice "Other" and cannot be given another value, so a `radiogroup` or a `checkbox` with the setting must not have a choice with that value (`reserved-choice-value`).

**Considered and left out.**

- Marking the entries that are not choices in the issue: the human-readable part would no longer be what the emitted issue form writes.
- A record field with the setting: an entry selects no record.

**Verified** on 2026-12-23 in headless Chromium: in a `dropdown` and a `tagbox`, an entry added with Enter, by a click, with Tab, and by leaving the field; `a, b` split in a `tagbox`; "Other" in a `radiogroup` and a `checkbox`, and the message for an entry that is a list in a `checkbox`; the prefilled GitHub URL with the values of all five fields; the form reopened with "Edit your answers"; a record form whose current value is not among the choices, with only the changed fields in the issue; the list in Japanese at 360 px wide with touch; and in Arabic (right to left) at 320 px wide nothing scrolls sideways. `src/custom-entries.test.ts` runs the same entries through the form site's model, the issue body, and the issue check.

**Unverified:** Safari, Firefox, a real phone, and reading by a screen reader.

**Revisit if** a form needs several own entries in a `checkbox`, or a consumer needs to tell entries from choices without the definition.

## 57. Dates and numbers are `text` fields with `inputType`

Agreed by the maintainer on 2026-12-23, with decision 55, which has the comparison. This amends decision 24, which left `inputType` out because no consumer needed a typed value.

A `text` field may have `inputType` `date`, `datetime-local`, or `number`, and the first and the last may have `min` and `max`.

**Why.**

- *The control is the reason.* A calendar and a number field prevent mistakes that a `regex` validator only reports. Google Forms, Microsoft Forms, and Typeform have both; a GitHub issue form has neither. *Occurrences:* no form in this repository, the sandbox, or the acceptance repository asks for a date or a number; how often adopters need one is not measured.
- *The library's own properties.* `inputType`, `min`, and `max` have the meaning the library gives them. The other input types (`email`, `url`, `tel`, `time`, and more) change the keyboard of a phone at most, and stay unsupported.
- *A number is a JSON number.* A consumer that compares or adds it need not parse it, and SPEC 6.3 already let a member be a number. The cost is that `1.50` becomes `1.5` and long identifiers lose digits, so the format reference says that numbers are for quantities.
- *A date and time has the requester's UTC offset.* The control gives local time only, and the reader of the issue can be in another time zone. The offset is added when the issue is written, for the date entered, so summer time is right. *Considered:* UTC, which nobody recognizes as the time they entered.
- *Rules read a date and time without the offset.* The form site has none while the requester types, and the rules have to give the same result in the issue check (decision 27). The cost is that two times on either side of a change to or from summer time are compared by the clock. For the same reason `min` and `max` are not supported there: they would have no time zone.
- *No bound relative to today.* The issue check runs later, and again when the issue is edited, so the same issue would pass one day and fail the next.
- *This project checks the notation.* The form library accepts `2026-02-31`, a time of `25:99`, and `abc` as a number (measured with survey-core 3.2.7). The issue check reports these as `invalid-date` and `value-type`.
- *The messages for `min` and `max` name the date as declared.* The library's own name it as "Thu Jan 01 2026".
- *Whole numbers by an `expression` validator.* The library's `step` would need one more property and message for what `{n} % 1 = 0` states.
- *JSON Schema: the type `number` only.* Without it, a form with a schema could not have a number field. `integer`, `minimum`, and `maximum` can be added when a schema needs them.

**Verified** on 2026-12-23 in Chromium with the form "Every input type", in Japanese with the time zone Asia/Tokyo at 1200 px, and in English with America/New_York at 390 px: a date before `min`, a number above `max`, a half number, and a half-typed date are each reported and stop the completion; the time 09:05 on 2026-07-01 is written with `+09:00` and `-04:00`; the issue check passes both bodies.

**Unverified:** the controls of Safari and Firefox, a real phone, and a screen reader.

**Revisit if** an adopter needs a time alone, a bound on a date and time, or a schema with `integer`.

## 58. Files are attached on GitHub's new-issue page, and the issue check accepts them there

Agreed by the maintainer on 2026-12-23, with decision 55, which has the comparison.

A form may have `attachments`, a text that says what to attach. The form site shows it and takes no file. The body ends with a comment line that marks the place, and the issue check accepts attached files after the data block and before the first section.

**Why.**

- *A form cannot upload.* The form site is static and has no GitHub credentials. GitHub's new-issue page takes files, and the requester goes there anyway. *Occurrences:* Google Forms, Microsoft Forms, Typeform, Jira, and GitHub issue forms (`upload`) have a file question, and the sample bug report had nowhere to ask for a screenshot; how often adopters need one is not measured.
- *Without the property, an attached file fails the issue check*, as text after the data block or as a difference between the two parts. That stays so for a form that does not ask for files.
- *A property of the form, not a field.* A field has a value in the data block, a rule, and a place among the other fields. An attachment has none of these: it does not exist until the form is complete.
- *Both ends of the body.* The comment line leads the requester to the end. A requester who drops a file without placing the cursor may get it at the start. Between the sections it would be part of a value.
- *Only references to GitHub's own addresses.* Any other text would be shown in the issue without having gone through the form.
- *Said twice in the form site.* GitHub's page opens in a new tab at once on completion, so what is shown only after completion is easily missed.

**Considered and left out.** A required attachment: the form site cannot see whether a file was attached, so only the issue check could report it, after the issue exists; and an issue written by an agent or a script could rarely pass, because GitHub CLI uploads only images and videos, and only with write access. Listing the files in the data block: GitHub names them only after the body is written. An `upload` element in the emitted issue form ("Syntax for GitHub's form schema", read 2026-12-23): the section it writes is not documented and not captured, so a reader could not tell it from other text.

**Verified** on 2026-12-23 in headless Chromium with the bug report sample, in Japanese at 1200 px and in English at 390 px: the note on the last page and after completion, after "Edit your answers", and after a change of the language; and the body in the prefilled URL, which passes the issue check. That GitHub writes a text file as `[name](https://github.com/user-attachments/files/…)` is in the captures of 2026-11-22 (`fixtures/github-issue-forms/bodies/all-filled.md`). In public issues, found with GitHub's search on 2026-12-23, an image is `<img width="…" height="…" alt="…" src="https://github.com/user-attachments/assets/<UUID>" />` and a video is its address alone. GitHub CLI adds `![<name>](…)` at the end of the body ("Attaching files with GitHub CLI").

**Unverified:** where the new-issue page writes the reference when the cursor was not placed, and whether it puts a line break around it. The reader therefore accepts both ends of the body, with or without a line break.

**Revisit if** a created issue shows another form or place, an emitted issue form needs an `upload` element, or GitHub documents an API that uploads any file to an issue.

## 59. The page says what to paste before it opens GitHub

Agreed by the maintainer on 2026-12-23. Changes decisions 22 and 53 for an issue that is too long for the URL.

Completing the form then copies the body to the clipboard, as before, but does not open the new-issue page. The form's page says that the body has to be pasted on GitHub and how, and has one primary button that opens the new-issue page. Once it is opened, the page is that of decision 53, with the body and its copy control still there.

**Why.**

- *The instruction was behind the page it is about.* The new tab opened over the form's page at once. The requester saw GitHub's page with an empty body field, and the text that says what to do was in the tab they had left. *Occurrences:* not measured.
- *One click more, only in this case.* When the URL fits, nothing is left to do but review, and the page still opens at once.
- *The primary button is not a way to a second issue.* It is there only until the new-issue page has been opened. After that, decision 53 holds unchanged.

**Considered and left out.** Opening the new-issue page after a few seconds: a page that opens by itself while the requester reads is no better than one that opens at once, and a browser may block it.

**Verified** on 2026-12-23 in headless Chromium with the form "Every input type" and a body of 17,000 characters, in English at 1100 px and in Japanese at 360 px wide: completing the form opens no page, puts the body on the clipboard, and moves the focus to the heading; the button opens the new-issue page, also by keyboard, and the page then has no primary button; with a refused clipboard the page says so; and a body that fits still opens GitHub at once.

**Unverified:** Safari, Firefox, a real phone, and reading by a screen reader.

## 60. The requester's input survives a reload, in the browser tab only

Agreed by the maintainer on 2026-12-23.

The form site stores the values and the current page in the browser's `sessionStorage` on every change, and fills the form in with them when its page is loaded again in the same tab. The page then says that earlier input is still there, with a button that clears it. The stored input is removed when the requester is sent to the new-issue page, and stored again if they return to their answers.

**Why.**

- *A long form was lost by one key.* A reload, or opening another page of the site and coming back by its links, emptied it without a warning. *Occurrences:* not measured.
- *`sessionStorage`, not `localStorage`.* It belongs to one tab and ends with it. A shared computer does not keep the input, two tabs can hold two requests, and no rule is needed for when old input expires. The cost is that closing the tab still loses it.
- *Removed once GitHub is opened.* A requester who opens the same form again for a second request would otherwise start with the first one, and could create it twice (decision 53).
- *Only for the same form.* The input is stored with a checksum of the data in the form's page. If the form was changed in between, a stored value may no longer be a choice, or may belong to another question, and the input is dropped.
- *Entered again, not loaded.* The values are set one after another, as the requester did, so that conditions, default values, and the current values of a record follow from them. The library's own way to load data does not tell the record form that a record was selected.
- *A button to clear the form*, because reloading the page was the way to do so.

**Known limits.** Text typed into a list but not added yet is not kept. Every site under the same origin, such as all project sites of one GitHub Pages account, can read the storage while it is open in the same tab; what a requester enters is about to become an issue, so a form is not the place for a secret anyway.

**Considered and left out.** A warning before leaving the page: it stops the requester every time, and the input is still lost.

**Verified** on 2026-12-23 in headless Chromium: the values are back after a reload, and after going to the top page and returning; the button clears them; nothing is stored after GitHub was opened, and the input is stored again after "Edit your answers"; and a record form keeps its page, the changed fields, their marks, and an entry that is not among the choices. `src/kept-input.test.ts` covers conditions that depend on each other, default values, and a changed form.

**Unverified:** Safari, Firefox, a real phone, and reading by a screen reader.

**Revisit if** requesters lose input by closing the tab.

## 61. Comparing a choice field with a value it does not have is a lint warning

Agreed by the maintainer on 2026-12-23.

The linter reports a string or number in a condition or expression that is compared with a field with choices and is not the `value` of any of them (`unknown-choice-value`).

**Why.**

- *It fails silently.* After a choice's `value` is renamed or misspelled in a condition, the field it controls never appears, and no error says so. *Occurrences:* not measured; none in the sample forms.
- *A warning, not an error.* The form still works, and rows of reference data come and go: a condition for a row that is missing today is not a reason to stop the deploy of the site.
- *Compared as the form library compares*, so without regard to case. `contains` on a single choice looks for a part of the value, as the library does.

**Considered and left out.** Values that a condition can never see because of another condition: the linter evaluates nothing.

## 62. The README installs the skill with `npx skills` at a version, and names `gh skill` as the alternative

Agreed by the maintainer on 2026-12-23, except for naming the version, which was found necessary while testing and is proposed with this change.

The README and the setup guide give three ways: `npx skills add aoshimash/rich-issue-forms@v<version>`, `gh skill install aoshimash/rich-issue-forms rich-issue-forms`, and copying the directory from a release tag. The version in the first is the one in `package.json`, and a test compares them.

**Why.**

- *`npx skills` first.* The skill's script needs Node.js, so whoever can use the skill has `npx`. `gh skill` needs GitHub CLI 2.90.0 or later, signed in, and is still a preview ("in preview and subject to change without notice", `gh skill --help`, 2.108.0).
- *No agent in the commands (decision 11).* Both commands ask for the agents and the place when they are run in a terminal. The earlier command named Claude Code.
- *A version in the `npx` command.* `skills` has no notion of a release: without a ref it installs the default branch. The skill's assets and references change only in a release, but its instructions change with the features, so the skill on the default branch can describe features that the programs beside it do not have. On 2026-12-23 it told the agent to set `codeLanguage`, and the linter in its assets rejected that as `unsupported-property`.
- *The skill names the way to update that fits how it was installed.* `npx skills update` stays at the installed ref, so updating is running the install command with the new version.

**Verified** on 2026-12-23 on Linux, with `skills` 1.12.2 and this repository while it was private:

- `npx skills add aoshimash/rich-issue-forms@v2.0.0`, answered in a terminal, installed the skill into `.agents/skills/` of the repository, with a symbolic link in `.claude/skills/`. The files were identical to those of the tag (`diff -r`). With `-g`, it did the same in the home directory, and replaced a skill installed from the default branch.
- Without a ref, it installed the commit at the head of the default branch.
- `npx skills update` left the skill installed at `v2.0.0` as it was. Running the install command with `v2.0.0` over `v1.2.0` replaced the skill, and left no file of `v1.2.0`.
- The skill's script, run through the link in `.claude/skills/`, reported the state of an empty repository and set it up.
- GitHub CLI 2.89.0 has no `gh skill`; 2.90.0 has it. `gh skill install` of 2.108.0, with `--from-local`, put the skill into `.agents/skills/` for Codex, Cursor, Gemini CLI, and GitHub Copilot at project scope, and into `.claude/skills/` for Claude Code.

**Verified** on 2026-12-23, after this repository was made public, on GitHub's Linux, macOS, and Windows runners with Node.js 22 and no credentials for GitHub: `npx skills add aoshimash/rich-issue-forms@v0.2.0`, with the agents and `--yes` given as options, installed the skill of that version.

**Unverified:** an agent product other than Claude Code using the installed skill; `gh skill install` from GitHub with 2.108.0 (the environment of this check refuses the GraphQL API it uses; 2.105.0 did it in decision 44), after this repository is public, or on Windows.

**Considered and left out.**

- *`npx skills add` without a version, with the default branch kept in step with the release.* The command would never change, but every change to the instructions would have to wait for a release or live on another branch.
- *A plugin or package for each agent product.* One more thing to publish per product (decision 11).

**Revisit if** `skills` can resolve the latest release, or `gh skill` leaves preview.

## 63. The folders of the site definition are the menu

**Changed** by [decision 65](#65-the-public-versions-start-at-010): the rule `outdated-layout` and the instructions for moving from `site.yaml` and `forms/` are removed.

Agreed by the maintainer on 2026-12-23.

The site definition is the folder `site`. Each folder in it is a navigation page, with a page file `_page.yaml` that holds the title, the description, and the choices in their order. A form definition is in the folder of one page, the page the form belongs to, and its file name is the form ID. The format is in [site-definition.md](site-definition.md#structure). Releases up to 2.0.0 had one nested file, `site.yaml`, and every form definition in `forms/`.

**Why.**

- *The files show the site.* The maintainer asked for a structure that is as easy to understand as possible. With `site.yaml`, the tree was visible only by reading that file, and `forms/` said nothing about where a form is. Forms will mostly be written by agents, but people still review them in pull requests, where a path now says which page a change is on. *Occurrences:* not measured.
- *One place for each fact.* The folders hold the tree, the identifiers, and which forms exist; the page files hold text and order. An identifier written in a file as well could differ from the name. Before, a form definition's file name could differ from its `formId`, and nothing reported it.
- *A choice still names its target.* Order, label, and description need a place, and a choice can lead to a form of another page. The linter reports a folder or a form that its page does not lead to, so the menu and the folders cannot differ. That stays an error, except for a form that no choice targets at all: opening it only by its URL can be intended, as before.
- *Every file is read or reported.* A form definition in a subfolder of `forms/` was silently ignored. Now a file with another name or extension is an error.
- *`_page.yaml`.* An identifier cannot start with `_`, so the name cannot be a form ID, and it sorts before the forms.
- *One home for a form that several pages lead to, and its trail.* The form still has one file and one URL. Decision 47 showed only the top page on it, because no one of the ways to it stood out. The folder now names one, and the trail follows the folders without an exception. Cost: a requester who came through another page sees a different way back; the trail links are still pages that exist.
- *Form URLs stay `forms/<form-id>/`.* With the page's path in the URL, every existing link would break, and again whenever a form moves. As it is, moving a form breaks nothing.
- *`data/`, `checks/`, `schemas/`, and `cases/` stay outside.* The first three are shared by forms and are not pages, and case files are not published.
- *No support for both layouts.* The linter reports the earlier one as `outdated-layout`. A repository names an exact version (decision 51), so nothing changes for it before its update. Known repositories in the earlier layout besides this one: three, all of the maintainer.
- *The move is instructions for the agent, not a program.* It is needed once per repository, and a program would stay in every later release. It is checked by the linter and the test cases.

**Cost.** The whole menu is no longer in one file. In the sample, the 80 lines of `site.yaml` became three page files. Renaming a form's file now changes its form ID.

**Verified** on 2026-12-23: the site generated from the sample definitions in the new layout is the same, byte for byte, as the one generated from the earlier layout by the release before, except for the trail of `new-environment`, the one form that two pages lead to.

On the same day, copies of the three other repositories were moved as site-definition.md describes, by a script that follows its steps. Their pages were then the same as before, except for the trail of a form that two pages lead to; their 43 test cases passed; and the linter reported nothing about the site definition. In the local preview, in headless Chromium, the menu led to a form three pages down, and moving a form's file to another folder showed `unlisted-form` until it was moved back.

**Unverified:** the move done by an agent that follows the skill; a deployment to GitHub Pages in the new layout.

**Considered and left out.**

- *`site.yaml` kept, with folders inside `forms/`.* The tree would be written twice.
- *The file name checked against `formId`, and nothing else.* The folders would still not show the menu.
- *Order as a number in the name (`01-infrastructure`).* The number would be in the URL, or a second name would have to be derived; inserting a page would rename others.
- *Labels in the target's own file.* A form can have a different label on each page that leads to it, and the sample does.

**Revisit if** menus grow so that the page files are hard to survey, or a form has to belong to more than one page.

## 64. The local preview shows the menu as a tree, and takes comments that the agent reads from a file

Agreed by the maintainer on 2026-12-23. The details below were not discussed one by one and are proposed with this change.

The local preview (decision 11) adds to the pages it serves:

- *A menu map*, at `/_preview/menu`: the navigation pages and the forms as one tree. A form with choices on several navigation pages stands at each of them and names the others; a form without a choice is listed below the tree.
- *Comments.* With `--comments <file>`, the form author selects a part of a page (a field, the title, a choice, a node of the menu map) and writes what should change. The preview appends the comment to the file as one line of JSON, with the form ID, the field's name, or the navigation page's path. It also prints the line.
- *Marks on the fields whose definition changed* since the tab showed the form before.
- *The input stays while the form changes.* Input from another version of the form, which decision 60 drops for a requester, is used in the preview, except choices that no longer exist.

**Why.**

- *Describing a form in text alone is hard for its author.* Saying which part of a page is meant takes a sentence, and the agent can misread it. *Occurrences:* not measured; reported by the maintainer.
- *A file, not a feature of an agent product.* The maintainer requires that this does not depend on one product (decision 11). Every coding agent can read a file, also when the form author runs the preview in their own terminal. Several products let the user select an element in a browser of their own, each in its own way, and only the preview knows which field of the definition an element is.
- *Not a request to the preview, and not an MCP server.* An agent's sandbox can refuse connections, also to its own machine, and an MCP server would have to be set up in each product.
- *Only with `--comments`.* Without a file, nobody would read the comment, so the page does not offer to write one.
- *Comments from the preview's own pages only.* An agent acts on a comment, so another web page must not be able to write one. The preview refuses a comment whose `Origin` is not its own, in addition to the check of `Host` in decision 11.
- *A tree that repeats a form*, not a graph with one node for each form: the lines of a graph cross as soon as a few forms are shared. The map takes its labels from the choices, because they are what the requester reads in the menu.
- *A script of its own* (`preview-page.js`, 11 KB), next to the form site runtime and copied into no form site. In the runtime, every requester would load it.
- *The page does not reload while a comment is being written*, which would lose the comment.

**Considered and left out.**

- *SurveyJS Creator*, the visual editor of the form library's maker. It needs a paid license for each developer, and its [license page](https://surveyjs.io/Licenses) (read 2026-12-23) does not permit distributing it as part of open-source software.
- *[Agentation](https://github.com/benjitaylor/agentation)*, a toolbar for comments on a page. Its license is PolyForm Shield 1.0.0, not an open-source license, and it needs React.
- *Waiting for a comment, so that the agent acts at once.* Products limit how long a command may run, and a loop costs tokens while nothing happens. The form author tells the agent instead.
- *A page that a remote browser can open*, for an agent that runs in the cloud. While commenting, the parts of a page are numbered, so that a screenshot can stand in for it.

**Verified** on 2026-12-23 in headless Chromium on Linux with Node.js 26, on the sample definitions: selecting a node of the map opens the form, and the form's values are still there; comments on a field, a title, a choice, and a node of the map were in the file with the right names; a definition changed while a comment was being written did not reload the page until the comment was sent; after a `dropdown` became a `radiogroup`, the page showed the change with a mark, and kept the values and the page of the form; and the error page offers neither the map nor comments. A test compares the files of a generated site, which contain none of this.

**Unverified:** an agent following the skill's new instructions, with a product other than Claude Code ([decision 67](#67-the-skills-instructions-are-one-file-for-each-operation-and-are-tested-with-agents) tried them with Claude Code); Safari and Firefox; Windows; an agent whose sandbox keeps a temporary directory of its own, which the form author's terminal does not share.

**Revisit if** agents do not read the comments without being told each time, or the agent products agree on a way to pass on a selected element.

## 65. The public versions start at 0.1.0

Decided by the maintainer on 2026-12-23: "Start from 0.1.0." The maintainer also agreed to the way to number versions that start with 0, and to deleting the earlier tags and releases. The removal of the code for earlier versions is proposed with this change.

The first version published for others is 0.1.0. The versions made before it are not continued, and their tags and GitHub Releases are deleted. While the version starts with 0, a breaking change raises the second number, and everything else the third ([RELEASING.md](../RELEASING.md#which-number-to-raise)).

The earlier versions are commits on `main`, which stay:

| Version | Date | Commit |
| --- | --- | --- |
| 0.1.0 (not the public 0.1.0) | 2026-11-22 | `d5d0fca` |
| 0.2.0 | 2026-11-23 | `7a5b1ca` |
| 1.0.0 | 2026-12-05 | `226d530` |
| 1.1.0 | 2026-12-17 | `7a48534` |
| 1.2.0 | 2026-12-23 | `cffbe3c` |
| 2.0.0 | 2026-12-23 | `56d41fa` |

**Why.**

- *Nobody depends on the earlier versions.* Only repositories of the maintainer used them. They were released without a license, and without the license texts of the software in the prebuilt files.
- *0.x says what to expect.* The project went from 1.0.0 to 2.0.0 in 18 days, and the next version would have been 3.0.0. Semantic Versioning describes versions that start with 0 as "for initial development", and proposes 0.1.0 as the first (semver.org, read 2026-12-23).
- *The tags are deleted, not only left behind.* Tools order versions by number. With `v2.0.0` present, Dependabot would propose 2.0.0 to a repository that runs 0.1.0, and GitHub would mark it as the latest release unless told otherwise, which is the one that `gh skill install` takes.
- *The second number for breaking changes only.* Dependency tools read `0.x` versions this way: npm's `^0.2.5` accepts `0.2.6` and not `0.3.0`, because "many authors treat a `0.x` version as if the `x` were the major 'breaking-change' indicator" (README of `semver` 7.8.6). If additions raised it too, the number would not say whether an update needs attention.
- *No code for the earlier versions.* The skill's update replaced files that versions up to 1.2.0 copied into a repository, and the linter reported the layout that versions up to 2.0.0 read. No repository of anyone else can be in either state, and by its number each of these versions is newer than 0.1.0, so the update would refuse it anyway.

**The name `v0.1.0` is used a second time.** The tag of 2026-11-22 has to be deleted before the new one is made: publishing a release from an existing tag would publish the old commit. What can still hold the old tag:

- A clone that fetched it. `git fetch --tags` rejects the new one ("would clobber existing tag") until the old one is deleted there.
- Not GitHub: a tag name is blocked only after an immutable release (GitHub Docs, "Immutable releases", read 2026-12-23), and this repository has never had that setting on.
- Not `npx skills`: version 1.12.2 clones the repository at the tag each time.
- Not a workflow: no repository named `v0.1.0`, which had no actions.

**Considered and left out.**

- *Continuing with 3.0.0.* Correct by the rules, but it presents a project that nobody else has used yet as its third stable generation.
- *Starting at 0.3.0, the first number that was never used.* No tag would be used twice, but the reason for the gap would have to be explained to every reader, and the two old 0.x tags would still have to go.

**Unverified:** Dependabot proposing a version of this project (decision 51).

**Revisit if** a repository of somebody else turns out to run one of the earlier versions.

## 66. The sample forms are tried on the user's computer, and this repository's form site is for debugging

Decided by the maintainer on 2026-12-23: users get a way to try the forms on their own computer at once, instead of a public site that sends trial issues somewhere; a form site for the maintainer's own debugging stays; and issues to this repository are written with GitHub's issue forms, not with rich-issue-forms. The details below were not discussed one by one and are proposed with this change.

- `git clone --depth 1 https://github.com/aoshimash/rich-issue-forms.git && node rich-issue-forms/try.mjs` starts the local preview (decision 11) of the sample forms from the prebuilt files.
- Completing a form there opens a page of the preview with the title and the text of the issue. With `<owner>/<name>`, it opens that repository's new-issue page, as the preview does otherwise. `--show-issue` gives the same page for any definitions.
- The sample definitions and their emitted issue templates are in `sample/`, laid out as the root of a repository that uses rich-issue-forms.
- This repository's workflow still deploys the sample forms on every change to the default branch. The site is for the maintainer to debug with, so the documents do not link to it, and its forms open the new-issue page of the maintainer's private test repository. Anybody can still open the site; whoever completes a form there without access to that repository gets GitHub's 404 page, and no issue is created.
- The issue check workflow is removed here, because no issue written by a form arrives here.

**Why.**

- *Creating a trial issue in somebody else's repository is a hurdle.* The maintainer named this as the reason against a repository for trial issues. It also asks for a repository of one's own before anything can be seen.
- *A page in place of GitHub's, not a preview of the issue in the form.* Everything up to it is what a requester of a real form site goes through, including the paste of a long issue (decision 59). The form site runtime gets the page's address in place of the repository; nothing else in it differs.
- *The text as written, not rendered.* It is what the requester sees on GitHub's new-issue page. Rendering it would need a Markdown library, and would still not be GitHub's.
- *Samples in their own directory.* The emitted templates have to be in `.github/ISSUE_TEMPLATE/` next to the definitions (decision 29), and at the root of this repository they were offered to everybody who opens an issue here. A site whose issues go to another repository no longer needs them at the root.
- *The deploy workflow runs the site generator, not the action.* The action reads the definitions at the root and passes the repository it runs in, which is right for every repository that uses it. `ci.yml` copies `sample/` to the root and runs the actions `check-definitions` and `generate-site`, so both are still tested before a release.

**Considered and left out.**

- *`npx github:aoshimash/rich-issue-forms`.* npm 12 refuses to install from Git unless the user allows it (`allow-git`, by default `none`).
- *An npm package.* One command without Git, but another place to release to. Nothing else needs it (decision 51).
- *A public repository for trial issues.* Decided against by the maintainer, as above.
- *No deployed site.* The maintainer debugs on it.

**Verified** on 2026-12-23 on Linux: `try.mjs` started from outside the repository, without `npm ci`, with Node.js 22.24, 24, and 26. In headless Chromium, the page showed the title and the text of a short issue, and a long issue could be pasted into it; the browser sent no request to another host.

**Verified** on the same day, after this repository was made public, on GitHub's Linux, macOS, and Windows runners with Node.js 22 and no credentials for GitHub: the two commands of the README started the preview, which served a sample form.

**Unverified:** a browser on macOS and Windows; the deployed site with its issues going to the test repository. The emitted template that the bug report form names does not exist there, and what GitHub opens then was not tried.

**Revisit if** users ask for a site to try without a terminal.

## 67. The skill's instructions are one file for each operation, and are tested with agents

Agreed by the maintainer on 2026-12-23: split the instructions, and add test cases that can be run again. The details below were not discussed one by one and are proposed with this change.

- *One skill, four files.* `SKILL.md` has the rules, the choice of the operation, the table of format references, and the table of commands. The steps are in `operations/setup.md`, `operations/update.md`, and `operations/authoring.md`, and the agent reads the one it needs.
- *Test cases* in `evals/`: a request, a repository, the user's answers, checks by a program, and statements to judge from the conversation. [evals/README.md](../evals/README.md) says how to run them.
- *`npm test` checks the instructions' links*, and that the format references, their sections, and the programs that they name exist.

**Why.**

- *`SKILL.md` had grown with every feature*, to 8,529 tokens (counted with `gpt-tokenizer`). The [Agent Skills specification](https://agentskills.io/specification) (read 2026-12-23) recommends less than 5,000 and separate files for the rest. An agent that updates a repository read all steps of authoring.
- *Not three skills.* Setup continues with authoring, and the operations share the script, the programs, and the version. Three skills could be installed at different versions.
- *`operations/`, not `references/`*, which holds nothing but copies of `docs/`; the check of a release reports any other file there.
- *Authoring repeated what the format reference says.* The agent has to read `references/form-definition.md` in full anyway, so the step that maps requirements to it now keeps only what to choose, propose, and tell the form author.
- *Agents had tried the instructions by hand* (decisions 36, 39, and 51), but neither the requests nor what counted as passed was kept, so a change could not be compared with the version before it.
- *Not in CI.* The runs cost tokens, their results vary, and CI would need an account of one agent product.

| Tokens | Before | After |
| --- | --- | --- |
| Setup | 8,529 | about 3,150 |
| Update | 8,529 | about 2,700 |
| Authoring | 8,529 | about 6,600 |

**Considered and left out.** *A framework for such tests*, such as `eval-magic`, or Anthropic's `skill-creator`. The checks here run this project's own programs, and the cases have to work with every agent. *Occurrences* of a framework being missed: not measured.

**Verified** on 2026-12-23 with subagents of Claude Code (Sonnet), which knew nothing but the prompt of the case, on Linux:

- Each of the four cases ran twice with the instructions of release 0.1.0 and twice with the split ones. All checks by the program passed in all 16 runs.
- An agent that did not know the version judged the statements of the 16 conversations. All were true for the split instructions. For the earlier ones, one was false in both runs of `setup`: the questions about the form were not in the first message.
- The two runs of `update` used about 71,000 and 76,000 tokens instead of 86,000 each, and those of `change-form` about 110,000 and 107,000 instead of 119,000 and 116,000, the agent's own overhead included. For the other two cases, two runs of the same version differ by more than the versions do.
- The agents named places that were unclear, and the instructions were corrected. Each case then ran once more and passed. Two sentences were corrected after that: what to commit after setup with a form, and not to wait for an answer after the preview's address.
- Agents followed the instructions about comments on the preview (decision 64): they read the file, handled each comment once, and gave the notice about reference data before writing it. The comments were written to the file by the test, not in a browser.

**Unverified:** an agent product other than Claude Code; other models; whether the split changes how often an agent makes a mistake, which so few runs cannot show.

**Revisit if** an agent does not read the file of the operation, or a fault that a user meets could not have been found with these cases.

## 68. A hidden field holds no value while the form is filled in

Proposed on 2026-12-23 with the correction of two faults that a review of 0.1.0 had found. The maintainer asked for the correction; the details below were not discussed one by one.

- *Hiding a field removes its value at once*, in every form, as decision 46 has it for record forms. Conditions then read what the issue will state.
- *Showing it again gives back what the requester had entered*, without choices that are no longer offered. Not in a record form, where the field starts at its current value.
- *An emptied field holds no value*, not an empty text, and *a text is normalized when the requester leaves its field*, not only on completion.
- *One function gives values to the library without a browser* (`src/assign-values.ts`), for the writer of the issue and for the issue check. It leaves out the UTC offset of a date and time, which no rule reads (decision 57).

**Why.**

- *The form and the issue disagreed about which fields are shown.* The form evaluated conditions on values that the issue does not have: those of hidden fields, removed only on completion, after the last validation. A required field could then appear in the issue that the requester had never seen, and the issue failed the check. In the other direction, a field that waits for a hidden one, the pattern of decision 41, stayed visible with its input, which was then missing from the issue without a message.
- *The writer read a date and time with its offset*, so a field shown under `{start} = '2026-12-24T14:30'` was left out of the issue, and the issue check, which saw no trace of it, passed.
- *An empty text is not the same as no value to the library.* `{count} < 1` is true for a number that was entered and deleted, and false for one never entered. A text of only white space is `notempty` until it is normalized.
- *Occurrences:* not measured. The two faults were found by a review, the others by a test with random forms.

**The property that is tested.** The fields and values that the requester sees when they complete a form are those that the issue states, and the issue passes the issue check. [`src/form-to-check.test.ts`](../src/form-to-check.test.ts) tests it with random forms, conditions, rules, and edits; [`src/record-form.test.ts`](../src/record-form.test.ts) does so for record forms.

**What changes for existing forms.** A field that is always hidden and has a `defaultValueExpression` no longer passes its value on to other fields: a condition or an expression that refers to it reads an empty value. The issue never had that value. In the issue check, only record forms with a condition on a date and time can get another result. A form that uses such a field to calculate another one worked in 0.1.0, so by [RELEASING.md](../RELEASING.md#which-number-to-raise) this is a breaking change, released in 0.2.0.

**Considered:**

- *Removing the values of hidden fields on completion, before the last validation.* The smallest change, and it stops the issues that fail the check. But the form would still change after the requester has finished, and the input of a field that waits for a hidden one would still be lost.
- *Not giving values back.* Simpler, but a choice changed by mistake and changed back would cost the requester their input.
- *Running the issue check in the browser before opening GitHub.* It finds a disagreement but cannot tell the requester what to do about it.

**Verified** on 2026-12-23 in Chromium, with the same forms in release 0.1.0 and with this change: the input under a condition on a date and time, on an emptied number, and on a text of only white space was missing from the issue and is now kept or its field is hidden before completion; the required field that depends on a hidden one is shown and stops the completion.

**Revisit if** a form needs a hidden field that passes a value on, or requesters miss the input of hidden fields after a reload.
