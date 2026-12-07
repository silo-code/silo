import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { closeMenu, openMenu } from "../extension-host/menu-controller";
import { Menus } from "./Menus";

// `<Menus>` marks the body while a menu is open so embedded frames stop
// taking pointer events. That attribute is the only thing that lets a click
// inside a webview panel dismiss a menu: `useMenuDismiss` listens for
// `mousedown` on the host document, and an <iframe> is its own browsing
// context whose clicks never arrive there.
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => closeMenu());
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function mount() {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Menus />));
}

const marked = () => document.body.hasAttribute("data-silo-menu-open");

describe("Menus — frames are inert while a menu is open", () => {
  it("is unmarked with no menu open", () => {
    mount();
    expect(marked()).toBe(false);
  });

  it("marks the body while a menu is open and clears it on close", () => {
    mount();
    act(() => {
      void openMenu({ items: [{ label: "One" }], at: { x: 10, y: 10 } });
    });
    expect(marked()).toBe(true);
    act(() => closeMenu());
    expect(marked()).toBe(false);
  });

  it("clears the mark when unmounted with a menu still open", () => {
    // A workspace teardown must not leave every iframe in the app inert.
    mount();
    act(() => {
      void openMenu({ items: [{ label: "One" }], at: { x: 10, y: 10 } });
    });
    expect(marked()).toBe(true);
    act(() => root!.unmount());
    root = null;
    expect(marked()).toBe(false);
  });
});
