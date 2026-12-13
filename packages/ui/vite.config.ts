/**
 * Library build for `@underglass/ui` (`npm run build` in this package, followed by `tsc` for declarations and
 * `scripts/build-css.mjs` for the stylesheets): each subpath's entry is `dist/<subpath>/index.js`, and every source
 * module stays its own file at its own path under `dist/` (`preserveModules`), so a consumer that imports one
 * component loads that component's modules, not a chunk shared by every component. JSON imports become modules
 * beside their source (`*.json.js`). React and Vue are optional peers and are never bundled.
 */
import { defineConfig } from "vite";

const subpaths = ["tokens", "reference", "conformance", "dom", "gpu", "react", "vue"];
const entries = {
  ...Object.fromEntries(subpaths.map(name => [`${name}/index`, `${import.meta.dirname}/src/${name}/index.ts`])),
  // `Select.astro` imports `parseOptionsHtml` from `shared/select-forms`; keeping it as an entry preserves that export for `dist/astro`.
  "shared/select-forms": `${import.meta.dirname}/src/shared/select-forms.ts`,
};

export default defineConfig({
  publicDir: false,
  root: import.meta.dirname,
  build: {
    outDir: "dist",
    emptyOutDir: true,
    lib: { entry: entries, formats: ["es"] },
    sourcemap: false,
    rollupOptions: {
      // Framework peers resolve from the consumer and are never bundled.
      external: id => /^(react|react-dom|vue)(\/|$)/.test(id),
      output: { preserveModules: true, preserveModulesRoot: "src", entryFileNames: "[name].js" },
    },
  },
});
