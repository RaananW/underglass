/**
 * Unit tests for the public showcase: base path policy, routing, the gallery's groups and pictures, the page metadata
 * `examples/showcase/seo.ts` writes, the GitHub Pages workflow file, and `scripts/check-showcase-assets.mjs`. Reads files relative to the repository root, so
 * run from the root with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, mkdir, writeFile, rm, realpath } from "node:fs/promises";
import { symlinkOrSkip } from "../helpers/symlink.mjs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { showcaseBase } from "../../examples/showcase/site-policy.mjs";
import { route, examples, examplePath, exampleMarkdownPath, exampleTitle, exampleFromPath, fluidStage, groups, neighbours, pageMeta, site, thumbnail, thumbnailSize } from "../../examples/showcase/src/catalog.ts";
import { headTags, exampleBody, sitemap, robots, notFoundPage, structuredData, defaultImage } from "../../examples/showcase/seo.ts";
import { tutorialMarkdown } from "../../examples/showcase/src/tutorials.ts";
import { inlineCss } from "../../examples/showcase/inline-css.ts";

test("showcase project base is deterministic and rejects unsafe URL shapes", () => {
  assert.equal(showcaseBase(), "/underglass/");
  for (const base of ["/", "/project-name/", "/nested/project/"]) assert.equal(showcaseBase(base), base);
  for (const base of ["https://host/", "//host/", "/underglass", "/../", "/x?y/", "/x#y/", ""]) {
    assert.throws(() => showcaseBase(base), /CANVAS_SHOWCASE_BASE/);
  }
});
test("showcase paths and old hash links remain local and predictable", () => {
  for (const example of examples) {
    assert.equal(route(`#/${example.id}`), example.id);
    assert.equal(examplePath(example.id), `examples/${example.id}`);
    for (const base of ["/", "/underglass/"]) {
      for (const suffix of ["", "/", ".html"]) assert.equal(exampleFromPath(`${base}examples/${example.id}${suffix}`, base), example.id);
    }
  }
  assert.equal(route("#/missing"), "layers");
  for (const path of ["/", "/examples", "/examples/", "/examples/missing", "/examples/motion/extra", "/underglass/examples/motion", "/other"]) assert.equal(exampleFromPath(path, "/"), undefined);
  assert.equal(exampleFromPath("/examples/motion", "/underglass/"), undefined);
});
test("the gallery shows every example once, each with its two pictures, and the steps go round the catalog", async () => {
  // Every example is in exactly one group, and a group lists its examples in catalog order.
  const grouped = groups.flatMap(group => group.ids), order = examples.map(example => example.id);
  assert.deepEqual([...grouped].sort(), [...order].sort());
  for (const group of groups) assert.deepEqual([...group.ids], order.filter(id => group.ids.includes(id)), group.id);
  // The pictures are JPEGs of the sizes the pages reserve for them (a JPEG's frame header holds its height and width).
  const size = bytes => { for (let at = 2; at < bytes.length;) { const marker = bytes[at + 1], length = bytes.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xc2) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) }; at += 2 + length; } return undefined; };
  for (const id of order) {
    for (const small of [false, true]) {
      const address = thumbnail(id, "/underglass/", small);
      assert.equal(address, `/underglass/thumbs/${id}${small ? "-s" : ""}.jpg`);
      const bytes = await readFile(`examples/showcase/public${address.slice("/underglass".length)}`), expected = small ? thumbnailSize.small : thumbnailSize;
      assert.deepEqual(size(bytes), { width: expected.width, height: expected.height }, address);
      assert.ok(bytes.length < (small ? 30_000 : 80_000), `${address} is ${bytes.length} bytes`);
    }
  }
  // Two examples have a fluid stage; the others share the fixed one.
  assert.deepEqual(order.filter(fluidStage), ["instrument", "transitions"]);
  // Previous and next follow the catalog and wrap at its ends.
  assert.deepEqual([neighbours("layers").previous.id, neighbours("layers").next.id], ["transitions", "motion"]);
  assert.deepEqual([neighbours("transitions").previous.id, neighbours("transitions").next.id], ["instrument", "layers"]);
});
test("every page has its own title, description, canonical URL and structured data", () => {
  // The home page, the examples' index (no id) and every example's page.
  const pages = ["home", undefined, ...examples.map(example => example.id)];
  const titles = new Set(pages.map(id => pageMeta(id).title));
  assert.equal(titles.size, pages.length);
  for (const id of pages) {
    const { title, description } = pageMeta(id), url = `${site.origin}/${id === "home" ? "" : id ? `examples/${id}` : "examples"}`;
    assert.ok(title.length <= 70, `${id}: title too long`);
    // Bing Webmaster Tools reports descriptions under about 120 characters as too short and over 160 as too long.
    assert.ok(description.length >= 120 && description.length <= 160, `${id}: description has ${description.length} characters`);
    const head = headTags(id, defaultImage);
    assert.equal((head.match(/<title>/g) ?? []).length, 1);
    assert.match(head, new RegExp(`<link rel="canonical" href="${url}">`));
    assert.match(head, new RegExp(`<meta property="og:url" content="${url}">`));
    assert.match(head, /<meta name="twitter:card" content="summary_large_image">/);
    // The JSON-LD parses back to the graph, and no data string can close its script element.
    const json = /<script type="application\/ld\+json">(.*)<\/script>/.exec(head)[1];
    assert.ok(!json.includes("<"));
    assert.deepEqual(JSON.parse(json), structuredData(id));
  }
  // Attribute text is escaped.
  assert.ok(headTags("compare", defaultImage).includes("GPU or CSS?"));
  assert.ok(!/content="[^"]*[<>][^"]*"/.test(headTags(undefined, defaultImage)));
  const urls = [...sitemap().matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(urls, [`${site.origin}/`, `${site.origin}/examples`, ...examples.map(example => `${site.origin}/examples/${example.id}`)]);
  // The home page is the software, the studio's pages are pages of the site under "Examples".
  assert.equal(structuredData("home")["@graph"][1]["@type"], "SoftwareSourceCode");
  assert.deepEqual(structuredData("motion")["@graph"][1].itemListElement.map(item => item.name), ["Underglass", "Examples", "Card deck"]);
  assert.equal(robots(), `User-agent: *\nAllow: /\n\nSitemap: ${site.origin}/sitemap.xml\n`);
  assert.match(notFoundPage("/"), /<meta name="robots" content="noindex">/);
});
test("initial HTML and Markdown teach every example and link to its resources", async () => {
  const gallery = exampleBody(undefined, "/underglass/");
  for (const { id, title, topic } of examples) {
    assert.ok(gallery.includes(`href="/underglass/${examplePath(id)}"`));
    assert.ok(pageMeta(id).title.includes(title) && pageMeta(id).title.includes(topic));
    const markdown = tutorialMarkdown(id);
    assert.ok(markdown.startsWith(`# ${exampleTitle(id)}\n`));
    const snippet = /^```(\w+)\n([\s\S]+?)\n```$/m.exec(markdown);
    assert.ok(snippet, `${id}: short fenced example code`);
    const source = /\/blob\/main\/(examples\/showcase\/src\/[^)]+)\)/.exec(markdown);
    assert.ok(source, `${id}: link to specific example source`);
    await readFile(source[1], "utf8");
    assert.match(markdown, /\]\(https:\/\/underglass\.dev\/docs\/(?:guide|strata)\//);
    assert.match(markdown, /@underglass\/html-in-canvas-polyfill.*\/docs\/guide\/polyfill/);
    assert.ok(markdown.includes(`${site.origin}/${examplePath(id)})`));
    assert.ok(markdown.includes(`${site.origin}/thumbs/${id}.jpg)`));
    for (const base of ["/", "/underglass/"]) {
      const body = exampleBody(id, base);
      assert.doesNotMatch(body, /<noscript/);
      assert.ok(body.includes(`<h1 id="example-tutorial-title">${exampleTitle(id)}</h1>`));
      assert.ok(body.includes(`src="${base}thumbs/${id}.jpg"`));
      assert.ok(body.includes(`<code class="language-${snippet[1]}">${snippet[2]
        .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;")}</code>`));
      assert.ok(body.includes(`href="${base}${exampleMarkdownPath(id)}"`));
      assert.ok(headTags(id, defaultImage, base).includes(`type="text/markdown" href="${base}${exampleMarkdownPath(id)}"`));
    }
  }
});
test("Pages workflow deploys only main, uses immutable pins and confines deployment permissions", async () => {
  // Normalise CRLF so the multi-line regular expressions below also match on Windows checkouts.
  const workflow = (await readFile(".github/workflows/showcase-pages.yml", "utf8")).replaceAll(String.fromCharCode(13, 10), String.fromCharCode(10));
  assert.match(workflow, /on:\n  push:\n    branches: \[main\]\n/);
  assert.match(workflow, /\n  workflow_dispatch:/);
  assert.ok(!/\n  (pull_request|pull_request_target|schedule):/.test(workflow));
  for (const action of workflow.matchAll(/uses: (\S+)/g)) assert.match(action[1], /^[\w/-]+@[a-f0-9]{40}$/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /path: examples\/showcase\/dist/);
  assert.equal((workflow.match(/pages: write/g) ?? []).length, 1);
  assert.ok(workflow.indexOf("pages: write") > workflow.indexOf("  deploy:"));
  assert.match(workflow, /id-token: write/);
  assert.match(workflow, /npm ci --ignore-scripts --no-audit --no-fund/);
});
test("public output guard fails before an unexpected artifact can be uploaded", async t => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "canvas-showcase-assets-unit-"));
  try {
    await mkdir(join(root, "assets"));
    await writeFile(join(root, "index.html"), "<html>Showcase</html>");
    await writeFile(join(root, "assets/index-abc.js"), "export {}");
    await writeFile(join(root, "assets/index-abc.css"), "body{}");
    // The pages and site files `seo.ts` writes, and the icons and social card from `public/`.
    await mkdir(join(root, "examples"));
    for (const name of ["404.html", "examples.html", "robots.txt", "sitemap.xml", "favicon.svg", "examples/index.html", "examples/motion.html"]) await writeFile(join(root, name), "text");
    await writeFile(join(root, "og.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    // The example cards' pictures, also from `public/`.
    await mkdir(join(root, "thumbs"));
    await writeFile(join(root, "thumbs/motion-s.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    await writeFile(join(root, "apple-touch-icon.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    // Runs the checker as a child process on the fake build output and returns its status and stderr.
    const check = () => spawnSync(process.execPath, ["scripts/check-showcase-assets.mjs", root], { encoding: "utf8" });
    assert.equal(check().status, 0);
    if (await symlinkOrSkip(t, "index-abc.js", join(root, "assets/alias.js"))) {
      assert.match(check().stderr, /Public asset symlink refused/);
      await rm(join(root, "assets/alias.js"));
    }
    await writeFile(join(root, "assets/index-abc.js"), "PRIVATE KEY");
    assert.match(check().stderr, /Private or mapped public asset refused/);
    await writeFile(join(root, "assets/index-abc.js"), "export {}");
    await writeFile(join(root, "assets/preview-abc.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    assert.equal(check().status, 0);
    await writeFile(join(root, "assets/preview-abc.jpg"), "not an image");
    assert.match(check().stderr, /Public image is not a JPEG/);
    await rm(join(root, "assets/preview-abc.jpg"));
    await writeFile(join(root, "apple-touch-icon.png"), "not an image");
    assert.match(check().stderr, /Public image is not a PNG/);
    await writeFile(join(root, "apple-touch-icon.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    await mkdir(join(root, "examples/nested"));
    assert.match(check().stderr, /Unexpected public directory/);
    await rm(join(root, "examples/nested"), { recursive: true });
    await writeFile(join(root, "examples/notes.txt"), "text");
    assert.match(check().stderr, /Unexpected public asset/);
    await rm(join(root, "examples/notes.txt"));
    assert.equal(check().status, 0);
    await writeFile(join(root, "assets/private.map"), "{}");
    const rejected = check();
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /Unexpected public asset/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a page's stylesheet is written into the page, and its file dropped unless something else names it", () => {
  const page = link => ({ type: "asset", fileName: "next.html", source: `<head>${link}</head>` });
  const link = '<link rel="stylesheet" crossorigin href="/underglass/assets/next-abc.css">';
  const css = { type: "asset", fileName: "assets/next-abc.css", source: "a{color:red}\n" };
  const bundle = { "next.html": page(link), "assets/next-abc.css": css, "assets/next-1.js": { type: "chunk", fileName: "assets/next-1.js", code: "export {}" } };
  inlineCss(["next.html"]).generateBundle({}, bundle);
  assert.equal(bundle["next.html"].source, "<head><style>a{color:red}</style></head>");
  assert.equal("assets/next-abc.css" in bundle, false);
  // A script that still names the stylesheet (Vite preloads a lazy chunk's styles) keeps the file.
  const kept = { "next.html": page(link), "assets/next-abc.css": css, "assets/lazy.js": { type: "chunk", fileName: "assets/lazy.js", code: 'load("next-abc.css")' } };
  inlineCss(["next.html"]).generateBundle({}, kept);
  assert.equal("assets/next-abc.css" in kept, true);
  // Text that would end the style element cannot come from a stylesheet.
  const closing = { "next.html": page(link), "assets/next-abc.css": { ...css, source: 'a::after{content:"</style>"}' } };
  inlineCss(["next.html"]).generateBundle({}, closing);
  assert.equal(closing["next.html"].source.match(/<\/style>/g).length, 1);
  assert.throws(() => inlineCss(["next.html"]).generateBundle({}, { "next.html": page("") }), /links no stylesheet/);
  assert.throws(() => inlineCss(["missing.html"]).generateBundle({}, {}), /not in the build/);
});
