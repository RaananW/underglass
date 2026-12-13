/**
 * Shared Strata theme types, error class and source lookup, kept separate from `createStrataTheme` so scope-only
 * consumers (`resolveStrataScope`, `StrataScope`) do not pull `character.ts` and the built-in character payloads.
 */
import { strataSource } from "./source.ts";
import type { TokenGroup, TokenValue } from "./model.ts";
import type { Issue } from "./validate.ts";

/** A colour for every theme, or per theme. A plain string sets the `light` theme only. */
export type ThemedColour = string | Partial<Record<string, string>>;

/** What an application may change, all optional. */
export interface StrataThemeInput {
  /**
   * The Instrument character (design language section 19), by name (`"premium"`) or as its token layer. It is laid over
   * the base before every other change here, so the rest of the input still overrides any of its tokens.
   */
  character?: string | TokenGroup;
  /** Depth, 0 (subtle) to 1 (bold); 0.5 by default. */
  depth?: number;
  /** The one light of the application. */
  light?: { azimuth?: number; elevation?: number; intensity?: number; ambient?: number; colour?: string };
  /** Colour roles (`accent`, `panel`, …). */
  colour?: Partial<Record<string, ThemedColour>>;
  /** Material for each role (`buttonPrimary: "lacquer"`). */
  roles?: Partial<Record<string, string>>;
  /** Any token by its dotted path. A value replaces the depth blend of that token. */
  tokens?: Record<string, TokenValue>;
  /** New depth anchors (values at depth 0, 0.5 and 1) for depth-blended tokens. */
  anchors?: Record<string, [number, number, number]>;
  /** Opt-in feedback on Instrument controls (design language section 20): synthesised sound and haptics, both off by default. */
  feedback?: { sound?: boolean; haptics?: boolean };
}

export interface StrataTheme {
  /** The full token source with this theme's changes. */
  readonly source: TokenGroup;
  /** Broken invariants; empty when the theme is valid. */
  readonly issues: readonly Issue[];
  /** The token stylesheet for this theme, in the `strata.theme` layer (above the defaults, below the components). */
  css(): string;
  /** The theme as W3C Design Tokens JSON. */
  toJSON(): TokenGroup;
  /** The character the theme was built with, and the token paths it set whose values are still provisional. */
  readonly character?: { readonly name: string; readonly status: string; readonly provisional: readonly string[] };
}

export interface CreateThemeOptions {
  /** The theme to start from; the Strata defaults when absent. */
  base?: TokenGroup | StrataTheme;
  /** Throw on any broken invariant instead of reporting it in `issues`. */
  strict?: boolean;
  /** Development: warn (`console.warn`) once with the provisional tokens of the character. */
  development?: boolean;
  /** The character is a subtree's, not the application's: its studio and environment are reported and not applied (section 19). */
  scoped?: boolean;
}

/** Thrown in strict mode when a theme breaks an invariant. */
export class StrataThemeError extends Error {
  readonly issues: readonly Issue[];
  constructor(issues: readonly Issue[]) {
    super(`Strata theme breaks ${issues.length} rule${issues.length === 1 ? "" : "s"}:\n${issues.map(({ path, message }) => `- ${path}: ${message}`).join("\n")}`);
    this.name = "StrataThemeError";
    this.issues = issues;
  }
}

/** Whether `value` is a built theme rather than a token source. */
export const isTheme = (value: TokenGroup | StrataTheme): value is StrataTheme => Array.isArray((value as StrataTheme).issues) && typeof (value as StrataTheme).css === "function";
/** The token source of a theme, or the source itself; the defaults when absent. */
export const sourceOf = (base: TokenGroup | StrataTheme | undefined): TokenGroup => (base === undefined ? strataSource : isTheme(base) ? base.source : base);
