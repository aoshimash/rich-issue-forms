# AGENTS.md

Rules for agents and contributors working in this repository.

## Read first

[SPEC.md](SPEC.md) is the source of truth for scope and decisions. Read it before proposing or changing anything.

## Rules

- **Do not overturn a decision in SPEC.md section 6 silently.** If you think one is wrong, say so separately, with reasons, and wait for agreement. Why: each decision records a rejected alternative; re-deriving it wastes a round trip.
- **Keep "Verified" and "Unverified" apart.** Never write an unverified claim as fact. When you verify an item from SPEC.md section 12, move it and record how it was verified. Why: several design choices depend on GitHub behavior that is not documented.
- **Check facts about external software against primary sources** (official documentation, actual source files) before writing them into a document, issue, or pull request. Search snippets, blog posts, and model memory are leads, not evidence.
- **Stay within scope.** Work ends at "the issue exists" and "the issue can be checked". Do not add issue-to-pull-request automation, policy engines, or reactions to check results.
- **Do not start greedy.** Before adding a feature, option, or recurring cost (CI job, scheduled run, maintained file), state who needs it and how often the problem has actually occurred. If it has not been counted, say "not measured".
- **The issue body format is implemented in one place.** The fixed files bundled with the skill (form page, checker, workflows) are the only implementation; adopting repositories copy them unchanged. Why: per-repository variation breaks downstream parsers.
- **No organization-specific names.** This repository will be published as open source.

## Conventions

- Documents, issues, pull requests, and code comments: English.
- Commit messages: [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`).
- Pull request titles: no Conventional Commits prefix.
- SPEC.md describes what and for whom. Implementation details (file layout, function names, library APIs, workflow syntax) do not belong there.
