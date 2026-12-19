---
name: linear-triage
description: Research a Linear issue and decide the route. Reads the issue, its comments, related issues and linked specs (read-only), then decides whether it needs a code change (hand off to the ship-feature skill) or only research, a decision or console-only work (write up the findings or a checklist and post them to the issue after the user approves). Asks one question when the route is unclear. Use this whenever the user gives a Linear issue ID or link ("work on MIS-3", "look at this ticket", "what does ENG-42 need?", "research this issue"), even if they don't say "triage".
---

# Linear Triage

Read a Linear issue, decide what kind of work it is, and either hand it to `ship-feature` or post a write-up. **Everything before the approval gate is read-only.** Nothing is written to Linear, the repo or git until the user approves. Once the user approves either route, the issue moves to In Progress (see "Move to In Progress").

## 1. Gather

- `get_issue` with `includeRelations: true`. Note the title, description, estimate, status, labels, project, milestone, parent and linked documents.
- `list_comments` for the discussion. Follow `extract_images` if the description or comments embed screenshots.
- Open the specs the issue links to (repo files, Linear documents, GitHub issues). Don't open private URLs a tool can't reach; say which ones you skipped.
- Check the repo for what already exists on the topic. Don't edit anything.

## 2. Decide the route

| Route | When | Examples |
|---|---|---|
| **Ship** | The issue asks for a change to the repo and has a clear done condition. | New feature, bug fix, refactor, config in code |
| **Research and post** | The issue asks for an answer, an investigation, a decision, or work done outside the repo. | "Compare X and Y", "why does Z fail?", console-only ops, access or account setup |
| **Unclear** | Both fit, a decision is missing, or the done condition can't be told. | "Investigate and fix", a missing name or choice |

For **Unclear**, ask **one** question with the options and your recommendation. Don't guess: a wrong Ship guess creates a worktree and a PR.

If the issue needs research first and code after, take **Research and post**, then offer **Ship** once the findings are approved.

A label such as `research` or `ops` on the issue is a strong hint for **Research and post**, but the description wins when they disagree.

## 3. Report the route

Tell the user, in a short block:

- What the issue asks for, in one or two sentences.
- The route and the reason.
- Anything missing or ambiguous (decisions, access, unreachable links).
- The rough size against the estimate.

## 4a. Route: Ship

State the route and wait for the user's go-ahead. After the go-ahead, move the issue to In Progress, then invoke the `ship-feature` skill with the issue ID, so it reads the spec from Linear and doesn't start from scratch. Don't start planning or branching yourself.

## 4b. Route: Research and post

1. Do the research. Cite where each finding comes from (file, link, comment). Mark anything you couldn't verify.
2. Pick the format that fits:
   - **Findings:** a short answer first, then the evidence, then open questions.
   - **Checklist:** for console-only or ops work. Group steps by phase, use `- [ ]` items, name the exact console path or command, put decisions the user must make at the top, and end with a "Done when" line copied from the issue.
3. Show the draft comment to the user and **wait for approval**. Make requested edits and show it again.
4. After a yes, post it with `save_comment` on the issue, then move the issue to In Progress.
5. Say what was posted, the new status, and what is left for the user.

Never run the work itself when it costs money, changes accounts, or can't be undone (domain purchases, billing, deleting resources, sending messages). Put it on the checklist for the user.

## Move to In Progress

Do this only after the user has approved the route (the go-ahead on Ship, or the yes on the comment).

- If the issue is already started, done or canceled, leave its status alone and say so.
- Otherwise call `list_issue_statuses` for the issue's team to find the status of type `started` that is named In Progress, then set it with `save_issue`. Don't guess the name: teams differ.
- If the user declines the route or the comment, don't change the status.
- Don't change the assignee, labels or description unless the user asks.

## Rules

- No branch, PR or file changes on the research route, unless the user asks for a docs change. Offer it as a follow-up.
- Don't put personal details from the user's account or memory into Linear comments.
- Keep comments short, with the same term for the same thing. Use real newlines, not `\n`.
- If the issue can't be read (not found, no access), stop and say so.
