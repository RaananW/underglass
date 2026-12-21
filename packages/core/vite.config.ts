/**
 * Library build for `@underglass/core` (`npm run build` in this package, followed by `tsc` for
 * declarations). The main build emits the root entry `dist/library/index.js` and the lazily loaded
 * 3D Instrument chunk `dist/library/instrument-pass.js`; a plugin then runs separate Vite library
 * builds for the other package exports (`build`, `filters`, `worker` and `worker-thread`) into the same
 * directory, so each entry is its own ES module file.
 */
import { build, defineConfig } from "vite";
import { stripWgslPlugin } from "./wgsl-strip.mjs";

// Lite is a regular dependency and resolves from the consumer. Nothing here imports a UI framework.
const external = (id: string) => id === "@babylonjs/lite";
const srcRoot = `${import.meta.dirname}/src`;

export default defineConfig({
  publicDir: false,
  root: import.meta.dirname,
  plugins: [
    stripWgslPlugin(srcRoot),
    {
      name: "underglass-core-entries",
      // Runs after the root entry is written; `emptyOutDir: false` keeps that output.
      async closeBundle() {
        // The build-only entry declares no externals: its sources import only types from Lite, so the
        // emitted module is self-contained for Node build scripts.
        await build({
          configFile: false, root: import.meta.dirname, publicDir: false, logLevel: "warn",
          plugins: [stripWgslPlugin(srcRoot)],
          build: {
            outDir: "dist/library", emptyOutDir: false, sourcemap: false,
            lib: { entry: `${import.meta.dirname}/src/build.ts`, formats: ["es"], fileName: "build" },
          },
        });
        for (const name of ["filters", "worker", "worker-thread"]) {
          await build({
            configFile: false, root: import.meta.dirname, publicDir: false, logLevel: "warn",
            plugins: [stripWgslPlugin(srcRoot)],
            build: {
              outDir: "dist/library", emptyOutDir: false, sourcemap: false,
              lib: { entry: `${srcRoot}/${name}.ts`, formats: ["es"], fileName: name },
              // Filters must register definitions with the runtime's own defineEffect WeakSet.
              rollupOptions: { external: name === "filters" ? ["./index.js"] : external },
            },
          });
        }
      },
    },
  ],
  build: {
    outDir: "dist/library",
    lib: { entry: `${import.meta.dirname}/src/index.ts`, formats: ["es"], fileName: "index" },
    sourcemap: false,
    rollupOptions: {
      external,
      output: {
        chunkFileNames: "[name].js",
      },
    },
  },
});
