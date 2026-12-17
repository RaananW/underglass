// Astro example for the guide page `docs/guide/astro.md`: an Underglass React application started from a
// `client:only="react"` island. Built into `dist/` by `tests/browser/astro-island.test.mjs`; nothing here is published.
import react from "@astrojs/react";

export default {
  output: "static",
  integrations: [react()],
  // No telemetry or update checks from a test build.
  devToolbar: { enabled: false },
};
