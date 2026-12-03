/**
 * Launch options shared by every browser harness. Used by the Playwright config and by scripts that
 * start Chrome Canary directly, so the HTML-in-Canvas launch flags are defined in one place.
 */
// Single source of truth for how the harness launches Chrome Canary.
// CANVAS_BROWSER_EXECUTABLE wins; otherwise Playwright's installed "chrome-canary" channel is used.
// Chrome ships HTML-in-Canvas from 157, so the native route launches without feature flags: tests see the
// browser users have. `--enable-experimental-web-platform-features` once hid a dependency on an API only that
// flag exposes (`KeyframeEffect.iterationComposite`). To test a build before 157, pass
// `--enable-blink-features=CanvasDrawElement,ElementCanvasTransform` through CANVAS_BROWSER_EXTRA_ARGS.
export const nativeFlags = Object.freeze([]);
// Explicitly switches the features off, for tests that need the unsupported-browser path.
export const disabledNativeFlags = Object.freeze(["--disable-blink-features=CanvasDrawElement,ElementCanvasTransform"]);

// native: true -> the browser's own defaults; false -> HTML-in-Canvas explicitly disabled; "none" -> no flags.
// CANVAS_BROWSER_EXTRA_ARGS adds space-separated flags, e.g. software WebGPU on GPU-less CI runners.
const extraFlags = (process.env.CANVAS_BROWSER_EXTRA_ARGS ?? "").split(/\s+/).filter(Boolean);
/**
 * Builds Playwright launch options for Chrome Canary, or for `CANVAS_BROWSER_EXECUTABLE` when set. `native` selects the flag set (see above),
 * `args` are appended after it and any other options (headless, etc.) pass through unchanged.
 */
export function browserLaunchOptions({ native = true, args = [], ...rest } = {}) {
  const executable = process.env.CANVAS_BROWSER_EXECUTABLE;
  const flags = native === "none" ? [] : native ? [...nativeFlags, ...extraFlags] : [...disabledNativeFlags, ...extraFlags];
  // --enable-automation is required: the identity fixture reads Browser.getBrowserCommandLine.
  return {
    ...(executable ? { executablePath: executable } : { channel: "chrome-canary" }),
    ...rest,
    args: ["--enable-automation", ...flags, ...args],
  };
}
