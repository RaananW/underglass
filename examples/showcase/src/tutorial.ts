import { createElement as h } from "react";
import { exampleMarkdownPath, type ExampleId } from "./catalog.ts";
import { polyfill, support, tutorialOf } from "./tutorials.ts";

export function Tutorial({ id, base, standalone = false }: { id: ExampleId; base: string; standalone?: boolean }) {
  const { title, summary, preview, try: steps, how, code, language, links } = tutorialOf(id, base);
  return h("article", { className: "example-tutorial", "aria-labelledby": "example-tutorial-title" },
    h(standalone ? "h1" : "h2", { id: "example-tutorial-title" }, title),
    h("p", null, summary),
    h("img", { src: preview.src, alt: preview.alt, width: preview.width, height: preview.height, loading: standalone ? "eager" : "lazy" }),
    h(standalone ? "h2" : "h3", null, "What to try"),
    h("p", null, steps),
    h(standalone ? "h2" : "h3", null, "How it works"),
    h("p", null, how),
    h("pre", null, h("code", { className: `language-${language}` }, code)),
    h(standalone ? "h2" : "h3", null, "Browser support and fallback"),
    h("p", null, support),
    h("p", null, h("a", { href: polyfill.href }, h("code", null, polyfill.name)), ` ${polyfill.options}`),
    h("ul", null, [...links, { name: "Read this tutorial as Markdown", href: `${base}${exampleMarkdownPath(id)}` }]
      .map(({ name, href }) => h("li", { key: href }, h("a", { href }, name)))),
  );
}
