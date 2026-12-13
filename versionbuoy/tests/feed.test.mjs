import test from "node:test";
import assert from "node:assert/strict";
import {
  normalize,
  parseManifest,
  readBackup,
  digest,
  loadWatch,
  classify,
  publicURL,
  cleanNotes,
} from "../lib/feed.ts";
import sample from "../lib/examples.json" with { type: "json" };
const src = { kind: "github", name: "vitejs/vite", pre: false, prefix: "v", range: "" };
const npm = { kind: "npm", name: "@testing-library/react", range: "^5.6.0", pre: false };
test("Public URLs normalize to registry names", () => {
  assert.equal(
    normalize("github", "https://github.com/facebook/react/releases/latest"),
    "facebook/react",
  );
  assert.equal(normalize("github", "github.com/example/thing"), "");
  assert.equal(normalize("github", "one/.."), "");
  assert.equal(normalize("npm", "https://www.npmjs.com/package/@a/b"), "@a/b");
  assert.equal(normalize("pypi", "A.foo_B"), "a-foo-b");
  assert.equal(normalize("pypi", ".."), "");
  assert.equal(normalize("npm", "private.invalid/a/b"), "");
});
test("Manifest import excludes local names, remotes and duplicates", () => {
  const names = parseManifest(
    JSON.stringify({
      dependencies: {
        react: "^19.0.0",
        local: "file:../here",
        a: "workspace:*",
        b: "https://example.org/",
        "@scope/name": "^4.1",
      },
      devDependencies: { react: "*", vitest: "3.0.1" },
    }),
  );
  assert.deepEqual(names.map((x) => x.name).sort(), ["@scope/name", "react", "vitest"]);
  assert.equal(names.find((n) => n.name === "react").range, "^19.0.0");
  assert.throws(() => parseManifest("[]"));
  assert.throws(() => parseManifest('{"scripts":{}}'));
});
test("Filter tags and drafts before comparing dates", async () => {
  let readURL = "";
  const check = await loadWatch(src, undefined, async (url, options) => {
    readURL = url;
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    return Response.json([
      { tag_name: "plugin@8" },
      { tag_name: "v8", draft: true },
      { tag_name: "v8.1", prerelease: true },
      { tag_name: "v5.0.1", published_at: "2025-03-02" },
      { tag_name: "v5.0.2", published_at: "2025-04-05" },
    ]);
  });
  assert.match(readURL, /vitejs\/vite\/releases/);
  assert.deepEqual(
    check.history.map((x) => x.version),
    ["v5.0.2", "v5.0.1"],
  );
  assert.equal(classify({ ...check, seen: "v5.0.1" }).change, "Patch");
});
test("Prerelease opt-in is preserved", async () => {
  const w = await loadWatch({ ...src, pre: true }, undefined, async () =>
    Response.json([{ tag_name: "v3-beta.2", prerelease: true }]),
  );
  assert.equal(w.history[0].pre, true);
  assert.match(publicURL(w, "release/3"), /tag\/release%2F3$/);
});
test("npm range and review status are independent", async () => {
  const prev = { ...sample[3], ...npm, seen: "5.8.0", favorite: true };
  const latest = await loadWatch(npm, prev, async (url) => {
    assert.match(url, /@testing-library%2freact\/latest/);
    return Response.json({ version: "6.0.0" });
  });
  assert.equal(latest.favorite, true);
  assert.equal(latest.seen, "5.8.0");
  assert.equal(classify(latest).change, "Major");
  assert.equal(classify(latest).outside, true);
  assert.equal(classify({ ...latest, seen: "6.0.0" }).pending, false);
  assert.equal(classify({ ...latest, range: "^6.0.0" }).outside, false);
  assert.equal(classify({ ...latest, range: ">=10.0" }).below, true);
});
test("PyPI records a history without repeating the latest", async () => {
  const source = { kind: "pypi", name: "django", pre: false, range: "" };
  const q = async () => Response.json({ info: { version: "4.0b2", summary: "A sample release" } });
  const at = await loadWatch(source, undefined, q);
  const again = await loadWatch(source, at, q);
  assert.equal(again.history.length, 1);
  assert.equal(classify({ ...again, seen: "4.0b1" }).change, "Changed");
});
test("Failed lookups give distinct, actionable messages", async () => {
  await assert.rejects(
    loadWatch(src, undefined, async () => new Response(null, { status: 429 })),
    /limit/,
  );
  await assert.rejects(
    loadWatch(src, undefined, async () => new Response(null, { status: 404 })),
    /not found/,
  );
  await assert.rejects(
    loadWatch(src, undefined, async () => {
      throw Error("offline");
    }),
    /connection/,
  );
  await assert.rejects(
    loadWatch(src, undefined, async () => Response.json([])),
    /matching/,
  );
});
test("Restores a real example, rejects invalid and duplicate entries", () => {
  assert.equal(readBackup(sample).length, 6);
  for (const value of [
    null,
    {},
    [...sample, sample[0]],
    [{ ...sample[0], history: [] }],
    [{ ...sample[0], kind: "elsewhere" }],
  ])
    assert.throws(() => readBackup(value));
  assert.match(digest(sample), /outside range/);
  assert.match(digest(sample), /https:\/\/github.com\/vitejs\/vite\/releases\/tag\/v/);
});
test("Release note cleanup keeps useful text", () => {
  assert.equal(
    cleanNotes("## **Fixed**\n\n[Issue](https://example.org)\n<!--ignore-->"),
    "Fixed\n\nIssue",
  );
});
