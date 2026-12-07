import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  closeMenu,
  getMenu,
  installMenuGlobals,
  subscribeMenu,
} from "../extension-host/menu-controller";
import type { MenuItem } from "@silo-code/sdk";
import { Menu } from "./Menu";

// Host-rendered chrome for the menu controller — the single mount point for
// every floating menu in the app. Mounted once in App.tsx next to <Toasts>.
// Subscribes to the open-menu store and renders the one <Menu> (if any).
// Extensions reach this only through `ctx.ui.showMenu`.

export function Menus() {
  const menu = useSyncExternalStore(subscribeMenu, getMenu);

  // Track the cursor (so `ctx.ui.showMenu` with no position opens at the mouse)
  // and suppress the webview's native context menu app-wide.
  useEffect(() => {
    installMenuGlobals();
  }, []);

  // Make every embedded frame inert while a menu is open.
  //
  // `useMenuDismiss` catches outside clicks with a `mousedown` listener on the
  // host `document`. An `<iframe>` is its own browsing context, so a click
  // inside one never reaches that listener — the menu simply stays up until
  // the user happens to click host chrome. Any webview panel hits this.
  //
  // Suppressing pointer events on frames hands that click to the host, where
  // the existing dismiss path closes the menu. It also stops the click from
  // activating something in the embedded page, which is what you want from a
  // click that is dismissing a menu.
  useEffect(() => {
    if (!menu) return;
    document.body.setAttribute("data-silo-menu-open", "");
    return () => document.body.removeAttribute("data-silo-menu-open");
  }, [menu]);

  const onSelect = useCallback((item: MenuItem) => {
    closeMenu();
    void item.run?.();
  }, []);

  if (!menu) return null;

  return (
    <Menu
      key={menu.id}
      items={menu.items}
      placement={{ at: menu.at, anchor: menu.anchor, align: menu.align }}
      onSelect={onSelect}
      onClose={closeMenu}
    />
  );
}
