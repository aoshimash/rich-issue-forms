# AGENTS.md

Rules for agents and maintainers working in this repository. Everyone else contributes through issues ([CONTRIBUTING.md](CONTRIBUTING.md)).

## Read first

- [SPEC.md](SPEC.md): what the project provides, for whom, and where it stops.
- [docs/decisions.md](docs/decisions.md): technology choices and their reasons.
- [DEVELOPMENT.md](DEVELOPMENT.md): how to build, test, and try a change.
- [RELEASING.md](RELEASING.md), before you choose a version number, make a release or a tag, or turn a linter warning into an error: which changes are major, minor, or patch, and the steps.

## Where things go

- **SPEC.md** states what the project provides. Write it as a description of the product for a reader who knows nothing about how it came to be. No history, no rejected alternatives, no arguments, no circumstances of any particular user or repository.
- **SPEC.md is read by AI agents as well as people.** Use the established technical term where one exists, use the terms defined in its Terminology section with exactly that meaning, and state requirements with RFC 2119 key words. Do not paraphrase a defined term. Why: plain paraphrases leave room for more than one interpretation.
- **docs/decisions.md** holds technology choices and the reasons for them.
- **Format references** (such as [docs/site-definition.md](docs/site-definition.md)) describe the files that form authors edit: structure, rules, and examples. They state the format, not the reasons for it, which go in docs/decisions.md.
- Implementation details (file layout, function names, library APIs, workflow syntax) belong in neither.

## Rules

- **Do not overturn an entry in docs/decisions.md silently.** If you think one is wrong, say so separately, with reasons, and wait for agreement. Why: each entry records a reason; re-deriving it wastes a round trip.
- **Keep "Verified" and "Unverified" apart.** Never write an unverified claim as fact. When you answer an item under "Open questions" in SPEC.md, remove it from the table and record the result and how it was verified. Why: several parts of the design depend on GitHub behavior that is not documented.
- **Check facts about external software against primary sources** (official documentation, actual source files) before writing them into a document, issue, or pull request. Search snippets, blog posts, and model memory are leads, not evidence.
- **The issue is the product.** The project ends when the issue exists and can be checked. Do not add anything that acts on issues afterward.
- **Do not start greedy.** Before adding a feature, option, or recurring cost (CI job, scheduled run, maintained file), state who needs it and how often the problem has actually occurred. If it has not been counted, say "not measured".
- **The issue format is implemented in one place.** The prebuilt files (form site, site generator, linter, issue check) are the only implementation; repositories run them unchanged, through the actions of a release. Why: per-repository variation makes issues from different repositories unreadable by the same tools.
- **No organization-specific names** in any file.

## Conventions

- Documents, issues, pull requests, and code comments: English.
- Commit messages: [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`).
- Pull request titles: no Conventional Commits prefix.
