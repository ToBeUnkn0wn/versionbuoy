import { build } from "esbuild";
import { existsSync, readFileSync, writeFileSync, cpSync, mkdirSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { renderToString } from "react-dom/server";
import { createElement } from "react";

const app = process.argv[2] || "versionbuoy";
if (!/^[a-z][-a-z0-9]{1,50}$/.test(app)) throw Error("Invalid app folder");
const meta = JSON.parse(readFileSync(app + "/product.json", "utf8"));
const root = resolve("deploy", app, "public");
const deploy = resolve("deploy", app);
const base = "https://" + meta.slug + ".pages.dev";
const jsCommon = {
  bundle: true,
  jsx: "automatic",
  legalComments: "none",
  minify: true,
  logLevel: "silent",
  charset: "utf8",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
};
mkdirSync(root, { recursive: true });
mkdirSync(".local", { recursive: true });
cpSync(app + "/public", root, { recursive: true });
const serverScript = resolve(".local", "render-" + app + ".mjs");
await build({
  ...jsCommon,
  entryPoints: [app + "/app/page.tsx"],
  packages: "external",
  platform: "node",
  format: "esm",
  outfile: serverScript,
});
const Component = (await import(pathToFileURL(serverScript).href)).default;
const page = renderToString(createElement(Component));
const entry = `import {hydrateRoot} from "react-dom/client";import {createElement} from "react";import Page from "./${app}/app/page.tsx";hydrateRoot(document.getElementById('app'),createElement(Page));`;
await build({
  ...jsCommon,
  stdin: { contents: entry, resolveDir: process.cwd(), loader: "tsx" },
  format: "esm",
  platform: "browser",
  outfile: join(root, "app.js"),
});
await build({
  entryPoints: [app + "/app/globals.css"],
  bundle: true,
  legalComments: "none",
  minify: true,
  external: ["/fonts/*", "/assets/*"],
  outfile: join(root, "style.css"),
});
const hash = (file) =>
  createHash("sha256")
    .update(readFileSync(join(root, file)))
    .digest("hex")
    .slice(0, 12);
const share = ["share.png", "preview.jpg"].find((file) => existsSync(join(root, file)));
const image = share
  ? `<meta property="og:image" content="${base}/${share}"><meta name="twitter:card" content="summary_large_image">`
  : "";
writeFileSync(
  join(root, "index.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${meta.title}</title><meta name="description" content="${meta.description}"><meta name="referrer" content="no-referrer"><meta property="og:type" content="website"><meta property="og:title" content="${meta.title}"><meta property="og:description" content="${meta.description}">${image}<link rel="canonical" href="${base}/"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css?v=${hash("style.css")}"><script type="module" src="/app.js?v=${hash("app.js")}"></script></head><body><div id="app">${page}</div></body></html>`,
);
writeFileSync(
  join(root, "_headers"),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ${(meta.connect || []).join(" ")}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; worker-src 'self' blob:
/fonts/*
  Cache-Control: public, max-age=604800
`,
);
writeFileSync(
  join(root, "robots.txt"),
  "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /r/\nSitemap: " + base + "/sitemap.xml\n",
);
writeFileSync(
  join(root, "sitemap.xml"),
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' +
    base +
    "/</loc></url></urlset>",
);
if (meta.routes) {
  await build({
    ...jsCommon,
    entryPoints: [app + "/worker/index.ts"],
    format: "esm",
    platform: "browser",
    outfile: join(root, "_worker.js"),
  });
  writeFileSync(
    join(root, "_routes.json"),
    JSON.stringify({ version: 1, include: meta.routes, exclude: [] }),
  );
}
console.log("Built", app, base, "with", readdirSync(root).length, "top-level entries");
