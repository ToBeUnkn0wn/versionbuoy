import { JSDOM } from "jsdom";
export function installDOM() {
  const dom = new JSDOM("<!doctype html><html lang='en'><body></body></html>", {
    url: "https://app.example.org/",
    pretendToBeVisual: true,
  });
  const { window: w } = dom;
  for (const k of [
    "window",
    "document",
    "navigator",
    "Element",
    "HTMLElement",
    "HTMLFormElement",
    "HTMLInputElement",
    "HTMLSelectElement",
    "HTMLDialogElement",
    "HTMLTextAreaElement",
    "Node",
    "Event",
    "MouseEvent",
    "KeyboardEvent",
    "StorageEvent",
    "CustomEvent",
    "FileReader",
    "localStorage",
    "sessionStorage",
    "MutationObserver",
    "DOMParser",
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "history",
    "location",
    "Image",
    "HTMLCanvasElement",
  ]) {
    if (k in w)
      Object.defineProperty(globalThis, k, {
        writable: true,
        value:
          typeof w[k] === "function" &&
          /^(getComputedStyle|requestAnimationFrame|cancelAnimationFrame)$/.test(k)
            ? w[k].bind(w)
            : w[k],
        configurable: true,
      });
  }
  w.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return dom;
}
