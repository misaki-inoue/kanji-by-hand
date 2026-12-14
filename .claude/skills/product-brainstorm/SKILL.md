---
name: product-brainstorm
description: Brainstorm a product idea end to end. Asks clarifying questions about the goal, has several Opus subagents draft at least three different implementation plans, has Sonnet subagents look up current prices for the services each plan uses, has an evaluator (Fable for important decisions, Opus for quick ideas) compare the plans (pros/cons, cost analysis, effort estimates), and has a Sonnet subagent write the final recommendation report. Use this whenever the user wants to brainstorm, explore, scope or compare ways to build a product, app, feature or service ("I have an idea for…", "how could we build…", "what are our options for…", "help me think through this product"), even if they don't say "brainstorm". For a quick, time-boxed mockup or prototype, use mockup-brainstorm instead.
---

# Product Brainstorm

This skill takes a rough product idea through five stages, plus an optional sixth that publishes the chosen plan to Linear. Each stage uses the model that suits it:

| Stage | Who | Output |
|---|---|---|
| 1. Clarify the goal | You (main agent) + the user | `brief.md` |
| 2. Draft implementation plans | ≥3 **Opus** subagents, in parallel | `plan-1.md`, `plan-2.md`, `plan-3.md`, … |
| 3. Look up prices | 1 **Sonnet** subagent per plan, in parallel | `pricing-1.md`, `pricing-2.md`, … |
| 4. Evaluate the plans | 1 **Fable** subagent (full mode) or **Opus** subagent (lite mode) | `analysis.md` |
| 5. Write the final report | 1 **Sonnet** subagent | `report.md` |
| 6. Publish to Linear (optional, after the user picks a plan) | You | a Linear project, milestones and issues |

The stages hand work to each other through files, not through your memory of them. That way each subagent gets the full text, nothing gets lost in a summary, and the user keeps every intermediate result.

## Workspace

Create `./product-brainstorm/<slug>/` in the current working directory. `<slug>` is a short kebab-case name for the idea, such as `pet-sitting-marketplace`. If the folder already exists, add a date suffix so you don't overwrite an earlier session. Use absolute paths in every subagent prompt.

## Stage 1: Clarify the goal

Each later stage depends on a clear brief. Vague goals produce three plans that look the same and an analysis full of guesses. So start by asking questions.

1. Read what the user has already said. Don't ask again about anything they've already answered.
2. Ask about the gaps with `AskUserQuestion`: 1–4 questions per call, with concrete options and an "Other" choice. Ask a second round only if the answers leave something important unclear. Two rounds are usually enough. The topics that matter most:
   - **Problem and goal**: what problem this solves and what success looks like (metrics, outcome)
   - **Target users**: who they are and how many (rough scale)
   - **Constraints**: budget range, deadline or time to launch, team size and skills, required or forbidden technologies, regulatory concerns
   - **Scope**: whether this is an MVP or prototype, a production launch, or an internal tool, and what is explicitly out of scope
   - **Priorities**: which matters most among speed, cost, quality and scalability, and how much risk the user accepts
   - **Stakes**: whether this is a quick exploration or a decision that matters (real money, time or a commitment depends on it). This sets the mode:
     - **Lite**: quick, low-stakes ideas. Opus runs the evaluation.
     - **Full**: decisions that matter. Fable runs the evaluation.

     If the user doesn't say, use **full** when the brief mentions real budget, a launch, investors or a team commitment. Otherwise use **lite**. Tell the user which mode you picked and that they can switch.
3. Write `brief.md` with these sections: Problem, Goal & success metrics, Target users, Constraints, Scope / non-goals, Priorities, Mode (lite/full), Open assumptions. List any assumptions you made so the later stages and the user can see them.
4. Show the user a 3–5 line summary of the brief, including the mode, and continue. Pause only if something in it is still a real open question.

## Stage 2: Draft implementation plans (Opus, in parallel)

Start **at least 3** subagents in a **single message** so they run at the same time. Use `subagent_type: "general-purpose"` (it can write files) and `model: "opus"`.

Three planners given the same brief tend to produce the same plan. To get real alternatives, give each one a different **strategic angle**. Choose angles that fit this brief. A good default set:

1. **Lean / fastest to value**: buy, integrate and use no-code or existing SaaS wherever possible; get to real users within weeks.
2. **Custom build, built to scale**: own the core technology and design for growth and long-term flexibility.
3. **Different approach**: change the problem itself, for example with an AI-first product, a marketplace or platform play, an open-source or community model, or a service-led model before any software.

Add a 4th or 5th angle when the brief suggests one, such as mobile-first versus web, or a partnership- or licensing-led plan.

Prompt template for each planner:

```
You are a senior product architect. Read the product brief at <abs path>/brief.md.

Write ONE implementation plan using this strategic angle: <angle name and description>.
Stay true to the angle even where another approach seems more obvious; other
planners are covering the other angles.

Write the plan to <abs path>/plan-<N>.md with these sections:
- Title & one-line pitch
- Approach summary (1 paragraph)
- Architecture / key components (tech stack, services, data, integrations)
- Build phases & milestones (MVP → v1 → later), with rough durations
- Team & skills needed
- Key dependencies and third-party services (name each product and the tier or
  plan you'd use, so the cost can be looked up)
- Main risks and unknowns
- What this plan deliberately trades away

Be concrete: name real tools and services, and give rough numbers rather than
"it depends". Mark assumptions clearly. Reply with just the file path and a
2-line summary.
```

Wait for every planner to finish. If one fails, start it again once. Don't move on with fewer than 3 plans.

## Stage 3: Look up prices (Sonnet, in parallel)

Cost figures from a model's memory are often out of date, however capable the model is. Before the evaluation, look up real prices. This is mostly searching and reading pricing pages, which Sonnet does well at low cost.

Start one subagent per plan in a **single message**, with `subagent_type: "general-purpose"` and `model: "sonnet"`.

```
You are a pricing researcher. Read the brief at <abs path>/brief.md and the plan
at <abs path>/plan-<N>.md.

List every paid item the plan depends on: cloud hosting, databases, SaaS tools,
APIs (including LLM APIs), app-store or payment fees, and licenses. For each one,
use web search to find its CURRENT pricing on its official pricing page, and pick
the tier that fits the brief's scale (number of users, usage).

Also look up typical current hourly or monthly rates for each role in the plan's
"Team & skills needed" section, for the region the brief mentions (or say which
region you assumed).

Write <abs path>/pricing-<N>.md with:
- A table: item | tier/plan | unit price | estimated monthly cost at the brief's
  scale | source URL | date checked
- A staffing rates table: role | rate | source URL
- Notes: usage assumptions, free tiers or credits that apply, prices you couldn't
  verify (mark them "unverified" and give your best estimate)

Don't do the overall cost analysis; just get the inputs right and cite them.
Reply with just the file path and the total estimated monthly running cost.
```

If a pricing agent fails, start it again once. If it still fails, continue without it and tell the evaluator that plan's prices are unverified.

## Stage 4: Evaluate the plans (Fable or Opus)

Start a single subagent with `subagent_type: "general-purpose"`. Comparing the plans requires seeing all of them together, which is why this is one agent and not one per plan. Choose the model from the mode in the brief:

- **Full mode**: `model: "fable"`. Fable is the strongest model at finding risks the planners missed and at weighing trade-offs, which matters most when a real decision depends on the result.
- **Lite mode**: `model: "opus"`. Opus does this well and costs about half as much as Fable.

If the Fable agent fails or isn't available, run it again with `model: "opus"`, and say in the final summary that Opus did the evaluation.

```
You are a critical product strategist and cost estimator. Read:
- The brief: <abs path>/brief.md
- Every plan: <list of abs paths to plan-*.md>
- The researched prices for each plan: <list of abs paths to pricing-*.md>

Evaluate the plans against the brief, especially its constraints and priorities.
Base all costs on the researched prices in the pricing files, not on prices you
remember. Where a price is marked "unverified" or missing, say so.

Write <abs path>/analysis.md with:

1. Per plan:
   - Pros (concrete, tied to the brief's goals)
   - Cons and risks (including ones the planner missed)
   - Cost analysis: one-time build cost and ongoing monthly cost (infrastructure,
     SaaS and licenses, staffing), as low / likely / high ranges with the
     assumptions behind them, citing the pricing files
   - Effort and timeline estimate: person-weeks and calendar time to MVP and to v1,
     with a confidence level
2. A comparison matrix: plans × criteria (time to MVP, build cost, running cost,
   scalability, risk, fit with team skills, fit with priorities), scored 1–5
   with a short reason in each cell
3. Cross-cutting observations: hybrids worth considering, shared risks, and what
   would change the ranking
4. Your recommended ranking and the reasoning behind it

Be skeptical and quantitative. Show how you got each estimate. Reply with just
the file path and a 3-line summary of your ranking.
```

## Stage 5: Write the final report (Sonnet)

Pass the evaluation to a Sonnet subagent: `subagent_type: "general-purpose"`, `model: "sonnet"`. Point it at the files instead of pasting a summary, so it works from the full analysis.

```
You are writing the final decision report for a product brainstorm. Read:
- Brief: <abs path>/brief.md
- Plans: <abs paths to plan-*.md>
- Researched prices: <abs paths to pricing-*.md>
- Evaluation (pros/cons, costs, estimates): <abs path>/analysis.md

Write <abs path>/report.md for a decision-maker who has read none of these files.
Use exactly this structure:

# <Product name>: Product Brainstorm Report
## Executive summary        (≤150 words: the goal, the options, the recommendation)
## Goal & constraints       (from the brief, condensed)
## Options considered       (one short subsection per plan: pitch, approach, key trade-off)
## Comparison               (table: plan × time to MVP, build cost, monthly cost, risk, score)
## Cost & timeline estimates (ranges plus the key assumptions behind them)
## Recommendation           (chosen plan or hybrid, and why it fits this brief)
## Risks & mitigations      (for the recommended path)
## Next steps               (first 3–5 concrete actions, with owners or roles where possible)
## Open questions           (what to confirm before committing)
## Sources                  (the pricing pages used, with the date each was checked)

Keep every number consistent with analysis.md. Don't invent new figures. If you
disagree with the analysis, say so explicitly and explain why. Make it clear and
easy to skim. Reply with just the file path.
```

## Finish

Read `report.md` and give the user:
- The recommendation and the main reason for it, in 2–3 sentences
- A small comparison table of the plans (the cost and time ranges)
- Which mode ran and which model did the evaluation
- The paths to `report.md` and the workspace folder

Offer next steps: go deeper on one plan, rerun in full mode if this was lite (only stages 4–5 need to run again), adjust a constraint and run stages 2–5 again, or publish the chosen plan to Linear (stage 6).

## Stage 6: Publish the chosen plan to Linear (only when the user asks)

Linear is the project tracker, so the plan's phases become milestones and its tasks become issues. Do this once the user has chosen a plan, not for every plan.

1. Load the tools with `ToolSearch` (`select:mcp__linear__list_teams,mcp__linear__list_projects,mcp__linear__save_project,mcp__linear__list_milestones,mcp__linear__save_milestone,mcp__linear__list_issues,mcp__linear__save_issue,mcp__linear__whoami`). If Linear isn't connected, tell the user and stop.
2. Ask (`AskUserQuestion`) only what you can't tell: which team, and the time they have per week (to set milestone dates). Don't ask about things already in the brief.
3. Check `list_projects` and `list_issues` first so you don't create duplicates. Reuse an empty project if one exists.
4. **Project:** `save_project` with a short summary and a description of goal, stack, schedule, how reviews work and the main risks. Add links with `links`: the repo, the chosen plan, `report.md`, `brief.md`. Use GitHub URLs of the form `https://github.com/<owner>/<repo>/blob/<default>/<path>`, and check with `git ls-tree origin/<default> <path>` that the files are pushed. If they aren't, tell the user and offer to push first.
5. **Milestones:** one per phase of the plan, in order, named `M<n> <phase name>`, each with the plan's milestone as its "Done when" and a link to the plan section. Set target dates from the plan's hours and the user's weekly time, scheduled at about 90% of their maximum. Say that the dates are a first guess to revisit after a few issues are done.
6. **Issues:** break each phase into tasks of 1–6 hours, each one a single PR where it can be. Create them with `save_issue` (team, project, milestone, assignee `me` if the user is the only developer). Use this description shape:
   - First line: a link to the plan section it comes from
   - One or two sentences on what it is and why
   - `**Done when**` as a short bullet list. Each item must be checkable. This is the Definition of Done that `ship-feature` uses
   - `**Review:**` the architecture element it touches (C4 container or component, if the project keeps a C4 model) and the end-to-end test that proves it, or "none" with a reason
7. **Estimates:** call `save_issue` with `estimate` using the points scale 1/2/3/5/8 (XS/S/M/L/XL), as relative sizes. Test one issue first; if the team's estimate scale rejects the value, ask the user which scale to use. Don't put hours in the field.
8. Mark optional or droppable work with low priority and say so in its description, and mark risk spikes high priority and say they can be pulled forward.
9. Don't put names, emails, account IDs or secrets in Linear issues. Use placeholders such as `kbh.<domain>`.

Finish by giving the user the project link, the milestone table (name, hours, target date) and the assumptions that affect dates. Tell them `ship-feature` can take any of these issues from here, for example "ship MIS-12".
