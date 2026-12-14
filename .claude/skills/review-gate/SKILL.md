---
name: review-gate
description: Independent pass/fail check of whether a branch is ready to go up for human review. A fresh subagent that didn't write the code (Opus, or Fable in critical mode) re-runs the build and tests, checks every Definition of Done item for evidence, checks that every review finding was fixed or dismissed for a sound reason, re-scans for leaked secrets, and looks for scope creep and leftovers, then returns PASS, FAIL or NEEDS-HUMAN with the blocking items. Use this at the end of review-fix-loop, before marking a PR ready, or whenever the user asks "is this ready?", "gate this", "can this be merged/reviewed?".
---

# Review Gate

A yes/no check on whether a branch is ready for a human reviewer. It is run by a **fresh subagent**, not by whoever wrote or fixed the code, so it isn't grading its own work. It **doesn't edit files**. It only reports.

## Inputs

- Base and head (default `origin/<default branch>` and `HEAD`)
- Definition of Done (from the caller, the PR body or a brief). If there's none, say so in the verdict; the gate then judges correctness and hygiene only.
- Build/test/lint commands
- `TOOLS`: absolute path of the `.claude` folder holding `hooks/no-new-comments.py` and `skills/ship-feature/scripts/leak-scan.sh`
- Mode: standard or critical
- The review log (`review-log.md`) if one exists
- Notes folder for the output (default: the folder holding the review log, or `$(cd "$(git rev-parse --git-common-dir)" && pwd)/review-gate/`)

## Run it

Start one `general-purpose` subagent with `model: "opus"` (`"fable"` in critical mode, or when the user asks for the strictest check), in the foreground (you need its verdict next). Use absolute paths. Prompt:

```
You are the review gate for a code branch. Decide whether it is ready for a human
reviewer. You did not write this code. Be skeptical and check things yourself;
don't trust claims in the log or commit messages without looking.

Do NOT modify, stage, commit or push anything. Read and run commands only.

Repo: <absolute path to worktree>
Diff: git diff <base>...<head>   (also: git log --oneline <base>..<head>)
Definition of Done:
<items, or "none provided">
Build/test/lint commands: <commands>
Review log: <absolute path, or "none">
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
```

## After the verdict

Read `gate.md` and pass the verdict and blocking items to the caller or user unchanged. Don't overrule the gate yourself. If you think it's wrong, say why and let the user decide.
