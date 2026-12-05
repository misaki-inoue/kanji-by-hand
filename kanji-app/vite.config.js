import { defineConfig } from 'vite';

// GitHub Pages serves the app from https://<user>.github.io/kanji-by-hand/,
// so production builds (and `vite preview` of them) use that sub-path. The dev server stays at /.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/kanji-by-hand/' : '/',
}));
