import { useMemo, useRef, useState, useEffect } from "react";
import {
  Plus,
  RefreshCw,
  Download,
  Search,
  Pin,
  FileJson,
  CircleCheck,
  ArchiveRestore,
  Check,
  ExternalLink,
  Settings2,
  Trash2,
  Clock3,
  ArrowRight,
  ListFilter,
  BookOpen,
  PinOff,
  ListChecks,
  CalendarDays,
  FileText,
  ChevronDown,
  ChevronRight,
  Library,
  LockKeyhole,
  CircleHelp,
  RotateCcw,
  Filter,
  Star,
  ArrowUpRight,
  X,
  ArrowDownToLine,
  LoaderCircle,
} from "lucide-react";
import {
  Modal,
  Confirm,
  CopyText,
  Notice,
  ErrorText,
  dayString,
  errMessage,
  saveFile,
  saveJSON,
  useLocal,
  onSubmit,
} from "../../shared/kit";
import {
  classify,
  cleanNotes,
  digest,
  key,
  kinds,
  loadWatch,
  names,
  normalize,
  parseManifest,
  publicURL,
  readBackup,
  type Watch,
  type Kind,
  type Source,
} from "../lib/feed";
import validRange from "semver/ranges/valid.js";
import rawExamples from "../lib/examples.json";
const examples = rawExamples as Watch[];
const tabs = ["All", "Updates", "Out of range", "Pinned"] as const;

const blank: Source = { kind: "github", name: "", range: "", pre: false, prefix: "" };
const localKey = "versionbuoy:projects:v1";
function date(t: string | number) {
  return t
    ? new Date(t).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "No date listed";
}
const isValid = (v: unknown) => {
  try {
    if (v === null) return true;
    readBackup(v);
    return true;
  } catch {
    return false;
  }
};
import {
  siGithub,
  siNpm,
  siPypi,
  siTypescript,
  siDjango,
  siReact,
  siTailwindcss,
  siVite,
  siZod,
} from "simple-icons";
const kindIcons = { github: siGithub, npm: siNpm, pypi: siPypi };
const projects: Record<string, [typeof siVite, string]> = {
  "github:vitejs/vite": [siVite, "#ac86ff"],
  "github:facebook/react": [siReact, "#62daf7"],
  "github:tailwindlabs/tailwindcss": [siTailwindcss, "#46c6fc"],
  "npm:typescript": [siTypescript, "#459df3"],
  "pypi:django": [siDjango, "#58d69f"],
  "npm:zod": [siZod, "#84b4ff"],
};
function Mark({ kind, size = 18, item }: { kind: Kind; size?: number; item?: Source }) {
  const [logo, color] = (item && projects[key(item)]) || [
    kindIcons[kind],
    kind === "github" ? "currentColor" : kind === "npm" ? "#fa756b" : "#60bdff",
  ];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
      <path d={logo.path} />
    </svg>
  );
}
const asVersion = (value: string) => value.replace(/^v(?=\d)/, "");
function describe(w: Watch) {
  const state = classify(w);
  if (state.outside)
    return (
      "Latest version " +
      w.history[0].version +
      " falls outside the range " +
      w.range +
      " in your project. Check compatibility before changing your dependency."
    );
  if (!state.pending)
    return "You’ve reviewed this version. Your next check will flag a new release here.";
  if (!w.seen)
    return "First check complete. Mark this version reviewed to track changes from here.";
  return (
    "The latest release is " +
    w.history[0].version +
    ". The last version marked reviewed was " +
    w.seen +
    "."
  );
}
type Dialog =
  | "add"
  | "import"
  | "guide"
  | "digest"
  | "delete"
  | "backup"
  | "settings"
  | "restore"
  | "empty"
  | "review"
  | null;
export default function App() {
  const [saved, store, ready, problem] = useLocal<Watch[] | null>(localKey, null, isValid);
  const preview = saved === null;
  const items: Watch[] = saved ?? examples;
  const [modal, setModal] = useState<Dialog>(null),
    [tab, setTab] = useState<(typeof tabs)[number]>("All");
  const [focus, select] = useState(""),
    [query, search] = useState(""),
    [editor, edit] = useState<Source>(blank);
  const [busy, progress] = useState(""),
    [error, fail] = useState(""),
    [status, notify] = useState("");
  const [issues, errors] = useState<Record<string, string>>({});
  const [manifest, queue] = useState<Source[]>([]),
    [chosen, choose] = useState<string[]>([]);
  const [restore, setRestore] = useState<Watch[]>([]);
  const [allNotes, notes] = useState(false);
  const [quick, quickEdit] = useState<Source>(blank);
  const [showSearch, searchMode] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const refreshOnce = useRef(false),
    target = useRef<HTMLInputElement>(null);
  const pending = items.filter((w) => classify(w).pending),
    outside = items.filter((w) => classify(w).outside),
    pinned = items.filter((w) => w.favorite);
  const counts = [items.length, pending.length, outside.length, pinned.length];
  const shown = [items, pending, outside, pinned][tabs.indexOf(tab)]
    .filter((w) =>
      [w.name, names[w.kind], w.history[0].version]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
    )
    .sort((a, b) => Number(b.favorite) - Number(a.favorite));
  const current = shown.find((w) => key(w) === focus)!;
  const latest = current?.history[0];

  const doc = useMemo(() => digest(shown), [shown]);
  function open(d: Dialog) {
    fail("");
    setModal(d);
  }
  function reset() {
    search("");
    setTab("All");
    select("");
  }
  function patch(w: Watch, mod: Partial<Watch>) {
    store((prev) => (prev ?? examples).map((v) => (key(v) === key(w) ? { ...v, ...mod } : v)));
  }
  async function batch(
    list: Source[],
    base: Watch[],
    reason: "refresh" | "add" | "save" | "import",
  ) {
    if (busy) return;
    let next = [...base],
      passed = 0,
      index = 0,
      done = 0;
    const faults: Record<string, string> = {};
    if (next.length + list.filter((s) => !next.some((r) => key(r) === key(s))).length > 60) {
      fail("This browser list can hold 60 projects. Select fewer entries.");
      return;
    }
    fail("");
    progress("Checking…");
    async function lane() {
      while (index < list.length) {
        const s = list[index++];
        try {
          const prev = base.find((w) => key(w) === key(s));
          const updated = await loadWatch(s, prev);
          next = next.filter((w) => key(w) !== key(s));
          next.push(updated);
          passed++;
        } catch (e) {
          faults[key(s)] = errMessage(e);
        }
        done++;
        progress(`${done} / ${list.length}`);
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, list.length) }, lane));
    progress("");
    const failed = Object.keys(faults).length;
    errors((old) => ({
      ...Object.fromEntries(Object.entries(old).filter(([k]) => !list.some((w) => key(w) === k))),
      ...faults,
    }));
    if (!passed && reason !== "refresh") {
      fail(Object.values(faults)[0] || "Choose at least one public package.");
      return;
    }
    const order = [...base.map(key), ...list.map(key)];
    next.sort((a, b) => order.indexOf(key(a)) - order.indexOf(key(b)));
    if (passed) store(next);
    if (reason !== "refresh") {
      reset();
      const first = list.find((x) => !faults[key(x)]);
      if (first) select(key(first));
      quickEdit({ ...quick, name: "" });
      open(null);
      notes(false);
      requestAnimationFrame(() =>
        document.querySelector("[aria-expanded=true].row")?.scrollIntoView({ block: "nearest" }),
      );
    }
    if (failed)
      notify(
        `Checked ${passed} of ${list.length}. ${Object.entries(faults)
          .slice(0, 2)
          .map(([k, m]) => k + " · " + m)
          .join(" ")}`,
      );
    else
      notify(
        reason === "add"
          ? "Added to your watchlist."
          : reason === "save"
            ? "Settings updated."
            : `Checked ${passed} ${passed === 1 ? "project" : "projects"}.`,
      );
  }
  useEffect(() => {
    if (!ready || preview || refreshOnce.current) return;
    refreshOnce.current = true;
    const stale = items.filter((w) => Date.now() - w.checked > 6 * 3600000);
    if (stale.length) void batch(stale, items, "refresh");
  }, [ready, preview]);
  function add() {
    const name = normalize(editor.kind, editor.name);
    if (!name) {
      fail(
        editor.kind === "github"
          ? "Enter an owner and repository, like vitejs/vite."
          : "Enter a valid public package name.",
      );
      return;
    }
    if (editor.range && !validRange(editor.range)) {
      fail("Enter a valid npm range such as ^4.2.0, or leave it blank.");
      return;
    }
    const src = { ...editor, name, prefix: editor.prefix?.trim() };
    if (modal === "add" && saved?.some((w) => key(w) === key(src))) {
      fail("This project is already on your list.");
      return;
    }
    void batch([src], saved ?? [], modal === "settings" ? "save" : "add");
  }
  async function readFile(file: File | undefined, backup = false) {
    if (!file) return;
    if (!backup) {
      queue([]);
      choose([]);
    }
    try {
      if (file.size > (backup ? 4 : 1) * 1024 * 1024) throw Error("This file is too large.");
      const raw = await file.text();
      if (backup) {
        const result = readBackup(JSON.parse(raw));
        if (!result.length) throw Error("No projects in this file.");
        setRestore(result);
        open("restore");
      } else {
        const list = parseManifest(raw);
        queue(list);
        choose([]);
        fail("");
      }
    } catch (e) {
      fail(errMessage(e));
    }
  }
  const close = () => {
    if (!busy) open(null);
  };
  const addModal = () => {
    edit(quick);
    open("add");
  };
  const importModal = () => {
    queue([]);
    choose([]);
    open("import");
  };
  const readAll = () => {
    const keys = new Set(shown.map(key));
    store(items.map((w) => (keys.has(key(w)) ? { ...w, seen: w.history[0].version } : w)));
    notify("Visible releases marked as reviewed.");
  };
  // controls
  function track() {
    const name = normalize(quick.kind, quick.name);
    if (!name) {
      fail(
        quick.kind === "github"
          ? "Enter an owner/repo or a public GitHub URL. For example, facebook/react."
          : "Enter a public " + names[quick.kind] + " package name.",
      );
      target.current?.focus();
      return;
    }
    const src = {
      ...quick,
      name,
      prefix: quick.kind === "github" && name.toLowerCase() === "vitejs/vite" ? "v" : "",
    };
    if (saved?.some((x) => key(x) === key(src))) {
      reset();
      select(key(src));
      fail("You’re already following this project.");
      return;
    }
    void batch([src], saved ?? [], "add");
  }
  function changeQuick(name: string) {
    let kind = quick.kind;
    if (
      /^https?:\/\/(?:www\.)?github\.com\//i.test(name) ||
      /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(name)
    )
      kind = "github";
    if (/^https?:\/\/(?:www\.)?npmjs\.com\/package\//i.test(name) || /^@[\w-]+\//.test(name))
      kind = "npm";
    if (/^https?:\/\/pypi\.org\/project\//i.test(name)) kind = "pypi";
    fail("");
    quickEdit({ ...blank, kind, name });
  }
  const pendingN = items.filter((w) => classify(w).pending).length;
  const active = !!saved?.length;
  const releaseBody = latest ? cleanNotes(latest.body) : "";
  const shownTabs = tabs.filter(
    (t, i) => (t !== "Pinned" && t !== "Out of range") || counts[i] || t === tab,
  );
  return (
    <>
      <div className={"coast" + (active ? " compact" : "")}>
        <div className="seascape" aria-hidden="true"></div>
        <header className="nav container">
          <a className="brand" href="/" aria-label="VersionBuoy home">
            <img src="/favicon.svg" width="35" height="37" alt="" />
            VersionBuoy
          </a>
          <div className="navlinks">
            <button
              className="subtle"
              onClick={() => open("guide")}
              aria-label="How it works"
              title="How it works"
            >
              <CircleHelp size={17} />
              <span>How it works</span>
            </button>
            <button
              className="subtle"
              onClick={() => open("backup")}
              disabled={!!busy}
              aria-label="Backup and restore"
              title="Backup and restore"
            >
              <ArchiveRestore size={17} />
              <span>Backup</span>
            </button>
            <a
              className="action outline"
              href="https://github.com/ToBeUnkn0wn/versionbuoy"
              rel="noopener noreferrer"
              target="_blank"
              aria-label="Source code on GitHub"
              title="Source code on GitHub"
            >
              <Mark kind="github" size={18} />
              <span>Source code</span>
              <ArrowUpRight className="external" size={15} />
            </a>
          </div>
        </header>
        <div className="container intro">
          <div className="pitch">
            <h1>
              {active ? "Release tracker" : "Track software releases"}
              <em>.</em>
            </h1>
            {!active ? (
              <p>
                Follow GitHub repos, npm packages and PyPI projects. See which versions changed
                since your last visit.
              </p>
            ) : (
              <p>
                Checking {items.length} {items.length === 1 ? "project" : "projects"} on return ·
                Saved in this browser
              </p>
            )}
            <form onSubmit={onSubmit(track)} aria-label="Track a project">
              <div className="quick">
                <label className="registry">
                  <Mark kind={quick.kind} />
                  <span>{names[quick.kind]}</span>
                  <ChevronDown size={15} />
                  <select
                    value={quick.kind}
                    aria-label="Source"
                    disabled={!!busy}
                    onChange={(e) => {
                      fail("");
                      quickEdit({ ...blank, kind: e.target.value as Kind });
                      target.current?.focus();
                    }}
                  >
                    {kinds.map((k) => (
                      <option key={k} value={k}>
                        {names[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  type="text"
                  aria-label="Public repository or package"
                  value={quick.name}
                  onChange={(e) => changeQuick(e.target.value)}
                  ref={target}
                  disabled={!!busy}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={320}
                  placeholder={
                    quick.kind === "github"
                      ? "GitHub URL or owner/repo"
                      : quick.kind === "npm"
                        ? "Package name, e.g. react"
                        : "Package name, e.g. django"
                  }
                />
                <button className="action submit" disabled={!!busy}>
                  {busy ? (
                    <>
                      <LoaderCircle className="spin" size={17} />
                      {busy}
                    </>
                  ) : (
                    <>
                      Track
                      <Plus size={17} strokeWidth={2.5} />
                    </>
                  )}
                </button>
              </div>
              {!modal && <ErrorText text={error} />}
              <div className="aux">
                <button type="button" disabled={!!busy} onClick={importModal}>
                  <FileJson size={16} />
                  Import package.json
                </button>
                <i />
                <button type="button" onClick={addModal} disabled={!!busy}>
                  <Settings2 size={16} />
                  Advanced
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <main className="container">
        <ErrorText text={problem} />
        <div className="list-title">
          <div>
            <h2>{preview ? "Example watchlist" : "Your watchlist"}</h2>
            {!!items.length && (
              <p>
                {pendingN === 0
                  ? "All caught up"
                  : pendingN + " " + (pendingN === 1 ? "update" : "updates") + " to review"}{" "}
                <span>·</span> {items.length} {items.length === 1 ? "project" : "projects"}
              </p>
            )}
          </div>
          {preview ? (
            <button
              className="action outline adopt"
              disabled={!!busy}
              onClick={() => batch(items, items, "refresh")}
            >
              <Plus size={17} />
              Track all six
            </button>
          ) : active ? (
            <button
              className="action outline"
              disabled={!!busy}
              onClick={() => batch(items, items, "refresh")}
            >
              <RefreshCw size={15} className={busy ? "spin" : ""} />
              {busy || "Refresh all"}
            </button>
          ) : null}
        </div>
        {items.length > 0 && (
          <div className="tools">
            <div className="tabs">
              {shownTabs.map((t) => (
                <button
                  key={t}
                  className="tab"
                  aria-pressed={tab === t}
                  onClick={() => {
                    setTab(t);
                    select("");
                  }}
                >
                  {t}
                  {t !== "All" && <span>{counts[tabs.indexOf(t)]}</span>}
                </button>
              ))}
            </div>
            <div className="utilities">
              <button
                className="icon-btn"
                type="button"
                aria-label="Search projects"
                title="Search projects"
                onClick={() => {
                  searchMode(!showSearch);
                  search("");
                  requestAnimationFrame(() => searchRef.current?.focus());
                }}
              >
                {showSearch ? <X size={18} /> : <Search size={18} />}
              </button>
              <button
                className="subtle"
                type="button"
                disabled={!shown.length}
                onClick={() => open("digest")}
                aria-label="Export digest"
                title="Export Markdown"
              >
                <ArrowDownToLine size={17} />
                <span>Export</span>
              </button>
              {active && (
                <button
                  className="subtle"
                  type="button"
                  disabled={!!busy || !shown.some((w) => classify(w).pending)}
                  onClick={() => open("review")}
                  title="Mark all visible versions reviewed"
                  aria-label="Review all"
                >
                  <ListChecks size={19} />
                  <span>Review all</span>
                </button>
              )}
            </div>
          </div>
        )}
        {showSearch && (
          <div className="query">
            <Search size={18} />
            <input
              type="search"
              placeholder="Find by name, version or registry"
              aria-label="Find a project"
              ref={searchRef}
              value={query}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  search("");
                  searchMode(false);
                }
              }}
            />
          </div>
        )}
        <div className="list">
          {!!shown.length && (
            <div className="columns grid">
              <span>Project</span>
              <span>
                Reviewed <ArrowRight size={13} /> Latest
              </span>
              <span>Change</span>
              <span>Released</span>
              <span />
            </div>
          )}
          {shown.map((w) => {
            const v = w.history[0],
              s = classify(w),
              here = key(w) === focus;
            return (
              <article key={key(w)} className={"line" + (here ? " expanded" : "")}>
                <button
                  type="button"
                  className="row grid"
                  aria-expanded={here}
                  onClick={() => {
                    select(here ? "" : key(w));
                    notes(false);
                  }}
                >
                  <span className="project">
                    <span className="symbol">
                      <Mark item={w} kind={w.kind} size={25} />
                    </span>
                    <span className="identity">
                      <b>
                        {w.name} {w.favorite && <Pin size={13} />}
                      </b>
                      <small>
                        {names[w.kind]}
                        {w.range && " · " + w.range}
                        {w.prefix && " · " + w.prefix + "*"}
                        {issues[key(w)] && " · Refresh failed"}
                      </small>
                    </span>
                  </span>
                  <span className="versions">
                    {w.seen && s.pending && (
                      <>
                        <code>{asVersion(w.seen)}</code>
                        <ArrowRight size={16} />
                      </>
                    )}
                    <code>{asVersion(v.version)}</code>
                  </span>
                  <span className="type">
                    <span className={"change " + s.change.toLowerCase()}>
                      {!s.pending ? <Check size={14} /> : <i />}
                      {s.change === "Unreviewed"
                        ? "New"
                        : s.change === "Reviewed"
                          ? "Reviewed"
                          : s.change}
                    </span>
                    {s.outside && <span className="warn">Out of range</span>}
                  </span>
                  <span className="release-date">{v.date ? date(v.date) : "—"}</span>
                  <span className="expand">
                    <ChevronDown size={19} />
                  </span>
                </button>
                {here && (
                  <section className="open" aria-label={w.name + " release details"}>
                    <ErrorText text={issues[key(w)]} />
                    <div className="info">
                      <div className="info-head">
                        <h3>Release {v.version}</h3>
                        <a target="_blank" rel="noreferrer" href={publicURL(w, v.version)}>
                          Open on {names[w.kind]} <ExternalLink size={14} />
                        </a>
                      </div>
                      <p className="desc">{describe(w)}</p>
                      {releaseBody && (
                        <div className="notes">
                          <p className={allNotes ? "" : "clamped"}>{releaseBody}</p>
                          {(releaseBody.length > 220 || releaseBody.split("\n").length > 4) && (
                            <button className="textbtn" onClick={() => notes(!allNotes)}>
                              {allNotes ? "Show less" : "Read more"}
                            </button>
                          )}
                        </div>
                      )}
                      <div className="buttons">
                        {preview ? (
                          <button
                            disabled={!!busy}
                            className="action"
                            onClick={() => batch([w], [], "add")}
                          >
                            <Plus size={17} />
                            Track this project
                          </button>
                        ) : (
                          <>
                            <button
                              disabled={!!busy}
                              className={"action " + (s.pending ? "" : "outline")}
                              onClick={() => {
                                patch(w, { seen: s.pending ? v.version : "" });
                                notify(s.pending ? "Review saved." : "Returned to review.");
                              }}
                            >
                              {s.pending ? <CircleCheck size={17} /> : <RotateCcw size={17} />}
                              {s.pending ? "Mark reviewed" : "Reopen"}
                            </button>
                            <button
                              className="icon-btn"
                              title="Check now"
                              aria-label="Check now"
                              disabled={!!busy}
                              onClick={() => batch([w], items, "refresh")}
                            >
                              <RefreshCw size={17} className={busy ? "spin" : ""} />
                            </button>
                            <button
                              className="icon-btn"
                              title={w.favorite ? "Unpin" : "Pin"}
                              aria-label={w.favorite ? "Unpin project" : "Pin project"}
                              disabled={!!busy}
                              onClick={() => patch(w, { favorite: !w.favorite })}
                            >
                              {w.favorite ? <PinOff size={18} /> : <Pin size={18} />}
                            </button>
                            <button
                              type="button"
                              title="Project settings"
                              aria-label="Project settings"
                              className="icon-btn"
                              disabled={!!busy}
                              onClick={() => {
                                edit({
                                  kind: w.kind,
                                  name: w.name,
                                  range: w.range,
                                  pre: w.pre,
                                  prefix: w.prefix,
                                });
                                open("settings");
                              }}
                            >
                              <Settings2 size={19} />
                            </button>
                          </>
                        )}
                      </div>
                      <p className="checked">
                        <Clock3 size={14} />
                        {preview ? "Sample snapshot" : "Last checked"} · {date(w.checked)} ·{" "}
                        {new Date(w.checked).toISOString().slice(11, 16)} UTC
                      </p>
                    </div>
                    {w.history.length > 1 && (
                      <div className="history">
                        <h3>{w.kind === "github" ? "Recent releases" : "Observed versions"}</h3>
                        {w.history.map((r, i) => (
                          <a
                            key={r.version + i}
                            href={publicURL(w, r.version)}
                            rel="noreferrer"
                            target="_blank"
                          >
                            <code>{r.version}</code>
                            <span>{r.date ? date(r.date) : "Registry"}</span>
                            <ArrowUpRight size={14} />
                          </a>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </article>
            );
          })}
          {!shown.length && (
            <div className="empty">
              <ListFilter size={26} />
              <h3>{items.length ? "No matching projects" : "Your list is empty"}</h3>
              <p>
                {items.length
                  ? "Change your filter to see more projects."
                  : "Enter a public project above or import your dependencies."}
              </p>
              <button
                type="button"
                className="action outline"
                onClick={items.length ? reset : () => target.current?.focus()}
              >
                {items.length ? "Show all projects" : "Add a project"}
              </button>
            </div>
          )}
        </div>
        <footer>
          <span>
            <LockKeyhole size={14} />
            Saved in this browser
          </span>
          <span>
            {preview ? "Sample data · Select a project to explore" : "Public registry lookups only"}
          </span>
        </footer>
      </main>
      {(modal === "add" || modal === "settings") && (
        <Modal title={modal === "add" ? "Add a project" : "Project settings"} close={close}>
          <form className="form" onSubmit={onSubmit(add)}>
            <div className="source-kinds">
              {kinds.map((k) => (
                <button
                  type="button"
                  key={k}
                  disabled={!!busy || modal === "settings"}
                  aria-pressed={editor.kind === k}
                  onClick={() => edit({ ...blank, kind: k })}
                >
                  {names[k]}
                </button>
              ))}
            </div>
            <label className="field">
              {editor.kind === "github" ? "Public repository" : "Public package name"}
              <input
                required
                autoFocus
                disabled={!!busy || modal === "settings"}
                value={editor.name}
                onChange={(e) => edit({ ...editor, name: e.target.value })}
                placeholder={
                  editor.kind === "github"
                    ? "owner/repository"
                    : editor.kind === "npm"
                      ? "react"
                      : "django"
                }
              />
            </label>
            {editor.kind === "github" && (
              <>
                <label className="field">
                  Tag prefix (optional)
                  <input
                    maxLength={50}
                    value={editor.prefix ?? ""}
                    onChange={(e) => edit({ ...editor, prefix: e.target.value })}
                    placeholder="v or core@"
                  />
                  <small>Only show matching tags from the latest 25 releases.</small>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={editor.pre}
                    onChange={(e) => edit({ ...editor, pre: e.target.checked })}
                  />
                  Include prereleases
                </label>
              </>
            )}
            {editor.kind === "npm" && (
              <label className="field">
                Declared version range (optional)
                <input
                  value={editor.range}
                  maxLength={100}
                  placeholder="^2.0.0"
                  onChange={(e) => edit({ ...editor, range: e.target.value })}
                />
              </label>
            )}
            <p className="explain">
              Checking sends this public name directly to {names[editor.kind]}. Your list stays in
              this browser.
            </p>
            <ErrorText text={error} />
            <div className="buttons end">
              {modal === "settings" && (
                <button
                  className="subtle remove"
                  type="button"
                  disabled={!!busy}
                  onClick={() => open("delete")}
                >
                  <Trash2 size={15} />
                  Remove
                </button>
              )}
              <button disabled={!!busy} type="button" className="action outline" onClick={close}>
                Cancel
              </button>
              <button className="action" disabled={!!busy}>
                {busy || (modal === "settings" ? "Save" : "Start tracking")}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {modal === "delete" && current && (
        <Confirm
          title={"Remove " + current.name + "?"}
          body="Its local review history will also be removed."
          accept={() => {
            store(items.filter((w) => key(w) !== key(current)));
            select("");
          }}
          close={close}
        />
      )}
      {modal === "review" && (
        <Confirm
          title="Mark these releases reviewed?"
          body={"This updates the review baseline for the " + shown.length + " visible projects."}
          label="Mark reviewed"
          accept={readAll}
          close={close}
        />
      )}
      {modal === "guide" && (
        <Modal title="How tracking works" close={close}>
          <div className="prose">
            <p>
              Choose GitHub and enter an owner/repo such as facebook/react. Choose npm or PyPI for a
              package name. Open a row to see release details and mark the current version reviewed.
              On your next visit, a changed version will appear under Updates.
            </p>
            <h3>When checks happen</h3>
            <p>
              Opening your saved list refreshes entries older than six hours. Refresh all checks the
              entire list immediately. There are no background checks while the tab is closed.
              GitHub may limit anonymous requests.
            </p>
            <h3>What the counts mean</h3>
            <p>
              The GitHub view checks the last 25 published releases and shows up to six matching
              tags. Package views retain up to six versions observed here. Out of range compares
              npm’s latest release with the range you declared in your manifest.
            </p>
            <h3>Privacy and backup</h3>
            <p>
              Your projects and review history use browser storage. Checking a project sends its
              public name to its registry. Keep private package names deselected. Export a backup
              before clearing browser data.
            </p>
          </div>
        </Modal>
      )}
      {modal === "digest" && (
        <Modal title="Release digest" close={close} wide>
          <p className="explain">Markdown for your current list and filters.</p>
          <textarea className="digest" readOnly value={doc} rows={9} aria-label="Markdown digest" />
          <div className="buttons end">
            <button
              className="action outline"
              onClick={() => saveFile("releases-" + dayString() + ".md", doc)}
            >
              <Download size={16} />
              Download
            </button>
            <CopyText text={doc} label="Copy digest" className="action" />
          </div>
        </Modal>
      )}
      {modal === "backup" && (
        <Modal title="Backup and restore" close={close}>
          <div className="form">
            <p className="explain">
              Save your projects, version history and review status to a local JSON file.
            </p>
            <button
              disabled={!items.length || preview}
              className="action"
              onClick={() => saveJSON("versionbuoy-" + dayString() + ".json", items)}
            >
              <Download size={18} />
              Export watchlist
            </button>
            <label className="field">
              Restore a saved list
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => readFile(e.target.files?.[0], true)}
              />
            </label>
            <ErrorText text={error} />
            {!preview && !items.length && (
              <button
                className="action outline"
                onClick={() => {
                  store(null);
                  open(null);
                  reset();
                }}
              >
                Show sample list
              </button>
            )}
          </div>
        </Modal>
      )}
      {modal === "restore" && (
        <Confirm
          title="Replace the current watchlist?"
          body={`Restore ${restore.length} projects from this backup. The current list will be replaced.`}
          label="Restore"
          accept={() => {
            store(restore);
            reset();
            errors({});
            notify("Backup restored.");
          }}
          close={close}
        />
      )}
      {modal === "import" && (
        <Modal title="Import public dependencies" close={close}>
          <div className="form">
            <p className="explain">
              Your package.json is parsed locally. Select only public names you want to check with
              npm. We skip local paths, URLs and unsupported ranges.
            </p>
            <label className="field">
              Choose package.json
              <input
                type="file"
                accept=".json,application/json"
                disabled={!!busy}
                onChange={(e) => readFile(e.target.files?.[0])}
              />
            </label>
            {!!manifest.length && (
              <>
                <div className="between">
                  <b>{chosen.length} selected</b>
                  <button
                    className="textbtn"
                    disabled={!!busy}
                    onClick={() =>
                      choose(
                        chosen.length
                          ? []
                          : manifest
                              .filter((x) => !x.name.startsWith("@"))
                              .slice(0, 60)
                              .map(key),
                      )
                    }
                  >
                    {chosen.length ? "Clear selection" : "Select unscoped"}
                  </button>
                </div>
                <div className="manifest">
                  {manifest.map((x) => (
                    <label className="check" key={key(x)}>
                      <input
                        type="checkbox"
                        disabled={!!busy}
                        checked={chosen.includes(key(x))}
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...chosen, key(x)]
                              : chosen.filter((k) => k !== key(x)),
                          )
                        }
                      />
                      <span>{x.name}</span>
                      <code>{x.range}</code>
                    </label>
                  ))}
                </div>
              </>
            )}
            <ErrorText text={error} />
            <div className="buttons end">
              <button className="action outline" disabled={!!busy} onClick={close}>
                Cancel
              </button>
              <button
                className="action"
                disabled={!!busy || !chosen.length}
                onClick={() =>
                  batch(
                    manifest.filter((x) => chosen.includes(key(x))),
                    saved ?? [],
                    "import",
                  )
                }
              >
                {busy || "Check selected"}
              </button>
            </div>
          </div>
        </Modal>
      )}
      <Notice text={status} clear={() => notify("")} />
    </>
  );
}
