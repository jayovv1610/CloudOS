
import {
    getInstalledApplications,
    createAppIcon
} from "./start-menu.js";

const defaultShortcuts = [
    "files",
    "terminal",
    "editor",
    "settings",
    "browser",
    "trash"
];

const storageKey = "cloudos.desktop";

let desktop;
let iconArea;
let shortcuts = [];
let draggedId = null;
let initialized = false;

const selectedIcons = new Set();

function readPref(key, fallback) {
    try {
        return localStorage.getItem(key) ?? fallback;
    } catch {
        return fallback;
    }
}

function savePref(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (err) {
        console.warn("Couldn't save desktop settings:", err);
    }
}

function findApp(id) {
    return getInstalledApplications().find(app => {
        return app.id === id;
    });
}

function loadShortcuts() {
    try {
        const saved = JSON.parse(
            readPref(storageKey, "null")
        );

        if (!Array.isArray(saved)) {
            return [...defaultShortcuts];
        }

        return [...new Set(saved)].filter(id => findApp(id));
    } catch {
        return [...defaultShortcuts];
    }
}

function saveShortcuts() {
    savePref(storageKey, JSON.stringify(shortcuts));
}

function getIcons() {
    return Array.from(
        iconArea.querySelectorAll(".desktop-icon")
    );
}

function getIcon(id) {
    return getIcons().find(icon => {
        return icon.dataset.appId === id;
    });
}

function launchApp(id) {
    const app = findApp(id);

    if (!app) {
        return;
    }

    document.dispatchEvent(
        new CustomEvent("cloudos:launch-app", {
            detail: {
                id: app.id,
                name: app.name,
                category: app.category
            }
        })
    );
}

function updateSelection() {
    getIcons().forEach(icon => {
        const selected = selectedIcons.has(
            icon.dataset.appId
        );

        icon.classList.toggle("is-selected", selected);
        icon.setAttribute("aria-pressed", String(selected));
    });
}

function clearSelection() {
    selectedIcons.clear();
    updateSelection();
}

function selectIcon(id, multiple = false) {
    if (!multiple) {
        selectedIcons.clear();
        selectedIcons.add(id);
    } else if (selectedIcons.has(id)) {
        selectedIcons.delete(id);
    } else {
        selectedIcons.add(id);
    }

    updateSelection();
}

function selectAllIcons() {
    shortcuts.forEach(id => {
        selectedIcons.add(id);
    });

    updateSelection();
}

function moveShortcut(fromId, toId) {
    if (fromId === toId) {
        return;
    }

    const from = shortcuts.indexOf(fromId);
    const to = shortcuts.indexOf(toId);

    if (from === -1 || to === -1) {
        return;
    }

    shortcuts.splice(from, 1);
    shortcuts.splice(to, 0, fromId);

    saveShortcuts();
    renderDesktop();

    getIcon(fromId)?.focus();
}

function clearDropTargets() {
    getIcons().forEach(icon => {
        icon.classList.remove("is-drop-target");
    });
}

function handleDragStart(event, id) {
    draggedId = id;

    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);

    if (!selectedIcons.has(id)) {
        selectIcon(id);
    }

    event.currentTarget.classList.add("is-dragging");
}

function handleDragOver(event, id) {
    if (!draggedId || draggedId === id) {
        return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    clearDropTargets();

    event.currentTarget.classList.add("is-drop-target");
}

function handleDrop(event, id) {
    event.preventDefault();
    event.stopPropagation();

    const fromId = draggedId;

    draggedId = null;

    clearDropTargets();

    if (fromId) {
        moveShortcut(fromId, id);
    }
}

function handleDragEnd() {
    draggedId = null;

    getIcons().forEach(icon => {
        icon.classList.remove(
            "is-dragging",
            "is-drop-target"
        );
    });
}

function openIconMenu(event, id) {
    event.preventDefault();
    event.stopPropagation();

    if (!selectedIcons.has(id)) {
        selectIcon(id);
    }

    document.dispatchEvent(
        new CustomEvent("cloudos:icon-context", {
            detail: {
                appId: id,
                x: event.clientX,
                y: event.clientY
            }
        })
    );
}

function createIcon(app) {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "desktop-icon";
    button.dataset.appId = app.id;
    button.dataset.type = app.id;
    button.title = app.name;
    button.draggable = true;

    button.setAttribute("aria-pressed", "false");

    const image = document.createElement("span");
    image.className = "desktop-icon-image";

    image.append(createAppIcon(app.icon, 32));

    const label = document.createElement("span");
    label.className = "desktop-icon-label";
    label.textContent = app.name;

    button.append(image, label);

    button.addEventListener("click", event => {
        selectIcon(
            app.id,
            event.ctrlKey || event.metaKey
        );
    });

    button.addEventListener("dblclick", event => {
        event.preventDefault();
        launchApp(app.id);
    });

    button.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            launchApp(app.id);
        }
    });

    button.addEventListener("contextmenu", event => {
        openIconMenu(event, app.id);
    });

    button.addEventListener("dragstart", event => {
        handleDragStart(event, app.id);
    });

    button.addEventListener("dragover", event => {
        handleDragOver(event, app.id);
    });

    button.addEventListener("dragleave", event => {
        if (!button.contains(event.relatedTarget)) {
            button.classList.remove("is-drop-target");
        }
    });

    button.addEventListener("drop", event => {
        handleDrop(event, app.id);
    });

    button.addEventListener("dragend", handleDragEnd);

    return button;
}

function renderDesktop() {
    if (!iconArea) {
        return;
    }

    const fragment = document.createDocumentFragment();

    shortcuts.forEach(id => {
        const app = findApp(id);

        if (app) {
            fragment.append(createIcon(app));
        }
    });

    iconArea.replaceChildren(fragment);

    selectedIcons.forEach(id => {
        if (!shortcuts.includes(id)) {
            selectedIcons.delete(id);
        }
    });

    updateSelection();
}

export function addDesktopShortcut(id) {
    if (!findApp(id) || shortcuts.includes(id)) {
        return false;
    }

    shortcuts.push(id);

    saveShortcuts();
    renderDesktop();

    return true;
}

export function removeDesktopShortcut(id) {
    if (!shortcuts.includes(id)) {
        return false;
    }

    shortcuts = shortcuts.filter(appId => appId !== id);

    selectedIcons.delete(id);

    saveShortcuts();
    renderDesktop();

    return true;
}

export function resetDesktopShortcuts() {
    shortcuts = [...defaultShortcuts];

    selectedIcons.clear();

    saveShortcuts();
    renderDesktop();
}

export function sortDesktopShortcuts() {
    shortcuts.sort((a, b) => {
        const first = findApp(a)?.name || a;
        const second = findApp(b)?.name || b;

        return first.localeCompare(second);
    });

    saveShortcuts();
    renderDesktop();
}

export function getDesktopShortcuts() {
    return [...shortcuts];
}

export function getSelectedDesktopIcons() {
    return [...selectedIcons];
}

export function setDesktopIconSize(size) {
    const sizes = ["small", "medium", "large"];

    if (!desktop || !sizes.includes(size)) {
        return false;
    }

    desktop.dataset.iconSize = size;

    savePref("cloudos.iconSize", size);

    return true;
}

export function setDesktopLayout(layout) {
    const layouts = ["vertical", "horizontal", "free"];

    if (!iconArea || !layouts.includes(layout)) {
        return false;
    }

    iconArea.dataset.layout = layout;

    savePref("cloudos.iconLayout", layout);

    return true;
}

function loadPrefs() {
    const size = readPref("cloudos.iconSize", "medium");
    const layout = readPref("cloudos.iconLayout", "vertical");

    if (!setDesktopIconSize(size)) {
        setDesktopIconSize("medium");
    }

    if (!setDesktopLayout(layout)) {
        setDesktopLayout("vertical");
    }
}

function isDesktopSpace(target) {
    return (
        target === desktop ||
        target === iconArea ||
        target.id === "wallpaper"
    );
}

function handleDesktopClick(event) {
    if (isDesktopSpace(event.target)) {
        clearSelection();
    }
}

function handleDesktopContext(event) {
    if (!isDesktopSpace(event.target)) {
        return;
    }

    event.preventDefault();

    clearSelection();

    document.dispatchEvent(
        new CustomEvent("cloudos:desktop-context", {
            detail: {
                x: event.clientX,
                y: event.clientY
            }
        })
    );
}

function isTyping(target) {
    return (
        target.matches("input, textarea, select") ||
        target.isContentEditable
    );
}

function getFocusedIcon() {
    const focused = document.activeElement;

    if (focused?.classList.contains("desktop-icon")) {
        return focused;
    }

    return null;
}

function getCenter(icon) {
    const rect = icon.getBoundingClientRect();

    return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
    };
}

function findNextIcon(current, key) {
    const origin = getCenter(current);

    let next = null;
    let bestScore = Infinity;

    getIcons().forEach(icon => {
        if (icon === current) {
            return;
        }

        const point = getCenter(icon);

        const dx = point.x - origin.x;
        const dy = point.y - origin.y;

        let forward;
        let sideways;

        switch (key) {
            case "ArrowRight":
                forward = dx;
                sideways = dy;
                break;

            case "ArrowLeft":
                forward = -dx;
                sideways = dy;
                break;

            case "ArrowDown":
                forward = dy;
                sideways = dx;
                break;

            case "ArrowUp":
                forward = -dy;
                sideways = dx;
                break;

            default:
                return;
        }

        if (forward <= 0) {
            return;
        }

        // Prefer icons in the same row or column.
        const score = forward + Math.abs(sideways) * 3;

        if (score < bestScore) {
            bestScore = score;
            next = icon;
        }
    });

    return next;
}

function moveSelection(key) {
    const current = getFocusedIcon();

    if (!current) {
        const first = getIcons()[0];

        if (first) {
            first.focus();
            selectIcon(first.dataset.appId);
        }

        return;
    }

    const next = findNextIcon(current, key);

    if (!next) {
        return;
    }

    next.focus();
    selectIcon(next.dataset.appId);
}

function removeSelectedShortcuts() {
    if (!selectedIcons.size) {
        return;
    }

    // This only removes shortcuts, not the apps themselves.
    shortcuts = shortcuts.filter(id => {
        return !selectedIcons.has(id);
    });

    selectedIcons.clear();

    saveShortcuts();
    renderDesktop();
}

function desktopHasFocus() {
    const focused = document.activeElement;

    return (
        focused === document.body ||
        focused === desktop ||
        focused === iconArea ||
        iconArea.contains(focused)
    );
}

function handleDesktopKeys(event) {
    if (desktop.hidden || event.defaultPrevented) {
        return;
    }

    if (isTyping(event.target)) {
        return;
    }

    const menu = document.getElementById("start-menu");

    if (menu && !menu.hidden) {
        return;
    }

    if (!desktopHasFocus()) {
        return;
    }

    if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "a"
    ) {
        event.preventDefault();
        selectAllIcons();
        return;
    }

    switch (event.key) {
        case "Escape":
            clearSelection();
            break;

        case "Delete":
            event.preventDefault();
            removeSelectedShortcuts();
            break;

        case "ArrowUp":
        case "ArrowDown":
        case "ArrowLeft":
        case "ArrowRight":
            event.preventDefault();
            moveSelection(event.key);
            break;
    }
}

export function initDesktop() {
    if (initialized) {
        return;
    }

    desktop = document.getElementById("desktop");
    iconArea = document.getElementById("desktop-icons");

    if (!desktop || !iconArea) {
        throw new Error("Couldn't find the desktop.");
    }

    shortcuts = loadShortcuts();

    loadPrefs();
    renderDesktop();

    desktop.addEventListener("click", handleDesktopClick);

    desktop.addEventListener(
        "contextmenu",
        handleDesktopContext
    );

    document.addEventListener(
        "keydown",
        handleDesktopKeys
    );

    initialized = true;
}
