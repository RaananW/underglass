/**
 * `@underglass/ui/tokens`: the Strata design tokens and their framework-neutral runtime. The token source is
 * W3C Design Tokens JSON (also exported as `@underglass/ui/tokens.json`); the stylesheet generated from it is
 * `@underglass/ui/css/tokens.css`. Themes, characters and the scene settings the tokens resolve to are here too.
 * The Strata rendering model's reference implementation is `@underglass/ui/reference`, and the generators of its
 * conformance suites are `@underglass/ui/conformance` (the suites themselves ship as `conformance/*.json`).
 */
import { strataSource } from "./source.ts";
import type { TokenGroup } from "./model.ts";

/** The Strata token source (W3C Design Tokens format). */
export const strataTokens: TokenGroup = strataSource;

export { blend, flatten, namespace, numeric, resolve, themesOf, valueOf } from "./model.ts";
export type { ResolveOptions, ThemeInfo, Token, TokenGroup, TokenMeta, TokenNode, TokenValue } from "./model.ts";
export { contrast, luminance, nearBlack, onColour, parseHex, scale, textColour, toHex } from "./contrast.ts";
export type { Rgb } from "./contrast.ts";
export { validateTokens } from "./validate.ts";
export type { Issue } from "./validate.ts";
export { cssVariable, layerOrder, literal as tokenCssValue, tokensToCss } from "./css.ts";
export type { TokensCssOptions } from "./css.ts";
export { finish, finishGradient, finishRecipes } from "./finish.ts";
export type { FinishRecipe } from "./finish.ts";
export { StrataThemeError } from "./theme-base.ts";
export { createStrataTheme, loadStrataTheme, themeTokenPaths } from "./theme.ts";
export type { CreateThemeOptions, StrataTheme, StrataThemeInput, ThemedColour } from "./theme-base.ts";
export { charactersToCss } from "./character-css.ts";
export { applyCharacter, characterNames, characterOf, defaultCharacter, instrumentSettings, isProvisional } from "./character.ts";
export type { AppliedCharacter, CharacterInfo, InstrumentSettings, StrataCharacter } from "./character.ts";
// The scene settings the tokens resolve to (the rendering model's own types are in `@underglass/ui/reference`).
export { sceneSettings } from "./scene.ts";
export type { SceneSettings } from "./scene.ts";
