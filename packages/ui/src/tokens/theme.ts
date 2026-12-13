/**
 * Application themes (design language section 15, layer 2): a theme is the token source with an application's
 * changes applied, validated against every invariant. It serialises to the W3C Design Tokens format, so it can be
 * shared, versioned and loaded at runtime.
 */
import { applyCharacter, isProvisional, type StrataCharacter } from "./character.ts";
import { tokensToCss } from "./css.ts";
import { strataSource } from "./source.ts";
import { flatten, namespace, themesOf, type TokenGroup, type TokenNode, type TokenValue } from "./model.ts";
import {
  StrataThemeError, isTheme, sourceOf,
  type CreateThemeOptions, type StrataTheme, type StrataThemeInput, type ThemedColour,
} from "./theme-base.ts";
import { validateTokens, type Issue } from "./validate.ts";

export { StrataThemeError, isTheme, sourceOf };
export type { CreateThemeOptions, StrataTheme, StrataThemeInput, ThemedColour };

/** The token at a dotted path in `source`, or undefined. */
function tokenAt(source: TokenGroup, path: string): TokenNode | undefined {
  let node: unknown = source;
  for (const key of path.split(".")) node = (node as Record<string, unknown> | undefined)?.[key];
  return node && typeof node === "object" && "$value" in node ? node as TokenNode : undefined;
}

/** Strata metadata of a token, created when absent. */
const metaOf = (token: TokenNode) => ((token.$extensions ??= {})[namespace] ??= {});

/** Builds a theme from `input` over the defaults (or `options.base`), then validates it. */
export function createStrataTheme(input: StrataThemeInput = {}, options: CreateThemeOptions = {}): StrataTheme {
  const issues: Issue[] = [];
  let source = structuredClone(sourceOf(options.base));
  // Section 19: the character first, so the application's own changes below override any of its tokens.
  let character: StrataTheme["character"];
  if (input.character !== undefined) {
    const applied = applyCharacter(source, input.character, { scoped: options.scoped });
    source = applied.source;
    issues.push(...applied.issues);
    if (applied.character) character = describe(applied.character, applied.applied);
    if (character?.provisional.length && options.development) {
      console.warn(`Strata character ${character.name} (${character.status}): provisional values in ${character.provisional.join(", ")}`);
    }
  }
  const themeNames = Object.keys(themesOf(source));

  const set = (path: string, value: TokenValue) => {
    const token = tokenAt(source, path);
    if (!token) { issues.push({ path, message: "is not a Strata token" }); return; }
    const meta = metaOf(token);
    token.$value = value;
    // An explicit value replaces the depth blend; a colour set this way applies to every theme.
    delete meta.anchors;
    if (meta.themes) for (const theme of Object.keys(meta.themes)) meta.themes[theme] = value;
  };
  const setColour = (role: string, colour: ThemedColour) => {
    const path = `colour.${role}`, token = tokenAt(source, path);
    if (!token) { issues.push({ path, message: "is not a Strata colour role" }); return; }
    const themes = (metaOf(token).themes ??= {});
    const values = typeof colour === "string" ? { light: colour } : colour;
    for (const [theme, value] of Object.entries(values)) {
      if (value === undefined) continue;
      if (!themeNames.includes(theme)) { issues.push({ path, message: `has no theme named ${theme}` }); continue; }
      themes[theme] = value;
      if (theme === "light") token.$value = value;
    }
  };

  if (input.depth !== undefined) set("depth", input.depth);
  for (const [name, value] of Object.entries(input.light ?? {})) if (value !== undefined) set(`light.${name}`, value);
  for (const [role, colour] of Object.entries(input.colour ?? {})) if (colour !== undefined) setColour(role, colour);
  for (const [role, preset] of Object.entries(input.roles ?? {})) if (preset !== undefined) set(`material.roles.${role}`, preset);
  for (const [name, on] of Object.entries(input.feedback ?? {})) if (on !== undefined) set(`feedback.${name}`, on ? 1 : 0);
  for (const [path, anchors] of Object.entries(input.anchors ?? {})) {
    const token = tokenAt(source, path);
    if (!token || !metaOf(token).anchors) { issues.push({ path, message: "is not a depth-blended token" }); continue; }
    metaOf(token).anchors = anchors;
    token.$value = token.$type === "dimension" ? `${anchors[1]}px` : anchors[1];
  }
  for (const [path, value] of Object.entries(input.tokens ?? {})) {
    if (path.startsWith("colour.") && typeof value === "string") setColour(path.slice(7), Object.fromEntries(themeNames.map(theme => [theme, value])));
    else set(path, value);
  }

  issues.push(...validateTokens(source));
  if (options.strict && issues.length) throw new StrataThemeError(issues);
  let cachedCss: string | undefined;
  return {
    source,
    issues,
    css: () => (cachedCss ??= tokensToCss(source, { layer: "strata.theme" })),
    toJSON: () => structuredClone(source),
    ...(character ? { character } : {}),
  };
}

/** A character's name and status, and the provisional paths among the tokens it set. */
function describe(character: StrataCharacter, applied: readonly string[]): NonNullable<StrataTheme["character"]> {
  return { name: character.name, status: character.status, provisional: applied.filter(path => isProvisional(character, path)) };
}

/** Loads a theme serialised with `toJSON()` (or any W3C Design Tokens source in Strata's shape) and validates it. */
export function loadStrataTheme(json: TokenGroup, options: Pick<CreateThemeOptions, "strict"> = {}): StrataTheme {
  return createStrataTheme({}, { ...options, base: json });
}

/** Every token path a theme can set, for tooling. */
export function themeTokenPaths(source: TokenGroup = strataSource): string[] {
  return flatten(source).map(token => token.path);
}
