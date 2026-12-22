# Vendored code

- `dagre.min.js`: [dagre](https://github.com/dagrejs/dagre) 3.1.5, the file `dist/dagre.min.js` from the npm package `@dagrejs/dagre@3.1.5` with its source-map line removed. It bundles `@dagrejs/graphlib`. MIT licence, see `dagre.min.js.LEGAL.txt`.

`render.cjs` loads it at build time to lay out the diagrams. The browser viewer never runs it, because layouts are computed during the build and embedded in the page. To update it, download the newer package, copy the same file and run the tests.
