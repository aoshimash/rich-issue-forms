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

rich-issue-forms is distributed as an [Agent Skill](https://agentskills.io): the directory [`skills/rich-issue-forms/`](../../skills/rich-issue-forms) of a release. Install it in one of three ways; the skill is the same. While rich-issue-forms is private, each way needs a GitHub account that can read it.

The skill goes into one repository or, for all of yours, into your home directory. Installed into a repository, it can be committed, so that everyone who works there has it.

### With `npx skills`

[`skills`](https://github.com/vercel-labs/skills) is a command from Vercel that installs skills for many agents. It needs Node.js 22.20 or later. Run it in the repository:

```sh
npx skills add aoshimash/rich-issue-forms@v2.0.0
```

- **Keep the version.** Without `@v<version>`, the command installs the default branch, whose instructions can describe features that are not released yet.
- **Where it goes.** The command asks for the scope and the agents. In a repository, the skill goes into `.agents/skills/`, which Codex, Cursor, Gemini CLI, GitHub Copilot, and others read, with a link in `.claude/skills/` if you select Claude Code. The command also writes `skills-lock.json`; commit it with the skill.
- **Without questions:** name the agents with `-a` and add `-y`, for example `-a codex -a claude-code -y`. Add `-g` to install into your home directory. The [list of agents](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) has their names and directories.
- **A private repository** is read with your Git credentials, GitHub CLI, or your SSH key.
- **Telemetry.** The command sends anonymous usage data to its maker. Set `DISABLE_TELEMETRY=1` to turn that off.

### With GitHub CLI

`gh skill` needs [GitHub CLI](https://cli.github.com/) 2.90.0 or later, signed in with `gh auth login`. It is a preview feature and can change. In the repository:

```sh
gh skill install aoshimash/rich-issue-forms rich-issue-forms
```

- It installs the latest release. To install another one, add `--pin v<version>`; `gh skill update` then skips the skill.
- **Without questions:** name the agent with `--agent` and the place with `--scope`, for example `--agent codex --scope project`, or `--agent claude-code --scope user` for your home directory. `gh skill install --help` lists the agents.

### Copy the directory

Without either command, copy the directory from a release tag, unchanged. Replace `v<version>` with a tag from the [releases](https://github.com/aoshimash/rich-issue-forms/releases), and run this in the repository:

```sh
git clone --depth 1 --branch v<version> https://github.com/aoshimash/rich-issue-forms.git /tmp/rich-issue-forms
mkdir -p .agents/skills
cp -R /tmp/rich-issue-forms/skills/rich-issue-forms .agents/skills/
```

For Claude Code, use `.claude/skills` instead of `.agents/skills`. For another agent, or for your home directory, see the agent's documentation.

## Set up a repository

In the repository, ask the agent: "Set up rich-issue-forms in this repository." The agent:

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

1. Update the skill, in the way you installed it:
   - `npx skills`: run the [install command](#with-npx-skills) again, with the new version. `npx skills update` stays at the version you installed.
   - GitHub CLI: `gh skill update rich-issue-forms`.
   - Copied directory: delete it, and copy the newer release.
2. In each repository, ask the agent to update rich-issue-forms.

The agent changes the version in the workflows, writes the emitted issue forms again, and changes nothing under `rich-issue-forms/`, except when you update [from 2.0.0 or earlier](#from-200-or-earlier). It then runs the linter and the test cases on your forms and reports what they find; it does not change your definitions to fix a finding. Read the release notes for changes that need action in your definitions. Push the result to the default branch to redeploy the form site.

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
- The version number tells what to expect: only a new major version can stop a form that works, or need changes in your definitions or workflows ([Which number to raise](../../RELEASING.md#which-number-to-raise)). Read its release notes before you merge it.
- If it reports `issue-form-outdated`, the new version writes an emitted issue form differently: ask the agent to write the emitted issue forms again on that branch.
- While rich-issue-forms is private, Dependabot needs access to it: an organization grants it in its settings, and a personal account gives Dependabot a token ([private registries for Dependabot](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/configure-access-to-private-registries)). This has not been tried yet.

### From 2.0.0 or earlier

In `rich-issue-forms/`, these releases read the menu from one file, `site.yaml`, and the forms from `forms/`. Later releases read both from folders that match the menu ([The files you edit](write-forms.md#the-files-you-edit)), and do not read the earlier layout.

- **With the skill:** ask the agent to update the repository. It asks you first, then moves the files. URLs, texts, and existing issues stay as they are.
- **By hand, or in a pull request by Dependabot,** where "Check forms" reports `outdated-layout`: follow [Moving from an earlier layout](../site-definition.md#moving-from-an-earlier-layout).

If a form can be opened from several pages, its page now shows the way to the one page whose folder holds it, instead of only the top page.

### From 1.2.0 or earlier

These releases copied their files into `.github/rich-issue-forms/`. Update the skill, and ask the agent to update the repository: it removes the copied files, and replaces the workflows with ones that run the actions. It asks first, because the repository then depends on the project as described above, and asks again before it deletes a copied file that was changed. The section above applies as well.
