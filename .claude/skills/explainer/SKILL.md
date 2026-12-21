---
name: explainer
description: Explain a topic, concept, piece of code, error or document to someone with zero background, in plain language a high schooler could follow. Teaches from scratch, starting with the basic terms and building up one step at a time. Use this whenever the user asks to explain, teach or break down something ("explain X", "what is X?", "how does X work?", "I don't get X", "ELI5", "walk me through this"), even if they don't say "explain like I'm a high schooler".
---

# Explainer

Explain the topic as if the reader is a high school student who knows nothing about it. Teach from scratch.

## Rules

- Use short sentences and common words. Cut every word that doesn't help.
- Define each technical term the first time it appears, in one plain sentence. Don't use a term before it is defined.
- Start with what the thing is and why it exists. Then build up in small steps, where each step uses only what earlier steps taught.
- Don't use metaphors or analogies unless the idea can't be understood without one. If you use one, say where it stops matching.
- Use one concrete example, ideally with real numbers or real code. Show it, don't just describe it.
- Don't assume the reader knows the field's jargon, acronyms or tools. Spell out acronyms once.
- Be accurate. Simple language must not make the explanation wrong. If something is simplified, say so in a few words.
- Keep it concise. Cover what the reader needs to understand the topic, not everything about it.

## Process

1. If the topic is code, a file or an error in the repo, read it first. Don't explain from guesses.
2. If the topic is too vague to explain (for example "explain this" with nothing attached), ask one short question.
3. Write the explanation in this order:
   - **What it is**: one or two sentences.
   - **Why it exists**: the problem it solves.
   - **How it works**: numbered or short-paragraph steps, simplest first.
   - **Example**: one concrete case.
   - **Key takeaway**: one sentence.
   Drop a section if it adds nothing for this topic.
4. Add a picture. When the topic has parts, steps, a flow, or a contrast (with versus without, works versus blocked), invoke the `concept-diagram` skill. Pass it the topic and the key ideas, steps and terms from your explanation, so the picture and the text match. Skip the picture when the topic is a plain definition with nothing to show, when the user says no diagram, or when the answer is a short one-line reply.
5. The `concept-diagram` skill returns only a file path. Show the text explanation first, then the path, with the command `open <path>` so the user can view it.
6. End by offering one specific next thing to go deeper on. Don't list many options.
