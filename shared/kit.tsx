import { useEffect, useId, useRef, useState, type ReactNode, type FormEvent } from "react";
import { Code2, X, CircleHelp, Check, Copy, CircleAlert } from "lucide-react";
export function Bar({
  name,
  children,
  help,
  extra,
  source,
}: {
  name: string;
  children?: ReactNode;
  help?: () => void;
  extra?: ReactNode;
  source?: string;
}) {
  return (
    <header className="topbar">
      <div className="bar-inner container">
        <a className="wordmark" href="/" aria-label={name + " home"}>
          <img alt="" width={35} height={35} src="/favicon.svg" />
          {name}
        </a>
        {children}
        <div className="bar-end">
          {extra}
          {help && (
            <button
              type="button"
              className="subtle help"
              aria-label="Guide and privacy"
              onClick={help}
            >
              <CircleHelp size={18} />
              <span>Guide</span>
            </button>
          )}
          {source && (
            <a
              target="_blank"
              rel="noopener noreferrer"
              className="action outline source"
              aria-label="Source code on GitHub"
              href={source}
            >
              <Code2 size={18} />
              <span>Source code</span>
            </a>
          )}
        </div>
      </div>
    </header>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const id = useId(),
    ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const n = ref.current;
    if (!n) return;
    n.showModal();
    return () => n.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"dialog" + (wide ? " dialog-wide" : "")}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close dialog" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Confirm({
  title,
  body,
  accept,
  close,
  label = "Remove",
}: {
  title: string;
  body: string;
  accept: () => void;
  close: () => void;
  label?: string;
}) {
  return (
    <Modal title={title} close={close}>
      <p className="explain">{body}</p>
      <div className="buttons end">
        <button className="action outline" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="action danger"
          onClick={() => {
            accept();
            close();
          }}
        >
          {label}
        </button>
      </div>
    </Modal>
  );
}
export function CopyText({
  text,
  label = "Copy",
  className = "action outline",
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [state, set] = useState("");
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (t.current) clearTimeout(t.current);
    },
    [],
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      set("Copied");
      if (t.current) clearTimeout(t.current);
      t.current = setTimeout(() => set(""), 2200);
    } catch {
      set("manual");
    }
  }
  return (
    <>
      <button type="button" className={className} disabled={!text} onClick={copy}>
        {state === "Copied" ? <Check size={17} /> : <Copy size={17} />}
        {state === "Copied" ? state : label}
      </button>
      {state === "manual" && (
        <label className="field">
          Select and copy
          <textarea readOnly onFocus={(e) => e.target.select()} value={text} />
        </label>
      )}
    </>
  );
}
export function Notice({
  text,
  clear,
  sticky = false,
}: {
  text: string;
  clear?: () => void;
  sticky?: boolean;
}) {
  useEffect(() => {
    if (!text || sticky || !clear) return;
    const t = setTimeout(clear, 5200);
    return () => clearTimeout(t);
  }, [text, sticky, clear]);
  return text ? (
    <div role="status" className={sticky ? "notice inline" : "notice"}>
      <span>{text}</span>
      {clear && (
        <button type="button" className="icon-btn" aria-label="Dismiss" onClick={clear}>
          <X size={17} />
        </button>
      )}
    </div>
  ) : null;
}
export function ErrorText({ text }: { text?: string }) {
  return text ? (
    <div role="alert" className="err">
      <CircleAlert size={17} />
      <span>{text}</span>
    </div>
  ) : null;
}
export function onSubmit(fn: () => void) {
  return (e: FormEvent) => {
    e.preventDefault();
    fn();
  };
}
export function useLocal<T>(name: string, initial: T, validator?: (v: unknown) => boolean) {
  const [state, set] = useState<T>(initial);
  const [loaded, ready] = useState(false);
  const [problem, fail] = useState("");
  const last = useRef(""),
    broken = useRef(false);
  useEffect(() => {
    function read() {
      try {
        const raw = localStorage.getItem(name);
        if (!raw) {
          set(initial);
          last.current = "";
          return;
        }
        const next = JSON.parse(raw);
        if (validator && !validator(next)) throw Error();
        last.current = raw;
        set(next);
        broken.current = false;
      } catch {
        broken.current = true;
        fail("Saved data could not be loaded. Changes will remain in this tab only.");
      }
    }
    read();
    ready(true);
    function update(e: StorageEvent) {
      if (e.key === name) read();
    }
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [name]);
  useEffect(() => {
    if (!loaded || broken.current) return;
    try {
      const next = JSON.stringify(state);
      if (next !== last.current) {
        localStorage.setItem(name, next);
        last.current = next;
        fail("");
      }
    } catch {
      fail("Browser storage is full or disabled. Export your work before leaving.");
    }
  }, [state, loaded, name]);
  return [state, set, loaded, problem] as const;
}
export function saveFile(name: string, data: Blob | string, type = "text/plain;charset=utf-8") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function saveJSON(name: string, value: unknown) {
  saveFile(name, JSON.stringify(value, null, 2), "application/json");
}
export function dayString(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}
export function uid() {
  return crypto.randomUUID();
}
export function bytes(n: number) {
  if (n >= 1048576) return (n / 1048576).toFixed(2) + " MB";
  if (n >= 1024) return (n / 1024).toFixed(1) + " KB";
  return n + " B";
}
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const errMessage = (
  e: unknown,
  fallback = "This action couldn’t be completed. Please try again.",
) => (e instanceof Error ? e.message : fallback);
