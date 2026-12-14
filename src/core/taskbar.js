
import {
    createAppIcon,
    getInstalledApplications,
    setApplicationPinned
} from "./start-menu.js";

import {
    openWindow,
    closeWindow,
    focusWindow,
    minimizeWindow,
    restoreMinimizedWindow,
    getOpenWindows,
    getWindowsByApp,
    getActiveWindow,
    toggleShowDesktop
} from "./window-manager.js";


const storageKeys = {
    pinned: "cloudos.pinnedApps",
    order: "cloudos.taskbarOrder",
    preferences: "cloudos.taskbarPreferences"
};

const defaultPreferences = {
    alignment: "left",
    appearance: "solid",
    position: "bottom",

    showLabels: true,
    showDate: true,
    showClock: true,
    showNetwork: true,
    showNotifications: true,
    showDesktopButton: true
};

const validPositions = [
    "bottom",
    "top",
    "left",
    "right"
];

const validAlignments = [
    "left",
    "center"
];

const validAppearances = [
    "solid",
    "transparent"
];

const previewDelay = 450;
const previewCloseDelay = 180;

let taskbar = null;
let desktop = null;

let pinnedContainer = null;
let runningContainer = null;
let systemTray = null;

let networkButton = null;
let notificationButton = null;
let clockButton = null;

let showDesktopButton = null;

let preview = null;
let contextMenu = null;
let tooltip = null;
let overflowMenu = null;
let overflowButton = null;

let previewTimer = null;
let previewCloseTimer = null;
let tooltipTimer = null;

let activePreviewApp = null;
let draggedAppId = null;

let preferences = {
    ...defaultPreferences
};

let pinnedOrder = [];

let initialized = false;
let renderQueued = false;

let taskbarObserver = null;
let eventController = null;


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


function readStorage(key, fallback) {
    try {
        const value = localStorage.getItem(key);

        if (value === null) {
            return fallback;
        }

        return JSON.parse(value);
    } catch (error) {
        console.warn(
            "Couldn't read taskbar settings:",
            key
        );

        return fallback;
    }
}


function writeStorage(key, value) {
    try {
        localStorage.setItem(
            key,
            JSON.stringify(value)
        );

        return true;
    } catch (error) {
        console.warn(
            "Couldn't save taskbar settings:",
            key
        );

        return false;
    }
}


function findApplication(appId) {
    return getInstalledApplications().find(
        app => app.id === appId
    );
}


function getDefaultPinnedApps() {
    return getInstalledApplications()
        .filter(app => app.pinned)
        .map(app => app.id);
}


function getPinnedApps() {
    const stored = readStorage(
        storageKeys.pinned,
        getDefaultPinnedApps()
    );

    if (!Array.isArray(stored)) {
        return getDefaultPinnedApps();
    }

    const installed = new Set(
        getInstalledApplications().map(
            app => app.id
        )
    );

    return [...new Set(stored)].filter(
        id => installed.has(id)
    );
}


function isPinned(appId) {
    return getPinnedApps().includes(appId);
}


function loadPinnedOrder() {
    const stored = readStorage(
        storageKeys.order,
        []
    );

    if (!Array.isArray(stored)) {
        return [];
    }

    return [...new Set(stored)].filter(
        id => typeof id === "string"
    );
}


function savePinnedOrder() {
    writeStorage(
        storageKeys.order,
        pinnedOrder
    );
}


/* Keep newly pinned apps at the end without losing the old order. */

function getOrderedPinnedApps() {
    const pinned = getPinnedApps();

    const ordered = pinnedOrder.filter(
        id => pinned.includes(id)
    );

    for (const id of pinned) {
        if (!ordered.includes(id)) {
            ordered.push(id);
        }
    }

    pinnedOrder = ordered;

    return ordered;
}


function loadPreferences() {
    const stored = readStorage(
        storageKeys.preferences,
        {}
    );

    const result = {
        ...defaultPreferences
    };

    if (!stored || typeof stored !== "object") {
        return result;
    }

    if (validPositions.includes(stored.position)) {
        result.position = stored.position;
    }

    if (validAlignments.includes(stored.alignment)) {
        result.alignment = stored.alignment;
    }

    if (validAppearances.includes(stored.appearance)) {
        result.appearance = stored.appearance;
    }

    const booleanSettings = [
        "showLabels",
        "showDate",
        "showClock",
        "showNetwork",
        "showNotifications",
        "showDesktopButton"
    ];

    for (const key of booleanSettings) {
        if (typeof stored[key] === "boolean") {
            result[key] = stored[key];
        }
    }

    return result;
}


function savePreferences() {
    writeStorage(
        storageKeys.preferences,
        preferences
    );
}


function applyPreferences() {
    if (!taskbar || !desktop) {
        return;
    }

    desktop.dataset.taskbarPosition =
        preferences.position;

    taskbar.dataset.alignment =
        preferences.alignment;

    taskbar.dataset.appearance =
        preferences.appearance;

    taskbar.dataset.labels =
        String(preferences.showLabels);

    taskbar.dataset.showDate =
        String(preferences.showDate);

    taskbar.dataset.showClock =
        String(preferences.showClock);

    taskbar.dataset.showNetwork =
        String(preferences.showNetwork);

    taskbar.dataset.showNotifications =
        String(preferences.showNotifications);

    if (showDesktopButton) {
        showDesktopButton.hidden =
            !preferences.showDesktopButton;
    }
}


export function getTaskbarPreferences() {
    return {
        ...preferences
    };
}


export function setTaskbarPreference(key, value) {
    if (!(key in defaultPreferences)) {
        return false;
    }

    if (
        key === "position" &&
        !validPositions.includes(value)
    ) {
        return false;
    }

    if (
        key === "alignment" &&
        !validAlignments.includes(value)
    ) {
        return false;
    }

    if (
        key === "appearance" &&
        !validAppearances.includes(value)
    ) {
        return false;
    }

    if (
        typeof defaultPreferences[key] === "boolean" &&
        typeof value !== "boolean"
    ) {
        return false;
    }

    preferences[key] = value;

    savePreferences();
    applyPreferences();

    closeAllPopups();
    scheduleRender();

    document.dispatchEvent(
        new CustomEvent(
            "cloudos:taskbar-preference-changed",
            {
                detail: {
                    key,
                    value
                }
            }
        )
    );

    return true;
}


export function resetTaskbarPreferences() {
    preferences = {
        ...defaultPreferences
    };

    savePreferences();
    applyPreferences();

    closeAllPopups();
    scheduleRender();
}


function createSmallIcon(name) {
    const paths = {
        close: `
            <path d="M6 6l12 12"/>
            <path d="M18 6L6 18"/>
        `,

        pin: `
            <path d="M8 3h8"/>
            <path d="M9 3v7l-4 4h14l-4-4V3"/>
            <path d="M12 14v7"/>
        `,

        unpin: `
            <path d="M3 3l18 18"/>
            <path d="M9 3h7"/>
            <path d="M15 3v7l4 4h-4"/>
            <path d="M7 12l-2 2h7v7"/>
        `,

        plus: `
            <path d="M12 5v14"/>
            <path d="M5 12h14"/>
        `,

        minimize: `
            <path d="M5 12h14"/>
        `,

        restore: `
            <rect x="5" y="8" width="11"
                height="11" rx="1"/>
            <path d="M8 5h11v11"/>
        `,

        chevron: `
            <path d="M9 5l7 7-7 7"/>
        `,

        check: `
            <path d="M5 12l4 4L19 6"/>
        `,

        settings: `
            <circle cx="12" cy="12" r="3"/>
            <path d="M12 2v3M12 19v3"/>
            <path d="M2 12h3M19 12h3"/>
            <path d="M5 5l2 2M17 17l2 2"/>
            <path d="M19 5l-2 2M7 17l-2 2"/>
        `
    };

    const svg = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg"
    );

    svg.setAttribute(
        "viewBox",
        "0 0 24 24"
    );

    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.5");

    svg.setAttribute(
        "stroke-linecap",
        "round"
    );

    svg.setAttribute(
        "stroke-linejoin",
        "round"
    );

    svg.setAttribute(
        "aria-hidden",
        "true"
    );

    svg.innerHTML = paths[name] || "";

    return svg;
}


function getAppWindowState(appId) {
    const appWindows = getWindowsByApp(appId);
    const active = getActiveWindow();

    return {
        windows: appWindows,

        count: appWindows.length,

        running: appWindows.length > 0,

        active: active?.appId === appId,

        minimized:
            appWindows.length > 0 &&
            appWindows.every(win => win.minimized)
    };
}


function getRunningAppIds() {
    const ids = [];

    for (const win of getOpenWindows()) {
        if (!ids.includes(win.appId)) {
            ids.push(win.appId);
        }
    }

    return ids;
}


function createWindowCount(count) {
    const label = makeElement(
        "span",
        "taskbar-app-count",
        count > 9 ? "9+" : String(count)
    );

    label.setAttribute(
        "aria-hidden",
        "true"
    );

    return label;
}


function updateAppButton(button, appId) {
    const app = findApplication(appId);

    if (!app) {
        return;
    }

    const state = getAppWindowState(appId);

    button.classList.toggle(
        "is-running",
        state.running
    );

    button.classList.toggle(
        "is-active",
        state.active
    );

    button.classList.toggle(
        "is-minimized",
        state.minimized
    );

    button.dataset.windowCount =
        String(state.count);

    button.setAttribute(
        "aria-pressed",
        String(state.active)
    );

    let label = app.name;

    if (state.count === 1) {
        label += ", 1 window open";
    }

    if (state.count > 1) {
        label += `, ${state.count} windows open`;
    }

    if (state.minimized) {
        label += ", minimized";
    }

    button.setAttribute(
        "aria-label",
        label
    );

    const oldCount = button.querySelector(
        ".taskbar-app-count"
    );

    oldCount?.remove();

    if (state.count > 1) {
        button.appendChild(
            createWindowCount(state.count)
        );
    }
}


function activateApplication(appId, event) {
    closeContextMenu();
    closeTooltip();

    const appWindows = getWindowsByApp(appId);

    if (event?.shiftKey) {
        closePreview();

        openWindow(appId, {
            newInstance: true
        });

        return;
    }

    if (!appWindows.length) {
        closePreview();

        openWindow(appId);

        return;
    }

    if (appWindows.length === 1) {
        closePreview();

        const win = appWindows[0];
        const active = getActiveWindow();

        if (win.minimized) {
            restoreMinimizedWindow(win.id);
            return;
        }

        if (active?.id === win.id) {
            minimizeWindow(win.id);
            return;
        }

        focusWindow(win.id);

        return;
    }

    const anchor = event?.currentTarget;

    if (anchor instanceof HTMLElement) {
        if (
            preview &&
            activePreviewApp === appId
        ) {
            closePreview();
        } else {
            showWindowPreview(appId, anchor);
        }
    }
}


function createAppButton(appId, pinned = false) {
    const app = findApplication(appId);

    if (!app) {
        return null;
    }

    const button = makeElement(
        "button",
        "taskbar-app"
    );

    button.type = "button";

    button.dataset.appId = appId;
    button.dataset.pinned = String(pinned);

    const icon = makeElement(
        "span",
        "taskbar-app-icon"
    );

    icon.appendChild(
        createAppIcon(app.icon || app.id, 18)
    );

    const label = makeElement(
        "span",
        "taskbar-app-label",
        app.name
    );

    button.append(
        icon,
        label
    );

    updateAppButton(button, appId);

    button.addEventListener(
        "click",
        event => {
            activateApplication(
                appId,
                event
            );
        }
    );

    button.addEventListener(
        "contextmenu",
        event => {
            event.preventDefault();

            showAppContextMenu(
                appId,
                event.clientX,
                event.clientY
            );
        }
    );

    button.addEventListener(
        "pointerenter",
        event => {
            if (event.pointerType === "touch") {
                return;
            }

            handleAppHover(
                appId,
                button
            );
        }
    );

    button.addEventListener(
        "pointerleave",
        () => {
            clearTimeout(previewTimer);
            clearTimeout(tooltipTimer);

            closeTooltip();
            schedulePreviewClose();
        }
    );

    button.addEventListener(
        "focus",
        () => {
            scheduleTooltip(
                app.name,
                button
            );
        }
    );

    button.addEventListener(
        "blur",
        closeTooltip
    );

    button.addEventListener(
        "keydown",
        event => {
            if (
                event.key === "ContextMenu" ||
                (event.shiftKey && event.key === "F10")
            ) {
                event.preventDefault();

                const bounds =
                    button.getBoundingClientRect();

                showAppContextMenu(
                    appId,
                    bounds.left,
                    bounds.top
                );
            }
        }
    );

    if (pinned) {
        addDragHandlers(
            button,
            appId
        );
    }

    return button;
}


function renderPinnedApps() {
    const fragment =
        document.createDocumentFragment();

    for (const appId of getOrderedPinnedApps()) {
        const button = createAppButton(
            appId,
            true
        );

        if (button) {
            fragment.appendChild(button);
        }
    }

    pinnedContainer.replaceChildren(fragment);
}


function renderRunningApps() {
    const pinned = new Set(
        getPinnedApps()
    );

    const running = getRunningAppIds().filter(
        id => !pinned.has(id)
    );

    const fragment =
        document.createDocumentFragment();

    for (const appId of running) {
        const button = createAppButton(
            appId,
            false
        );

        if (button) {
            fragment.appendChild(button);
        }
    }

    runningContainer.replaceChildren(fragment);
}


function findTaskbarButton(appId) {
    const buttons = taskbar.querySelectorAll(
        ".taskbar-app"
    );

    return [...buttons].find(
        button => button.dataset.appId === appId
    ) || null;
}


function renderTaskbar() {
    if (!initialized) {
        return;
    }

    const focused = document.activeElement;

    const focusedApp =
        focused?.classList.contains("taskbar-app")
            ? focused.dataset.appId
            : null;

    const previewApp = activePreviewApp;

    closePreview();
    closeTooltip();
    closeOverflowMenu();

    renderPinnedApps();
    renderRunningApps();

    updateOverflow();

    if (focusedApp) {
        findTaskbarButton(focusedApp)?.focus({
            preventScroll: true
        });
    }

    if (previewApp) {
        const anchor = findTaskbarButton(
            previewApp
        );

        if (
            anchor &&
            !anchor.hidden &&
            getWindowsByApp(previewApp).length
        ) {
            showWindowPreview(
                previewApp,
                anchor
            );
        }
    }
}


/* Several window events can arrive together, so render once per frame. */

function scheduleRender() {
    if (!initialized || renderQueued) {
        return;
    }

    renderQueued = true;

    requestAnimationFrame(() => {
        renderQueued = false;

        renderTaskbar();
    });
}


function handleAppHover(appId, button) {
    clearTimeout(previewTimer);
    clearTimeout(previewCloseTimer);

    if (contextMenu || draggedAppId) {
        return;
    }

    const appWindows = getWindowsByApp(appId);

    if (!appWindows.length) {
        closePreview();

        const app = findApplication(appId);

        if (app) {
            scheduleTooltip(
                app.name,
                button
            );
        }

        return;
    }

    closeTooltip();

    previewTimer = setTimeout(() => {
        if (!button.isConnected) {
            return;
        }

        showWindowPreview(
            appId,
            button
        );
    }, previewDelay);
}


function createPreviewHeader(app) {
    const header = makeElement(
        "div",
        "taskbar-preview-header"
    );

    const icon = makeElement(
        "span",
        "taskbar-preview-icon"
    );

    icon.appendChild(
        createAppIcon(app.icon || app.id, 16)
    );

    const title = makeElement(
        "span",
        "taskbar-preview-title",
        app.name
    );

    header.append(
        icon,
        title
    );

    return header;
}


function createPreviewItem(win, app) {
    const item = makeElement(
        "div",
        "taskbar-preview-item"
    );

    item.dataset.windowId = win.id;

    item.classList.toggle(
        "is-active",
        win.active
    );

    const activate = makeElement(
        "button",
        "taskbar-preview-item-title",
        win.title
    );

    activate.type = "button";

    activate.style.textAlign = "left";

    activate.title = win.minimized
        ? `${win.title} (minimized)`
        : win.title;

    activate.addEventListener(
        "click",
        () => {
            closePreview();

            focusWindow(win.id);
        }
    );

    const close = makeElement(
        "button",
        "taskbar-preview-close"
    );

    close.type = "button";

    close.title = `Close ${win.title}`;

    close.setAttribute(
        "aria-label",
        close.title
    );

    close.appendChild(
        createSmallIcon("close")
    );

    close.addEventListener(
        "click",
        event => {
            event.stopPropagation();

            closeWindow(win.id);

            if (!getWindowsByApp(app.id).length) {
                closePreview();
            }
        }
    );

    item.append(
        createAppIcon(app.icon || app.id, 16),
        activate,
        close
    );

    return item;
}


function createSingleWindowPreview(win, app) {
    const content = makeElement(
        "button",
        "taskbar-preview-content"
    );

    content.type = "button";
    content.style.width = "100%";

    const placeholder = makeElement(
        "div",
        "taskbar-preview-placeholder"
    );

    const icon = createAppIcon(
        app.icon || app.id,
        32
    );

    const title = makeElement(
        "span",
        "",
        win.title
    );

    const status = makeElement(
        "span",
        "",
        win.minimized
            ? "Minimized"
            : "Click to open"
    );

    placeholder.append(
        icon,
        title,
        status
    );

    content.appendChild(placeholder);

    content.addEventListener(
        "click",
        () => {
            closePreview();

            focusWindow(win.id);
        }
    );

    return content;
}


function showWindowPreview(appId, anchor) {
    const app = findApplication(appId);
    const appWindows = getWindowsByApp(appId);

    if (
        !app ||
        !appWindows.length ||
        !anchor.isConnected
    ) {
        return;
    }

    closePreview();
    closeTooltip();
    closeOverflowMenu();

    activePreviewApp = appId;

    preview = makeElement(
        "div",
        "taskbar-preview"
    );

    preview.setAttribute(
        "aria-label",
        `${app.name} windows`
    );

    const header = createPreviewHeader(app);

    if (appWindows.length === 1) {
        const win = appWindows[0];

        const close = makeElement(
            "button",
            "taskbar-preview-close"
        );

        close.type = "button";
        close.title = "Close window";

        close.setAttribute(
            "aria-label",
            `Close ${win.title}`
        );

        close.appendChild(
            createSmallIcon("close")
        );

        close.addEventListener(
            "click",
            () => {
                closePreview();
                closeWindow(win.id);
            }
        );

        header.appendChild(close);

        preview.append(
            header,
            createSingleWindowPreview(win, app)
        );
    } else {
        const list = makeElement(
            "div",
            "taskbar-preview-list"
        );

        for (const win of appWindows) {
            list.appendChild(
                createPreviewItem(win, app)
            );
        }

        preview.append(
            header,
            list
        );
    }

    preview.addEventListener(
        "pointerenter",
        () => {
            clearTimeout(previewCloseTimer);
        }
    );

    preview.addEventListener(
        "pointerleave",
        schedulePreviewClose
    );

    preview.addEventListener(
        "focusin",
        () => {
            clearTimeout(previewCloseTimer);
        }
    );

    preview.addEventListener(
        "focusout",
        event => {
            if (!preview?.contains(event.relatedTarget)) {
                schedulePreviewClose();
            }
        }
    );

    desktop.appendChild(preview);

    positionPopup(
        preview,
        anchor
    );
}


function schedulePreviewClose() {
    clearTimeout(previewCloseTimer);

    previewCloseTimer = setTimeout(() => {
        if (
            preview?.contains(
                document.activeElement
            )
        ) {
            return;
        }

        closePreview();
    }, previewCloseDelay);
}


function closePreview() {
    clearTimeout(previewTimer);
    clearTimeout(previewCloseTimer);

    preview?.remove();

    preview = null;
    activePreviewApp = null;
}


function scheduleTooltip(text, anchor) {
    clearTimeout(tooltipTimer);

    tooltipTimer = setTimeout(() => {
        if (
            !anchor.isConnected ||
            preview ||
            contextMenu
        ) {
            return;
        }

        showTooltip(text, anchor);
    }, 600);
}


function showTooltip(text, anchor) {
    closeTooltip();

    tooltip = makeElement(
        "div",
        "taskbar-tooltip",
        text
    );

    tooltip.setAttribute(
        "role",
        "tooltip"
    );

    desktop.appendChild(tooltip);

    positionPopup(
        tooltip,
        anchor
    );
}


function closeTooltip() {
    clearTimeout(tooltipTimer);

    tooltip?.remove();
    tooltip = null;
}


function clamp(value, min, max) {
    return Math.min(
        Math.max(value, min),
        Math.max(min, max)
    );
}


/* Popups stay inside the desktop even when the taskbar changes sides. */

function positionPopup(element, anchor) {
    const area = desktop.getBoundingClientRect();
    const bounds = anchor.getBoundingClientRect();

    const width = element.offsetWidth;
    const height = element.offsetHeight;

    let x = bounds.left - area.left;
    let y = bounds.top - area.top;

    const gap = 6;

    switch (preferences.position) {
        case "top":
            x += (bounds.width - width) / 2;
            y += bounds.height + gap;
            break;

        case "left":
            x += bounds.width + gap;
            y += (bounds.height - height) / 2;
            break;

        case "right":
            x -= width + gap;
            y += (bounds.height - height) / 2;
            break;

        default:
            x += (bounds.width - width) / 2;
            y -= height + gap;
            break;
    }

    x = clamp(
        x,
        gap,
        area.width - width - gap
    );

    y = clamp(
        y,
        gap,
        area.height - height - gap
    );

    element.style.left = `${x}px`;
    element.style.top = `${y}px`;

    element.style.right = "auto";
    element.style.bottom = "auto";
}


function positionContextMenu(menu, clientX, clientY) {
    const area = desktop.getBoundingClientRect();

    const width = menu.offsetWidth;
    const height = menu.offsetHeight;

    let x = clientX - area.left;
    let y = clientY - area.top;

    if (x + width > area.width - 5) {
        x -= width;
    }

    if (y + height > area.height - 5) {
        y -= height;
    }

    x = clamp(
        x,
        5,
        area.width - width - 5
    );

    y = clamp(
        y,
        5,
        area.height - height - 5
    );

    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
}


function createContextItem(
    label,
    iconName,
    action,
    disabled = false
) {
    const button = makeElement(
        "button",
        "taskbar-context-item"
    );

    button.type = "button";
    button.disabled = disabled;

    if (iconName) {
        button.appendChild(
            createSmallIcon(iconName)
        );
    }

    const text = makeElement(
        "span",
        "",
        label
    );

    button.appendChild(text);

    button.addEventListener(
        "click",
        () => {
            closeContextMenu();

            action?.();
        }
    );

    return button;
}


function createContextDivider() {
    const divider = makeElement(
        "div",
        "taskbar-context-divider"
    );

    divider.setAttribute(
        "aria-hidden",
        "true"
    );

    return divider;
}


function createContextMenu() {
    const menu = makeElement(
        "div",
        "taskbar-context-menu"
    );

    menu.setAttribute(
        "aria-label",
        "Taskbar options"
    );

    menu.addEventListener(
        "contextmenu",
        event => {
            event.preventDefault();
        }
    );

    menu.addEventListener(
        "keydown",
        handleMenuKeyboard
    );

    return menu;
}


function showAppContextMenu(appId, x, y) {
    const app = findApplication(appId);

    if (!app) {
        return;
    }

    closeAllPopups();

    contextMenu = createContextMenu();

    const appWindows = getWindowsByApp(appId);
    const pinned = isPinned(appId);

    const open = createContextItem(
        `Open ${app.name}`,
        "plus",
        () => openWindow(appId)
    );

    contextMenu.appendChild(open);

    if (appWindows.length) {
        const newWindow = createContextItem(
            "New window",
            "plus",
            () => {
                openWindow(appId, {
                    newInstance: true
                });
            }
        );

        contextMenu.appendChild(newWindow);
    }

    contextMenu.appendChild(
        createContextDivider()
    );

    const pin = createContextItem(
        pinned
            ? "Unpin from taskbar"
            : "Pin to taskbar",

        pinned ? "unpin" : "pin",

        () => {
            setApplicationPinned(
                appId,
                !pinned
            );

            scheduleRender();
        }
    );

    contextMenu.appendChild(pin);

    if (appWindows.length) {
        contextMenu.appendChild(
            createContextDivider()
        );

        const visible = appWindows.filter(
            win => !win.minimized
        );

        const minimized = appWindows.filter(
            win => win.minimized
        );

        if (visible.length) {
            contextMenu.appendChild(
                createContextItem(
                    "Minimize windows",
                    "minimize",
                    () => {
                        for (const win of visible) {
                            minimizeWindow(win.id);
                        }
                    }
                )
            );
        }

        if (minimized.length) {
            contextMenu.appendChild(
                createContextItem(
                    "Restore windows",
                    "restore",
                    () => {
                        for (const win of minimized) {
                            restoreMinimizedWindow(
                                win.id
                            );
                        }
                    }
                )
            );
        }

        contextMenu.appendChild(
            createContextItem(
                appWindows.length === 1
                    ? "Close window"
                    : "Close all windows",

                "close",

                () => {
                    for (const win of appWindows) {
                        closeWindow(win.id);
                    }
                }
            )
        );
    }

    desktop.appendChild(contextMenu);

    positionContextMenu(
        contextMenu,
        x,
        y
    );

    focusFirstMenuItem();
}


function showTaskbarContextMenu(x, y) {
    closeAllPopups();

    contextMenu = createContextMenu();

    contextMenu.appendChild(
        createContextItem(
            "Show desktop",
            "minimize",
            toggleShowDesktop
        )
    );

    contextMenu.appendChild(
        createContextDivider()
    );

    const centered =
        preferences.alignment === "center";

    contextMenu.appendChild(
        createContextItem(
            centered
                ? "Align apps left"
                : "Center apps",

            "check",

            () => {
                setTaskbarPreference(
                    "alignment",
                    centered ? "left" : "center"
                );
            }
        )
    );

    contextMenu.appendChild(
        createContextItem(
            preferences.showLabels
                ? "Hide app labels"
                : "Show app labels",

            "check",

            () => {
                setTaskbarPreference(
                    "showLabels",
                    !preferences.showLabels
                );
            }
        )
    );

    contextMenu.appendChild(
        createContextDivider()
    );

    contextMenu.appendChild(
        createContextItem(
            "Taskbar settings",
            "settings",
            () => {
                openWindow("settings", {
                    section: "taskbar"
                });
            }
        )
    );

    desktop.appendChild(contextMenu);

    positionContextMenu(
        contextMenu,
        x,
        y
    );

    focusFirstMenuItem();
}


function focusFirstMenuItem() {
    contextMenu?.querySelector(
        "button:not(:disabled)"
    )?.focus();
}


function handleMenuKeyboard(event) {
    if (!contextMenu) {
        return;
    }

    const items = [
        ...contextMenu.querySelectorAll(
            "button:not(:disabled)"
        )
    ];

    if (!items.length) {
        return;
    }

    const index = items.indexOf(
        document.activeElement
    );

    let next = index;

    switch (event.key) {
        case "ArrowDown":
            next = (index + 1) % items.length;
            break;

        case "ArrowUp":
            next =
                index <= 0
                    ? items.length - 1
                    : index - 1;
            break;

        case "Home":
            next = 0;
            break;

        case "End":
            next = items.length - 1;
            break;

        case "Escape":
            event.preventDefault();

            closeContextMenu();
            return;

        default:
            return;
    }

    event.preventDefault();

    items[next]?.focus();
}


function closeContextMenu() {
    contextMenu?.remove();
    contextMenu = null;
}


function clearDropMarkers() {
    if (!pinnedContainer) {
        return;
    }

    const buttons =
        pinnedContainer.querySelectorAll(
            ".taskbar-app"
        );

    for (const button of buttons) {
        button.classList.remove(
            "drop-before",
            "drop-after"
        );
    }
}


function isVerticalTaskbar() {
    return (
        preferences.position === "left" ||
        preferences.position === "right"
    );
}


function shouldDropBefore(event, button) {
    const bounds =
        button.getBoundingClientRect();

    if (isVerticalTaskbar()) {
        return (
            event.clientY <
            bounds.top + bounds.height / 2
        );
    }

    return (
        event.clientX <
        bounds.left + bounds.width / 2
    );
}


function movePinnedApp(sourceId, targetId, before) {
    if (sourceId === targetId) {
        return false;
    }

    const ordered = getOrderedPinnedApps();

    if (
        !ordered.includes(sourceId) ||
        !ordered.includes(targetId)
    ) {
        return false;
    }

    const next = ordered.filter(
        id => id !== sourceId
    );

    const targetIndex = next.indexOf(targetId);

    const insertIndex = before
        ? targetIndex
        : targetIndex + 1;

    next.splice(
        insertIndex,
        0,
        sourceId
    );

    pinnedOrder = next;

    savePinnedOrder();
    scheduleRender();

    return true;
}


function addDragHandlers(button, appId) {
    button.draggable = true;

    button.addEventListener(
        "dragstart",
        event => {
            draggedAppId = appId;

            closeAllPopups();

            button.classList.add(
                "is-dragging"
            );

            if (event.dataTransfer) {
                event.dataTransfer.effectAllowed =
                    "move";

                event.dataTransfer.setData(
                    "text/plain",
                    appId
                );
            }
        }
    );

    button.addEventListener(
        "dragover",
        event => {
            if (
                !draggedAppId ||
                draggedAppId === appId
            ) {
                return;
            }

            event.preventDefault();

            if (event.dataTransfer) {
                event.dataTransfer.dropEffect =
                    "move";
            }

            clearDropMarkers();

            const before = shouldDropBefore(
                event,
                button
            );

            button.classList.add(
                before
                    ? "drop-before"
                    : "drop-after"
            );
        }
    );

    button.addEventListener(
        "dragleave",
        () => {
            button.classList.remove(
                "drop-before",
                "drop-after"
            );
        }
    );

    button.addEventListener(
        "drop",
        event => {
            if (!draggedAppId) {
                return;
            }

            event.preventDefault();

            const before = shouldDropBefore(
                event,
                button
            );

            movePinnedApp(
                draggedAppId,
                appId,
                before
            );

            clearDropMarkers();
        }
    );

    button.addEventListener(
        "dragend",
        () => {
            draggedAppId = null;

            button.classList.remove(
                "is-dragging"
            );

            clearDropMarkers();
        }
    );
}


function createOverflowButton() {
    const button = makeElement(
        "button",
        "taskbar-overflow"
    );

    button.type = "button";

    button.title = "More apps";

    button.setAttribute(
        "aria-label",
        "Show more running apps"
    );

    button.setAttribute(
        "aria-expanded",
        "false"
    );

    button.appendChild(
        createSmallIcon("chevron")
    );

    button.hidden = true;

    button.addEventListener(
        "click",
        () => {
            if (overflowMenu) {
                closeOverflowMenu();
            } else {
                showOverflowMenu();
            }
        }
    );

    return button;
}


function getOverflowApps() {
    return [
        ...runningContainer.querySelectorAll(
            ".taskbar-app[hidden]"
        )
    ].map(
        button => button.dataset.appId
    );
}


function updateOverflow() {
    if (
        !runningContainer ||
        !overflowButton
    ) {
        return;
    }

    const buttons = [
        ...runningContainer.querySelectorAll(
            ".taskbar-app"
        )
    ];

    overflowButton.hidden = true;

    for (const button of buttons) {
        button.hidden = false;
    }

    if (!buttons.length) {
        return;
    }

    const vertical = isVerticalTaskbar();

    const available = vertical
        ? runningContainer.clientHeight
        : runningContainer.clientWidth;

    const style = getComputedStyle(
        runningContainer
    );

    const gap = parseFloat(style.gap) || 0;

    const sizes = buttons.map(button => {
        const bounds =
            button.getBoundingClientRect();

        return vertical
            ? bounds.height
            : bounds.width;
    });

    const total = sizes.reduce(
        (sum, size) => sum + size,
        0
    ) + Math.max(0, sizes.length - 1) * gap;

    if (total <= available) {
        return;
    }

    overflowButton.hidden = false;

    const remainingSpace = vertical
        ? runningContainer.clientHeight
        : runningContainer.clientWidth;

    let used = 0;

    for (let index = 0; index < buttons.length; index++) {
        const button = buttons[index];
        const size = sizes[index];

        const needed =
            size + (index === 0 ? 0 : gap);

        if (used + needed > remainingSpace) {
            button.hidden = true;
        } else {
            used += needed;
        }
    }
}


function showOverflowMenu() {
    const hiddenApps = getOverflowApps();

    if (!hiddenApps.length) {
        return;
    }

    closeAllPopups();

    overflowMenu = makeElement(
        "div",
        "taskbar-overflow-menu"
    );

    overflowMenu.setAttribute(
        "aria-label",
        "More running apps"
    );

    for (const appId of hiddenApps) {
        const app = findApplication(appId);

        if (!app) {
            continue;
        }

        const button = makeElement(
            "button",
            "taskbar-app"
        );

        button.type = "button";

        button.dataset.appId = appId;

        button.append(
            createAppIcon(app.icon || app.id, 18),

            makeElement(
                "span",
                "taskbar-app-label",
                app.name
            )
        );

        updateAppButton(
            button,
            appId
        );

        button.addEventListener(
            "click",
            () => {
                const appWindows =
                    getWindowsByApp(appId);

                closeOverflowMenu();

                if (!appWindows.length) {
                    openWindow(appId);
                    return;
                }

                const active = appWindows.find(
                    win => win.active
                );

                focusWindow(
                    active?.id || appWindows[0].id
                );
            }
        );

        overflowMenu.appendChild(button);
    }

    desktop.appendChild(overflowMenu);

    overflowButton.setAttribute(
        "aria-expanded",
        "true"
    );

    positionPopup(
        overflowMenu,
        overflowButton
    );
}


function closeOverflowMenu() {
    overflowMenu?.remove();

    overflowMenu = null;

    overflowButton?.setAttribute(
        "aria-expanded",
        "false"
    );
}


function updateNetworkStatus() {
    if (!networkButton) {
        return;
    }

    const online = navigator.onLine;

    networkButton.dataset.status =
        online ? "online" : "offline";

    networkButton.title = online
        ? "Network available"
        : "You're offline";

    networkButton.setAttribute(
        "aria-label",
        networkButton.title
    );

    let status = networkButton.querySelector(
        ".tray-status"
    );

    if (!status) {
        status = makeElement(
            "span",
            "tray-status"
        );

        status.setAttribute(
            "aria-hidden",
            "true"
        );

        networkButton.appendChild(status);
    }

    status.dataset.status =
        online ? "online" : "offline";
}


function handleNetworkClick() {
    document.dispatchEvent(
        new CustomEvent(
            "cloudos:network-request",
            {
                detail: {
                    online: navigator.onLine
                }
            }
        )
    );
}


export function setNotificationCount(count) {
    if (!notificationButton) {
        return false;
    }

    if (!Number.isFinite(count)) {
        return false;
    }

    count = Math.max(
        0,
        Math.floor(count)
    );

    notificationButton.dataset.unread =
        String(count > 0);

    notificationButton.querySelector(
        ".notification-count"
    )?.remove();

    notificationButton.querySelector(
        ".notification-dot"
    )?.remove();

    if (count > 0) {
        const label = makeElement(
            "span",
            "notification-count",
            count > 99 ? "99+" : String(count)
        );

        label.setAttribute(
            "aria-hidden",
            "true"
        );

        notificationButton.appendChild(label);
    }

    const title = count > 0
        ? `${count} unread notifications`
        : "Notifications";

    notificationButton.title = title;

    notificationButton.setAttribute(
        "aria-label",
        title
    );

    return true;
}


function handleNotificationClick() {
    document.dispatchEvent(
        new CustomEvent(
            "cloudos:notifications-toggle"
        )
    );
}


function handleClockClick() {
    document.dispatchEvent(
        new CustomEvent(
            "cloudos:calendar-toggle"
        )
    );
}


function createShowDesktopButton() {
    const button = makeElement(
        "button",
        "taskbar-show-desktop"
    );

    button.type = "button";

    button.title = "Show desktop";

    button.setAttribute(
        "aria-label",
        "Show or restore desktop windows"
    );

    button.addEventListener(
        "click",
        () => {
            closeAllPopups();

            toggleShowDesktop();
        }
    );

    return button;
}


function closeAllPopups() {
    closePreview();
    closeTooltip();
    closeContextMenu();
    closeOverflowMenu();
}


function handleOutsideClick(event) {
    const target = event.target;

    if (!(target instanceof Element)) {
        return;
    }

    if (
        contextMenu &&
        !contextMenu.contains(target)
    ) {
        closeContextMenu();
    }

    if (
        preview &&
        !preview.contains(target) &&
        !target.closest(".taskbar-app")
    ) {
        closePreview();
    }

    if (
        overflowMenu &&
        !overflowMenu.contains(target) &&
        !overflowButton.contains(target)
    ) {
        closeOverflowMenu();
    }
}


function handleTaskbarContext(event) {
    if (
        event.target.closest(
            ".taskbar-app, button"
        )
    ) {
        return;
    }

    event.preventDefault();

    showTaskbarContextMenu(
        event.clientX,
        event.clientY
    );
}


function getFocusableTaskbarButtons() {
    return [
        ...taskbar.querySelectorAll("button")
    ].filter(button => {
        return (
            !button.disabled &&
            !button.hidden &&
            button.getClientRects().length > 0
        );
    });
}


function handleTaskbarKeyboard(event) {
    const vertical = isVerticalTaskbar();

    const previousKey = vertical
        ? "ArrowUp"
        : "ArrowLeft";

    const nextKey = vertical
        ? "ArrowDown"
        : "ArrowRight";

    if (event.key === "Escape") {
        closeAllPopups();
        return;
    }

    const buttons =
        getFocusableTaskbarButtons();

    if (!buttons.length) {
        return;
    }

    const current = buttons.indexOf(
        document.activeElement
    );

    let next = current;

    if (event.key === previousKey) {
        next = current <= 0
            ? buttons.length - 1
            : current - 1;
    } else if (event.key === nextKey) {
        next = (current + 1) % buttons.length;
    } else if (event.key === "Home") {
        next = 0;
    } else if (event.key === "End") {
        next = buttons.length - 1;
    } else {
        return;
    }

    event.preventDefault();

    buttons[next]?.focus({
        preventScroll: true
    });
}


function handleGlobalKeyboard(event) {
    if (event.key === "Escape") {
        closeAllPopups();
    }
}


function handlePinnedChange() {
    pinnedOrder = getOrderedPinnedApps();

    savePinnedOrder();
    scheduleRender();
}


function handleStorageChange(event) {
    if (
        event.key === storageKeys.pinned ||
        event.key === storageKeys.order
    ) {
        pinnedOrder = loadPinnedOrder();

        scheduleRender();
    }

    if (event.key === storageKeys.preferences) {
        preferences = loadPreferences();

        applyPreferences();
        scheduleRender();
    }
}


function handleNotificationChange(event) {
    const count = event.detail?.count;

    if (Number.isFinite(count)) {
        setNotificationCount(count);
    }
}


function handleViewportChange() {
    closeAllPopups();

    scheduleRender();
}


function connectEvents() {
    eventController = new AbortController();

    const options = {
        signal: eventController.signal
    };

    document.addEventListener(
        "cloudos:windows-changed",
        scheduleRender,
        options
    );

    document.addEventListener(
        "cloudos:pinned-changed",
        handlePinnedChange,
        options
    );

    document.addEventListener(
        "cloudos:notification-count",
        handleNotificationChange,
        options
    );

    document.addEventListener(
        "pointerdown",
        handleOutsideClick,
        options
    );

    document.addEventListener(
        "keydown",
        handleGlobalKeyboard,
        options
    );

    taskbar.addEventListener(
        "contextmenu",
        handleTaskbarContext,
        options
    );

    taskbar.addEventListener(
        "keydown",
        handleTaskbarKeyboard,
        options
    );

    window.addEventListener(
        "online",
        updateNetworkStatus,
        options
    );

    window.addEventListener(
        "offline",
        updateNetworkStatus,
        options
    );

    window.addEventListener(
        "storage",
        handleStorageChange,
        options
    );

    window.addEventListener(
        "resize",
        handleViewportChange,
        options
    );

    networkButton?.addEventListener(
        "click",
        handleNetworkClick,
        options
    );

    notificationButton?.addEventListener(
        "click",
        handleNotificationClick,
        options
    );

    clockButton?.addEventListener(
        "click",
        handleClockClick,
        options
    );
}


function observeTaskbarSize() {
    if (!("ResizeObserver" in window)) {
        return;
    }

    taskbarObserver = new ResizeObserver(
        () => {
            if (!initialized) {
                return;
            }

            if (!taskbar.getClientRects().length) {
                return;
            }

            updateOverflow();
        }
    );

    taskbarObserver.observe(taskbar);
}


export function pinApp(appId) {
    if (!findApplication(appId)) {
        return false;
    }

    setApplicationPinned(
        appId,
        true
    );

    scheduleRender();

    return true;
}


export function unpinApp(appId) {
    if (!findApplication(appId)) {
        return false;
    }

    setApplicationPinned(
        appId,
        false
    );

    scheduleRender();

    return true;
}


export function getTaskbarApps() {
    const pinned = getOrderedPinnedApps();
    const running = getRunningAppIds();

    const ids = [
        ...new Set([
            ...pinned,
            ...running
        ])
    ];

    return ids.map(id => {
        const app = findApplication(id);
        const state = getAppWindowState(id);

        return {
            id,
            name: app?.name || id,

            pinned: pinned.includes(id),
            running: state.running,
            active: state.active,
            minimized: state.minimized,

            windowCount: state.count
        };
    });
}


export function refreshTaskbar() {
    scheduleRender();
}


export function initTaskbar() {
    if (initialized) {
        return;
    }

    taskbar = document.getElementById(
        "taskbar"
    );

    desktop = document.getElementById(
        "desktop"
    );

    pinnedContainer = document.getElementById(
        "pinned-apps"
    );

    runningContainer = document.getElementById(
        "running-apps"
    );

    systemTray = document.getElementById(
        "system-tray"
    );

    networkButton = document.getElementById(
        "network-button"
    );

    notificationButton = document.getElementById(
        "notification-button"
    );

    clockButton = document.getElementById(
        "clock-button"
    );

    if (
        !taskbar ||
        !desktop ||
        !pinnedContainer ||
        !runningContainer ||
        !systemTray
    ) {
        throw new Error(
            "Taskbar elements are missing."
        );
    }

    preferences = loadPreferences();
    pinnedOrder = loadPinnedOrder();

    overflowButton = createOverflowButton();

    taskbar.insertBefore(
        overflowButton,
        systemTray
    );

    showDesktopButton =
        createShowDesktopButton();

    taskbar.appendChild(
        showDesktopButton
    );

    initialized = true;

    applyPreferences();

    connectEvents();
    updateNetworkStatus();

    renderTaskbar();
    observeTaskbarSize();
}


export function destroyTaskbar() {
    if (!initialized) {
        return;
    }

    initialized = false;

    closeAllPopups();

    eventController?.abort();
    eventController = null;

    taskbarObserver?.disconnect();
    taskbarObserver = null;

    pinnedContainer?.replaceChildren();
    runningContainer?.replaceChildren();

    overflowButton?.remove();
    showDesktopButton?.remove();

    overflowButton = null;
    showDesktopButton = null;

    draggedAppId = null;
    activePreviewApp = null;

    taskbar = null;
    desktop = null;

    pinnedContainer = null;
    runningContainer = null;
    systemTray = null;

    networkButton = null;
    notificationButton = null;
    clockButton = null;

    renderQueued = false;
}
