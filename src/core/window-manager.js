
import {
    createAppIcon,
    getInstalledApplications
} from "./start-menu.js";

const windows = new Map();
const appRenderers = new Map();

const resizeEdges = [
    "n",
    "s",
    "e",
    "w",
    "nw",
    "ne",
    "sw",
    "se"
];

const defaultWidth = 640;
const defaultHeight = 420;
const snapDistance = 18;

const appSizes = {
    files: {
        width: 760,
        height: 480,
        minWidth: 360,
        minHeight: 240
    },

    terminal: {
        width: 680,
        height: 420,
        minWidth: 300,
        minHeight: 200
    },

    editor: {
        width: 720,
        height: 480,
        minWidth: 320,
        minHeight: 220
    },

    settings: {
        width: 780,
        height: 500,
        minWidth: 400,
        minHeight: 280
    },

    calculator: {
        width: 300,
        height: 420,
        minWidth: 240,
        minHeight: 320
    },

    paint: {
        width: 800,
        height: 520,
        minWidth: 360,
        minHeight: 280
    },

    browser: {
        width: 850,
        height: 540,
        minWidth: 360,
        minHeight: 260
    },

    notes: {
        width: 440,
        height: 380,
        minWidth: 260,
        minHeight: 200
    },

    trash: {
        width: 640,
        height: 420,
        minWidth: 320,
        minHeight: 220
    },

    "process-manager": {
        width: 600,
        height: 420,
        minWidth: 340,
        minHeight: 240
    }
};

const controlIcons = {
    minimize: `
        <path d="M5 12h14"/>
    `,

    maximize: `
        <rect x="5" y="5" width="14" height="14" rx="1"/>
    `,

    restore: `
        <path d="M8 5h11v11"/>
        <rect x="5" y="8" width="11" height="11" rx="1"/>
    `,

    close: `
        <path d="M6 6l12 12"/>
        <path d="M18 6L6 18"/>
    `
};

let windowArea = null;
let activeWindowId = null;
let snapGuide = null;

let windowCounter = 0;
let topLayer = 10;

let initialized = false;
let currentInteraction = null;

let showDesktopIds = [];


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


function findApplication(appId) {
    const apps = getInstalledApplications();

    return apps.find(app => app.id === appId);
}


function getWindow(id) {
    return windows.get(id) || null;
}


function getWorkspaceSize() {
    if (!windowArea) {
        return {
            width: window.innerWidth,
            height: window.innerHeight
        };
    }

    return {
        width: windowArea.clientWidth,
        height: windowArea.clientHeight
    };
}


function clamp(value, min, max) {
    return Math.min(
        Math.max(value, min),
        Math.max(min, max)
    );
}


function copyBounds(bounds) {
    return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height
    };
}


function makeWindowId(appId) {
    windowCounter += 1;

    return `${appId}-${windowCounter}`;
}


function getAppSize(appId) {
    const size = appSizes[appId] || {};

    return {
        width: size.width || defaultWidth,
        height: size.height || defaultHeight,
        minWidth: size.minWidth || 280,
        minHeight: size.minHeight || 180
    };
}


function getMinimumSize(win) {
    const area = getWorkspaceSize();

    return {
        width: Math.min(win.minWidth, area.width),
        height: Math.min(win.minHeight, area.height)
    };
}


function fitBounds(win, bounds) {
    const area = getWorkspaceSize();
    const minimum = getMinimumSize(win);

    const width = clamp(
        bounds.width,
        minimum.width,
        area.width
    );

    const height = clamp(
        bounds.height,
        minimum.height,
        area.height
    );

    return {
        x: clamp(bounds.x, 0, area.width - width),
        y: clamp(bounds.y, 0, area.height - height),
        width,
        height
    };
}


function getStartingBounds(appId, options = {}) {
    const area = getWorkspaceSize();
    const size = getAppSize(appId);

    const width = clamp(
        options.width ?? size.width,
        Math.min(size.minWidth, area.width),
        area.width
    );

    const height = clamp(
        options.height ?? size.height,
        Math.min(size.minHeight, area.height),
        area.height
    );

    const offset = (windows.size % 7) * 22;

    const centerX = (area.width - width) / 2;
    const centerY = (area.height - height) / 2;

    return {
        x: clamp(
            options.x ?? centerX + offset,
            0,
            area.width - width
        ),

        y: clamp(
            options.y ?? centerY + offset,
            0,
            area.height - height
        ),

        width,
        height
    };
}


function getPublicWindow(win) {
    return {
        id: win.id,
        appId: win.appId,
        title: win.title,

        active: win.id === activeWindowId,
        minimized: win.minimized,
        maximized: win.maximized,

        snap: win.snap,
        resizable: win.resizable,

        bounds: copyBounds(win.bounds)
    };
}


function sendWindowEvent(name, win, extra = {}) {
    document.dispatchEvent(
        new CustomEvent(`cloudos:${name}`, {
            detail: {
                ...getPublicWindow(win),
                ...extra
            }
        })
    );
}


function sendWindowsChanged() {
    document.dispatchEvent(
        new CustomEvent("cloudos:windows-changed", {
            detail: {
                windows: getOpenWindows(),
                activeWindowId
            }
        })
    );
}


function applyBounds(win, bounds) {
    win.bounds = copyBounds(bounds);

    const element = win.element;

    element.style.left = `${bounds.x}px`;
    element.style.top = `${bounds.y}px`;

    element.style.width = `${bounds.width}px`;
    element.style.height = `${bounds.height}px`;
}


function updateWindowState(win) {
    const element = win.element;

    element.classList.toggle(
        "is-active",
        win.id === activeWindowId
    );

    element.classList.toggle(
        "is-minimized",
        win.minimized
    );

    element.classList.toggle(
        "is-maximized",
        win.maximized
    );

    element.dataset.resizable = String(win.resizable);

    if (win.snap) {
        element.dataset.snap = win.snap;
    } else {
        delete element.dataset.snap;
    }

    element.hidden = win.minimized;

    const maximizeButton = element.querySelector(
        '[data-action="maximize"]'
    );

    if (maximizeButton) {
        const label = win.maximized
            ? "Restore"
            : "Maximize";

        maximizeButton.title = label;

        maximizeButton.setAttribute(
            "aria-label",
            label
        );

        maximizeButton.disabled = !win.resizable;
    }
}


function updateAllWindowStates() {
    for (const win of windows.values()) {
        updateWindowState(win);
    }
}


/* Keep the layer numbers small after lots of window switching. */

function normalizeLayers() {
    const ordered = [...windows.values()].sort(
        (a, b) => a.layer - b.layer
    );

    let layer = 10;

    for (const win of ordered) {
        win.layer = layer;
        win.element.style.zIndex = String(layer);

        layer += 1;
    }

    topLayer = layer;
}


function bringToFront(win) {
    topLayer += 1;

    if (topLayer > 10000) {
        normalizeLayers();
        topLayer += 1;
    }

    win.layer = topLayer;
    win.element.style.zIndex = String(topLayer);
}


function findTopWindow(excludedId = null) {
    let result = null;

    for (const win of windows.values()) {
        if (win.id === excludedId) {
            continue;
        }

        if (win.minimized) {
            continue;
        }

        if (!result || win.layer > result.layer) {
            result = win;
        }
    }

    return result;
}


function focusWindowElement(win) {
    const focused = document.activeElement;

    if (win.element.contains(focused)) {
        return;
    }

    win.element.focus({
        preventScroll: true
    });
}


export function focusWindow(id, options = {}) {
    const win = getWindow(id);

    if (!win) {
        return false;
    }

    if (win.minimized) {
        win.minimized = false;
    }

    activeWindowId = id;

    bringToFront(win);
    updateAllWindowStates();

    if (options.focus !== false) {
        focusWindowElement(win);
    }

    sendWindowEvent("window-focused", win);
    sendWindowsChanged();

    return true;
}


function focusNextWindow(excludedId = null) {
    const next = findTopWindow(excludedId);

    if (next) {
        focusWindow(next.id);
        return;
    }

    activeWindowId = null;

    updateAllWindowStates();
    sendWindowsChanged();
}


export function clearWindowFocus() {
    activeWindowId = null;

    updateAllWindowStates();
    sendWindowsChanged();
}


function createControlIcon(name) {
    const svg = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg"
    );

    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    svg.innerHTML = controlIcons[name] || "";

    return svg;
}


function createControl(action, label) {
    const button = makeElement(
        "button",
        "window-control"
    );

    button.type = "button";
    button.dataset.action = action;

    button.title = label;
    button.setAttribute("aria-label", label);

    const icon = createControlIcon(action);

    if (action === "maximize") {
        icon.classList.add("maximize-icon");

        const restoreIcon = createControlIcon(
            "restore"
        );

        restoreIcon.classList.add("restore-icon");

        button.append(icon, restoreIcon);
    } else {
        button.appendChild(icon);
    }

    return button;
}


function createWindowControls(win) {
    const controls = makeElement(
        "div",
        "window-controls"
    );

    const minimize = createControl(
        "minimize",
        "Minimize"
    );

    const maximize = createControl(
        "maximize",
        "Maximize"
    );

    const close = createControl(
        "close",
        "Close"
    );

    maximize.disabled = !win.resizable;

    minimize.addEventListener("click", () => {
        minimizeWindow(win.id);
    });

    maximize.addEventListener("click", () => {
        toggleMaximize(win.id);
    });

    close.addEventListener("click", () => {
        closeWindow(win.id);
    });

    controls.append(
        minimize,
        maximize,
        close
    );

    return controls;
}


function createTitlebar(win, app) {
    const titlebar = makeElement(
        "div",
        "window-titlebar"
    );

    const icon = makeElement(
        "span",
        "window-title-icon"
    );

    icon.appendChild(
        createAppIcon(app.icon || app.id, 16)
    );

    const title = makeElement(
        "span",
        "window-title",
        win.title
    );

    title.id = `${win.id}-title`;

    const extra = makeElement(
        "div",
        "window-title-extra"
    );

    const controls = createWindowControls(win);

    titlebar.append(
        icon,
        title,
        extra,
        controls
    );

    titlebar.addEventListener(
        "pointerdown",
        event => {
            if (event.target.closest(".window-controls")) {
                return;
            }

            startDragging(event, win);
        }
    );

    titlebar.addEventListener(
        "dblclick",
        event => {
            if (event.target.closest(".window-controls")) {
                return;
            }

            toggleMaximize(win.id);
        }
    );

    return titlebar;
}


function createResizeHandles(win) {
    const fragment = document.createDocumentFragment();

    for (const edge of resizeEdges) {
        const handle = makeElement(
            "div",
            "window-resize"
        );

        handle.dataset.edge = edge;

        handle.setAttribute(
            "aria-hidden",
            "true"
        );

        handle.addEventListener(
            "pointerdown",
            event => {
                startResizing(event, win, edge);
            }
        );

        fragment.appendChild(handle);
    }

    return fragment;
}


function createWindowElement(win, app) {
    const element = makeElement(
        "section",
        "app-window"
    );

    element.id = win.id;
    element.dataset.windowId = win.id;
    element.dataset.appId = win.appId;

    element.tabIndex = -1;

    element.setAttribute("role", "region");

    element.setAttribute(
        "aria-labelledby",
        `${win.id}-title`
    );

    const titlebar = createTitlebar(win, app);

    const body = makeElement(
        "div",
        "window-body"
    );

    const content = makeElement(
        "div",
        "window-content"
    );

    body.appendChild(content);

    element.append(
        titlebar,
        body,
        createResizeHandles(win)
    );

    element.addEventListener(
        "pointerdown",
        () => {
            if (activeWindowId !== win.id) {
                focusWindow(win.id, {
                    focus: false
                });
            }
        }
    );

    element.addEventListener(
        "focusin",
        () => {
            if (activeWindowId !== win.id) {
                focusWindow(win.id, {
                    focus: false
                });
            }
        }
    );

    win.element = element;
    win.content = content;

    return element;
}


function renderPlaceholder(win, app) {
    const container = makeElement(
        "div",
        "window-empty"
    );

    const icon = makeElement(
        "div",
        "window-empty-icon"
    );

    icon.appendChild(
        createAppIcon(app.icon || app.id, 36)
    );

    const title = makeElement(
        "div",
        "window-empty-title",
        app.name
    );

    const description = makeElement(
        "div",
        "window-empty-text",
        "This app is still being built."
    );

    container.append(
        icon,
        title,
        description
    );

    win.content.replaceChildren(container);
}


function renderLoading(win) {
    const loading = makeElement(
        "div",
        "window-loading"
    );

    const spinner = makeElement(
        "div",
        "window-spinner"
    );

    const message = makeElement(
        "div",
        "window-loading-text",
        "Opening app..."
    );

    loading.setAttribute("role", "status");

    loading.append(
        spinner,
        message
    );

    win.content.replaceChildren(loading);
}


function renderAppError(win) {
    const container = makeElement(
        "div",
        "window-error"
    );

    const title = makeElement(
        "div",
        "window-error-title",
        "Couldn't open this app"
    );

    const message = makeElement(
        "div",
        "window-error-text",
        "Something went wrong while opening the app."
    );

    const retry = makeElement(
        "button",
        "window-button",
        "Try again"
    );

    retry.type = "button";

    retry.addEventListener("click", () => {
        loadWindowContent(win);
    });

    container.append(
        title,
        message,
        retry
    );

    win.content.replaceChildren(container);
}


function cleanUpApp(win) {
    if (typeof win.cleanup !== "function") {
        return;
    }

    try {
        win.cleanup();
    } catch (error) {
        console.error(
            "App cleanup failed:",
            win.appId,
            error
        );
    }

    win.cleanup = null;
}


/* Apps get their own content area and don't need to manage the window itself. */

async function loadWindowContent(win) {
    const app = findApplication(win.appId);

    if (!app) {
        renderAppError(win);
        return;
    }

    const renderer = appRenderers.get(win.appId);

    if (!renderer) {
        renderPlaceholder(win, app);
        return;
    }

    cleanUpApp(win);

    const loadId = ++win.loadId;

    renderLoading(win);

    const mount = makeElement(
        "div",
        "app-mount"
    );

    mount.style.width = "100%";
    mount.style.height = "100%";

    try {
        const result = await renderer({
            windowId: win.id,
            appId: win.appId,

            container: mount,

            options: {
                ...win.options
            },

            setTitle(title) {
                setWindowTitle(win.id, title);
            },

            close() {
                closeWindow(win.id);
            },

            minimize() {
                minimizeWindow(win.id);
            },

            maximize() {
                maximizeWindow(win.id);
            }
        });

        if (
            !windows.has(win.id) ||
            loadId !== win.loadId
        ) {
            if (typeof result === "function") {
                result();
            }

            return;
        }

        if (typeof result === "function") {
            win.cleanup = result;
        }

        if (result instanceof HTMLElement) {
            mount.appendChild(result);
        }

        win.content.replaceChildren(mount);

        sendWindowEvent(
            "window-content-ready",
            win
        );
    } catch (error) {
        console.error(
            "Couldn't load app:",
            win.appId,
            error
        );

        if (
            windows.has(win.id) &&
            loadId === win.loadId
        ) {
            renderAppError(win);
        }
    }
}


export function registerAppRenderer(appId, renderer) {
    if (
        typeof appId !== "string" ||
        typeof renderer !== "function"
    ) {
        return false;
    }

    appRenderers.set(appId, renderer);

    return true;
}


export function unregisterAppRenderer(appId) {
    return appRenderers.delete(appId);
}


export function openWindow(appId, options = {}) {
    if (!initialized) {
        initWindowManager();
    }

    const app = findApplication(appId);

    if (!app || !windowArea) {
        console.warn("App not found:", appId);
        return null;
    }

    if (!options.newInstance) {
        const existing = [...windows.values()]
            .filter(win => win.appId === appId)
            .sort((a, b) => b.layer - a.layer)[0];

        if (existing) {
            focusWindow(existing.id);
            return existing.id;
        }
    }

    const size = getAppSize(appId);
    const bounds = getStartingBounds(appId, options);

    const win = {
        id: makeWindowId(appId),

        appId,
        title: options.title || app.name,

        element: null,
        content: null,

        bounds: copyBounds(bounds),
        restoreBounds: copyBounds(bounds),

        minWidth: size.minWidth,
        minHeight: size.minHeight,

        minimized: false,
        maximized: false,

        snap: null,
        previousSnap: null,

        resizable: options.resizable !== false,

        layer: 0,
        loadId: 0,
        cleanup: null,

        options: {
            ...options
        }
    };

    const element = createWindowElement(
        win,
        app
    );

    windows.set(win.id, win);

    windowArea.appendChild(element);

    applyBounds(win, bounds);
    focusWindow(win.id);

    loadWindowContent(win);

    sendWindowEvent("window-opened", win);
    sendWindowsChanged();

    return win.id;
}


export function closeWindow(id) {
    const win = getWindow(id);

    if (!win) {
        return false;
    }

    const wasActive = activeWindowId === id;

    const closeEvent = new CustomEvent(
        "cloudos:window-before-close",
        {
            cancelable: true,

            detail: getPublicWindow(win)
        }
    );

    if (!document.dispatchEvent(closeEvent)) {
        return false;
    }

    if (currentInteraction?.windowId === id) {
        finishInteraction(true);
    }

    win.loadId += 1;

    cleanUpApp(win);

    win.element.remove();
    windows.delete(id);

    showDesktopIds = showDesktopIds.filter(
        windowId => windowId !== id
    );

    if (wasActive) {
        focusNextWindow(id);
    }

    sendWindowEvent("window-closed", win);
    sendWindowsChanged();

    return true;
}


export function closeAllWindows() {
    const ids = [...windows.keys()];

    for (const id of ids) {
        closeWindow(id);
    }
}


export function minimizeWindow(id) {
    const win = getWindow(id);

    if (!win || win.minimized) {
        return false;
    }

    if (currentInteraction?.windowId === id) {
        finishInteraction(true);
    }

    win.minimized = true;

    updateWindowState(win);

    if (activeWindowId === id) {
        focusNextWindow(id);
    }

    sendWindowEvent("window-minimized", win);
    sendWindowsChanged();

    return true;
}


export function restoreMinimizedWindow(id) {
    const win = getWindow(id);

    if (!win) {
        return false;
    }

    win.minimized = false;

    updateWindowState(win);
    focusWindow(id);

    sendWindowEvent("window-restored", win);

    return true;
}


export function toggleMinimize(id) {
    const win = getWindow(id);

    if (!win) {
        return false;
    }

    if (win.minimized) {
        return restoreMinimizedWindow(id);
    }

    return minimizeWindow(id);
}


function getMaximizedBounds() {
    const area = getWorkspaceSize();

    return {
        x: 0,
        y: 0,
        width: area.width,
        height: area.height
    };
}


export function maximizeWindow(id) {
    const win = getWindow(id);

    if (!win || !win.resizable) {
        return false;
    }

    if (win.maximized) {
        focusWindow(id);
        return true;
    }

    if (!win.snap) {
        win.restoreBounds = copyBounds(win.bounds);
    }

    win.previousSnap = win.snap;

    win.snap = null;
    win.maximized = true;
    win.minimized = false;

    applyBounds(
        win,
        getMaximizedBounds()
    );

    updateWindowState(win);
    focusWindow(id);

    sendWindowEvent("window-maximized", win);

    return true;
}


export function restoreWindow(id) {
    const win = getWindow(id);

    if (!win) {
        return false;
    }

    const previousSnap = win.maximized
        ? win.previousSnap
        : null;

    win.maximized = false;
    win.minimized = false;

    win.snap = null;
    win.previousSnap = null;

    if (previousSnap) {
        win.snap = previousSnap;

        applyBounds(
            win,
            getSnapBounds(previousSnap)
        );
    } else {
        const bounds = fitBounds(
            win,
            win.restoreBounds
        );

        applyBounds(win, bounds);
    }

    updateWindowState(win);
    focusWindow(id);

    sendWindowEvent("window-restored", win);

    return true;
}


export function toggleMaximize(id) {
    const win = getWindow(id);

    if (!win) {
        return false;
    }

    if (win.maximized) {
        return restoreWindow(id);
    }

    return maximizeWindow(id);
}


function getSnapBounds(position) {
    const area = getWorkspaceSize();

    const halfWidth = Math.floor(
        area.width / 2
    );

    const halfHeight = Math.floor(
        area.height / 2
    );

    const rightWidth = area.width - halfWidth;
    const bottomHeight = area.height - halfHeight;

    switch (position) {
        case "left":
            return {
                x: 0,
                y: 0,
                width: halfWidth,
                height: area.height
            };

        case "right":
            return {
                x: halfWidth,
                y: 0,
                width: rightWidth,
                height: area.height
            };

        case "top-left":
            return {
                x: 0,
                y: 0,
                width: halfWidth,
                height: halfHeight
            };

        case "top-right":
            return {
                x: halfWidth,
                y: 0,
                width: rightWidth,
                height: halfHeight
            };

        case "bottom-left":
            return {
                x: 0,
                y: halfHeight,
                width: halfWidth,
                height: bottomHeight
            };

        case "bottom-right":
            return {
                x: halfWidth,
                y: halfHeight,
                width: rightWidth,
                height: bottomHeight
            };

        case "top":
            return getMaximizedBounds();

        default:
            return null;
    }
}


export function snapWindow(id, position) {
    const win = getWindow(id);

    if (!win || !win.resizable) {
        return false;
    }

    if (position === "top") {
        return maximizeWindow(id);
    }

    const bounds = getSnapBounds(position);

    if (!bounds) {
        return false;
    }

    const minimum = getMinimumSize(win);

    if (
        bounds.width < minimum.width ||
        bounds.height < minimum.height
    ) {
        return false;
    }

    if (!win.snap && !win.maximized) {
        win.restoreBounds = copyBounds(win.bounds);
    }

    win.maximized = false;
    win.minimized = false;

    win.previousSnap = null;
    win.snap = position;

    applyBounds(win, bounds);

    updateWindowState(win);
    focusWindow(id);

    sendWindowEvent("window-snapped", win, {
        position
    });

    return true;
}


function createSnapGuide() {
    const guide = makeElement(
        "div",
        "window-snap-guide"
    );

    guide.hidden = true;

    guide.setAttribute(
        "aria-hidden",
        "true"
    );

    windowArea.appendChild(guide);

    return guide;
}


function showSnapGuide(position) {
    if (!snapGuide) {
        return;
    }

    snapGuide.dataset.position = position;
    snapGuide.hidden = false;

    snapGuide.style.zIndex = String(
        topLayer + 1
    );
}


function hideSnapGuide() {
    if (!snapGuide) {
        return;
    }

    snapGuide.hidden = true;

    delete snapGuide.dataset.position;
}


function findSnapPosition(clientX, clientY, win) {
    if (!win.resizable) {
        return null;
    }

    const area = windowArea.getBoundingClientRect();

    const x = clientX - area.left;
    const y = clientY - area.top;

    const nearLeft = x <= snapDistance;
    const nearRight = x >= area.width - snapDistance;

    const nearTop = y <= snapDistance;
    const nearBottom = y >= area.height - snapDistance;

    let position = null;

    if (nearTop && nearLeft) {
        position = "top-left";
    } else if (nearTop && nearRight) {
        position = "top-right";
    } else if (nearBottom && nearLeft) {
        position = "bottom-left";
    } else if (nearBottom && nearRight) {
        position = "bottom-right";
    } else if (nearTop) {
        position = "top";
    } else if (nearLeft) {
        position = "left";
    } else if (nearRight) {
        position = "right";
    }

    if (!position) {
        return null;
    }

    const bounds = getSnapBounds(position);
    const minimum = getMinimumSize(win);

    if (
        bounds.width < minimum.width ||
        bounds.height < minimum.height
    ) {
        return null;
    }

    return position;
}


function saveInteractionState(win) {
    return {
        bounds: copyBounds(win.bounds),
        restoreBounds: copyBounds(win.restoreBounds),

        maximized: win.maximized,
        snap: win.snap,
        previousSnap: win.previousSnap
    };
}


function restoreInteractionState(win, state) {
    win.maximized = state.maximized;
    win.snap = state.snap;
    win.previousSnap = state.previousSnap;

    win.restoreBounds = copyBounds(
        state.restoreBounds
    );

    applyBounds(win, state.bounds);
    updateWindowState(win);
}


function startDragging(event, win) {
    if (
        event.button !== 0 ||
        currentInteraction
    ) {
        return;
    }

    event.preventDefault();

    focusWindow(win.id);

    currentInteraction = {
        type: "drag",
        windowId: win.id,

        pointerId: event.pointerId,
        target: event.currentTarget,

        startX: event.clientX,
        startY: event.clientY,

        original: saveInteractionState(win),
        startBounds: copyBounds(win.bounds),

        moved: false,
        snapPosition: null
    };

    event.currentTarget.setPointerCapture(
        event.pointerId
    );

    win.element.classList.add(
        "is-dragging"
    );
}


/* Restore a snapped window under the pointer when it gets dragged away. */

function detachWindowForDrag(win, interaction, event) {
    const area = windowArea.getBoundingClientRect();

    const oldBounds = interaction.startBounds;

    const pointerX = interaction.startX - area.left;

    const ratio = clamp(
        (pointerX - oldBounds.x) / oldBounds.width,
        0.1,
        0.9
    );

    const restored = fitBounds(
        win,
        win.restoreBounds
    );

    restored.x =
        event.clientX -
        area.left -
        restored.width * ratio;

    restored.y =
        event.clientY -
        area.top -
        15;

    win.maximized = false;
    win.snap = null;
    win.previousSnap = null;

    const bounds = fitBounds(
        win,
        restored
    );

    applyBounds(win, bounds);
    updateWindowState(win);

    interaction.startX = event.clientX;
    interaction.startY = event.clientY;

    interaction.startBounds = copyBounds(
        bounds
    );
}


function moveDraggedWindow(event, interaction, win) {
    const deltaX =
        event.clientX - interaction.startX;

    const deltaY =
        event.clientY - interaction.startY;

    if (!interaction.moved) {
        const distance = Math.hypot(
            deltaX,
            deltaY
        );

        if (distance < 4) {
            return;
        }

        interaction.moved = true;

        if (win.maximized || win.snap) {
            detachWindowForDrag(
                win,
                interaction,
                event
            );
        }
    }

    const bounds = {
        ...interaction.startBounds,

        x:
            interaction.startBounds.x +
            event.clientX -
            interaction.startX,

        y:
            interaction.startBounds.y +
            event.clientY -
            interaction.startY
    };

    applyBounds(
        win,
        fitBounds(win, bounds)
    );

    const position = findSnapPosition(
        event.clientX,
        event.clientY,
        win
    );

    interaction.snapPosition = position;

    if (position) {
        showSnapGuide(position);
    } else {
        hideSnapGuide();
    }
}


function startResizing(event, win, edge) {
    if (
        event.button !== 0 ||
        currentInteraction ||
        !win.resizable ||
        win.maximized ||
        win.snap
    ) {
        return;
    }

    event.preventDefault();
    event.stopPropagation();

    focusWindow(win.id);

    currentInteraction = {
        type: "resize",
        windowId: win.id,

        edge,

        pointerId: event.pointerId,
        target: event.currentTarget,

        startX: event.clientX,
        startY: event.clientY,

        original: saveInteractionState(win),
        startBounds: copyBounds(win.bounds),

        moved: false
    };

    event.currentTarget.setPointerCapture(
        event.pointerId
    );

    win.element.classList.add(
        "is-resizing"
    );
}


function resizeDraggedWindow(event, interaction, win) {
    const area = getWorkspaceSize();
    const minimum = getMinimumSize(win);

    const start = interaction.startBounds;
    const edge = interaction.edge;

    const deltaX =
        event.clientX - interaction.startX;

    const deltaY =
        event.clientY - interaction.startY;

    let left = start.x;
    let top = start.y;

    let right = start.x + start.width;
    let bottom = start.y + start.height;

    if (edge.includes("e")) {
        right = clamp(
            right + deltaX,
            left + minimum.width,
            area.width
        );
    }

    if (edge.includes("w")) {
        left = clamp(
            left + deltaX,
            0,
            right - minimum.width
        );
    }

    if (edge.includes("s")) {
        bottom = clamp(
            bottom + deltaY,
            top + minimum.height,
            area.height
        );
    }

    if (edge.includes("n")) {
        top = clamp(
            top + deltaY,
            0,
            bottom - minimum.height
        );
    }

    const bounds = {
        x: left,
        y: top,

        width: right - left,
        height: bottom - top
    };

    interaction.moved = true;

    applyBounds(win, bounds);
}


function handlePointerMove(event) {
    const interaction = currentInteraction;

    if (
        !interaction ||
        event.pointerId !== interaction.pointerId
    ) {
        return;
    }

    const win = getWindow(
        interaction.windowId
    );

    if (!win) {
        finishInteraction(true);
        return;
    }

    if (interaction.type === "drag") {
        moveDraggedWindow(
            event,
            interaction,
            win
        );
    }

    if (interaction.type === "resize") {
        resizeDraggedWindow(
            event,
            interaction,
            win
        );
    }
}


function finishInteraction(cancelled = false) {
    const interaction = currentInteraction;

    if (!interaction) {
        return;
    }

    currentInteraction = null;

    hideSnapGuide();

    const target = interaction.target;

    if (
        target.hasPointerCapture(
            interaction.pointerId
        )
    ) {
        target.releasePointerCapture(
            interaction.pointerId
        );
    }

    const win = getWindow(
        interaction.windowId
    );

    if (!win) {
        return;
    }

    win.element.classList.remove(
        "is-dragging",
        "is-resizing"
    );

    if (cancelled) {
        restoreInteractionState(
            win,
            interaction.original
        );

        sendWindowsChanged();
        return;
    }

    if (!interaction.moved) {
        return;
    }

    if (!win.maximized && !win.snap) {
        win.restoreBounds = copyBounds(
            win.bounds
        );
    }

    if (
        interaction.type === "drag" &&
        interaction.snapPosition
    ) {
        snapWindow(
            win.id,
            interaction.snapPosition
        );
    }

    const eventName = interaction.type === "drag"
        ? "window-moved"
        : "window-resized";

    sendWindowEvent(eventName, win);
    sendWindowsChanged();
}


function handlePointerUp(event) {
    if (
        currentInteraction &&
        event.pointerId === currentInteraction.pointerId
    ) {
        finishInteraction();
    }
}


function handlePointerCancel(event) {
    if (
        currentInteraction &&
        event.pointerId === currentInteraction.pointerId
    ) {
        finishInteraction(true);
    }
}


export function setWindowTitle(id, title) {
    const win = getWindow(id);

    if (
        !win ||
        typeof title !== "string" ||
        !title.trim()
    ) {
        return false;
    }

    win.title = title.trim();

    const titleElement = win.element.querySelector(
        ".window-title"
    );

    if (titleElement) {
        titleElement.textContent = win.title;
    }

    sendWindowEvent(
        "window-title-changed",
        win
    );

    sendWindowsChanged();

    return true;
}


export function setWindowExtra(id, text) {
    const win = getWindow(id);

    if (!win) {
        return false;
    }

    const extra = win.element.querySelector(
        ".window-title-extra"
    );

    if (!extra) {
        return false;
    }

    extra.textContent = String(text ?? "");

    return true;
}


export function setWindowBounds(id, changes = {}) {
    const win = getWindow(id);

    if (!win || win.maximized || win.snap) {
        return false;
    }

    const bounds = copyBounds(win.bounds);

    for (const key of ["x", "y", "width", "height"]) {
        if (Number.isFinite(changes[key])) {
            bounds[key] = changes[key];
        }
    }

    const fitted = fitBounds(win, bounds);

    applyBounds(win, fitted);

    win.restoreBounds = copyBounds(fitted);

    sendWindowsChanged();

    return true;
}


export function centerWindow(id) {
    const win = getWindow(id);

    if (!win || win.maximized || win.snap) {
        return false;
    }

    const area = getWorkspaceSize();

    return setWindowBounds(id, {
        x: (area.width - win.bounds.width) / 2,
        y: (area.height - win.bounds.height) / 2
    });
}


export function getOpenWindows() {
    return [...windows.values()].map(
        getPublicWindow
    );
}


export function getActiveWindow() {
    const win = getWindow(activeWindowId);

    return win
        ? getPublicWindow(win)
        : null;
}


export function getWindowsByApp(appId) {
    return [...windows.values()]
        .filter(win => win.appId === appId)
        .map(getPublicWindow);
}


export function isAppRunning(appId) {
    for (const win of windows.values()) {
        if (win.appId === appId) {
            return true;
        }
    }

    return false;
}


export function getWindowContent(id) {
    const win = getWindow(id);

    return win?.content || null;
}


export function toggleShowDesktop() {
    if (showDesktopIds.length) {
        const ids = [...showDesktopIds];

        showDesktopIds = [];

        for (const id of ids) {
            if (windows.has(id)) {
                restoreMinimizedWindow(id);
            }
        }

        return;
    }

    const visible = [...windows.values()]
        .filter(win => !win.minimized)
        .sort((a, b) => a.layer - b.layer);

    showDesktopIds = visible.map(
        win => win.id
    );

    for (const win of visible) {
        minimizeWindow(win.id);
    }
}


function switchWindow(backwards = false) {
    const visible = [...windows.values()]
        .filter(win => !win.minimized);

    if (!visible.length) {
        return;
    }

    const index = visible.findIndex(
        win => win.id === activeWindowId
    );

    let nextIndex;

    if (index === -1) {
        nextIndex = backwards
            ? visible.length - 1
            : 0;
    } else {
        const step = backwards ? -1 : 1;

        nextIndex =
            (index + step + visible.length) %
            visible.length;
    }

    focusWindow(
        visible[nextIndex].id
    );
}


function isTypingTarget(target) {
    if (!(target instanceof Element)) {
        return false;
    }

    return Boolean(
        target.closest(
            "input, textarea, select, [contenteditable]"
        )
    );
}


function handleKeyboard(event) {
    if (
        event.key === "Escape" &&
        currentInteraction
    ) {
        event.preventDefault();

        finishInteraction(true);
        return;
    }

    if (isTypingTarget(event.target)) {
        return;
    }

    const desktop = document.getElementById(
        "desktop"
    );

    if (!desktop || desktop.hidden) {
        return;
    }

    const startMenu = document.getElementById(
        "start-menu"
    );

    if (startMenu && !startMenu.hidden) {
        return;
    }

    const modifier =
        event.ctrlKey &&
        event.altKey &&
        !event.metaKey;

    if (!modifier) {
        return;
    }

    const key = event.key.toLowerCase();

    if (key === "d") {
        event.preventDefault();

        toggleShowDesktop();
        return;
    }

    if (key === "w") {
        event.preventDefault();

        switchWindow(event.shiftKey);
        return;
    }

    const win = getWindow(activeWindowId);

    if (!win) {
        return;
    }

    switch (key) {
        case "arrowleft":
            event.preventDefault();

            snapWindow(win.id, "left");
            break;

        case "arrowright":
            event.preventDefault();

            snapWindow(win.id, "right");
            break;

        case "arrowup":
            event.preventDefault();

            maximizeWindow(win.id);
            break;

        case "arrowdown":
            event.preventDefault();

            if (win.maximized || win.snap) {
                restoreWindow(win.id);
            } else {
                minimizeWindow(win.id);
            }

            break;

        case "q":
            event.preventDefault();

            closeWindow(win.id);
            break;
    }
}


function handleWorkspaceResize() {
    if (currentInteraction) {
        finishInteraction(true);
    }

    for (const win of windows.values()) {
        if (win.maximized) {
            applyBounds(
                win,
                getMaximizedBounds()
            );

            continue;
        }

        if (win.snap) {
            const bounds = getSnapBounds(
                win.snap
            );

            const minimum = getMinimumSize(win);

            if (
                bounds &&
                bounds.width >= minimum.width &&
                bounds.height >= minimum.height
            ) {
                applyBounds(win, bounds);
                continue;
            }

            win.snap = null;

            applyBounds(
                win,
                fitBounds(win, win.restoreBounds)
            );

            updateWindowState(win);
            continue;
        }

        applyBounds(
            win,
            fitBounds(win, win.bounds)
        );
    }

    sendWindowsChanged();
}


function handleAppLaunch(event) {
    const detail = event.detail || {};

    if (!detail.id) {
        return;
    }

    openWindow(detail.id, {
        ...(detail.options || {}),

        newInstance: Boolean(
            detail.newInstance
        )
    });
}


function handleDesktopClick(event) {
    const target = event.target;

    if (!(target instanceof Element)) {
        return;
    }

    if (
        target.id === "wallpaper" ||
        target.id === "desktop-icons" ||
        target.id === "desktop"
    ) {
        clearWindowFocus();
    }
}


let workspaceObserver = null;


export function initWindowManager() {
    if (initialized) {
        return;
    }

    windowArea = document.getElementById(
        "window-area"
    );

    if (!windowArea) {
        throw new Error(
            "Window area is missing."
        );
    }

    snapGuide = createSnapGuide();

    document.addEventListener(
        "cloudos:launch-app",
        handleAppLaunch
    );

    document.addEventListener(
        "pointermove",
        handlePointerMove
    );

    document.addEventListener(
        "pointerup",
        handlePointerUp
    );

    document.addEventListener(
        "pointercancel",
        handlePointerCancel
    );

    document.addEventListener(
        "lostpointercapture",
        handlePointerCancel
    );

    document.addEventListener(
        "keydown",
        handleKeyboard
    );

    document.addEventListener(
        "click",
        handleDesktopClick
    );

    window.addEventListener(
        "resize",
        handleWorkspaceResize
    );

    if ("ResizeObserver" in window) {
        workspaceObserver = new ResizeObserver(
            () => {
                if (
                    windowArea.clientWidth > 0 &&
                    windowArea.clientHeight > 0
                ) {
                    handleWorkspaceResize();
                }
            }
        );

        workspaceObserver.observe(windowArea);
    }

    initialized = true;
}


export function destroyWindowManager() {
    if (!initialized) {
        return;
    }

    finishInteraction(true);

    for (const win of windows.values()) {
        win.loadId += 1;

        cleanUpApp(win);

        win.element.remove();
    }

    windows.clear();

    document.removeEventListener(
        "cloudos:launch-app",
        handleAppLaunch
    );

    document.removeEventListener(
        "pointermove",
        handlePointerMove
    );

    document.removeEventListener(
        "pointerup",
        handlePointerUp
    );

    document.removeEventListener(
        "pointercancel",
        handlePointerCancel
    );

    document.removeEventListener(
        "lostpointercapture",
        handlePointerCancel
    );

    document.removeEventListener(
        "keydown",
        handleKeyboard
    );

    document.removeEventListener(
        "click",
        handleDesktopClick
    );

    window.removeEventListener(
        "resize",
        handleWorkspaceResize
    );

    workspaceObserver?.disconnect();

    workspaceObserver = null;

    snapGuide?.remove();

    snapGuide = null;
    windowArea = null;

    activeWindowId = null;
    currentInteraction = null;

    showDesktopIds = [];

    topLayer = 10;

    initialized = false;

    sendWindowsChanged();
}
