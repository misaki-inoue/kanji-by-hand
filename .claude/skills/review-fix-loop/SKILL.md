---
name: review-fix-loop
description: Repeatedly review a branch's changes, have an Opus triager check each finding against the code, have Sonnet fix the real ones in small commits (no new code comments), and review again until nothing important is left or the round limit is hit, then hand the result to the review-gate skill for an independent pass/fail verdict. Use this when the user wants a branch or PR reviewed and fixed until it's clean ("review and fix", "loop on review until it passes", "get this PR ready", "clean up the review findings"), and as stage 8 of ship-feature. For a one-off review without fixes, use code-review instead.
---

# Review → Fix Loop

Reviews a branch, fixes what's real, and repeats until the review comes back clean or the round limit is reached. Ends with the `review-gate` skill.

| Role | Who |
|---|---|
| Reviewer | the `code-review` skill |
| Triage (is each finding real?) | you if you're running on Opus or Fable; otherwise a `general-purpose` subagent with `model: "opus"` |
| Fixer | `feature-implementer` subagent (Sonnet); Opus if Sonnet fails the same fix twice |
| Gate | `review-gate` skill: Opus, or Fable in critical mode |

## Inputs

Take these from the caller (ship-feature passes all of them) or work them out:

- **Base and worktree**: default base `origin/<default branch>`. Run `git fetch origin` first.
- **Definition of Done**: from the caller, the PR body (`gh pr view --json body`), the Linear issue named in it (`Closes MIS-<n>`: its `Done when` list and `Review` line, via `get_issue`) or the user. If there's none, the gate judges correctness only; say so.
- **Build/test commands**: from CLAUDE.md, README, package scripts or CI workflows.
- **Notes folder**: default `$(cd "$(git rev-parse --git-common-dir)" && pwd)/review-fix-loop/<branch with / replaced by ->/`.
- **TOOLS**: the absolute path of the `.claude` folder that holds `hooks/no-new-comments.py` and `skills/ship-feature/scripts/leak-scan.sh`.
- **Mode**: standard or critical (sets the gate's model).
- **Max rounds**: default 3.
- **PR number**: from the caller or `gh pr view --json number`; none if the branch has no PR.

This skill commits but does **not push**; the caller pushes. When run on its own, finish by telling the user the commits are local and offer to push. Before pushing, run the range checks and a `security-review`.

## Each round

### 1. Review

Run the `code-review` skill at level `high` (`medium` for diffs under about 100 lines). Don't use `max` or `ultra` unless the user asked for them. From round 2 on, list the findings already fixed or dismissed so they aren't repeated.

Also run `python3 $TOOLS/hooks/no-new-comments.py --range <base>..HEAD`. Every comment it reports is a finding.

If `code-review` isn't available, start a `general-purpose` subagent with `model: "opus"` to review `git diff <base>...HEAD` for correctness bugs, missed edge cases, error handling, security and departures from the repo's conventions. Each finding needs file:line, severity (important / nit) and a concrete failure scenario.

### 2. Triage (Opus)

Reviewers are sometimes wrong. For each finding, read the code before deciding, and check it against the DoD:

- **Fix**: real, and in scope. Write a precise fix instruction: file, what is wrong, what correct behavior looks like.
- **Dismiss**: not a real problem. Give the reason and the code that shows it.
- **Defer**: real but outside this branch's scope. Note it as a follow-up.
- **Ask**: needs a human decision. Collect these into one `AskUserQuestion` call.

Also check each DoD item: a DoD item with no evidence in the code is a **Fix** finding.

Nits get fixed only when they're cheap and clearly better.

### 3. Fix (Sonnet)

Group the Fix findings by file or concern. For each group, one at a time:

1. Dispatch a `feature-implementer`: the worktree path, the fix instructions from triage, and the build/test commands. Say it's a review fix and should change only what the instructions say.
2. Check `git diff`: did it fix what was asked, and nothing else? Send it back once if not; then escalate to `model: "opus"`.
3. Stage files by name. Run `python3 $TOOLS/hooks/no-new-comments.py --staged` and `bash $TOOLS/skills/ship-feature/scripts/leak-scan.sh`, and fix anything they block.
4. Commit, with a message that says what was wrong.

### 4. Log

Append the round to `<notes>/review-log.md`:

```markdown
## Round N: <date>, <review level>
| # | file:line | severity | finding | decision | commit / reason |
```

### 5. Decide whether to go again

Stop looping when the round found no new important findings, the max round count was reached, or a finding came back after it was fixed. In that last case, mark the finding **Ask**: either the fix was wrong or the reviewer disagrees with a deliberate choice. Otherwise run the next round.

## Gate

Run the `review-gate` skill with the base, worktree, DoD, build/test commands, `TOOLS`, mode, PR number and `<notes>/review-log.md`. The gate agent posts its report and the review findings as a PR comment.

- **PASS**: done.
- **FAIL** with rounds left: treat its blocking items as Fix findings (they've already been judged, so skip triage), do one more round, and run the gate again. Run the gate at most twice.
- **FAIL** with no rounds left, or **NEEDS-HUMAN**: stop and show the user the blocking items.

## Report

Rounds run; findings fixed / dismissed / deferred / waiting for an answer (counts, plus the one-line reason for each dismissal); commits made; which fixes needed Opus; and the gate verdict with the path to `gate.md` and the PR comment URL.
