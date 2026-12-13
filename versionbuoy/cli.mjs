#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { classify, digest, key, loadWatch, readBackup } from "./lib/feed.ts";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("-"));
const allowed = ["--json", "--updates", "--check", "--help"];
if (!file || args.includes("--help") || args.some((a) => a !== file && !allowed.includes(a))) {
  console.log(
    "Usage: node versionbuoy/cli.mjs WATCHLIST.json [--updates] [--json] [--check]\n\nReads a VersionBuoy backup and checks its public sources. Does not change the file.\n--check exits 2 on pending reviews, 1 on any registry error.",
  );
  if (!args.includes("--help")) process.exitCode = 1;
} else
  try {
    const items = readBackup(JSON.parse(await readFile(file, "utf8")));
    let pos = 0;
    const checked = new Array(items.length),
      issues = [];
    async function lane() {
      while (pos < items.length) {
        const i = pos++,
          w = items[i];
        try {
          checked[i] = await loadWatch(w, w);
        } catch (err) {
          issues.push(key(w) + " · " + err.message);
        }
      }
    }
    await Promise.all([lane(), lane(), lane()]);
    const watches = checked.filter(Boolean),
      updates = watches.filter((w) => classify(w).pending);
    const shown = args.includes("--updates") ? updates : watches;
    console.log(
      args.includes("--json")
        ? JSON.stringify(shown, null, 2)
        : shown.length
          ? digest(shown)
          : "No matching releases.",
    );
    for (const problem of issues) console.error(problem);
    if (issues.length) process.exitCode = 1;
    else if (args.includes("--check") && updates.length) process.exitCode = 2;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
