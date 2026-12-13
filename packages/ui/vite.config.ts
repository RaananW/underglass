/**
 * Library build for `@underglass/ui` (`npm run build` in this package, followed by `tsc` for declarations and
 * `scripts/build-css.mjs` for the stylesheets): each subpath's entry is `dist/<subpath>/index.js`, and every source
 * module stays its own file at its own path under `dist/` (`preserveModules`), so a consumer that imports one
 * component loads that component's modules, not a chunk shared by every component. JSON imports become modules
 * beside their source (`*.json.js`). React and Vue are optional peers and are never bundled.
 */
import { readFile } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";

const tokensDir = `${import.meta.dirname.replaceAll("\\", "/")}/src/tokens/`;

function stripDescriptions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripDescriptions);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === "$description") continue;
      out[key] = stripDescriptions(entry);
    }
    return out;
  }
  return value;
}

/**
 * Strips W3C Design Tokens `$description` prose from runtime JS token and character modules before Vite's JSON
 * plugin compiles them. Source JSONs and the published `dist/tokens.json` keep full `$description` prose.
 */
function slimStrataTokensJson(): Plugin {
  return {
    name: "underglass-ui-slim-tokens-json",
    enforce: "pre",
    async load(id) {
      const clean = id.split("?", 1)[0]!.replaceAll("\\", "/");
      const isRuntimeTokenJson = clean === `${tokensDir}strata.tokens.json`
        || (clean.startsWith(`${tokensDir}characters/`) && clean.endsWith(".json"));
      if (!isRuntimeTokenJson) return null;
      const stripped = stripDescriptions(JSON.parse(await readFile(clean, "utf8")));
      return JSON.stringify(stripped);
    },
  };
}

const subpaths = ["tokens", "reference", "conformance", "dom", "gpu", "react", "vue"];
const entries = {
  ...Object.fromEntries(subpaths.map(name => [`${name}/index`, `${import.meta.dirname}/src/${name}/index.ts`])),
  // `Select.astro` imports `parseOptionsHtml` from `shared/select-forms`; keeping it as an entry preserves that export for `dist/astro`.
  "shared/select-forms": `${import.meta.dirname}/src/shared/select-forms.ts`,
};

export default defineConfig({
  publicDir: false,
  root: import.meta.dirname,
  json: { namedExports: false, stringify: true },
  plugins: [slimStrataTokensJson()],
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
