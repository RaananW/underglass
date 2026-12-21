/**
 * Unit tests for the documentation site (`examples/docs`): which `docs/` files it publishes, how
 * `examples/docs/pages.mjs` turns one into a Starlight page, and that the showcase's links to anatomy pages
 * name headings that exist. The built site's own links and anchors are checked by `scripts/assemble-site.mjs`
 * in `npm run build:site`. Reads files relative to the repository root, so run from the root with
 * `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { base, description, home, llmsFull, llmsIndex, markdownUrl, outputFile, readPage, repository, rewriteLinks, routes, sidebar, site, toMarkdown, toPage, url } from "../../examples/docs/pages.mjs";
import { examples, exampleMarkdownPath } from "../../examples/showcase/src/catalog.ts";

const components = await readdir("docs/ui-library/components");
const map = routes(components);

test("the live profile and the copyable React tutorial use the same component", async () => {
  const guide = await readFile("docs/guide/getting-started.md", "utf8");
  const demo = await readFile("examples/docs/src/profile.tsx", "utf8");
  const component = /```tsx\n([\s\S]*?function Profile\(\) \{[\s\S]*?\n\})\n/.exec(guide);
  assert.ok(component, "the guide contains the Profile example");
  assert.ok(demo.startsWith(component[1]), "the inline example matches the published imports and Profile");
});

test("docs site publishes every listed page and every component page, each with a title", async () => {
  for (const [source] of [home, ...sidebar.flatMap(group => group.pages)]) assert.ok(map.has(source), source);
  for (const file of components.filter(name => name.endsWith(".md") && name !== "README.md")) {
    assert.equal(map.get(`ui-library/components/${file}`), `strata/components/${file.slice(0, -3)}`);
  }
  assert.equal(new Set(map.values()).size, map.size, "routes are unique");
  for (const source of map.keys()) assert.match(await readFile(`docs/${source}`, "utf8"), /^# \S/, `${source} starts with a # title`);
  assert.equal(outputFile(""), "index.md");
  assert.equal(outputFile("guide/concepts"), "guide/concepts.md");
  assert.equal(url(""), "/docs");
  assert.equal(markdownUrl(""), "/docs/index.md");
  assert.equal(markdownUrl("guide/concepts"), "/docs/guide/concepts.md");
  assert.equal(base, "/docs/");
});

test("docs site rewrites relative links to site pages or GitHub, outside code", () => {
  const source = "guide/getting-started.md";
  const rewrite = markdown => rewriteLinks(markdown, source, map);
  assert.equal(rewrite("[Concepts](concepts.md)"), "[Concepts](/docs/guide/concepts)");
  assert.equal(rewrite("[API](../api.md#canvas-inside-a-layer)"), "[API](/docs/reference/api#canvas-inside-a-layer)");
  assert.equal(rewrite("[Docs](../README.md)"), "[Docs](/docs)");
  assert.equal(rewrite("[Knob](../ui-library/components/knob.md)"), "[Knob](/docs/strata/components/knob)");
  // Unpublished files and directories go to GitHub.
  assert.equal(rewrite("[Contract](../architecture.md#gpu-first-contract)"), `[Contract](${repository}/blob/main/docs/architecture.md#gpu-first-contract)`);
  assert.equal(rewrite("[Readme](../../README.md)"), `[Readme](${repository}/blob/main/README.md)`);
  assert.equal(rewrite("[Archive](../archive/)"), `[Archive](${repository}/tree/main/docs/archive/)`);
  // Absolute URLs, anchors and code are untouched.
  for (const text of ["[Site](https://underglass.dev/)", "[Top](#install)", "[Mail](mailto:a@b.c)", "`[x](concepts.md)`", "```md\n[x](concepts.md)\n```"]) {
    assert.equal(rewrite(text), text);
  }
  assert.throws(() => rewriteLinks("[Out](../../../x.md)", source, map), /leaves the repository/);
  // With an origin, site links become absolute; GitHub links are already.
  assert.equal(rewriteLinks("[Concepts](concepts.md) [Readme](../../README.md)", source, map, site),
    `[Concepts](${site}/docs/guide/concepts) [Readme](${repository}/blob/main/README.md)`);
});

test("docs site page frontmatter comes from the title and first paragraph", () => {
  const page = toPage("# Title: with \"quotes\"\r\n\r\nSee [concepts](concepts.md) and `code`.\r\n\r\n## Next\r\n", "guide/motion.md", map);
  assert.equal(page, [
    "---",
    'title: "Title: with \\"quotes\\""',
    'description: "See concepts and code."',
    `editUrl: "${repository}/edit/main/docs/guide/motion.md"`,
    'head: [{"tag":"link","attrs":{"rel":"alternate","type":"text/markdown","href":"/docs/guide/motion.md"}}]',
    "---",
    "",
    "See [concepts](/docs/guide/concepts) and `code`.",
    "",
    "## Next",
    "",
  ].join("\n"));
  assert.throws(() => toPage("No title\n", "x.md", map), /must start with a # title/);
  // A leading byte order mark (U+FEFF) is dropped.
  assert.match(toPage(`${String.fromCharCode(0xfeff)}# API reference\n\nEvery export.\n`, "api.md", map),
    /^---\ntitle: "API reference"\ndescription: "Every export."\n/);
  assert.equal(description("\n## Heading\n\n- list\n\n```js\ncode\n```\n"), undefined);
  const long = description(`${"word ".repeat(60)}\n`);
  assert.ok(long.length <= 160 && long.endsWith("…"), long);
  assert.equal(description("\nTwo forms:\n\n- one\n"), "Two forms.");
  // A component page skips its tier line and describes itself from its Purpose section.
  const component = readPage("# Knob\n\nTier A. Follows the conventions.\n\n## 1. Purpose and native element\n\nPicks a number.\n\n## 2. Object\n", "ui-library/components/knob.md", map);
  assert.equal(component.description, "Strata Knob: Picks a number.");
});

test("every published docs page has a meta description of 120 to 160 characters", async () => {
  // Bing Webmaster Tools reports shorter descriptions as too short and longer ones as too long.
  for (const source of map.keys()) {
    const { description: about } = readPage(await readFile(`docs/${source}`, "utf8"), source, map);
    assert.ok(about && about.length >= 120 && about.length <= 160, `${source}: ${about?.length} characters: ${about}`);
  }
});

/** GitHub's heading anchor for the ASCII headings these pages use (the site's ids match it). */
const slug = heading => heading.trim().toLowerCase().replace(/[^\w\- ]/g, "").replace(/ /g, "-");

test("showcase anatomy links name headings that exist", async () => {
  const source = await readFile("examples/showcase/src/instrument.tsx", "utf8");
  const links = [...source.matchAll(/page="([\w-]+)(?:#([\w-]+))?"/g)];
  assert.ok(links.length > 20, "the catalogue links its anatomy pages");
  for (const [, page, anchor] of links) {
    const markdown = await readFile(`docs/ui-library/components/${page}.md`, "utf8");
    if (anchor) assert.ok([...markdown.matchAll(/^#{2,6} (.+)$/gm)].some(match => slug(match[1]) === anchor), `${page}#${anchor}`);
  }
});

test("docs site writes Markdown copies, llms.txt and llms-full.txt for agents", async () => {
  const page = readPage("# Motion\r\n\r\nSee [concepts](concepts.md).\r\n", "guide/motion.md", map, site);
  assert.deepEqual(page, { title: "Motion", description: "See concepts.", body: `\nSee [concepts](${site}/docs/guide/concepts).\n` });
  assert.equal(toMarkdown(page), `# Motion\n\nSee [concepts](${site}/docs/guide/concepts).\n`);

  const pages = new Map([...map.values()].map(route => [route, { title: `T ${route}`, description: route === "guide/motion" ? undefined : `D ${route}`, body: "\nBody.\n" }]));
  const index = llmsIndex(map, pages);
  const intro = index.split("## Guide")[0];
  assert.match(intro, /^# Underglass\n\n> .*HTML-in-Canvas/);
  for (const adapter of ["react", "vue"]) {
    const { peerDependencies } = JSON.parse(await readFile(`packages/${adapter}/package.json`, "utf8"));
    assert.ok(intro.includes(`npm install @underglass/${adapter}`));
    for (const range of peerDependencies[adapter].split(" || ")) assert.ok(intro.includes(range), range);
  }
  assert.ok(intro.includes("npm install @underglass/html-in-canvas-polyfill"));
  assert.ok(intro.includes(`${site}/docs/guide/polyfill`));
  assert.ok(index.includes(`- [T guide/getting-started](${site}/docs/guide/getting-started.md): D guide/getting-started\n`));
  assert.ok(index.includes(`- [T guide/motion](${site}/docs/guide/motion.md)\n`), "no description, no colon");
  assert.ok(index.includes(`[llms-full.txt](${site}/docs/llms-full.txt)`));
  const headings = [...index.matchAll(/^## (.+)$/gm)].map(match => match[1]);
  assert.deepEqual(headings, [...sidebar.map(group => group.label), "Strata components", "Example tutorials", "Optional"]);
  const tutorials = [...index.matchAll(/\]\(https:\/\/underglass\.dev\/(examples\/[\w-]+\.md)\)/g)].map(match => match[1]);
  assert.deepEqual(tutorials, examples.map(({ id }) => exampleMarkdownPath(id)));
  // Every published page but the home page is listed once.
  const listed = [...index.matchAll(/\]\(https:\/\/underglass\.dev\/docs\/(.+)\.md\)/g)].map(match => match[1]);
  assert.deepEqual(new Set(listed), new Set([...map.values()].filter(Boolean)));
  assert.equal(listed.length, map.size - 1);

  // The full file holds the Guide and Reference pages only, in sidebar order, each with its URL.
  const full = llmsFull(map, pages);
  const titles = [...full.matchAll(/^# (.+)\n\nURL: (.+)$/gm)].map(match => [match[1], match[2]]);
  assert.deepEqual(titles, sidebar.slice(0, 2).flatMap(group => group.pages).map(([, route]) => [`T ${route}`, `${site}/docs/${route}`]));
});

