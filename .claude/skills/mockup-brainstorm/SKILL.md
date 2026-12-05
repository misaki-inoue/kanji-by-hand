---
name: mockup-brainstorm
description: Plan a time-boxed mockup or prototype that runs entirely locally (no hosting, accounts or cloud services). Asks for the time limit (e.g. 30 min, 1 hour, 2 hours) and what the demo must show, has Sonnet subagents propose several different mockup approaches, each split into time slots that fit the limit, then has an Opus subagent check that each one is realistic and compare them side by side. Stops at the plan; it doesn't build anything. Use this whenever the user wants to mock up, prototype, spike or demo an idea quickly, or mentions a time limit for building something ("in 30 minutes", "in an hour", "by this afternoon", "quick demo", "hackathon"), even if they don't say "mockup". For comparing ways to build a real, full product (costs, scaling, team), use product-brainstorm instead.
---

# Mockup Brainstorm

This skill turns a mockup idea into several build options that fit a fixed time limit, and lets the user choose. It stops at the plan; it doesn't build the mockup.

| Stage | Who | Output |
|---|---|---|
| 1. Clarify | You (main agent) + the user | `brief.md` |
| 2. Propose options | 3 **Sonnet** subagents, in parallel | `option-1.md`, `option-2.md`, `option-3.md` |
| 3. Check and compare | 1 **Opus** subagent | `mockup-plan.md` |

Sonnet is quick and strong enough to propose small builds. The review goes to Opus because the important part is catching options that won't really fit the time limit, and fast proposals tend to underestimate setup, debugging and integration time.

## Workspace

Create `./mockup-brainstorm/<slug>/` in the current working directory. `<slug>` is a short kebab-case name for the idea. If the folder exists, add a date suffix. Use absolute paths in every subagent prompt.

## Stage 1: Clarify (one round)

Keep this short; the user wants a quick plan. Don't ask about anything they've already said. Ask the rest in a single `AskUserQuestion` call:

- **Time limit**: e.g. 30 min, 1 hour, 2 hours, half a day. This is required. If the user hasn't given it, it must be one of the questions.
- **What the demo must show**: the 1–3 interactions or screens that have to work. Everything else can be faked.
- **Audience**: who will see it (themselves, a teammate, a stakeholder, users in a test). This decides how polished it needs to look.
- **Stack**: preferred languages or frameworks, or "no preference".

Then write `brief.md`: Idea, Time limit, Must-show interactions, Audience & polish level, Stack, Assumptions.

**The local-only rule** applies to every option. Write it into the brief.
- Everything runs on the user's machine.
- No hosting, deployment, cloud services or accounts to sign up for. Account setup eats into a short time limit, and a local mockup can't break because some service changed.
- Allowed backends:
  - none at all
  - in-memory data
  - browser storage (localStorage or IndexedDB)
  - a local JSON file
  - SQLite
  - a small local server, such as Express, FastAPI, Flask or json-server
- Installing packages from npm or pip is fine.
- Where the idea depends on an outside service (payments, maps, email, an AI API, login), fake it with a stub or canned responses instead of calling it.

## Stage 2: Propose options (Sonnet, in parallel)

Start **3 subagents in a single message** with `subagent_type: "general-purpose"` and `model: "sonnet"`. Give each one a different **angle** so the user gets real choices. Choose angles that suit the idea. A good default set:

1. **Front-end only**: one page or small app with fake data and browser storage. Fastest to build, and puts the most time into how it looks and feels.
2. **Thin full stack**: a small local server with a few API routes and SQLite or a JSON file, so the data actually saves and the main flow really works.
3. **Shortcut**: the fastest local way to show the idea at all, e.g. a single HTML file, a starter template with the idea added on top, a notebook, or a CLI.

If the time limit is 2 hours or more, or the idea clearly needs one, add a 4th angle.

```
You are planning a time-boxed mockup. Read the brief at <abs path>/brief.md.

Propose ONE mockup plan using this angle: <angle name and description>.
Other planners cover other angles, so stick to yours.

It must follow the local-only rule in the brief (no hosting, accounts or cloud
services; fake any outside service) and fit within the time limit,
leaving about 20% spare for debugging. Setup and install time counts.

Write <abs path>/option-<N>.md with:
- Name & one-line pitch
- What the viewer will see (the demo script: 3–6 steps)
- Stack & backend (name the exact tools, templates or services)
- Setup commands (copy-pasteable)
- Time plan: a table of slot | task | minutes, adding up to ≤80% of the limit,
  with the spare time on the last line
- What's faked (hard-coded data, pretend login, stubbed outside services, etc.)
- How to run it locally (the start command and the local URL)
- Cut list: what to drop first if time runs short, in order
- Biggest risk to finishing on time

Reply with just the file path and the total planned minutes.
```

If one fails, start it again once. Continue as long as at least 2 options exist.

## Stage 3: Check and compare (Opus)

Start one subagent with `subagent_type: "general-purpose"` and `model: "opus"`.

```
You are reviewing mockup plans before someone builds one. Read the brief at
<abs path>/brief.md and the options: <abs paths to option-*.md>.

First check that each option runs entirely locally. If one relies on hosting, an
account or a live outside service, replace that part with a local equivalent or
a stub, and note the change.

Then check each time plan realistically: setup and install, learning
any tool the brief doesn't say the user knows, wiring the parts together, and
debugging. Where an option is underestimated, fix it: move items to its cut list
or reduce what it shows until it fits. Don't drop an option; the user wants to see
all of them. If an option can't fit even after cuts, keep it and say so clearly.

Write <abs path>/mockup-plan.md with this structure:

# <Idea>: Mockup Options (<time limit>)
## At a glance
  Table: option | what it shows | backend | realistic time | fit (✅ fits /
  ⚠️ tight / ❌ won't fit) | best if…
## Recommendation
  2–3 sentences: which option suits this brief and why, and when to pick
  another one instead.
## Option 1: <name>   (repeat for each option)
  - Pitch and demo script
  - Stack, setup commands and how to run it locally
  - Time plan table (corrected), with the spare time
  - What's faked
  - Cut list
  - Changes made in review and why (or "none")

Keep each option short enough to follow while building. Reply with just the file
path and the recommended option.
```

## Finish

Read `mockup-plan.md` and show the user:
- The "At a glance" table
- The recommendation in one or two sentences
- The path to `mockup-plan.md`

Then ask which option they want to go with. Offer to expand that one into more detail, or to rerun with a different time limit (only stages 2–3 need to run again).
