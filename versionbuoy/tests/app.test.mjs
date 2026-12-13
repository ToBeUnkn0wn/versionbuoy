import { test } from "node:test";
import assert from "node:assert/strict";
import { installDOM } from "../../scripts/dom.mjs";
const dom = installDOM();
const { createElement } = await import("react");
const { render, screen, fireEvent, waitFor, cleanup, within } =
  await import("@testing-library/react");
const { default: App } = await import("../app/page.tsx");
const byName = (s) => screen.getByRole("button", { name: s });
const setup = () => render(createElement(App));
const native = globalThis.fetch;
test.afterEach(() => {
  cleanup();
  localStorage.clear();
  globalThis.fetch = native;
});
test.after(() => dom.window.close());
test("Source is a GitHub link, the example is offline and bad input is explained", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw Error();
  };
  setup();
  const source = screen.getByRole("link", { name: /Source code/ });
  assert.equal(source.href, "https://github.com/ToBeUnkn0wn/versionbuoy");
  assert.equal(source.hasAttribute("download"), false);
  fireEvent.click(byName("Track"));
  assert.match(screen.getByRole("alert").textContent, /owner\/repo/);
  fireEvent.click(byName(/vitejs\/vite/));
  assert.ok(byName("Track this project"));
  assert.equal(calls, 0);
});
test("Track, review, reload, refresh and see a new version", async () => {
  let version = "v1.5.0",
    calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json([
      { tag_name: version, published_at: "2026-01-01T12:00:00Z", body: "Release notes" },
    ]);
  };
  setup();
  fireEvent.change(screen.getByRole("textbox", { name: /Public repository/ }), {
    target: { value: "https://github.com/example/demo" },
  });
  fireEvent.click(byName("Track"));
  await screen.findByText("Your watchlist");
  fireEvent.click(byName("Mark reviewed"));
  assert.ok(screen.getByText("All caught up", { exact: false }));
  cleanup();
  setup();
  assert.ok(screen.getByText("example/demo"));
  assert.equal(calls, 1);
  version = "v2.0.1";
  fireEvent.click(byName("Refresh all"));
  await screen.findByText("Major");
  assert.equal(calls, 2);
  fireEvent.click(byName(/example\/demo/));
  fireEvent.click(byName("Project settings"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Remove"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Remove"));
  assert.ok(screen.getByText("Your list is empty"));
});
test("A failed registry refresh does not drop saved projects", async () => {
  globalThis.fetch = async () => Response.json({ version: "3.0.0", description: "Sample" });
  setup();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "npm" } });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "chalk" } });
  fireEvent.click(byName("Track"));
  await screen.findByText("chalk");
  globalThis.fetch = async () => new Response("", { status: 429 });
  fireEvent.click(byName("Refresh all"));
  await waitFor(() => assert.match(screen.getByRole("alert").textContent, /limit/));
  assert.ok(screen.getByText("chalk"));
  assert.ok(screen.getAllByText(/3.0.0/).length > 0);
});
