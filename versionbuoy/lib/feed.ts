import satisfies from "semver/functions/satisfies.js";
import valid from "semver/functions/valid.js";
import validRange from "semver/ranges/valid.js";
import compare from "semver/functions/compare.js";
import minVersion from "semver/ranges/min-version.js";
export const kinds = ["github", "npm", "pypi"] as const;
export type Kind = (typeof kinds)[number];
export const names = { github: "GitHub", npm: "npm", pypi: "PyPI" };
export type Source = { kind: Kind; name: string; range: string; pre: boolean; prefix?: string };
export type Release = { version: string; title: string; date: string; body: string; pre: boolean };
export type Watch = Source & {
  history: Release[];
  seen: string;
  checked: number;
  favorite: boolean;
};
export const key = (s: Source) => s.kind + ":" + s.name.toLowerCase();
export function normalize(kind: Kind, raw: string) {
  const name = raw.trim();
  if (kind === "github") {
    const v = name
      .replace(/^https?:\/\/(?:www\.)?github\.com\//i, "")
      .replace(/\/(?:releases(?:\/latest)?)?\/?$/, "")
      .replace(/\.git$/, "");
    return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d._-]{1,100}$/i.test(v) &&
      !v.endsWith("/..") &&
      !v.endsWith("/.")
      ? v
      : "";
  }
  if (kind === "npm") {
    const v = name
      .toLowerCase()
      .replace(/^https:\/\/www\.npmjs\.com\/package\//, "")
      .replace(/\/$/, "");
    return v.length <= 214 && /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/.test(v)
      ? v
      : "";
  }
  if (kind === "pypi") {
    const v = name
      .toLowerCase()
      .replace(/^https:\/\/pypi.org\/project\//, "")
      .replace(/\/$/, "")
      .replace(/[-_.]+/g, "-");
    return /^[a-z0-9](?:[a-z0-9-]{0,148}[a-z0-9])?$/.test(v) ? v : "";
  }
  return "";
}
export function publicURL(s: Source, version = "") {
  const v = version ? encodeURIComponent(version) : "";
  if (s.kind === "github")
    return "https://github.com/" + s.name + "/releases" + (v ? "/tag/" + v : "");
  if (s.kind === "npm") return "https://www.npmjs.com/package/" + s.name + (v ? "/v/" + v : "");
  return "https://pypi.org/project/" + s.name + "/" + (v ? v + "/" : "");
}
export function parseManifest(raw: string): Source[] {
  if (raw.length > 1000000) throw Error("Choose a package.json smaller than 1 MB.");
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    throw Error("This isn’t valid JSON. Choose a package.json file.");
  }
  if (!m || typeof m !== "object" || Array.isArray(m))
    throw Error("Expected a package.json object.");
  const result = new Map<string, Source>();
  for (const field of [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ]) {
    const entries = m[field];
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) continue;
    for (const [k, range] of Object.entries(entries)) {
      const name = normalize("npm", k);
      if (
        !name ||
        typeof range !== "string" ||
        range.length > 100 ||
        !validRange(range) ||
        !range.trim() ||
        result.has(name)
      )
        continue;
      result.set(name, { kind: "npm", name, range, pre: false });
    }
  }
  if (!result.size) throw Error("No packages with supported version ranges were found.");
  return [...result.values()].sort((a, b) => a.name.localeCompare(b.name));
}
export function classify(w: Watch) {
  const current = w.history[0]?.version;
  const base = w.seen;
  const a = valid(base),
    b = valid(current);
  const outside = !!(w.range && b && validRange(w.range) && !satisfies(b, w.range));
  const lower = outside && b ? minVersion(w.range) : null;
  const pending = !!current && base !== current;
  const change = !pending
    ? "Reviewed"
    : !base
      ? "Unreviewed"
      : !a || !b
        ? "Changed"
        : compare(b, a) < 0
          ? "Earlier"
          : a.split(".")[0] !== b.split(".")[0]
            ? "Major"
            : a.split(".")[1] !== b.split(".")[1]
              ? "Minor"
              : "Patch";
  return { pending, change, outside, below: !!(lower && b && compare(b, lower) < 0) };
}
function cut(v: unknown, n: number) {
  return typeof v === "string" ? v.slice(0, n) : "";
}
function date(v: unknown) {
  return typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : "";
}
function safeRelease(r: any): Release {
  return {
    version: cut(r?.version, 120),
    title: cut(r?.title, 160),
    date: date(r?.date),
    body: cut(r?.body, 4400),
    pre: r?.pre === true,
  };
}
export async function loadWatch(input: Source, previous?: Watch, read = fetch): Promise<Watch> {
  const { kind, pre } = input;
  const name = normalize(kind, input.name);
  if (!name) throw Error("Check the public source name.");
  const url =
    kind === "github"
      ? "https://api.github.com/repos/" + name + "/releases?per_page=25"
      : kind === "npm"
        ? "https://registry.npmjs.org/" + name.replace("/", "%2f") + "/latest"
        : "https://pypi.org/pypi/" + name + "/json";
  let result: Response;
  try {
    result = await read(url, {
      signal: AbortSignal.timeout(13500),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
  } catch {
    throw Error("Lookup failed. Check your connection or try later.");
  }
  if (result.status === 404) throw Error("Public source not found.");
  if (result.status === 403 || result.status === 429)
    throw Error("Request limit reached. Try again later.");
  if (!result.ok) throw Error("The registry couldn’t load this source.");
  const payload = (await result.json()) as any;
  let history: Release[] = [];
  if (kind === "github") {
    if (!Array.isArray(payload)) throw Error("Unexpected GitHub response.");
    history = payload
      .filter(
        (r) =>
          typeof r?.tag_name === "string" &&
          r.tag_name.startsWith(input.prefix || "") &&
          !r.draft &&
          (pre || !r.prerelease),
      )
      .map((r) =>
        safeRelease({
          version: r.tag_name,
          title: r.name || r.tag_name,
          date: r.published_at,
          body: r.body,
          pre: r.prerelease,
        }),
      )
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  } else if (kind === "npm") {
    history = [
      safeRelease({ version: payload.version, title: payload.name, body: payload.description }),
    ];
  } else {
    history = [
      safeRelease({
        version: payload?.info?.version,
        title: payload?.info?.name,
        body: payload?.info?.summary,
        date: payload.urls?.[0]?.upload_time_iso_8601,
      }),
    ];
  }
  if (!history[0]?.version)
    throw Error(
      kind === "github"
        ? "No matching published releases in the latest 25. Try enabling prereleases."
        : "No release is available.",
    );
  if (kind !== "github" && previous)
    history = history
      .concat(previous.history.filter((r) => r.version !== history[0].version))
      .slice(0, 6);
  return {
    kind,
    name,
    range: cut(input.range, 100),
    prefix: cut(input.prefix, 50),
    pre: pre === true,
    history,
    seen: previous?.seen ?? "",
    checked: Date.now(),
    favorite: previous?.favorite ?? false,
  };
}
export function digest(items: Watch[]) {
  return (
    "## Release review\n\n" +
    items
      .map((w) => {
        const version = w.history[0].version;
        return (
          "- [" +
          w.name +
          "](" +
          publicURL(w, version) +
          ") · " +
          (w.seen && w.seen !== version ? w.seen + " → " : "") +
          version +
          (w.range ? " (" + w.range + (classify(w).outside ? ", outside range" : "") + ")" : "")
        );
      })
      .join("\n")
  );
}
export function readBackup(input: unknown): Watch[] {
  if (!Array.isArray(input) || input.length > 60)
    throw Error("Choose a VersionBuoy backup with up to 60 projects.");
  const seen = new Set<string>();
  return input.map((row) => {
    const kind = row?.kind as Kind,
      name = normalize(kind, cut(row?.name, 255));
    if (!kinds.includes(kind) || !name || !Array.isArray(row?.history))
      throw Error("Invalid backup item.");
    const entry: Watch = {
      kind,
      name,
      pre: row.pre === true,
      range: cut(row.range, 100),
      prefix: cut(row.prefix, 50),
      seen: cut(row.seen, 120),
      checked:
        Number.isSafeInteger(row.checked) && row.checked > 0 && row.checked <= Date.now() + 86400000
          ? row.checked
          : 0,
      favorite: row.favorite === true,
      history: row.history.slice(0, 6).map(safeRelease),
    };
    if (!entry.history.length || entry.history.some((x) => !x.version) || seen.has(key(entry)))
      throw Error("Missing or duplicate project.");
    seen.add(key(entry));
    return entry;
  });
}
export function cleanNotes(raw: string) {
  return raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https:\/\/github.com\/[\w.-]+\/[\w.-]+\/(?:pull|issues)\/(\d+)/g, "#$1")
    .replace(/[*]{2}|^#+\s*|`/gm, "")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
