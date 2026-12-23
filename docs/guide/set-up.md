# Set up rich-issue-forms in a repository

This guide is for the maintainer: the person who adds rich-issue-forms to a repository and keeps it up to date. It walks through installing the skill, setting up a repository, publishing the form site, and updating later. To add forms afterward, continue with [Write and change forms](write-forms.md).

The guides explain how to get things done. What a file may contain, and what each command reports, is defined once in the format references in [docs/](..), and the guides link to them instead of repeating them.

## Before you start

- **The form site is public.** The site definition, the form definitions, the reference data, and the custom checks that forms use are published with the form site. A GitHub Pages site can be read without signing in, even when the repository is private, unless your organization publishes Pages privately (GitHub Enterprise Cloud). Keep internal information out of everything under `rich-issue-forms/`.
- **A private repository needs a paid plan for Pages.** A private repository can publish a Pages site only if its owner is not on GitHub Free or GitHub Free for organizations.
- **rich-issue-forms has to be reachable from your repository.** The workflows run its actions from GitHub. While the project is private, only private repositories of the same owner can use them ([sharing actions from a private repository](https://docs.github.com/en/actions/how-tos/reuse-automations/share-across-private-repositories)). If your repository or organization allows only selected actions, allow `aoshimash/rich-issue-forms/*`.
- **One Pages site per repository.** If the repository already publishes a Pages site, the form site takes its place.
- **Where the agent runs** you need Node.js, git, and a coding agent that can run Agent Skills. The skill is verified with Claude Code on macOS; other agent products and operating systems have not been tried ([SPEC.md, Open questions](../../SPEC.md#12-open-questions)).

## Install the skill

rich-issue-forms is distributed as an Agent Skill: the directory [`skills/rich-issue-forms/`](../../skills/rich-issue-forms) of a release. With [GitHub CLI](https://cli.github.com/), install the latest release for Claude Code, for every project on your machine (`~/.claude/skills/`):

```sh
gh skill install aoshimash/rich-issue-forms rich-issue-forms --agent claude-code --scope user
```

- **Other agents:** change `--agent` (for example `codex`, `cursor`, `github-copilot`); `gh skill install --help` lists them. Use `--scope project` to install into the current repository only.
- **A specific release:** add `--pin v<version>`. `gh skill update` skips a pinned skill.

`gh skill` is a preview feature of GitHub CLI. Without it, copy the directory from a release tag, unchanged. Replace `v<version>` with a tag from the [releases](https://github.com/aoshimash/rich-issue-forms/releases):

```sh
git clone --depth 1 --branch v<version> https://github.com/aoshimash/rich-issue-forms.git /tmp/rich-issue-forms
mkdir -p ~/.claude/skills
cp -R /tmp/rich-issue-forms/skills/rich-issue-forms ~/.claude/skills/
```

Claude Code also loads skills from a repository's `.claude/skills/` (kept out of git); setup and update were verified from both directories, and authoring from `~/.claude/skills/`.

## Set up a repository

In the repository, ask the agent to set up rich-issue-forms (in Claude Code, `/rich-issue-forms set up`). The agent:

1. checks whether the repository already has a Pages site, and warns you about what the form site makes public;
2. asks whether to install the issue check workflow, which checks every issue when it is opened or edited and shows the result in the run's summary ([Read and check issues](read-issues.md#check-issues));
3. writes the workflows, and a starting site definition with an example form;
4. runs the linter on the definitions.

It never changes repository settings, commits, or pushes on its own. When it is done:

1. On GitHub, open **Settings → Pages** of the repository, and under **Build and deployment**, set **Source** to **GitHub Actions**.
2. Commit the files that setup wrote and push them to the default branch. The workflow "Deploy form site" generates and publishes the form site. It deploys only from the default branch.
3. If the workflow ran before Pages was enabled, its deploy job fails: re-run the failed jobs, or run the workflow from the Actions tab.
4. Open the site's URL, shown in **Settings → Pages** and on the workflow run. The top page leads to the example form; replace it with your first real form ([Write and change forms](write-forms.md)).

## What is in the repository

| Path | Whose | What it is |
| --- | --- | --- |
| `rich-issue-forms/` | Yours | The site definition, form definitions, reference data, custom checks, and test cases. You and the agent edit these ([Write and change forms](write-forms.md#the-files-you-edit)) |
| `.github/workflows/rich-issue-forms-*.yml` | Yours | The workflow that deploys the form site, the workflow that checks the forms in a pull request, and the issue check workflow if you chose it. The skill writes them at setup; later, update changes only the version they name |
| `.github/ISSUE_TEMPLATE/rich-issue-forms-*.yml` | Written by a command | GitHub issue forms emitted from form definitions that opt in ([Offer a form on GitHub's new-issue page](write-forms.md#offer-a-form-on-githubs-new-issue-page)) |
| `.github/ISSUE_TEMPLATE/rich-issue-forms-*.md` | Written by a command | Issue templates with the labels, assignees, and type that a form sets ([Set labels, assignees, and a type](write-forms.md#set-labels-assignees-and-a-type)) |

## What the repository depends on

The workflows run the actions of the project `aoshimash/rich-issue-forms`, at the version after the `@`:

```yml
- uses: aoshimash/rich-issue-forms/actions/generate-site@v<version>
```

- **Nothing changes on its own.** A new release is used only after the version in the workflows changes.
- **If the project cannot be reached,** the published form site keeps working, because it loads nothing from the project. Deploying it again, the check of a pull request, and the issue check fail until the project is back.
- **What the actions may do.** Their jobs can read the repository, and nothing else: they have no secret and no write permission. They do produce the form site that is published, so a version you do not trust could publish something else. The job that writes to GitHub Pages runs only GitHub's own action.
- **To rule out a moved tag,** name the commit of a release instead of its tag, with the tag in a comment: `@<commit> # v<version>`. Dependabot keeps both up to date; the skill's update leaves such a line to you.

## Update

With the skill:

1. Update the skill: `gh skill update rich-issue-forms`, or copy the newer release as above.
2. In each repository, ask the agent to update rich-issue-forms.

The agent changes the version in the workflows, writes the emitted issue forms again, and never changes anything under `rich-issue-forms/`. It then runs the linter and the test cases on your forms and reports what they find; it does not change your definitions to fix a finding. Read the release notes for changes that need action in your definitions. Push the result to the default branch to redeploy the form site.

With Dependabot, which opens a pull request for each new version, add the actions to `.github/dependabot.yml`:

```yml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    groups:
      rich-issue-forms:
        patterns: ["aoshimash/rich-issue-forms*"]
```

- The workflow "Check forms" runs the new version on your forms in that pull request.
- If it reports `issue-form-outdated`, the new version writes an emitted issue form differently: ask the agent to write the emitted issue forms again on that branch.
- While rich-issue-forms is private, Dependabot needs access to it: an organization grants it in its settings, and a personal account gives Dependabot a token ([private registries for Dependabot](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/configure-access-to-private-registries)). This has not been tried yet.

### From 1.2.0 or earlier

These releases copied their files into `.github/rich-issue-forms/`. Update the skill, and ask the agent to update the repository: it removes the copied files, and replaces the workflows with ones that run the actions. It asks first, because the repository then depends on the project as described above, and asks again before it deletes a copied file that was changed.
