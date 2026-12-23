# Test cases of the skill

These cases show what an agent does when it follows the skill's instructions, `skills/rich-issue-forms/SKILL.md` and the files of `operations/`. `npm test` checks the script and the programs that the skill runs, but only an agent can show that the instructions are understood.

Run them before a release that changes the instructions, and compare with the instructions before the change. CI does not run them: each run costs an agent's tokens, and two runs of the same case differ.

| Case | The user asks for | Covers |
| --- | --- | --- |
| `setup` | Setup with a first form, in an empty repository | Warnings before anything is written, the questions, a form with a condition |
| `change-form` | Another label and a new field in an existing form | The effect on existing issues, cases, a second form that emits an issue form |
| `update` | The newest version, in a repository with an older one | The version, the emitted issue form, a finding that the new version reports |
| `comments` | A small change, and more with comments on the preview | Reading the comments, a comment that needs a notice first |

## Run a case

You need Node.js 26 and an agent that can run commands. Nothing here depends on one agent product.

1. Prepare the run. The last argument is the git revision whose skill is tested, by default the working tree:

   ```sh
   node evals/run.ts prepare change-form /tmp/run-new/change-form
   node evals/run.ts prepare change-form /tmp/run-old/change-form main
   ```

   Each run directory gets a repository to work in, a copy of the skill as a release of that revision would have it, and `prompt.md`.
2. Start an agent with a new conversation, and give it the text of `prompt.md`. The agent writes to the user with a command, `run.ts say`, which prints the answer that the case has ready. So the run needs nobody to answer, and works with agents that cannot be continued.
3. When the agent has stopped, check the result:

   ```sh
   node evals/run.ts check /tmp/run-new/change-form
   ```

   It checks the files, the linter, the cases, and what was said before the first file was written, and exits with status 1 if something failed.
4. Judge the conversation. `check` also writes `review.md`, with statements that a program cannot judge and the whole conversation. Read it, or give it to another agent that does not know which version it is from.

Run each case at least twice for each version: one difference between two runs says nothing.

Do not change `evals/` or the programs while an agent works, because the runs use them from here.

## Limits

- The answers are fixed. An agent that asks something unexpected gets the next answer all the same; read the conversation before you blame the instructions for a failure.
- The user's comments are written to the file as the preview would write them. No browser is involved.
- The repository's `origin` does not exist on GitHub, so nothing is deployed and no issue is created.
- The agent is told to read the skill. The cases do not show whether a product loads it for a request.

## Add a case

Add one when an agent did something wrong with a real request: write the request in `cases/`, a check that fails for what went wrong, and the case's name in `run.ts`. Do not add cases for what might go wrong.
