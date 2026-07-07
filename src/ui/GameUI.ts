import type { GamePhase, Settings, UpgradeId } from "../game/types";

export interface UpgradeCardViewModel {
  id: UpgradeId;
  name: string;
  description: string;
  rankText: string;
  icon: string;
}

export interface HudAbilityViewModel {
  icon: string;
  label: string;
  detail: string;
}

export interface HudViewModel {
  timeText: string;
  waveText: string;
  enemiesText: string;
  killsText: string;
  comboText: string;
  levelText: string;
  healthText: string;
  xpText: string;
  buffs: string[];
  abilities: HudAbilityViewModel[];
  healthRatio: number;
  xpRatio: number;
  dashRatio: number;
}

export interface ResultViewModel {
  title: string;
  subtitle: string;
  timeText: string;
  killsText: string;
  levelText: string;
  comboText: string;
}

interface UiCallbacks {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToMenu: () => void;
  onPickUpgrade: (id: UpgradeId) => void;
  onSettingsChange: (settings: Settings) => void;
}

const noopCallbacks: UiCallbacks = {
  onStart: () => undefined,
  onResume: () => undefined,
  onRestart: () => undefined,
  onBackToMenu: () => undefined,
  onPickUpgrade: () => undefined,
  onSettingsChange: () => undefined,
};

export class GameUI {
  private callbacks: UiCallbacks = noopCallbacks;
  private phase: GamePhase = "menu";

  private readonly startScreen: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly upgradeOverlay: HTMLElement;
  private readonly resultOverlay: HTMLElement;
  private readonly crosshair: HTMLElement;
  private readonly bossBar: HTMLElement;
  private readonly bossLabel: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly abilities: HTMLElement;
  private readonly buffs: HTMLElement;
  private readonly upgradeCards: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultSubtitle: HTMLElement;
  private readonly resultStats: HTMLElement;
  private readonly healthBar: HTMLElement;
  private readonly xpBar: HTMLElement;
  private readonly dashBar: HTMLElement;
  private readonly healthText: HTMLElement;
  private readonly xpText: HTMLElement;
  private readonly timeText: HTMLElement;
  private readonly waveText: HTMLElement;
  private readonly enemiesText: HTMLElement;
  private readonly killsText: HTMLElement;
  private readonly comboText: HTMLElement;
  private readonly levelText: HTMLElement;
  private readonly volumeInput: HTMLInputElement;
  private readonly sensitivityInput: HTMLInputElement;
  private readonly qualitySelect: HTMLSelectElement;

  constructor(
    private readonly root: HTMLElement,
    private settings: Settings,
  ) {
    root.innerHTML = this.renderShell();

    this.startScreen = this.mustQuery(".start-screen");
    this.hud = this.mustQuery(".hud");
    this.pauseOverlay = this.mustQuery(".pause-overlay");
    this.upgradeOverlay = this.mustQuery(".upgrade-overlay");
    this.resultOverlay = this.mustQuery(".result-overlay");
    this.crosshair = this.mustQuery(".crosshair");
    this.bossBar = this.mustQuery(".boss-bar");
    this.bossLabel = this.mustQuery(".boss-label");
    this.bossFill = this.mustQuery(".boss-fill");
    this.abilities = this.mustQuery(".ability-list");
    this.buffs = this.mustQuery(".buff-list");
    this.upgradeCards = this.mustQuery(".upgrade-cards");
    this.resultTitle = this.mustQuery(".result-title");
    this.resultSubtitle = this.mustQuery(".result-subtitle");
    this.resultStats = this.mustQuery(".result-stats");
    this.healthBar = this.mustQuery(".health-fill");
    this.xpBar = this.mustQuery(".xp-fill");
    this.dashBar = this.mustQuery(".dash-fill");
    this.healthText = this.mustQuery("[data-hud='health']");
    this.xpText = this.mustQuery("[data-hud='xp']");
    this.timeText = this.mustQuery("[data-hud='time']");
    this.waveText = this.mustQuery("[data-hud='wave']");
    this.enemiesText = this.mustQuery("[data-hud='enemies']");
    this.killsText = this.mustQuery("[data-hud='kills']");
    this.comboText = this.mustQuery("[data-hud='combo']");
    this.levelText = this.mustQuery("[data-hud='level']");
    this.volumeInput = this.mustQuery("[name='volume']") as HTMLInputElement;
    this.sensitivityInput = this.mustQuery(
      "[name='mouseSensitivity']",
    ) as HTMLInputElement;
    this.qualitySelect = this.mustQuery("[name='quality']") as HTMLSelectElement;

    this.bindStaticEvents();
    this.applySettings(settings);
    this.setPhase("menu");
  }

  setCallbacks(callbacks: Partial<UiCallbacks>): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  setMenuArt(url: string): void {
    this.startScreen.style.setProperty("--menu-art", `url("${url}")`);
  }

  applySettings(settings: Settings): void {
    this.settings = settings;
    this.volumeInput.value = String(settings.volume);
    this.sensitivityInput.value = String(settings.mouseSensitivity);
    this.qualitySelect.value = settings.quality;
  }

  setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.root.dataset.phase = phase;
    this.startScreen.classList.toggle("is-visible", phase === "menu");
    this.hud.classList.toggle("is-visible", phase !== "menu");
    this.pauseOverlay.classList.toggle("is-visible", phase === "paused");
    this.upgradeOverlay.classList.toggle("is-visible", phase === "upgrade");
    this.resultOverlay.classList.toggle(
      "is-visible",
      phase === "victory" || phase === "defeat",
    );
    this.crosshair.classList.toggle("is-visible", phase === "running");
  }

  updateCrosshair(x: number, y: number, visible: boolean): void {
    this.crosshair.style.transform = `translate(${x}px, ${y}px)`;
    this.crosshair.classList.toggle("is-visible", visible && this.phase === "running");
  }

  updateHud(model: HudViewModel): void {
    this.healthBar.style.width = `${Math.max(0, Math.min(100, model.healthRatio * 100))}%`;
    this.xpBar.style.width = `${Math.max(0, Math.min(100, model.xpRatio * 100))}%`;
    this.dashBar.style.width = `${Math.max(0, Math.min(100, model.dashRatio * 100))}%`;
    this.healthText.textContent = model.healthText;
    this.xpText.textContent = model.xpText;
    this.timeText.textContent = model.timeText;
    this.waveText.textContent = model.waveText;
    this.enemiesText.textContent = model.enemiesText;
    this.killsText.textContent = model.killsText;
    this.comboText.textContent = model.comboText;
    this.levelText.textContent = model.levelText;

    this.abilities.innerHTML = model.abilities
      .map(
        (ability) => `
          <div class="ability-chip">
            <span class="ability-icon">${iconSvg(ability.icon)}</span>
            <span class="ability-copy">
              <strong>${ability.label}</strong>
              <small>${ability.detail}</small>
            </span>
          </div>
        `,
      )
      .join("");

    this.buffs.innerHTML = model.buffs
      .map((buff) => `<span class="buff-pill">${buff}</span>`)
      .join("");
  }

  updateBossBar(visible: boolean, label = "", ratio = 0): void {
    this.bossBar.classList.toggle("is-visible", visible);
    this.bossLabel.textContent = label;
    this.bossFill.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;
  }

  showUpgradeChoices(cards: UpgradeCardViewModel[]): void {
    this.upgradeCards.innerHTML = cards
      .map(
        (card) => `
          <button class="upgrade-card" type="button" data-upgrade="${card.id}">
            <span class="upgrade-card-top">
              <span class="upgrade-card-icon">${iconSvg(card.icon)}</span>
              <span class="upgrade-rank">${card.rankText}</span>
            </span>
            <strong>${card.name}</strong>
            <small>${card.description}</small>
          </button>
        `,
      )
      .join("");

    this.upgradeCards.querySelectorAll<HTMLButtonElement>("[data-upgrade]").forEach((button) => {
      button.addEventListener("click", () => {
        const id = button.dataset.upgrade as UpgradeId;
        this.callbacks.onPickUpgrade(id);
      });
    });
  }

  showResult(model: ResultViewModel): void {
    this.resultTitle.textContent = model.title;
    this.resultSubtitle.textContent = model.subtitle;
    this.resultStats.innerHTML = `
      <div class="result-stat"><span>存活时间</span><strong>${model.timeText}</strong></div>
      <div class="result-stat"><span>击杀数</span><strong>${model.killsText}</strong></div>
      <div class="result-stat"><span>等级</span><strong>${model.levelText}</strong></div>
      <div class="result-stat"><span>最高连杀</span><strong>${model.comboText}</strong></div>
    `;
  }

  private bindStaticEvents(): void {
    this.mustQuery("[data-action='start']").addEventListener("click", () => {
      this.callbacks.onStart();
    });
    this.mustQuery("[data-action='resume']").addEventListener("click", () => {
      this.callbacks.onResume();
    });
    this.root.querySelectorAll<HTMLElement>("[data-action='restart']").forEach((button) => {
      button.addEventListener("click", () => this.callbacks.onRestart());
    });
    this.root.querySelectorAll<HTMLElement>("[data-action='menu']").forEach((button) => {
      button.addEventListener("click", () => this.callbacks.onBackToMenu());
    });

    const emitSettings = (): void => {
      const next: Settings = {
        volume: Number(this.volumeInput.value),
        mouseSensitivity: Number(this.sensitivityInput.value),
        quality: this.qualitySelect.value as Settings["quality"],
      };
      this.settings = next;
      this.callbacks.onSettingsChange(next);
    };

    this.volumeInput.addEventListener("input", emitSettings);
    this.sensitivityInput.addEventListener("input", emitSettings);
    this.qualitySelect.addEventListener("change", emitSettings);
  }

  private renderShell(): string {
    return `
      <section class="start-screen">
        <div class="start-screen-art"></div>
        <div class="screen-grid">
          <div class="panel title-panel">
            <div class="eyebrow">Forest Roguelite Shooter</div>
            <h1>Elowen</h1>
            <p class="subtitle">
              驱动木灵秘炮，在森林遗迹中抵御孢潮与腐根，直到腐心古树倒下。
            </p>
            <div class="button-row">
              <button class="primary-button" type="button" data-action="start">进入遗迹</button>
            </div>
            <div class="control-grid">
              <div><span>移动</span><strong>WASD</strong></div>
              <div><span>瞄准</span><strong>鼠标</strong></div>
              <div><span>冲刺</span><strong>Space</strong></div>
              <div><span>暂停</span><strong>Esc</strong></div>
            </div>
          </div>

          <div class="panel side-panel">
            <h2>本局目标</h2>
            <p>在单地图波次生存中成长，拾取掉落，完成升级构筑，并击败 Boss“腐心古树”。</p>
            <div class="side-tags">
              <span>自动射击</span>
              <span>三选一升级</span>
              <span>Boss 终局</span>
              <span>桌面浏览器优先</span>
            </div>
            <h2>本地设置</h2>
            <label class="setting-row">
              <span>音量</span>
              <input name="volume" type="range" min="0" max="1" step="0.05" />
            </label>
            <label class="setting-row">
              <span>画质</span>
              <select name="quality">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label class="setting-row">
              <span>鼠标灵敏度</span>
              <input name="mouseSensitivity" type="range" min="0.5" max="1.6" step="0.05" />
            </label>
          </div>
        </div>
      </section>

      <section class="hud">
        <div class="hud-top">
          <div class="panel compact-panel">
            <span class="stat-label">生命</span>
            <div class="bar"><div class="fill health-fill"></div></div>
            <strong data-hud="health">0 / 0</strong>
          </div>
          <div class="panel compact-panel">
            <span class="stat-label">成长</span>
            <div class="bar xp-bar"><div class="fill xp-fill"></div></div>
            <strong data-hud="xp">Lv.1</strong>
          </div>
          <div class="panel compact-panel">
            <span class="stat-label">冲刺</span>
            <div class="bar dash-bar"><div class="fill dash-fill"></div></div>
            <strong>Space</strong>
          </div>
        </div>

        <div class="hud-side">
          <div class="panel compact-panel">
            <div class="stat-stack">
              <span>时间</span><strong data-hud="time">00:00</strong>
              <span>波次</span><strong data-hud="wave">-</strong>
              <span>敌人</span><strong data-hud="enemies">0</strong>
              <span>击杀</span><strong data-hud="kills">0</strong>
              <span>连杀</span><strong data-hud="combo">0</strong>
              <span>等级</span><strong data-hud="level">1</strong>
            </div>
          </div>
          <div class="panel compact-panel">
            <div class="panel-title">能力构筑</div>
            <div class="ability-list"></div>
            <div class="panel-title muted">临时状态</div>
            <div class="buff-list"></div>
          </div>
        </div>

        <div class="boss-bar">
          <span class="boss-label">Boss</span>
          <div class="boss-track"><div class="boss-fill"></div></div>
        </div>
      </section>

      <section class="overlay pause-overlay">
        <div class="panel modal-panel">
          <div class="eyebrow">Paused</div>
          <h2>林间静止</h2>
          <p>暂停中。继续作战，或返回主界面调整构筑节奏。</p>
          <div class="button-row">
            <button class="primary-button" type="button" data-action="resume">继续</button>
            <button class="secondary-button" type="button" data-action="menu">返回主界面</button>
          </div>
        </div>
      </section>

      <section class="overlay upgrade-overlay">
        <div class="panel modal-panel wide">
          <div class="eyebrow">Level Up</div>
          <h2>选择一项自然祝福</h2>
          <p>每次升级会暂停战斗。挑一项，让你的构筑继续生长。</p>
          <div class="upgrade-cards"></div>
        </div>
      </section>

      <section class="overlay result-overlay">
        <div class="panel modal-panel">
          <div class="eyebrow">Run Complete</div>
          <h2 class="result-title">-</h2>
          <p class="result-subtitle">-</p>
          <div class="result-stats"></div>
          <div class="button-row">
            <button class="primary-button" type="button" data-action="restart">再战一局</button>
            <button class="secondary-button" type="button" data-action="menu">返回主界面</button>
          </div>
        </div>
      </section>

      <div class="crosshair" aria-hidden="true"></div>
    `;
  }

  private mustQuery(selector: string): HTMLElement {
    const element = this.root.querySelector<HTMLElement>(selector);
    if (!element) {
      throw new Error(`Missing UI element: ${selector}`);
    }
    return element;
  }
}

function iconSvg(icon: string): string {
  const common = 'viewBox="0 0 64 64" aria-hidden="true"';
  switch (icon) {
    case "thorn":
      return `<svg ${common}><path d="M10 40L28 14l7 9 19-8-14 20 14 12-20 1-8 11-4-13-12-6z" fill="#d6e89d"/><path d="M24 28l18 18" stroke="#4f7d37" stroke-width="5" stroke-linecap="round"/></svg>`;
    case "cadence":
      return `<svg ${common}><circle cx="32" cy="32" r="20" fill="#173a39"/><path d="M19 32h11M34 32h11M32 19v11M32 34v11" stroke="#7ce7be" stroke-width="6" stroke-linecap="round"/></svg>`;
    case "split":
      return `<svg ${common}><path d="M32 10v42" stroke="#d4f0aa" stroke-width="6" stroke-linecap="round"/><path d="M32 24L16 16M32 24l16-8M32 40l-16 8M32 40l16 8" stroke="#8ac45d" stroke-width="5" stroke-linecap="round"/></svg>`;
    case "pierce":
      return `<svg ${common}><path d="M10 32h32" stroke="#f0d18b" stroke-width="7" stroke-linecap="round"/><path d="M34 18l14 14-14 14" fill="none" stroke="#e6a549" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case "crit":
      return `<svg ${common}><path d="M32 10l6 13 14 2-10 10 3 15-13-7-13 7 3-15-10-10 14-2z" fill="#ffd882"/><circle cx="32" cy="32" r="8" fill="#8f3d17"/></svg>`;
    case "vitality":
      return `<svg ${common}><path d="M32 52C14 40 10 25 18 17c7-7 17-3 14 7 7-10 17-14 22-7 7 9 2 24-22 35z" fill="#f08264"/><path d="M31 20c0 14-2 22-9 30" stroke="#fff1d0" stroke-width="4" stroke-linecap="round"/></svg>`;
    case "shield":
      return `<svg ${common}><path d="M32 10l18 7v12c0 12-7 22-18 27-11-5-18-15-18-27V17z" fill="#7ed3bf"/><path d="M32 18v26M22 31h20" stroke="#e9fff5" stroke-width="5" stroke-linecap="round"/></svg>`;
    case "dash":
      return `<svg ${common}><path d="M14 36c7-12 16-18 28-22l-7 14h15L27 54l5-13H14z" fill="#7dd7f0"/></svg>`;
    case "spore":
      return `<svg ${common}><circle cx="32" cy="32" r="9" fill="#f2e7a4"/><circle cx="18" cy="22" r="6" fill="#9de8c7"/><circle cx="46" cy="24" r="5" fill="#85e0a5"/><circle cx="22" cy="44" r="5" fill="#7cc5d7"/><circle cx="44" cy="43" r="7" fill="#f3b76d"/></svg>`;
    case "root":
      return `<svg ${common}><path d="M31 9c5 11 6 20 1 28-6 10-15 14-22 18M33 13c10 6 17 12 18 22M30 29C18 27 12 22 8 15M30 32c10 1 18 6 26 16" stroke="#d5bd79" stroke-width="5" stroke-linecap="round"/></svg>`;
    case "ring":
      return `<svg ${common}><circle cx="32" cy="32" r="18" fill="none" stroke="#8fe8ff" stroke-width="6"/><circle cx="32" cy="14" r="6" fill="#f1d88d"/><circle cx="47" cy="41" r="6" fill="#7effcf"/><circle cx="17" cy="42" r="6" fill="#c3f0a0"/></svg>`;
    case "magnet":
      return `<svg ${common}><path d="M22 14v14a10 10 0 0020 0V14" fill="none" stroke="#f0d89e" stroke-width="8" stroke-linecap="round"/><path d="M16 34l-7 7M48 34l7 7M13 24l-6-2M51 24l6-2" stroke="#7ce0d0" stroke-width="5" stroke-linecap="round"/></svg>`;
    default:
      return `<svg ${common}><circle cx="32" cy="32" r="18" fill="#7ce0d0"/></svg>`;
  }
}
