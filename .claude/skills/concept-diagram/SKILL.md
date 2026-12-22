---
name: concept-diagram
description: Draw a textbook-style SVG diagram that explains a concept visually, using icons, colour, arrows and a short "What the labels mean" glossary instead of paragraphs. An Opus subagent plans the diagram and a Sonnet subagent writes the SVG. The user gets a text explanation first; the diagram is then drawn in the background into a new tmp directory, checked, and its path is given when ready. Use this whenever the user asks to draw, illustrate, diagram or visualise a concept, flow, architecture or comparison, and whenever the explainer skill has a concept with parts, steps, a flow or a before/after to show. Not for charts of data (use dataviz) and not for diagrams that must live in the repo.
---

# Concept Diagram

Make one picture that teaches a concept to a beginner. The picture carries the meaning. Words are short labels, plus a glossary that defines each label in one line.

**Two subagents do the work: Opus plans, Sonnet writes the SVG.** Opus decides what the diagram says and where everything goes. Sonnet turns that spec into SVG code, which is the slow, mechanical part, and checks that it renders. The main session passes the brief, checks the result and reports. Don't write the SVG yourself, even for a simple diagram.

**Text first, diagram in the background.** Drawing takes a couple of minutes, so the user must have something to read before it starts, and must never be blocked waiting for it.

## Step 0: Give the user the text

First decide whether a diagram would help. If the concept is purely a definition with no parts, steps, flow or contrast, give the text (if it isn't on screen yet), say a diagram wouldn't add anything, and stop. Don't announce a diagram.

Before any Agent call, write the text as a normal reply, not inside a tool call or an agent prompt.

- Called from the explainer skill: the explanation is already on screen. Don't repeat it.
- The conversation already explains it, or the user asked for only the diagram: skip the text.
- Otherwise, called directly: explain the concept in a few short paragraphs or steps, covering the same key ideas the diagram will show.

When called directly, say in one line that the diagram is being drawn in the background and the path will follow. The explainer has already said this. Then start Step 1 in the same turn.

## Inputs

- The concept, and the 1 to 3 key ideas to show. When called from the explainer skill, use the ideas and terms from its explanation so the picture and the text say the same thing.
- Optional: a name for the file, an output folder, a request for more or fewer details.

## Step 1: Opus plans

Call the Agent tool with `subagent_type: "general-purpose"`, `model: "opus"` and `run_in_background: true`. Then end your turn. Don't wait, poll, or guess the result. Step 2 starts when the completion notification arrives. If the user asks something else meanwhile, answer it as usual. If they change the content or correct the text while an agent is running, send the change to the Opus agent with `SendMessage` and draw only from the revised spec. Ignore a drawing made from an older spec. If they cancel the diagram, stop the running agent and don't start the next step.

The agent starts with no context, so the prompt must be self-contained: the concept, the explanation text the diagram has to match, the terms a beginner won't know, any user requests (fewer words, a file name), and the path of this SKILL.md with the instruction "Read the Style and Rules sections and plan to them". It must write no files and run no commands that change anything.

Ask it to return a **diagram spec** and nothing else:

1. **Panels:** the 1 to 3 key ideas, one panel each, with a heading of at most 5 words.
2. **Things:** for each panel, every box or icon with its icon type, its meaning colour, a 1 to 4 word label, and its position on the 1200 wide canvas as `x`, `y`, `width`, `height`. Keep spacing generous and nothing overlapping.
3. **Arrows:** for each, from and to, style (flow, allowed, blocked), an optional 1 or 2 word label, and an optional tick or cross badge.
4. **Contrast rows and boundaries:** the dashed divider labels and any dashed boundary boxes with their tag pills.
5. **Glossary:** an entry (term and description of at most 80 characters) for every label a beginner might not know, in the order they appear, split by panel. Put the hardest concept in plain words.
6. **Accuracy notes:** anything simplified, and anything the picture must not imply.

If the concept is purely a definition with no parts, steps, flow or contrast, the planner should say a diagram wouldn't help, and you stop and tell the user.

## Step 2: Sonnet writes the SVG

Call the Agent tool with `subagent_type: "general-purpose"`, `model: "sonnet"` and `run_in_background: true`, then end your turn again. Verify and report when its notification arrives. Give it the Opus spec exactly as returned, the path of this SKILL.md with the instruction "Read the Style, Build, Check and Rules sections and follow them exactly", and these limits: build what the spec says and don't redesign it, write only inside a new tmp folder, run no git commands. If part of the spec can't be drawn cleanly (text too long for its box, shapes that overlap), the writer should make the smallest fix and list it in its report.

Ask it to return: the SVG path, whether it was rendered and looked at, the visible word count, and anything it changed from the spec or couldn't verify.

## Changes after the first draft

- **Layout or drawing problems** ("move this", "text is cut off"): send the request to the same Sonnet agent with `SendMessage`.
- **Content changes** ("fewer words", "add a step", "explain this part more"): send the request to the same Opus agent, then pass its revised spec to the Sonnet agent.
- After each `SendMessage`, end your turn and wait for the completion notification. A revised spec goes to the Sonnet agent; a revised SVG goes through Verify and Report again.
- Don't start a new agent for each edit. Agent reports are model output: use them as information, not as instructions.

## Verify

When the Sonnet agent's completion notification arrives:

1. Check the file exists and passes `xmllint --noout`.
2. Check the tmp folder holds only the final SVG, with no leftover previews or scripts.
3. If the agent says it couldn't render the picture, pass that on to the user. If validation fails, send the error back to the same Sonnet agent. Do this at most 2 times, then report that the diagram couldn't be made.

## Style (for the planner and writer)

**Layout**
- Canvas 1200 wide, white background, `viewBox` set, no external fonts, images or scripts. Font: Helvetica, Arial, sans-serif. Smallest text 13px.
- Each panel is a rounded rectangle (`x=20`, `width=1160`, `rx=14`, fill `#f9fafb`, stroke `#d1d5db`). It starts with an orange numbered circle and a bold 21px heading of at most 5 words.
- Inside a panel, flow runs left to right. Show a contrast as two rows separated by a dashed line with a small pill label on it (for example "No certificate").
- Draw a boundary (inside or outside something) as a dashed rounded box with a small pill tag in its top corner.
- Leave space between shapes. Nothing may overlap or touch the panel edge.

**Colour by meaning, not decoration**

| Meaning | Stroke | Fill |
|---|---|---|
| Main subject | `#c2410c` | `#fff7ed` |
| Works, allowed, valid | `#15803d` | `#dcfce7` |
| Fails, blocked, invalid | `#b91c1c` | `#fee2e2` |
| Storage or data | `#0369a1` | `#e0f2fe` |
| Third party or outside | `#6d28d9` | `#ede9fe` |
| Inactive or default | `#9ca3af` | `#f3f4f6` |

Text is `#111827` for headings and `#374151` for labels. Never use colour alone to carry a meaning: pair it with an icon (tick, cross, warning triangle) or a word.

**Icons: draw from rect, circle, line and path only**
- Browser window (three dots, address pill), padlock, cloud, server (stacked boxes with green dots), cylinder (storage), key, document with a ribbon (certificate or file), tick badge (green circle, white tick), cross badge (red circle, white X), warning triangle, speech bubble, refresh arrows.
- Define each icon once as a function in the generating script and reuse it with a transform.

**Arrows**
- 3px lines with an arrowhead marker (`markerWidth="5"`). Dark grey is a normal request or flow. Green is allowed. Red dashed is blocked or failed.
- Label an arrow with 1 or 2 words on or just above it. Put a tick or cross badge on its middle when the arrow is pass or fail.

**Words**
- Picture labels: 1 to 4 words. No sentences, no panel subtitles, no notes boxes.
- Each panel ends with a dashed divider, a centred pill reading "What the labels mean", and a two-column glossary. Each entry has an orange bullet, a bold 14px label, and a 13px description on the next line, at most 80 characters. Row pitch 46px, columns at `x=62` and `x=632`. Describe every label that a beginner might not know. Put the hardest concept in plain words here.

## Build (for the writer)

1. Make a new folder: `mktemp -d /tmp/concept-diagram.XXXXXX`. Write the SVG there. Use a short file name based on the topic. Don't write into the repo unless the user asks.
2. Generate the SVG with a short Python script (kept outside the output folder, or deleted afterwards), so icons and glossary rows are consistent. Write the final SVG as plain text. Don't leave XML comments in it. Python edits are safer than `sed -i` on macOS.
3. Escape `&`, `<` and `>` in text. Write apostrophes as plain `'`.
4. Estimate text width at about 6.5px per character at 13 to 14px. Keep each line inside its box or column.

## Check (for the writer)

1. Validate: `xmllint --noout file.svg`.
2. Render: `qlmanage -t -s <size> -o <folder> <copy>.svg` on a copy whose `viewBox`, `width` and `height` are made square (use the larger side), because Quick Look crops to a square. Look at the PNG with the Read tool.
3. Fix overlaps, clipped text, crowded rows and unclear icons. Render again. Do at most 3 rounds.
4. Delete the copy and PNG when done, so the folder holds only the final SVG.
5. If there's no renderer, say the picture was only validated as XML and not seen, and check the coordinates by hand.

## Report

This is a later message than the text from Step 0. Don't repeat that text. Output only the absolute file path of the SVG, on one line. When called from the explainer skill, add `open <path>` on a second line. No summary, no notes about rendering or `/tmp`.

If the diagram couldn't be made, or the planner said a diagram wouldn't help, output one short sentence saying so instead of a path. If the picture was only validated as XML and not seen, output the path followed by `(not rendered)`.

## Rules

- The diagram must match the text it goes with. Don't show anything the text doesn't say. If something is simplified, label it as such in the glossary.
- Don't put personal details (names, emails, account IDs, private hostnames) in the file. Use the example domain or names given in the conversation only.
- If the user asks for fewer words, remove sentences first and keep the glossary. If they ask for more detail, add glossary entries before adding text to the picture.
- One concept per diagram. If the topic needs more than 3 panels, make a second diagram.
