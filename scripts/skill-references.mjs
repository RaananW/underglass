/**
 * The reference files of the `underglass` agent skill (`skills/underglass/references/`), generated from `docs/`.
 *
 * An agent skill (https://agentskills.io) is a folder an AI coding agent installs: a short `SKILL.md` that says
 * when to use it and what to do, and reference files the agent reads when a task needs them. `SKILL.md` is
 * written by hand. The references are the Guide and Reference pages of the documentation site, the pages
 * `llms-full.txt` holds, one file per page, so the skill never says anything the documentation does not.
 *
 * Unlike the site's generated pages, the references are committed: an agent installs the skill from the
 * repository as it is, and `@underglass/core` packs a copy of the folder (`docs/distribution.md`, "The agent
 * skill"). `scripts/sync-skills.mjs` (`npm run build:skills`) writes them, and
 * `tests/unit/skills.unit.test.mjs` fails when they differ from what `docs/` generates now.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fullSections, readPage, rewriteLink, routes, sidebar, site, url } from "../examples/docs/pages.mjs";

/** The skill's folder and its references folder, from the repository root. */
export const skill = "skills/underglass";
export const referencesDirectory = `${skill}/references`;

/** Each published source the skill holds, with its route: the Guide and Reference pages, in sidebar order. */
export const referencePages = sidebar.filter(group => fullSections.has(group.label)).flatMap(group => group.pages);

/** The reference file of a route. The folder is flat, so `guide/effects` and `reference/effects` keep their group. */
export const referenceFile = route => `${route.replace(/\//g, "-")}.md`;

/** The site URL of each reference page, mapped to its file. */
const files = new Map(referencePages.map(([, route]) => [`${site}${url(route)}`, referenceFile(route)]));

/**
 * Rewrites one link target of a reference: a link to another reference becomes that file (they share a folder),
 * and every other relative link becomes an absolute URL, on the site or on GitHub, as in the site's Markdown copies.
 */
export function referenceLink(target, source, map) {
  const rewritten = rewriteLink(target, source, map, site);
  const at = rewritten.indexOf("#"), page = at < 0 ? rewritten : rewritten.slice(0, at);
  return `${files.get(page) ?? page}${at < 0 ? "" : rewritten.slice(at)}`;
}

/** The `##` headings of a page body, outside fenced code. */
function headings(body) {
  let fenced = false;
  return body.split("\n").flatMap(line => {
    if (/^\s*(?:```|~~~)/.test(line)) { fenced = !fenced; return []; }
    return !fenced && line.startsWith("## ") ? [line.slice(3).trim()] : [];
  });
}

/** A page longer than this many lines starts with a list of its sections, so an agent can search for one. */
const contentsFrom = 100;

/**
 * One reference file from a `docs/` file: a note that it is generated, the title, the page's URL, a list of
 * sections for a long page, then the page with its links rewritten by `referenceLink`.
 */
export function reference(markdown, source, map) {
  const { title, body } = readPage(markdown, source, map, site, referenceLink);
  const sections = body.split("\n").length > contentsFrom ? headings(body) : [];
  return [
    `<!-- Generated from docs/${source} by \`npm run build:skills\`. Do not edit: change the source and run it again. -->`,
    `# ${title}`,
    "",
    `Online: ${site}${url(map.get(source))}`,
    ...(sections.length ? ["", "Sections:", "", ...sections.map(section => `- ${section}`)] : []),
  ].join("\n") + `\n${body}`;
}

/** Every reference file as `docs/` generates it now: file name to content. `root` is the repository root. */
export async function buildReferences(root = ".") {
  const map = routes(await readdir(join(root, "docs/ui-library/components")));
  const built = new Map();
  for (const [source, route] of referencePages) {
    built.set(referenceFile(route), reference(await readFile(join(root, "docs", source), "utf8"), source, map));
  }
  return built;
}
