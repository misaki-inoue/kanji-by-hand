---
name: review-gate
description: Independent pass/fail check of whether a branch is ready to go up for human review. A fresh subagent that didn't write the code (Opus, or Fable in critical mode) re-runs the build and tests, checks every Definition of Done item for evidence, checks that every review finding was fixed or dismissed for a sound reason, re-scans for leaked secrets, and looks for scope creep and leftovers, then returns PASS, FAIL or NEEDS-HUMAN with the blocking items. When the branch has a PR, that subagent posts its full report as a PR comment. Use this at the end of review-fix-loop, before marking a PR ready, or whenever the user asks "is this ready?", "gate this", "can this be merged/reviewed?".
---

# Review Gate

A yes/no check on whether a branch is ready for a human reviewer. It is run by a **fresh subagent**, not by whoever wrote or fixed the code, so it isn't grading its own work. It **doesn't edit code**. It only reports: to `gate.md` and, when the branch has a PR, in a PR comment that it posts itself.

## Inputs

- Base and head (default `origin/<default branch>` and `HEAD`)
- Definition of Done (from the caller, the PR body or a brief). If there's none, say so in the verdict; the gate then judges correctness and hygiene only.
- Build/test/lint commands
- `TOOLS`: absolute path of the `.claude` folder holding `hooks/no-new-comments.py` and `skills/ship-feature/scripts/leak-scan.sh`
- Mode: standard or critical
- The review log (`review-log.md`) if one exists
- PR number, if the branch has one (from the caller or `gh pr view --json number`)
- Notes folder for the output (default: the folder holding the review log, or `$(cd "$(git rev-parse --git-common-dir)" && pwd)/review-gate/`)

## Run it

Start one `general-purpose` subagent with `model: "opus"` (`"fable"` in critical mode, or when the user asks for the strictest check), in the foreground (you need its verdict next). If Fable is unavailable (for example, out of credits), use Opus instead, tell the user, and set "Gate model" below to say so. Use absolute paths. Prompt:

```
You are the review gate for a code branch. Decide whether it is ready for a human
reviewer. You did not write this code. Be skeptical and check things yourself;
don't trust claims in the log or commit messages without looking.

Do NOT modify, stage, commit or push anything in the repo. Apart from writing your
report files and posting the one PR comment described at the end, read and run
commands only.

Repo: <absolute path to worktree>
Diff: git diff <base>...<head>   (also: git log --oneline <base>..<head>)
Definition of Done:
<items, or "none provided">
Build/test/lint commands: <commands>
Review log: <absolute path, or "none">
PR: <number, or "none">
Gate model: <model used; add "Fable unavailable" if it is a fallback>
Leak scan: bash <TOOLS>/skills/ship-feature/scripts/leak-scan.sh <base>..<head>
Comment check: python3 <TOOLS>/hooks/no-new-comments.py --range <base>..<head>

Check every item. Each is PASS, FAIL or N/A with evidence:

1. Build and tests: run them yourself now. Paste the result line(s).
2. Definition of Done: for each item, point to the code (file:line), test, or
   command output that shows it is met. Unverifiable = FAIL, not PASS.
3. Review findings: every "important" finding in the log is either fixed (look at
   the code at that spot now) or dismissed with a reason you agree with. A
   dismissal you disagree with is FAIL; one that is a judgment call is NEEDS-HUMAN.
4. Correctness spot check: read the diff for bugs the review may have missed,
   especially edge cases, error paths and state handling. Only report what you
   can describe with a concrete failure scenario.
5. Leaks and security: the leak scan exits 0 and every WARN line it prints is
   harmless; no secrets, personal data, private URLs or local paths in the diff,
   commit messages or test fixtures.
6. No new comments: the comment check exits 0. The house rule is no new code
   comments or docstrings; only tool directives (eslint-disable, @ts-expect-error,
   noqa, ...) are allowed. Any reported comment is FAIL.
7. Scope and hygiene: no changes unrelated to the DoD, no debug output, stray
   TODOs, commented-out code, committed build output, or lockfile churn
   without a dependency change.

Verdict:
- PASS: every item is PASS or N/A.
- FAIL: at least one item fails and the fix is clear.
- NEEDS-HUMAN: something needs a person's decision (ambiguous DoD, a judgment-call
  dismissal, a trade-off), and nothing else fails.

Write the report to <notes>/gate.md in this format and also return it:

# Gate: PASS | FAIL | NEEDS-HUMAN
## Blocking
- <item #> <file:line>: <problem>, <what would fix it>
## Non-blocking notes
- …
## Checks
| # | Check | Result | Evidence |

Then, if there is a PR, post your report on it yourself:
1. Write <notes>/gate-comment.md: the full report above, with the line
   "Commit checked: <full SHA of head>" and the "Gate model" line under the title, followed by a
   "## Review findings" table of every finding in the review log (file:line,
   severity, finding, decision, fix commit or dismissal reason).
2. The comment is published, so clean it first. Use repo-relative paths, and
   remove home-directory paths, email addresses, secret values, private URLs and
   quotes from private specs. Search the file for $HOME and for the output of
   `git config user.email`; there must be no matches.
3. gh pr comment <number> --body-file <notes>/gate-comment.md
Post a new comment on every run, whatever the verdict, and don't edit earlier
ones. Return the comment URL, or the reason it wasn't posted.
```

## After the verdict

Read `gate.md` and pass the verdict, blocking items and comment URL to the caller or user unchanged. If the comment wasn't posted, say so; don't write a replacement yourself. Don't overrule the gate yourself. If you think it's wrong, say why and let the user decide.
