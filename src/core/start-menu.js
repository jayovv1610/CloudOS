
const icons = {
    files: `
        <path d="M3 7V5h7l2 3h9v12H3z"/>
        <path d="M3 8h9"/>
    `,
    terminal: `
        <rect x="3" y="4" width="18" height="16" rx="2"/>
        <path d="m7 9 4 3-4 3"/>
        <path d="M13 15h4"/>
    `,
    editor: `
        <path d="M5 3h9l5 5v13H5z"/>
        <path d="M14 3v5h5"/>
        <path d="M8 12h8M8 16h8"/>
    `,
    settings: `
        <circle cx="12" cy="12" r="3"/>
        <path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>
        <path d="m5 5 3 3m8 8 3 3M5 19l3-3m8-8 3-3"/>
        <circle cx="12" cy="12" r="7"/>
    `,
    calculator: `
        <rect x="5" y="2" width="14" height="20" rx="2"/>
        <path d="M8 6h8M8 10h2m4 0h2M8 14h2m4 0h2M8 18h2m4 0h2"/>
    `,
    paint: `
        <path d="m14 5 5-3 3 3-3 5-8 8-5-5z"/>
        <path d="M6 13c-4 0-2 5-5 8 5 0 9-1 9-5"/>
    `,
    browser: `
        <circle cx="12" cy="12" r="9"/>
        <ellipse cx="12" cy="12" rx="4" ry="9"/>
        <path d="M3 12h18M5 7h14M5 17h14"/>
    `,
    notes: `
        <rect x="5" y="3" width="15" height="18" rx="1"/>
        <path d="M9 3v18M3 7h4M3 12h4M3 17h4"/>
        <path d="M12 8h5M12 12h5M12 16h3"/>
    `,
    trash: `
        <path d="M4 6h16M9 6V3h6v3"/>
        <path d="m6 6 1 15h10l1-15"/>
        <path d="M10 10v7M14 10v7"/>
    `,
    "process-manager": `
        <rect x="3" y="4" width="18" height="16" rx="1"/>
        <path d="M6 15h3l2-6 3 8 2-5h2"/>
    `,
    restart: `
        <path d="M4 11a8 8 0 1 1 2 7"/>
        <path d="M4 5v6h6"/>
    `,
    shutdown: `
        <path d="M12 3v9"/>
        <path d="M6 6a8 8 0 1 0 12 0"/>
    `,
    search: `
        <circle cx="10" cy="10" r="6"/>
        <path d="m15 15 6 6"/>
    `,
    app: `
        <rect x="4" y="4" width="16" height="16" rx="2"/>
        <path d="M4 9h16"/>
    `
};

const apps = [
    {
        id: "files",
        name: "File Explorer",
        icon: "files",
        description: "Browse your files",
        category: "System",
        pinned: true
    },
    {
        id: "terminal",
        name: "Terminal",
        icon: "terminal",
        description: "Run commands",
        category: "Developer Tools",
        pinned: true
    },
    {
        id: "editor",
        name: "Text Editor",
        icon: "editor",
        description: "Open and edit text files",
        category: "Productivity",
        pinned: true
    },
    {
        id: "settings",
        name: "Settings",
        icon: "settings",
        description: "Change how CloudOS works",
        category: "System",
        pinned: true
    },
    {
        id: "calculator",
        name: "Calculator",
        icon: "calculator",
        description: "Do some quick maths",
        category: "Utilities",
        pinned: false
    },
    {
        id: "paint",
        name: "Paint",
        icon: "paint",
        description: "Draw and sketch",
        category: "Creativity",
        pinned: false
    },
    {
        id: "browser",
        name: "Browser",
        icon: "browser",
        description: "Browse the web",
        category: "Internet",
        pinned: false
    },
    {
        id: "notes",
        name: "Notes",
        icon: "notes",
        description: "Jot something down",
        category: "Productivity",
        pinned: false
    },
    {
        id: "trash",
        name: "Recycle Bin",
        icon: "trash",
        description: "View deleted files",
        category: "System",
        pinned: false
    },
    {
        id: "process-manager",
        name: "Process Manager",
        icon: "process-manager",
        description: "See what's running",
        category: "System",
        pinned: false
    }
];

const recentKey = "cloudos.recentApps";
const pinnedKey = "cloudos.pinnedApps";

let menu;
let startButton;
let searchInput;
let appList;
let powerButton;
let powerMenu;

let activeCategory = "All";
let selectedIndex = -1;
let visibleApps = [];
let recentApps = [];
let initialized = false;

function el(tag, className, text) {
    const node = document.createElement(tag);

    if (className) {
        node.className = className;
    }

    if (text !== undefined) {
        node.textContent = text;
    }

    return node;
}

export function createAppIcon(name, size = 24) {
    const svg = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg"
    );

    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.5");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    svg.innerHTML = Object.hasOwn(icons, name)
        ? icons[name]
        : icons.app;

    return svg;
}

function getApp(id) {
    return apps.find(app => app.id === id);
}

function sortedApps() {
    return [...apps].sort((a, b) => {
        return a.name.localeCompare(b.name);
    });
}

function getCategories() {
    const categories = apps.map(app => app.category);

    return ["All", ...new Set(categories.sort())];
}

function readList(key) {
    try {
        const saved = localStorage.getItem(key);

        if (!saved) {
            return null;
        }

        const list = JSON.parse(saved);

        return Array.isArray(list) ? list : null;
    } catch {
        return null;
    }
}

function saveList(key, list) {
    try {
        localStorage.setItem(key, JSON.stringify(list));
    } catch (err) {
        console.warn("Couldn't save app preferences:", err);
    }
}

function loadPrefs() {
    const recent = readList(recentKey);
    const pinned = readList(pinnedKey);

    recentApps = recent
        ? [...new Set(recent)].filter(id => getApp(id)).slice(0, 5)
        : [];

    if (pinned) {
        apps.forEach(app => {
            app.pinned = pinned.includes(app.id);
        });
    }
}

function savePinnedApps() {
    const pinned = apps
        .filter(app => app.pinned)
        .map(app => app.id);

    saveList(pinnedKey, pinned);
}

function addRecent(id) {
    recentApps = recentApps.filter(appId => appId !== id);

    recentApps.unshift(id);
    recentApps = recentApps.slice(0, 5);

    saveList(recentKey, recentApps);
}

function launchApp(id) {
    const app = getApp(id);

    if (!app) {
        return;
    }

    addRecent(id);
    closeStartMenu();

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

function filterApps(query) {
    const words = query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);

    return sortedApps().filter(app => {
        const text = [
            app.name,
            app.description,
            app.category
        ].join(" ").toLowerCase();

        const matchesSearch = words.every(word => {
            return text.includes(word);
        });

        const matchesCategory =
            activeCategory === "All" ||
            app.category === activeCategory;

        return matchesSearch && matchesCategory;
    });
}

function makeAppButton(app, pinned = false) {
    const button = el(
        "button",
        pinned ? "start-pinned-app" : "start-app"
    );

    button.type = "button";
    button.dataset.appId = app.id;
    button.title = app.name;

    const icon = el("span", "start-app-icon");
    icon.append(createAppIcon(app.icon));

    const name = el(
        "span",
        "start-app-name",
        app.name
    );

    button.append(icon);

    if (pinned) {
        button.append(name);
    } else {
        const details = el("span", "start-app-details");

        const description = el(
            "span",
            "start-app-description",
            app.description
        );

        details.append(name, description);
        button.append(details);
    }

    button.addEventListener("click", () => {
        launchApp(app.id);
    });

    return button;
}

function makeSection(title) {
    const section = el("section", "start-section");
    const header = el("div", "start-section-header");

    const heading = el(
        "h3",
        "start-section-title",
        title
    );

    header.append(heading);
    section.append(header);

    return section;
}

function renderPinned() {
    const pinned = apps.filter(app => app.pinned);

    if (!pinned.length) {
        return;
    }

    const section = makeSection("Pinned");
    const grid = el("div", "start-pinned-grid");

    pinned.forEach(app => {
        grid.append(makeAppButton(app, true));
    });

    section.append(grid);
    appList.append(section);
}

function renderRecent() {
    const recent = recentApps
        .map(getApp)
        .filter(Boolean);

    if (!recent.length) {
        return;
    }

    const section = makeSection("Recently opened");

    recent.forEach(app => {
        section.append(makeAppButton(app));
    });

    appList.append(section);
}

function renderCategories() {
    const list = el("div", "start-category-list");

    getCategories().forEach(category => {
        const button = el(
            "button",
            "start-category-button",
            category
        );

        button.type = "button";

        const active = category === activeCategory;

        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));

        button.addEventListener("click", () => {
            activeCategory = category;
            renderMenu();
            searchInput.focus();
        });

        list.append(button);
    });

    appList.append(list);
}

function renderEmpty() {
    const empty = el("div", "start-empty");
    const icon = el("span", "start-empty-icon");

    icon.append(createAppIcon("search", 30));

    const title = el(
        "p",
        "start-empty-title",
        "No apps found"
    );

    const text = el(
        "p",
        "start-empty-description",
        "Try a different name or category."
    );

    empty.append(icon, title, text);
    appList.append(empty);
}

function renderAllApps(query) {
    const results = filterApps(query);

    if (!results.length) {
        renderEmpty();
        return;
    }

    const section = makeSection(
        query ? "Search results" : "All apps"
    );

    let lastLetter = "";

    results.forEach(app => {
        const letter = app.name[0].toUpperCase();

        if (!query && letter !== lastLetter) {
            const heading = el(
                "div",
                "start-letter-heading",
                letter
            );

            section.append(heading);
            lastLetter = letter;
        }

        section.append(makeAppButton(app));
    });

    appList.append(section);
}

function renderMenu() {
    if (!appList) {
        return;
    }

    const query = searchInput.value.trim();

    appList.replaceChildren();

    selectedIndex = -1;

    if (!query && activeCategory === "All") {
        renderPinned();
        renderRecent();
    }

    renderCategories();
    renderAllApps(query);

    visibleApps = Array.from(
        appList.querySelectorAll("[data-app-id]")
    );
}

function selectApp(index) {
    if (!visibleApps.length) {
        return;
    }

    selectedIndex =
        (index + visibleApps.length) % visibleApps.length;

    visibleApps.forEach((button, i) => {
        button.classList.toggle(
            "is-selected",
            i === selectedIndex
        );
    });

    visibleApps[selectedIndex].scrollIntoView({
        block: "nearest"
    });
}

function handleSearchKeys(event) {
    switch (event.key) {
        case "ArrowDown":
            event.preventDefault();
            selectApp(selectedIndex + 1);
            break;

        case "ArrowUp":
            event.preventDefault();

            selectApp(
                selectedIndex === -1
                    ? visibleApps.length - 1
                    : selectedIndex - 1
            );
            break;

        case "Enter": {
            const button =
                visibleApps[selectedIndex] ||
                visibleApps[0];

            if (button) {
                event.preventDefault();
                launchApp(button.dataset.appId);
            }

            break;
        }
    }
}

function makePowerOption(action, label) {
    const button = el(
        "button",
        "start-menu-option"
    );

    button.type = "button";

    button.append(
        createAppIcon(action, 15),
        el("span", "", label)
    );

    button.addEventListener("click", () => {
        closePowerMenu();
        closeStartMenu();

        document.dispatchEvent(
            new CustomEvent("cloudos:power-action", {
                detail: { action }
            })
        );
    });

    return button;
}

function openPowerMenu() {
    if (powerMenu) {
        return;
    }

    const footer = menu.querySelector(".start-footer");

    if (!footer) {
        return;
    }

    powerMenu = el("div", "start-power-menu");

    powerMenu.append(
        makePowerOption("restart", "Restart"),
        makePowerOption("shutdown", "Shut down")
    );

    footer.append(powerMenu);

    powerButton.setAttribute("aria-expanded", "true");
}

function closePowerMenu() {
    if (powerMenu) {
        powerMenu.remove();
        powerMenu = null;
    }

    powerButton?.setAttribute("aria-expanded", "false");
}

function togglePowerMenu() {
    if (powerMenu) {
        closePowerMenu();
    } else {
        openPowerMenu();
    }
}

export function openStartMenu() {
    if (!menu || !menu.hidden) {
        return;
    }

    activeCategory = "All";
    searchInput.value = "";

    menu.hidden = false;

    startButton.setAttribute("aria-expanded", "true");

    renderMenu();
    searchInput.focus();
}

export function closeStartMenu(restoreFocus = true) {
    if (!menu || menu.hidden) {
        return;
    }

    closePowerMenu();

    menu.hidden = true;
    selectedIndex = -1;

    startButton.setAttribute("aria-expanded", "false");

    if (restoreFocus) {
        startButton.focus();
    }
}

export function toggleStartMenu() {
    if (!menu) {
        return;
    }

    if (menu.hidden) {
        openStartMenu();
    } else {
        closeStartMenu();
    }
}

function handleOutsideClick(event) {
    if (menu.hidden) {
        return;
    }

    if (
        powerMenu &&
        !powerMenu.contains(event.target) &&
        !powerButton.contains(event.target)
    ) {
        closePowerMenu();
    }

    if (
        !menu.contains(event.target) &&
        !startButton.contains(event.target)
    ) {
        closeStartMenu(false);
    }
}

function handleGlobalKeys(event) {
    if (event.ctrlKey && event.key === "Escape") {
        event.preventDefault();
        toggleStartMenu();
        return;
    }

    if (event.key !== "Escape" || menu.hidden) {
        return;
    }

    event.preventDefault();

    if (powerMenu) {
        closePowerMenu();
        powerButton.focus();
    } else {
        closeStartMenu();
    }
}

export function getInstalledApplications() {
    return apps.map(app => ({ ...app }));
}

export function registerApplication(app) {
    if (!app?.id || !app?.name) {
        return false;
    }

    if (getApp(app.id)) {
        return false;
    }

    const newApp = {
        id: app.id,
        name: app.name,
        icon: app.icon || "app",
        description: app.description || "",
        category: app.category || "Other",
        pinned: Boolean(app.pinned)
    };

    const saved = readList(pinnedKey);

    if (saved?.includes(newApp.id)) {
        newApp.pinned = true;
    }

    apps.push(newApp);

    if (menu && !menu.hidden) {
        renderMenu();
    }

    return true;
}

export function setApplicationPinned(id, pinned) {
    const app = getApp(id);

    if (!app) {
        return false;
    }

    app.pinned = Boolean(pinned);

    savePinnedApps();

    if (menu && !menu.hidden) {
        renderMenu();
    }

    document.dispatchEvent(
        new CustomEvent("cloudos:pinned-changed", {
            detail: {
                id,
                pinned: app.pinned
            }
        })
    );

    return true;
}

export function initStartMenu() {
    if (initialized) {
        return;
    }

    menu = document.getElementById("start-menu");
    startButton = document.getElementById("start-button");
    searchInput = document.getElementById("app-search");
    appList = document.getElementById("app-list");
    powerButton = document.getElementById("power-button");

    if (
        !menu ||
        !startButton ||
        !searchInput ||
        !appList ||
        !powerButton
    ) {
        throw new Error("Start menu is missing something.");
    }

    loadPrefs();

    startButton.addEventListener("click", toggleStartMenu);

    searchInput.addEventListener("input", () => {
        activeCategory = "All";
        renderMenu();
    });

    searchInput.addEventListener("keydown", handleSearchKeys);

    powerButton.addEventListener("click", togglePowerMenu);

    document.addEventListener("click", handleOutsideClick);
    document.addEventListener("keydown", handleGlobalKeys);

    powerButton.setAttribute("aria-expanded", "false");

    renderMenu();

    initialized = true;
}
