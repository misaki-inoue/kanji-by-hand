// Copies the Japanese stroke data for every kanji in src/data.js from
// node_modules into public/strokes/, so the app loads it locally (no CDN).
import { mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { LEVELS } from '../src/data.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'hanzi-writer-data-jp');
const dest = join(root, 'public', 'strokes');
mkdirSync(dest, { recursive: true });

let copied = 0;
const missing = [];
for (const level of LEVELS) {
  for (const ch of level.kanji) {
    const file = join(src, `${ch}.json`);
    if (existsSync(file)) {
      copyFileSync(file, join(dest, `${ch}.json`));
      copied++;
    } else {
      missing.push(ch);
    }
  }
}
console.log(`stroke data: copied ${copied} kanji to public/strokes`);
if (missing.length) console.warn(`stroke data missing for: ${missing.join(' ')}`);
