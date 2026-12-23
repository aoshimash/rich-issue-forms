# Security policy

## Report a vulnerability

Do not describe a vulnerability in a public issue. [Report it privately on GitHub](https://github.com/aoshimash/rich-issue-forms/security/advisories/new), where only you and the maintainer can read it.

Say which version you use, what an attacker can do, and the steps that show it. A form definition or an issue body that triggers the problem helps most.

## Which versions get fixes

Only the latest release. A fix is published as a new release, and [Update](docs/guide/set-up.md#update) says how to move to it.

## What to report

Examples of vulnerabilities in this project:

- An issue body, or input typed into a form, that runs code in the issue check or in someone else's browser.
- A form site that sends a requester's input anywhere other than the new-issue page of its repository.
- An action that needs, or uses, more than permission to read the repository.

These are known and by design ([Trust and visibility](SPEC.md#8-trust-and-visibility)):

- The definitions and data of a form site are public, unless GitHub Pages publishes the site privately.
- Anyone can write an issue without the form. The issue check finds those that break the form's rules.
- A custom check is JavaScript of the repository that uses it, and runs with whatever the page or the job can reach. Review it like any other code.
