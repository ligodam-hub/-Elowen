import "./styles.css";

import splashArt from "./assets/generated/elowen-title-splash.png";
import { ElowenGame } from "./game/ElowenGame";
import type { Settings } from "./game/types";
import { GameUI } from "./ui/GameUI";

const STORAGE_KEY = "elowen-settings";

const defaultSettings: Settings = {
  volume: 0.7,
  quality: "high",
  mouseSensitivity: 1,
};

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultSettings;
    }
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      volume: clampNumber(parsed.volume, defaultSettings.volume, 0, 1),
      quality:
        parsed.quality === "low" || parsed.quality === "medium" || parsed.quality === "high"
          ? parsed.quality
          : defaultSettings.quality,
      mouseSensitivity: clampNumber(
        parsed.mouseSensitivity,
        defaultSettings.mouseSensitivity,
        0.5,
        1.6,
      ),
    };
  } catch {
    return defaultSettings;
  }
}

function saveSettings(settings: Settings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

const app = document.querySelector<HTMLElement>("#app");
const gameRoot = document.querySelector<HTMLElement>("#game-root");
const uiRoot = document.querySelector<HTMLElement>("#ui-root");

if (!app || !gameRoot || !uiRoot) {
  throw new Error("Missing root containers.");
}

const settings = loadSettings();
const ui = new GameUI(uiRoot, settings);
ui.setMenuArt(splashArt);

const game = new ElowenGame(gameRoot, ui, settings);
ui.setCallbacks({
  onStart: () => game.startNewRun(),
  onResume: () => game.resumeRun(),
  onRestart: () => game.restartRun(),
  onBackToMenu: () => game.returnToMenu(),
  onPickUpgrade: (id) => game.pickUpgrade(id),
  onSettingsChange: (nextSettings) => {
    saveSettings(nextSettings);
    game.applySettings(nextSettings);
  },
});

window.addEventListener("beforeunload", () => {
  game.dispose();
});

function clampNumber(
  input: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof input !== "number" || Number.isNaN(input)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, input));
}
