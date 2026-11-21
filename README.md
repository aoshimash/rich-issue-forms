# rich-issue-forms

Request forms on GitHub Pages that create GitHub Issues, for cases GitHub Issue Forms cannot express: validation while typing, branching, completion, multiple pages, and multiple languages.

> **Status: specification stage.** Nothing is implemented yet. See [SPEC.md](SPEC.md).

## What it is

- A static form site, published with GitHub Pages from your repository.
- The requester fills in the form and creates the issue with their own GitHub account. No server, no tokens.
- The issue body has a human-readable part in the format GitHub Issue Forms produce, plus the same input as JSON in a collapsed block for machines.
- A checker applies the same form rules to any issue, however it was created.
- Each form is one YAML file, in the [SurveyJS Form Library](https://github.com/surveyjs/survey-library) definition format.

## What it is not

- It does not turn issues into pull requests. That stays in your repository.
- It is not a policy engine. Form rules catch common mistakes early; your downstream policy has the final say.
- It does not decide what happens when a check fails. The check reports; you choose the reaction.

## How it will be distributed

As an Agent Skill. The skill copies fixed, tested files into your repository and helps you write form definitions. Your repository has no runtime dependency on this project, and updating is optional.

## Before you adopt

Form definitions and reference data are published with the Pages site. Unless your organization publishes Pages privately (GitHub Enterprise Cloud), assume the site is publicly readable, and keep internal information out of it.

## Documents

- [SPEC.md](SPEC.md) — what the project does, for whom, and where it stops
- [AGENTS.md](AGENTS.md) — rules for agents and contributors working in this repository
