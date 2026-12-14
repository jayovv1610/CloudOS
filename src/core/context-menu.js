import {
  getInstalledApplications,
  createAppIcon,
  setApplicationPinned,
} from "./start-menu.js";

import {
  addDesktopShortcut,
  removeDesktopShortcut,
  resetDesktopShortcuts,
  sortDesktopShortcuts,
  getDesktopShortcuts,
  setDesktopIconSize,
  setDesktopLayout,
} from "./desktop.js";

import { openWindow, getWindowsByApp, closeWindow } from "./window-manager.js";

const storageKey = "cloudos.desktopAppearance";

const defaultAppearance = {
  wallpaper: "minimal",
  showIcons: true,
};

const wallpapers = [
  {
    id: "minimal",
    name: "Black",
    color: "#080808",
  },
  {
    id: "midnight",
    name: "Midnight",
    color: "#111111",
  },
  {
    id: "forest",
    name: "Forest",
    color: "#142019",
  },
  {
    id: "ocean",
    name: "Ocean",
    color: "#131c25",
  },
];

const menuIcons = {
  open: `
        <path d="M5 19L19 5"/>
        <path d="M8 5h11v11"/>
    `,

  plus: `
        <path d="M12 5v14"/>
        <path d="M5 12h14"/>
    `,

  refresh: `
        <path d="M20 11a8 8 0 1 0-2 6"/>
        <path d="M20 4v7h-7"/>
    `,

  view: `
        <rect x="3" y="4" width="18" height="16" rx="1"/>
        <path d="M3 9h18"/>
    `,

  sort: `
        <path d="M5 5v14"/>
        <path d="M2 16l3 3 3-3"/>
        <path d="M11 5h10"/>
        <path d="M11 10h7"/>
        <path d="M11 15h4"/>
    `,

  grid: `
        <rect x="3" y="3" width="7" height="7"/>
        <rect x="14" y="3" width="7" height="7"/>
        <rect x="3" y="14" width="7" height="7"/>
        <rect x="14" y="14" width="7" height="7"/>
    `,

  image: `
        <rect x="3" y="3" width="18" height="18" rx="2"/>
        <circle cx="8" cy="8" r="2"/>
        <path d="M3 17l6-6 4 4 3-3 5 5"/>
    `,

  settings: `
        <circle cx="12" cy="12" r="4"/>
        <path d="M12 2v3M12 19v3"/>
        <path d="M2 12h3M19 12h3"/>
        <path d="M5 5l2 2M17 17l2 2"/>
        <path d="M19 5l-2 2M7 17l-2 2"/>
    `,

  trash: `
        <path d="M3 6h18"/>
        <path d="M9 6V3h6v3"/>
        <path d="M5 6l1 15h12l1-15"/>
        <path d="M10 10v7M14 10v7"/>
    `,

  pin: `
        <path d="M8 3h8"/>
        <path d="M9 3v7l-4 4h14l-4-4V3"/>
        <path d="M12 14v7"/>
    `,

  check: `
        <path d="M5 12l4 4L19 6"/>
    `,

  chevron: `
        <path d="M9 5l7 7-7 7"/>
    `,

  close: `
        <path d="M6 6l12 12"/>
        <path d="M18 6L6 18"/>
    `,

  info: `
        <circle cx="12" cy="12" r="9"/>
        <path d="M12 11v6"/>
        <circle cx="12" cy="7" r=".5"/>
    `,

  eye: `
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/>
        <circle cx="12" cy="12" r="3"/>
    `,

  eyeOff: `
        <path d="M3 3l18 18"/>
        <path d="M10 5h2c6 0 10 7 10 7a20 20 0 0 1-4 4"/>
        <path d="M6 6a20 20 0 0 0-4 6s4 7 10 7h2"/>
    `,

  reset: `
        <path d="M4 11a8 8 0 1 1 2 6"/>
        <path d="M4 4v7h7"/>
    `,
};

let desktop = null;
let wallpaper = null;
let menuRoot = null;

let initialized = false;
let controller = null;

let activeMenu = null;
let previousFocus = null;

let submenuTimer = null;
let closeTimer = null;

let menuStack = [];

let appearance = {
  ...defaultAppearance,
};

function makeElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text !== undefined) {
    element.textContent = text;
  }

  return element;
}

function makeIcon(name, size = 16) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");

  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  svg.innerHTML = menuIcons[name] || "";

  return svg;
}

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);

    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));

    return true;
  } catch (error) {
    console.warn("Couldn't save desktop appearance.", error);

    return false;
  }
}

function loadAppearance() {
  const stored = readStorage(storageKey, {});

  const result = {
    ...defaultAppearance,
  };

  if (!stored || typeof stored !== "object") {
    return result;
  }

  const validWallpaper = wallpapers.some(
    (item) => item.id === stored.wallpaper,
  );

  if (validWallpaper) {
    result.wallpaper = stored.wallpaper;
  }

  if (typeof stored.showIcons === "boolean") {
    result.showIcons = stored.showIcons;
  }

  return result;
}

function saveAppearance() {
  writeStorage(storageKey, appearance);
}

function applyAppearance() {
  if (!desktop || !wallpaper) {
    return;
  }

  const selected = wallpapers.find((item) => item.id === appearance.wallpaper);

  if (selected) {
    wallpaper.dataset.preset = selected.id;

    wallpaper.style.backgroundColor = selected.color;
  }

  desktop.dataset.showIcons = String(appearance.showIcons);
}

export function getDesktopAppearance() {
  return {
    ...appearance,
  };
}

export function setDesktopWallpaper(id) {
  const selected = wallpapers.find((item) => item.id === id);

  if (!selected) {
    return false;
  }

  appearance.wallpaper = id;

  saveAppearance();
  applyAppearance();

  document.dispatchEvent(
    new CustomEvent("cloudos:wallpaper-changed", {
      detail: {
        id,
        color: selected.color,
      },
    }),
  );

  return true;
}

export function setDesktopIconsVisible(visible) {
  if (typeof visible !== "boolean") {
    return false;
  }

  appearance.showIcons = visible;

  saveAppearance();
  applyAppearance();

  document.dispatchEvent(
    new CustomEvent("cloudos:desktop-visibility-changed", {
      detail: {
        visible,
      },
    }),
  );

  return true;
}

export function resetDesktopAppearance() {
  appearance = {
    ...defaultAppearance,
  };

  saveAppearance();
  applyAppearance();

  setDesktopIconSize("medium");
  setDesktopLayout("vertical");
}

function findApplication(id) {
  return getInstalledApplications().find((app) => app.id === id);
}

function getPinnedApps() {
  const defaults = getInstalledApplications()
    .filter((app) => app.pinned)
    .map((app) => app.id);

  const stored = readStorage("cloudos.pinnedApps", defaults);

  return Array.isArray(stored) ? stored : defaults;
}

function isApplicationPinned(id) {
  return getPinnedApps().includes(id);
}

function getShortcutIds() {
  const shortcuts = getDesktopShortcuts();

  if (!Array.isArray(shortcuts)) {
    return [];
  }

  return shortcuts
    .map((item) => {
      return typeof item === "string" ? item : item?.id || item?.appId;
    })
    .filter(Boolean);
}

function getAvailableShortcuts() {
  const existing = new Set(getShortcutIds());

  return getInstalledApplications()
    .filter((app) => !existing.has(app.id))
    .sort((first, second) => {
      return first.name.localeCompare(second.name);
    });
}

function getCurrentIconSize() {
  return desktop.dataset.iconSize || "medium";
}

function getCurrentLayout() {
  return desktop.dataset.iconLayout || "vertical";
}

function notify(message) {
  document.dispatchEvent(
    new CustomEvent("cloudos:notification-request", {
      detail: {
        title: "Desktop",
        message,
      },
    }),
  );
}

function makeDivider() {
  const divider = makeElement("div", "context-menu-divider");

  divider.setAttribute("role", "separator");

  return divider;
}

function makeHeading(text) {
  const heading = makeElement("div", "context-menu-heading", text);

  heading.setAttribute("role", "presentation");

  return heading;
}

function makeEmptyItem(text) {
  const item = makeElement("div", "context-menu-empty", text);

  item.setAttribute("aria-disabled", "true");

  return item;
}

function createItemIcon(item) {
  const holder = makeElement("span", "context-menu-icon");

  if (item.appIcon) {
    holder.appendChild(createAppIcon(item.appIcon, 16));
  } else if (item.icon) {
    holder.appendChild(makeIcon(item.icon));
  }

  return holder;
}

function createItemLabel(item) {
  return makeElement("span", "context-menu-label", item.createItemLabel);
}

function createItemEnd(item) {
  const end = makeElement("span", "context-menu-end");

  if (item.children) {
    end.appendChild(makeIcon("chevron", 13));

    return end;
  }

  if (item.checked) {
    end.appendChild(makeIcon("check", 13));

    return end;
  }

  if (item.shortcut) {
    end.appendChild(
      makeElement("span", "context-menu-shortcut", item.shortcut),
    );
  }

  return end;
}

function runMenuAction(item) {
  if (item.disabled) {
    return;
  }

  closeContextMenu(false);

  try {
    item.action?.();
  } catch (error) {
    console.error("Context menu action failed:", item.label, error);

    notify("Couldn't complete that action.");
  }
}

function makeMenuItem(item, level) {
  const button = makeElement("button", "context-menu-item");

  button.type = "button";
  button.disabled = Boolean(item.disabled);

  button.setAttribute("role", item.checkable ? "menuitemcheckbox" : "menuitem");

  if (item.checkable) {
    button.setAttribute("aria-checked", String(Boolean(item.checked)));
  }

  if (item.children) {
    button.setAttribute("aria-haspopup", "menu");

    button.setAttribute("aria-expanded", "false");
  }

  if (item.danger) {
    button.classList.add("is-danger");
  }

  button.append(
    createItemIcon(item),
    createItemLabel(item),
    createItemEnd(item),
  );

  button.addEventListener("click", (event) => {
    event.stopPropagation();

    if (item.children) {
      openSubmenu(item, button, level);

      return;
    }

    runMenuAction(item);
  });

  button.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") {
      return;
    }

    clearTimeout(submenuTimer);
    clearTimeout(closeTimer);

    if (item.disabled) {
      return;
    }

    if (item.children) {
      submenuTimer = setTimeout(() => {
        openSubmenu(item, button, level, false);
      }, 160);
    } else {
      closeTimer = setTimeout(() => {
        closeSubmenus(level + 1);
      }, 180);
    }
  });

  button.addEventListener("pointerleave", () => {
    clearTimeout(submenuTimer);
  });

  button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" && item.children) {
      event.preventDefault();
      event.stopPropagation();

      openSubmenu(item, button, level, true);
    }
  });

  return button;
}

function createMenu(items, level = 0) {
  const menu = makeElement("div", "context-menu-panel");

  menu.dataset.level = String(level);

  menu.setAttribute("role", "menu");

  menu.setAttribute(
    "aria-label",
    level === 0 ? "Desktop options" : "More options",
  );

  for (const item of items) {
    if (item.type === "divider") {
      menu.appendChild(makeDivider());

      continue;
    }

    if (item.type === "heading") {
      menu.appendChild(makeHeading(item.label));

      continue;
    }

    if (item.type === "empty") {
      menu.appendChild(makeEmptyItem(item.label));

      continue;
    }

    menu.appendChild(makeMenuItem(item, level));
  }

  menu.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });

  menu.addEventListener("pointerenter", () => {
    clearTimeout(closeTimer);
  });

  menu.addEventListener("keydown", (event) => {
    handleMenuKeyboard(event, menu, level);
  });

  return menu;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function getDesktopBounds() {
  return desktop.getBoundingClientRect();
}

/* Measure after inserting the menu so its real size is available. */

function positionMainMenu(menu, clientX, clientY) {
  const area = getDesktopBounds();

  const width = menu.offsetWidth;
  const height = menu.offsetHeight;

  const gap = 6;

  let x = clientX - area.left;
  let y = clientY - area.top;

  if (x + width > area.width - gap) {
    x -= width;
  }

  if (y + height > area.height - gap) {
    y -= height;
  }

  x = clamp(x, gap, area.width - width - gap);

  y = clamp(y, gap, area.height - height - gap);

  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
}

function positionSubmenu(menu, anchor) {
  const area = getDesktopBounds();

  const bounds = anchor.getBoundingClientRect();

  const width = menu.offsetWidth;
  const height = menu.offsetHeight;

  const gap = 4;

  let x = bounds.right - area.left + gap;
  let y = bounds.top - area.top;

  if (x + width > area.width - gap) {
    x = bounds.left - area.left - width - gap;
  }

  x = clamp(x, gap, area.width - width - gap);

  y = clamp(y, gap, area.height - height - gap);

  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
}

function getMenuButtons(menu) {
  return [
    ...menu.querySelectorAll(":scope > .context-menu-item:not(:disabled)"),
  ];
}

function focusFirstItem(menu) {
  const buttons = getMenuButtons(menu);

  buttons[0]?.focus({
    preventScroll: true,
  });
}

function openSubmenu(item, anchor, parentLevel, focus = true) {
  if (!anchor.isConnected) {
    return;
  }

  clearTimeout(submenuTimer);
  clearTimeout(closeTimer);

  const level = parentLevel + 1;

  const existing = menuStack.find((entry) => entry.level === level);

  if (existing?.anchor === anchor) {
    if (focus) {
      focusFirstItem(existing.menu);
    }

    return;
  }

  closeSubmenus(level);

  const items =
    typeof item.children === "function" ? item.children() : item.children;

  if (!Array.isArray(items)) {
    return;
  }

  const menu = createMenu(items, level);

  menu.classList.add("context-submenu");

  menuRoot.appendChild(menu);

  menuStack.push({
    menu,
    anchor,
    level,
  });

  anchor.classList.add("is-submenu-open");

  anchor.setAttribute("aria-expanded", "true");

  positionSubmenu(menu, anchor);

  if (focus) {
    focusFirstItem(menu);
  }
}

function closeSubmenus(fromLevel = 1) {
  clearTimeout(submenuTimer);
  clearTimeout(closeTimer);

  for (let index = menuStack.length - 1; index >= 0; index--) {
    const entry = menuStack[index];

    if (entry.level < fromLevel) {
      continue;
    }

    entry.anchor?.classList.remove("is-submenu-open");

    entry.anchor?.setAttribute("aria-expanded", "false");

    entry.menu.remove();

    menuStack.splice(index, 1);
  }
}

function handleMenuKeyboard(event, menu, level) {
  const buttons = getMenuButtons(menu);

  if (!buttons.length) {
    return;
  }

  const index = buttons.indexOf(document.activeElement);

  let next = index;

  switch (event.key) {
    case "ArrowDown":
      next = (index + 1) % buttons.length;
      break;

    case "ArrowUp":
      next = index <= 0 ? buttons.length - 1 : index - 1;
      break;

    case "Home":
      next = 0;
      break;

    case "End":
      next = buttons.length - 1;
      break;

    case "ArrowLeft": {
      if (level === 0) {
        return;
      }

      const entry = menuStack.find((item) => item.level === level);

      const anchor = entry?.anchor;

      closeSubmenus(level);

      anchor?.focus({
        preventScroll: true,
      });

      event.preventDefault();
      event.stopPropagation();

      return;
    }

    case "Escape":
      event.preventDefault();
      event.stopPropagation();

      closeContextMenu();

      return;

    case "Tab":
      closeContextMenu(false);
      return;

    default:
      return;
  }

  event.preventDefault();
  event.stopPropagation();

  buttons[next]?.focus({
    preventScroll: true,
  });
}

function buildIconSizeMenu() {
  const current = getCurrentIconSize();

  const sizes = [
    {
      id: "small",
      label: "Small icons",
    },
    {
      id: "medium",
      label: "Medium icons",
    },
    {
      id: "large",
      label: "Large icons",
    },
  ];

  return sizes.map((size) => ({
    label: size.label,

    checkable: true,

    checked: current === size.id,

    action: () => {
      setDesktopIconSize(size.id);
    },
  }));
}

function buildLayoutMenu() {
  const current = getCurrentLayout();

  return [
    {
      label: "Arrange vertically",
      checkable: true,
      checked: current === "vertical",

      action: () => {
        setDesktopLayout("vertical");
      },
    },

    {
      label: "Arrange horizontally",
      checkable: true,
      checked: current === "horizontal",

      action: () => {
        setDesktopLayout("horizontal");
      },
    },
  ];
}

function buildViewMenu() {
  return [
    ...buildIconSizeMenu(),

    {
      type: "divider",
    },

    ...buildLayoutMenu(),

    {
      type: "divider",
    },

    {
      label: "Show desktop icons",

      icon: appearance.showIcons ? "eye" : "eyeOff",

      checkable: true,

      checked: appearance.showIcons,

      action: () => {
        setDesktopIconsVisible(!appearance.showIcons);
      },
    },
  ];
}

function buildSortMenu() {
  return [
    {
      label: "Name",
      icon: "sort",

      action: () => {
        sortDesktopShortcuts("name");
      },
    },

    {
      label: "Category",
      icon: "grid",

      action: () => {
        sortDesktopShortcuts("category");
      },
    },
  ];
}

function buildWallpaperMenu() {
  return wallpapers.map((item) => ({
    label: item.name,

    icon: "image",

    checkable: true,

    checked: appearance.wallpaper === item.id,

    action: () => {
      setDesktopWallpaper(item.id);
    },
  }));
}

function buildShortcutMenu() {
  const apps = getAvailableShortcuts();

  if (!apps.length) {
    return [
      {
        type: "empty",
        label: "All apps are on the desktop",
      },
    ];
  }

  return apps.map((app) => ({
    label: app.name,

    appIcon: app.icon || app.id,

    action: () => {
      addDesktopShortcut(app.id);
    },
  }));
}

function refreshDesktop() {
  document.dispatchEvent(new CustomEvent("cloudos:desktop-refresh"));

  applyAppearance();
}

function buildDesktopMenu() {
  return [
    {
      label: "View",
      icon: "view",
      children: buildViewMenu,
    },

    {
      label: "Sort by",
      icon: "sort",
      children: buildSortMenu,
    },

    {
      label: "Refresh",
      icon: "refresh",
      action: refreshDesktop,
    },

    {
      type: "divider",
    },

    {
      label: "Add shortcut",
      icon: "plus",
      children: buildShortcutMenu,
    },

    {
      label: "Restore default shortcuts",
      icon: "reset",

      action: () => {
        resetDesktopShortcuts();
      },
    },

    {
      type: "divider",
    },

    {
      label: "Wallpaper",
      icon: "image",
      children: buildWallpaperMenu,
    },

    {
      label: "Personalize",
      icon: "settings",

      action: () => {
        openWindow("settings", {
          section: "appearance",
        });
      },
    },
  ];
}

function buildWindowList(appId) {
  const windows = getWindowsByApp(appId);

  if (!windows.length) {
    return [
      {
        type: "empty",
        label: "No open windows",
      },
    ];
  }

  return windows.map((win) => ({
    label: win.title,
    icon: "close",

    action: () => {
      closeWindow(win.id);
    },
  }));
}

function showApplicationProperties(appId) {
  const app = findApplication(appId);

  if (!app) {
    return;
  }

  document.dispatchEvent(
    new CustomEvent("cloudos:app-properties-request", {
      detail: {
        id: app.id,
        name: app.name,
        description: app.description,
        category: app.category,

        openWindows: getWindowsByApp(appId).length,

        pinned: isApplicationPinned(appId),
      },
    }),
  );
}

function buildApplicationMenu(appId) {
  const app = findApplication(appId);

  if (!app) {
    return [];
  }

  const windows = getWindowsByApp(appId);

  const pinned = isApplicationPinned(appId);

  const items = [
    {
      type: "heading",
      label: app.name,
    },

    {
      label: "Open",
      icon: "open",

      action: () => {
        openWindow(appId);
      },
    },

    {
      label: "Open new window",
      icon: "plus",

      action: () => {
        openWindow(appId, {
          newInstance: true,
        });
      },
    },

    {
      type: "divider",
    },

    {
      label: pinned ? "Unpin from taskbar" : "Pin to taskbar",

      icon: "pin",

      action: () => {
        setApplicationPinned(appId, !pinned);
      },
    },
  ];

  if (windows.length) {
    items.push({
      label: "Close window",
      icon: "close",
      children: () => buildWindowList(appId),
    });
  }

  items.push(
    {
      type: "divider",
    },

    {
      label: "Remove shortcut",
      icon: "trash",
      danger: true,

      action: () => {
        removeDesktopShortcut(appId);
      },
    },

    {
      type: "divider",
    },

    {
      label: "Properties",
      icon: "info",

      action: () => {
        showApplicationProperties(appId);
      },
    },
  );

  return items;
}

function openMenu(items, x, y) {
  if (!initialized || !items.length) {
    return false;
  }

  closeContextMenu(false);

  previousFocus = document.activeElement;

  menuRoot.hidden = false;

  const menu = createMenu(items, 0);

  activeMenu = menu;

  menuRoot.appendChild(menu);

  menuStack = [
    {
      menu,
      anchor: null,
      level: 0,
    },
  ];

  positionMainMenu(menu, x, y);

  focusFirstItem(menu);

  return true;
}

export function openDesktopContextMenu(x, y) {
  return openMenu(buildDesktopMenu(), x, y);
}

export function openApplicationContextMenu(appId, x, y) {
  return openMenu(buildApplicationMenu(appId), x, y);
}

export function closeContextMenu(restoreFocus = true) {
  clearTimeout(submenuTimer);
  clearTimeout(closeTimer);

  if (!menuRoot) {
    return;
  }

  const wasOpen = activeMenu !== null;

  closeSubmenus(0);

  menuRoot.replaceChildren();

  menuRoot.hidden = true;

  activeMenu = null;
  menuStack = [];

  if (
    wasOpen &&
    restoreFocus &&
    previousFocus instanceof HTMLElement &&
    previousFocus.isConnected
  ) {
    previousFocus.focus({
      preventScroll: true,
    });
  }

  previousFocus = null;
}

export function isContextMenuOpen() {
  return activeMenu !== null;
}

function handleDesktopContext(event) {
  const x = event.detail?.x;
  const y = event.detail?.y;

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return;
  }

  openDesktopContextMenu(x, y);
}

function handleIconContext(event) {
  const detail = event.detail;

  if (!detail?.appId) {
    return;
  }

  if (!Number.isFinite(detail.x) || !Number.isFinite(detail.y)) {
    return;
  }

  openApplicationContextMenu(detail.appId, detail.x, detail.y);
}

function handleOutsideClick(event) {
  if (!activeMenu) {
    return;
  }

  if (event.target instanceof Node && !menuRoot.contains(event.target)) {
    closeContextMenu(false);
  }
}

function handleKeyboard(event) {
  if (event.key === "Escape" && activeMenu) {
    closeContextMenu();
    return;
  }

  const requested =
    event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");

  if (!requested) {
    return;
  }

  const focused = document.activeElement;

  if (!(focused instanceof HTMLElement)) {
    return;
  }

  const icon = focused.closest(".desktop-icon");

  if (!icon) {
    return;
  }

  const appId = icon.dataset.appId;

  if (!appId) {
    return;
  }

  event.preventDefault();

  const bounds = icon.getBoundingClientRect();

  openApplicationContextMenu(appId, bounds.left + 12, bounds.bottom);
}

function handleStorageChange(event) {
  if (event.key !== storageKey) {
    return;
  }

  appearance = loadAppearance();

  applyAppearance();
}

function handleViewportChange() {
  closeContextMenu(false);
}

function connectEvents() {
  controller = new AbortController();

  const options = {
    signal: controller.signal,
  };

  document.addEventListener(
    "cloudos:desktop-context",
    handleDesktopContext,
    options,
  );

  document.addEventListener("cloudos:icon-context", handleIconContext, options);

  document.addEventListener("pointerdown", handleOutsideClick, options);

  document.addEventListener("keydown", handleKeyboard, options);

  window.addEventListener("resize", handleViewportChange, options);

  window.addEventListener("storage", handleStorageChange, options);

  document.addEventListener(
    "cloudos:window-opened",
    handleViewportChange,
    options,
  );
}

export function initContextMenu() {
  if (initialized) {
    return;
  }

  desktop = document.getElementById("desktop");

  wallpaper = document.getElementById("wallpaper");

  menuRoot = document.getElementById("context-menu");

  if (!desktop || !wallpaper || !menuRoot) {
    throw new Error("Desktop context menu elements are missing.");
  }

  menuRoot.hidden = true;

  appearance = loadAppearance();

  applyAppearance();

  initialized = true;

  connectEvents();
}

export function destroyContextMenu() {
  if (!initialized) {
    return;
  }

  closeContextMenu(false);

  controller?.abort();

  controller = null;

  desktop = null;
  wallpaper = null;
  menuRoot = null;

  activeMenu = null;
  previousFocus = null;

  menuStack = [];

  initialized = false;
}
