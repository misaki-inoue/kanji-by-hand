# Brief: Kanji-by-hand practice app (mobile web)

## Idea
A phone-first web app for practicing handwritten kanji by 漢検 (Kanji Kentei) level.
- Starts at the lowest level (10級, the 80 grade-1 kanji); a level selector lets the user change level.
- Shows the kanji to practice; the user taps/clicks and a stroke guide (stroke order animation and/or traceable outline) helps them write it with a finger on a canvas. NO character recognition is needed — completion can be "user finished tracing / tapped done".
- Gamified (e.g. points, streak, confetti/celebration, XP), with an adjustable daily quota and a progress bar toward it.
- After the daily quota is done, the app moves to a memorization stage: sample sentences that contain the day's practiced kanji.
- UI language toggle JP / EN:
  - EN mode: instructions in English; sentences show romaji + English translation.
  - JP mode: instructions in Japanese; sentences show furigana (ruby).

## Time limit
30 minutes total, including setup and install.

## Must-show interactions
1. Pick kanji → tap → stroke guide → trace on the canvas → counts toward the daily quota (progress bar + gamified feedback).
2. Quota done → memorization stage with sample sentences (furigana in JP / romaji + English in EN).
3. JP/EN toggle and adjustable daily quota.

## Audience & polish level
Assumed: the user themselves, maybe showing a friend. Must work and look clean on a phone screen; heavy polish is not needed.

## Stack
No preference. (The user is on macOS 12 with an old Xcode, so avoid anything that needs native compilation. Node/npm and Python are fine.)

## Assumptions
- Only a small subset of 10級 kanji (e.g. 5–10) needs real stroke data and sentences for the demo; more can be hard-coded later.
- Sample sentences, readings, romaji and translations are hand-written/hard-coded (no translation API).
- Stroke data can come from an npm package or a vendored data file (e.g. KanjiVG SVGs or hanzi-writer + data), but must be stored locally — no runtime CDN fetches.
- Progress/quota/streak saved in localStorage is enough.
- Testing on a phone: desktop browser mobile emulation, or open the local dev server from a phone on the same Wi-Fi (still local).

## Local-only rule (applies to every option)
- Everything runs on the user's machine.
- No hosting, deployment, cloud services, or accounts to sign up for.
- Allowed backends: none, in-memory data, browser storage (localStorage/IndexedDB), a local JSON file, SQLite, or a small local server (Express, FastAPI, Flask, json-server).
- Installing packages from npm or pip is fine.
- Any outside service (translation, handwriting recognition, TTS, login) is faked with stubs or canned data.
