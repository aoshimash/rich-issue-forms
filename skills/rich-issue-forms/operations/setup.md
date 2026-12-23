# Setup

Steps 1 and 2 find out what you can yourself. Then send the maintainer one message with the questions they leave open and with steps 3 and 4, and write nothing before the answers.

1. **Check that the repository can use the actions.** Run `gh api repos/aoshimash/rich-issue-forms --jq .visibility`.
   - `public`: every repository can use them.
   - `private`: only private repositories of the same owner can. Run `gh api repos/<owner>/<repo> --jq .visibility` for this repository. If it is not private or has another owner, tell the maintainer that the workflows cannot run here yet, and stop. Otherwise, ask the maintainer whether **Settings → Actions → General → Access** of aoshimash/rich-issue-forms allows repositories of the same owner; without it, every workflow run fails with "repository not found".
   - HTTP 404: this account cannot see the project. Say so, and ask the maintainer whether the repository can use its actions.
   - No answer to one of the commands (`gh` is missing, or the request is refused): ask the maintainer for what it would have told you.

2. **Find out whether the repository already has a GitHub Pages site.** Run `gh api repos/<owner>/<repo>/pages`: HTTP 404 means no site; a JSON response means a site exists (`build_type: legacy` is published from a branch, `workflow` by a GitHub Actions workflow). With any other result, or without `gh`, ask the maintainer to look at **Settings → Pages** of the repository. Also look for workflows in `.github/workflows/` that use `actions/deploy-pages`.

3. **Warn the maintainer**, and ask them to confirm that they want to continue. If they do not, stop without writing anything.
   - Always: "The form site publishes the site definition, the form definitions, the reference data, and the custom checks that forms use. A GitHub Pages site is publicly accessible without signing in, even when the repository is private, unless it is published privately, which requires an organization account on GitHub Enterprise Cloud. Treat everything under `rich-issue-forms/` as public. A private repository can publish a Pages site only if its owner is not on GitHub Free or GitHub Free for organizations."
   - Always: "The workflows run code of the project aoshimash/rich-issue-forms, at the version they name, with read access to this repository's contents. If that project is unavailable, the published form site keeps working, but it cannot be deployed again and issues are not checked until it is back."
   - If the repository already has a Pages site: "A repository has one Pages site, and the form site has to share it. The deploy workflow publishes only the generated form site, and the Pages source must be GitHub Actions, so deploying the form site takes the place of what is published now."

4. **Ask whether to install the issue check workflow.** Say what it is: a workflow that runs the issue check on every issue when it is opened or edited, against the definitions on the default branch, and shows the result in the run's job summary. It only reports; it does not comment on, label, or close issues. It runs the custom checks that forms use, which are repository code, with read access to the repository's contents and a 10-minute time limit. Wait for a yes or a no.

5. **Install.** Run `SCRIPT setup --issue-check-workflow yes` or `SCRIPT setup --issue-check-workflow no`, as the maintainer answered. It writes the workflow that deploys the form site, the workflow that checks the definitions in a pull request, and the issue check workflow, if chosen. If `rich-issue-forms/` does not exist, it also writes starting definitions: the top page, `rich-issue-forms/site/_page.yaml`, and an example form that it leads to, `rich-issue-forms/site/example.yaml`.

6. **Check the definitions.** Run `LINT` (the table in `SKILL.md`). It must exit with status 0 and print nothing. If it reports findings in definitions that existed before setup, show them to the maintainer; do not change the definitions.

7. **Tell the maintainer what to do next**, in this order:
   1. In the repository on GitHub, open **Settings → Pages**, and under **Build and deployment**, set **Source** to **GitHub Actions**.
   2. Commit the files that setup wrote, and those of the form if you have written one, and push them to the default branch. The workflow "Deploy form site" (`.github/workflows/rich-issue-forms-deploy.yml`) then generates and publishes the form site. It deploys only from the default branch.
   3. If the workflow ran before Pages was enabled, its deploy job fails; re-run the failed jobs, or run the workflow manually from the Actions tab.
   4. The site's URL is shown in **Settings → Pages** and on the workflow run. If the example form is still there, also say that the top page leads to it, and that the first real form should replace it.
   5. If the repository or its organization allows only selected actions, `aoshimash/rich-issue-forms/*` has to be one of them (**Settings → Actions → General**).

8. **Report** the installed version, whether the issue check workflow was installed, and the files written, as `SCRIPT` printed them, without the example form if you have replaced it.
