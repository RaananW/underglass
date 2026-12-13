/**
 * Applying Strata configuration to a live page (design language section 15): an application theme with runtime
 * updates (layers 2 and 3), and scope overrides for a subtree (layer 4). Everything works through CSS custom
 * properties and attributes, so a change restyles without regenerating component CSS, and the GPU presentation reads
 * the same values.
 */
import { createStrataTheme, type StrataTheme, type StrataThemeInput } from "../tokens/theme.ts";
import { reportStrataIssues, type ReportMode } from "./scope.ts";

export { resolveStrataScope, strataScope } from "./scope.ts";
export type { ReportMode, ScopeOptions, ScopeOverrides, StrataScope } from "./scope.ts";

export interface AppliedTheme {
  /** The theme in effect. */
  readonly theme: StrataTheme;
  /** Runtime update (layer 3): changes these tokens on top of the theme in effect, and restyles. */
  update(input: StrataThemeInput | StrataTheme): StrataTheme;
  /** Removes the theme; the defaults apply again. */
  remove(): void;
}

export interface ApplyThemeOptions {
  /** The document to style; the global document by default. */
  document?: Document;
  /** How to report broken invariants; `throw` refuses to apply an invalid theme. */
  report?: ReportMode;
}

const isTheme = (value: StrataThemeInput | StrataTheme): value is StrataTheme => "issues" in value && "source" in value;

/**
 * Applies an application theme (layer 2): its token stylesheet goes into the `strata.theme` cascade layer, above
 * the defaults and below the components. Call `update` for runtime changes (a dark-mode toggle, a depth control, a
 * brand switch).
 */
export function applyStrataTheme(theme: StrataThemeInput | StrataTheme, options: ApplyThemeOptions = {}): AppliedTheme {
  const doc = options.document ?? document, mode = options.report ?? "error";
  const style = doc.createElement("style");
  style.dataset.strataThemeSheet = "";
  let current = isTheme(theme) ? theme : createStrataTheme(theme);
  const apply = (next: StrataTheme) => {
    reportStrataIssues(next.issues, mode, "theme");
    current = next;
    style.textContent = next.css();
    if (!style.isConnected) doc.head.append(style);
    return next;
  };
  apply(current);
  return {
    get theme() { return current; },
    update: input => apply(isTheme(input) ? input : createStrataTheme(input, { base: current })),
    remove: () => style.remove(),
  };
}
