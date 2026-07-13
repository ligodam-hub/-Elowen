import "./styles.css";

import splashArt from "./assets/generated/elowen-title-splash.png";
import { ElowenGame } from "./game/ElowenGame";
import { ModelLibrary } from "./game/modelLibrary";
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

const appRoot = app;
const viewportRoot = gameRoot;
const overlayRoot = uiRoot;

const settings = loadSettings();
const ui = new GameUI(overlayRoot, settings);
ui.setMenuArt(splashArt);

const bootScreen = createBootScreen();
appRoot.appendChild(bootScreen.root);

let game: ElowenGame | null = null;

void bootstrap().catch((error) => {
  console.error(error);
  bootScreen.setStatus("Model boot failed. Check the console.");
});

window.addEventListener("beforeunload", () => {
  game?.dispose();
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

async function bootstrap(): Promise<void> {
  bootScreen.setStatus("Loading Tripo model assets...");
  const modelLibrary = await ModelLibrary.load();

  bootScreen.setStatus("Assembling the ruins arena...");
  game = new ElowenGame(viewportRoot, ui, settings, modelLibrary);
  ui.setCallbacks({
    onStart: () => game?.startNewRun(),
    onResume: () => game?.resumeRun(),
    onRestart: () => game?.restartRun(),
    onBackToMenu: () => game?.returnToMenu(),
    onPickUpgrade: (id) => game?.pickUpgrade(id),
    onSettingsChange: (nextSettings) => {
      saveSettings(nextSettings);
      game?.applySettings(nextSettings);
    },
  });

  if (new URLSearchParams(window.location.search).get("autostart") === "1") {
    game.startNewRun();
  }

  await bootScreen.dismiss();
}

function createBootScreen(): {
  root: HTMLDivElement;
  setStatus: (message: string) => void;
  dismiss: () => Promise<void>;
} {
  const root = document.createElement("div");
  root.className = "boot-screen";
  root.innerHTML = `
    <div class="boot-panel panel">
      <span class="boot-kicker">Elowen 3D</span>
      <strong>Assembling the forest ruins...</strong>
      <small class="boot-status">Preparing...</small>
    </div>
  `;

  const status = root.querySelector<HTMLElement>(".boot-status");
  if (!status) {
    throw new Error("Missing boot status element.");
  }

  return {
    root,
    setStatus: (message: string) => {
      status.textContent = message;
    },
    dismiss: () =>
      new Promise((resolve) => {
        root.classList.add("is-leaving");
        window.setTimeout(() => {
          root.remove();
          resolve();
        }, 360);
      }),
  };
}
