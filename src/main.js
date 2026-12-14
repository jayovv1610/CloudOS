import "./styles/base.css";
import "./styles/boot.css";
import "./styles/desktop.css";
import "./styles/taskbar.css";
import "./styles/start-menu.css";
import "./styles/windows.css";
import { initStartMenu } from "./core/start-menu.js";
import { initDesktop } from "./core/desktop.js";
import { initTaskbar } from "./core/taskbar.js";
import { initWindowManager } from "./core/window-manager.js";
import { initContextMenu } from "./core/context-menu.js";
console.log("CloudOS main.js loaded");

const bootScreen = document.getElementById("boot-screen");
const bootStatus = document.getElementById("boot-status");
const desktop = document.getElementById("desktop");

const clock = document.getElementById("system-time");
const date = document.getElementById("system-date");

let clockTimer;

function updateClock() {
  const now = new Date();

  clock.textContent = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  date.textContent = now.toLocaleDateString([], {
    day: "numeric",
    month: "short",
  });
}

function startClock() {
  clearInterval(clockTimer);
  updateClock();

  clockTimer = setInterval(updateClock, 1000);
}

function showDesktop() {
  bootScreen.hidden = true;
  desktop.hidden = false;

  startClock();
}

function boot() {
  bootScreen.hidden = false;
  desktop.hidden = true;
  bootStatus.textContent = "Starting up...";

  try {
    initStartMenu();
    initDesktop();
    initWindowManager();
    initContextMenu();

    showDesktop();

    initTaskbar();
  } catch (err) {
    bootStatus.textContent = "Couldn't start CloudOS. Try refreshing.";

    console.error("Boot failed:", err);
  }
}

// Refresh the clock when the user comes back to this tab.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !desktop.hidden) {
    updateClock();
  }
});

window.addEventListener("beforeunload", () => {
  clearInterval(clockTimer);
});

boot();
initStartMenu();
initDesktop();
initWindowManager();
