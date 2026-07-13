import * as THREE from "three";

import { AudioManager } from "../engine/audio";
import { InputManager } from "../engine/input";
import { FixedStepLoop } from "../engine/loop";
import type {
  HudViewModel,
  ResultViewModel,
  UpgradeCardViewModel,
} from "../ui/GameUI";
import type { GameUI } from "../ui/GameUI";
import {
  ENEMY_DEFINITIONS,
  GAME_CONFIG,
  MAIN_WEAPON,
  UPGRADE_DEFINITIONS,
  WAVE_DEFINITIONS,
  xpForLevel,
} from "./data";
import { ModelLibrary } from "./modelLibrary";
import type {
  DropKind,
  EnemyDefinition,
  EnemyId,
  GamePhase,
  QualityLevel,
  Settings,
  UpgradeId,
} from "./types";

interface ObstacleState {
  position: THREE.Vector3;
  radius: number;
}

interface EnemyState {
  active: boolean;
  def: EnemyDefinition;
  mesh: THREE.Group;
  velocity: THREE.Vector3;
  chargeDirection: THREE.Vector3;
  health: number;
  cooldown: number;
  secondaryCooldown: number;
  chargeTime: number;
  flash: number;
  ringCooldown: number;
}

interface ProjectileState {
  active: boolean;
  friendly: boolean;
  kind: "thorn" | "spore" | "root" | "enemyBolt" | "bossSeed";
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
  life: number;
  radius: number;
  damage: number;
  pierce: number;
  homing: number;
  hitEnemies: Set<EnemyState>;
}

interface PickupState {
  active: boolean;
  kind: DropKind;
  value: number;
  mesh: THREE.Group;
  velocity: THREE.Vector3;
  life: number;
  radius: number;
  bob: number;
}

interface ParticleState {
  active: boolean;
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  spin: number;
}

interface RingOrbState {
  mesh: THREE.Mesh;
  angle: number;
}

interface RunStats {
  kills: number;
  combo: number;
  comboTimer: number;
  bestCombo: number;
}

interface PlayerState {
  group: THREE.Group;
  body: THREE.Object3D;
  weapon: THREE.Object3D;
  aura: THREE.Mesh;
  bodyRestPosition: THREE.Vector3;
  weaponRestPosition: THREE.Vector3;
  health: number;
  maxHealth: number;
  level: number;
  xp: number;
  xpToNext: number;
  speed: number;
  radius: number;
  fireTimer: number;
  dashTimer: number;
  dashCooldownRemaining: number;
  dashDirection: THREE.Vector3;
  invulnerableTimer: number;
  damageReduction: number;
  critChance: number;
  critMultiplier: number;
  magnetRadius: number;
  projectileDamage: number;
  projectileSpeed: number;
  projectileLife: number;
  projectileRadius: number;
  fireInterval: number;
  multishot: number;
  pierce: number;
  sporeLevel: number;
  sporeTimer: number;
  rootLevel: number;
  rootTimer: number;
  ringLevel: number;
  dashBurstDamage: number;
  dashBurstRadius: number;
  maxWardCharges: number;
  wardCharges: number;
  hurtFlash: number;
  magnetBoostTimer: number;
  animationClock: number;
  motionBlend: number;
  recoil: number;
}

const ENEMY_BY_ID = Object.fromEntries(
  ENEMY_DEFINITIONS.map((enemy) => [enemy.id, enemy]),
) as Record<EnemyId, EnemyDefinition>;

const UPGRADE_BY_ID = Object.fromEntries(
  UPGRADE_DEFINITIONS.map((upgrade) => [upgrade.id, upgrade]),
) as Record<UpgradeId, (typeof UPGRADE_DEFINITIONS)[number]>;

const TEMP_VECTOR = new THREE.Vector3();
const TEMP_VECTOR_2 = new THREE.Vector3();
const TEMP_QUATERNION = new THREE.Quaternion();
const PROJECTILE_FORWARD = new THREE.Vector3(1, 0, 0);
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const ARENA_ALTAR = new THREE.Vector3(0, 0, -6);

export class ElowenGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 180);
  private readonly loop: FixedStepLoop;
  private readonly input: InputManager;
  private readonly audio = new AudioManager();
  private readonly raycaster = new THREE.Raycaster();
  private readonly aimPlane = new THREE.Plane(UP_AXIS, 0);
  private readonly aimPoint = new THREE.Vector3(0, 0, -2);
  private readonly cameraTarget = new THREE.Vector3();

  private readonly worldGroup = new THREE.Group();
  private readonly enemyGroup = new THREE.Group();
  private readonly projectileGroup = new THREE.Group();
  private readonly pickupGroup = new THREE.Group();
  private readonly particleGroup = new THREE.Group();
  private readonly ringGroup = new THREE.Group();

  private readonly glowTexture = createGlowTexture();
  private readonly groundTexture = createGroundTexture();
  private readonly materials = createMaterialSet(this.glowTexture, this.groundTexture);
  private readonly obstacleStates: ObstacleState[] = [];
  private readonly enemies: EnemyState[] = [];
  private readonly projectiles: ProjectileState[] = [];
  private readonly pickups: PickupState[] = [];
  private readonly particles: ParticleState[] = [];
  private readonly ringOrbs: RingOrbState[] = [];

  private readonly player: PlayerState;
  private readonly progressionRanks: Record<UpgradeId, number> = {
    thorn_damage: 0,
    thorn_cadence: 0,
    thorn_split: 0,
    thorn_pierce: 0,
    crit_bloom: 0,
    vitality_seed: 0,
    bark_guard: 0,
    dash_stride: 0,
    spore_orchid: 0,
    root_crown: 0,
    spirit_ring: 0,
    pollen_magnet: 0,
  };

  private readonly runStats: RunStats = {
    kills: 0,
    combo: 0,
    comboTimer: 0,
    bestCombo: 0,
  };

  private phase: GamePhase = "menu";
  private settings: Settings;
  private runTime = 0;
  private spawnBudget = 0;
  private pendingLevels = 0;
  private bossSpawned = false;
  private bossDefeated = false;
  private currentWaveLabel = WAVE_DEFINITIONS[0].label;
  private idleTime = 0;
  private dashPressedLastFrame = false;
  private cameraShakeTimer = 0;
  private cameraShakeStrength = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly ui: GameUI,
    settings: Settings,
    private readonly modelLibrary: ModelLibrary,
  ) {
    this.settings = settings;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x071512);
    this.renderer.domElement.className = "game-canvas";
    this.container.appendChild(this.renderer.domElement);

    this.input = new InputManager(this.renderer.domElement);
    this.player = this.createPlayer();

    this.scene.add(this.worldGroup, this.enemyGroup, this.projectileGroup, this.pickupGroup, this.particleGroup, this.ringGroup, this.player.group);
    this.setupScene();
    this.buildArena();
    this.handleResize();
    window.addEventListener("resize", this.handleResize);

    this.loop = new FixedStepLoop(1 / 60, this.update, this.render);
    this.applySettings(settings);
    this.resetRun();
    this.setPhase("menu");
    this.loop.start();
  }

  dispose(): void {
    this.loop.stop();
    this.input.dispose();
    window.removeEventListener("resize", this.handleResize);
    this.renderer.dispose();
    this.groundTexture.dispose();
    this.glowTexture.dispose();
  }

  startNewRun(): void {
    void this.audio.resume();
    this.resetRun();
    this.setPhase("running");
  }

  restartRun(): void {
    this.startNewRun();
  }

  resumeRun(): void {
    if (this.phase === "paused") {
      this.setPhase("running");
    }
  }

  returnToMenu(): void {
    this.setPhase("menu");
    this.ui.updateBossBar(false);
  }

  applySettings(settings: Settings): void {
    this.settings = settings;
    this.audio.setMasterVolume(settings.volume);

    const ratioByQuality: Record<QualityLevel, number> = {
      low: 1,
      medium: Math.min(window.devicePixelRatio, 1.5),
      high: Math.min(window.devicePixelRatio, 2),
    };

    this.renderer.setPixelRatio(ratioByQuality[settings.quality]);
    this.handleResize();
  }

  pickUpgrade(id: UpgradeId): void {
    if (this.phase !== "upgrade") {
      return;
    }

    this.progressionRanks[id] += 1;
    this.applyUpgradeSideEffects(id);
    this.recalculatePlayerStats();
    this.audio.play("upgrade");
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);

    if (this.pendingLevels > 0) {
      this.presentUpgradeChoices();
      return;
    }

    this.setPhase("running");
  }

  private readonly handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  };

  private readonly update = (dt: number): void => {
    this.idleTime += dt;
    this.updateAmbient(dt);
    this.updateCrosshair();

    if (this.phase === "menu") {
      return;
    }

    if (this.phase === "paused") {
      if (this.input.consumePauseToggle()) {
        this.resumeRun();
      }
      return;
    }

    if (this.phase === "upgrade" || this.phase === "victory" || this.phase === "defeat") {
      return;
    }

    if (this.input.consumePauseToggle()) {
      this.setPhase("paused");
      return;
    }

    this.runTime += dt;
    this.updateAimPoint();
    this.updatePlayer(dt);
    this.updateSpawning(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateRingOrbs(dt);
    this.updateCombo(dt);
    this.updateHud();

    if (!this.bossSpawned && this.runTime >= GAME_CONFIG.bossSpawnTime) {
      this.spawnBoss();
    }

    if (this.player.health <= 0) {
      this.finishRun("defeat");
      return;
    }

    if (this.bossSpawned && this.bossDefeated) {
      this.finishRun("victory");
    }
  };

  private readonly render = (): void => {
    this.updateCamera();
    this.renderer.render(this.scene, this.camera);
  };

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.ui.setPhase(phase);
  }

  private setupScene(): void {
    this.scene.fog = new THREE.FogExp2(0x081714, 0.026);

    const ambient = new THREE.HemisphereLight(0x9ae4d8, 0x06150d, 1.4);
    const moon = new THREE.DirectionalLight(0xc3f0ea, 1.5);
    moon.position.set(14, 24, 10);

    const altarGlow = new THREE.PointLight(0xe6a050, 18, 26, 1.6);
    altarGlow.position.set(0, 4, -6);

    this.scene.add(ambient, moon, altarGlow);
  }

  private buildArena(): void {
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(GAME_CONFIG.worldRadius + 8, 64),
      this.materials.ground,
    );
    ground.rotation.x = -Math.PI / 2;
    this.worldGroup.add(ground);

    const arenaRing = new THREE.Mesh(
      new THREE.RingGeometry(GAME_CONFIG.worldRadius - 0.8, GAME_CONFIG.worldRadius + 0.6, 64),
      this.materials.boundary,
    );
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.y = 0.02;
    this.worldGroup.add(arenaRing);

    const altar = this.modelLibrary.cloneEnvironment("altarShrine") ?? createProceduralAltar(this.materials);
    altar.position.copy(ARENA_ALTAR);
    this.worldGroup.add(altar);

    const obstacleLayout = [
      { x: -8, z: -2, radius: 1.8 },
      { x: 7, z: -5, radius: 1.9 },
      { x: -3, z: 8, radius: 2.1 },
      { x: 10, z: 7, radius: 2.4 },
      { x: -11, z: 5, radius: 2.2 },
      { x: 2, z: -11, radius: 1.6 },
      { x: 13, z: -12, radius: 1.8 },
      { x: -14, z: -10, radius: 2 },
    ];

    for (const [index, obstacle] of obstacleLayout.entries()) {
      const mesh =
        index % 3 === 1
          ? this.modelLibrary.cloneEnvironment("rootArch") ?? createRuinsCluster(this.materials)
          : this.modelLibrary.cloneEnvironment("ruinsPillar") ?? createRuinsCluster(this.materials);
      mesh.position.set(obstacle.x, 0, obstacle.z);
      mesh.scale.multiplyScalar(0.82 + obstacle.radius * 0.18);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      this.worldGroup.add(mesh);
      this.obstacleStates.push({
        position: new THREE.Vector3(obstacle.x, 0, obstacle.z),
        radius: obstacle.radius,
      });
    }

    for (let index = 0; index < 20; index += 1) {
      const angle = (index / 20) * Math.PI * 2;
      const radius = GAME_CONFIG.worldRadius + randRange(-0.2, 0.6);
      const stone =
        this.modelLibrary.cloneEnvironment("standingStone") ??
        new THREE.Mesh(
          new THREE.BoxGeometry(randRange(0.5, 1.2), randRange(1.2, 2.6), randRange(0.5, 1)),
          this.materials.stone.clone(),
        );
      stone.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      stone.scale.multiplyScalar(randRange(0.7, 1.18));
      stone.rotation.y = angle;
      stone.rotation.z = randRange(-0.22, 0.22);
      this.worldGroup.add(stone);
    }

    for (let index = 0; index < 48; index += 1) {
      const plant =
        index % 8 === 0
          ? this.modelLibrary.cloneEnvironment("rootArch") ?? createForestPlant(this.materials)
          : createForestPlant(this.materials);
      const point = randomPointInArena(GAME_CONFIG.worldRadius - 2);
      if (point.length() < 4 || point.distanceTo(ARENA_ALTAR) < 4) {
        continue;
      }
      plant.position.set(point.x, 0.05, point.z);
      plant.rotation.y = Math.random() * Math.PI * 2;
      if (index % 8 === 0) {
        plant.scale.multiplyScalar(randRange(0.6, 0.85));
      }
      this.worldGroup.add(plant);
    }
  }

  private createPlayer(): PlayerState {
    const group = new THREE.Group();
    const body = new THREE.Group();

    const aura = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 1.08, 28),
      this.materials.playerAura.clone(),
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.05;

    const weapon = new THREE.Group();
    const playerModel = this.modelLibrary.clonePlayer();
    if (playerModel) {
      body.add(playerModel);
      weapon.position.set(0.4, 1.4, 0.78);
    } else {
      const coreBody = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.5, 0.8, 4, 8),
        this.materials.playerBody,
      );
      coreBody.position.y = 1.1;

      const cloak = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 1.6, 8),
        this.materials.playerCloak,
      );
      cloak.position.y = 0.8;
      cloak.rotation.y = Math.PI / 8;

      const cannonBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.22, 1.4, 8),
        this.materials.weaponWood,
      );
      cannonBody.rotation.z = Math.PI / 2;
      cannonBody.position.set(0.82, 1.25, 0);

      const cannonBloom = new THREE.Mesh(
        new THREE.ConeGeometry(0.25, 0.45, 8),
        this.materials.amberGlow,
      );
      cannonBloom.rotation.z = -Math.PI / 2;
      cannonBloom.position.set(1.54, 1.25, 0);

      const seedCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 12, 12),
        this.materials.tealGlow,
      );
      seedCore.position.set(0, 1.55, 0);

      weapon.add(cannonBody, cannonBloom);
      body.add(coreBody, cloak, seedCore);
    }

    group.add(body, aura, weapon);
    group.position.set(0, 0, 4);

    return {
      group,
      body,
      weapon,
      aura,
      bodyRestPosition: body.position.clone(),
      weaponRestPosition: weapon.position.clone(),
      health: GAME_CONFIG.playerBaseHealth,
      maxHealth: GAME_CONFIG.playerBaseHealth,
      level: 1,
      xp: 0,
      xpToNext: xpForLevel(1),
      speed: GAME_CONFIG.playerBaseSpeed,
      radius: 0.8,
      fireTimer: 0,
      dashTimer: 0,
      dashCooldownRemaining: 0,
      dashDirection: new THREE.Vector3(0, 0, -1),
      invulnerableTimer: 0,
      damageReduction: 0,
      critChance: 0.05,
      critMultiplier: 1.65,
      magnetRadius: GAME_CONFIG.magnetRadius,
      projectileDamage: MAIN_WEAPON.baseDamage,
      projectileSpeed: MAIN_WEAPON.projectileSpeed,
      projectileLife: MAIN_WEAPON.projectileLife,
      projectileRadius: MAIN_WEAPON.projectileRadius,
      fireInterval: MAIN_WEAPON.fireInterval,
      multishot: 1,
      pierce: 0,
      sporeLevel: 0,
      sporeTimer: 1.2,
      rootLevel: 0,
      rootTimer: 1.9,
      ringLevel: 0,
      dashBurstDamage: 0,
      dashBurstRadius: 2.6,
      maxWardCharges: 1,
      wardCharges: 0,
      hurtFlash: 0,
      magnetBoostTimer: 0,
      animationClock: 0,
      motionBlend: 0,
      recoil: 0,
    };
  }

  private resetRun(): void {
    this.runTime = 0;
    this.spawnBudget = 0;
    this.pendingLevels = 0;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.currentWaveLabel = WAVE_DEFINITIONS[0].label;
    this.cameraShakeTimer = 0;
    this.cameraShakeStrength = 0;
    this.runStats.kills = 0;
    this.runStats.combo = 0;
    this.runStats.comboTimer = 0;
    this.runStats.bestCombo = 0;

    for (const key of Object.keys(this.progressionRanks) as UpgradeId[]) {
      this.progressionRanks[key] = 0;
    }

    this.player.group.position.set(0, 0, 4);
    this.player.health = GAME_CONFIG.playerBaseHealth;
    this.player.maxHealth = GAME_CONFIG.playerBaseHealth;
    this.player.level = 1;
    this.player.xp = 0;
    this.player.xpToNext = xpForLevel(1);
    this.player.fireTimer = 0;
    this.player.dashTimer = 0;
    this.player.dashCooldownRemaining = 0;
    this.player.invulnerableTimer = 0;
    this.player.wardCharges = 0;
    this.player.magnetBoostTimer = 0;
    this.player.sporeTimer = 1.2;
    this.player.rootTimer = 1.9;
    this.player.hurtFlash = 0;
    this.player.animationClock = 0;
    this.player.motionBlend = 0;
    this.player.recoil = 0;
    this.player.body.position.copy(this.player.bodyRestPosition);
    this.player.body.rotation.set(0, 0, 0);
    this.player.weapon.position.copy(this.player.weaponRestPosition);
    this.player.weapon.rotation.set(0, 0, 0);
    this.player.aura.scale.setScalar(1);
    this.aimPoint.set(0, 0, 0);

    for (const enemy of this.enemies) {
      enemy.active = false;
      enemy.mesh.visible = false;
    }
    for (const projectile of this.projectiles) {
      projectile.active = false;
      projectile.mesh.visible = false;
    }
    for (const pickup of this.pickups) {
      pickup.active = false;
      pickup.mesh.visible = false;
    }
    for (const particle of this.particles) {
      particle.active = false;
      particle.sprite.visible = false;
    }

    this.recalculatePlayerStats(true);
    this.updateHud();
    this.ui.updateBossBar(false);
  }

  private recalculatePlayerStats(fillHealth = false): void {
    const previousMaxHealth = this.player.maxHealth;
    const thornDamageRank = this.progressionRanks.thorn_damage;
    const cadenceRank = this.progressionRanks.thorn_cadence;
    const splitRank = this.progressionRanks.thorn_split;
    const pierceRank = this.progressionRanks.thorn_pierce;
    const critRank = this.progressionRanks.crit_bloom;
    const vitalityRank = this.progressionRanks.vitality_seed;
    const barkRank = this.progressionRanks.bark_guard;
    const dashRank = this.progressionRanks.dash_stride;
    const magnetRank = this.progressionRanks.pollen_magnet;

    this.player.maxHealth = GAME_CONFIG.playerBaseHealth + vitalityRank * 24;
    if (fillHealth) {
      this.player.health = this.player.maxHealth;
    } else {
      const gainedMax = this.player.maxHealth - previousMaxHealth;
      this.player.health = Math.min(this.player.maxHealth, this.player.health + Math.max(0, gainedMax));
    }

    this.player.speed = GAME_CONFIG.playerBaseSpeed + dashRank * 0.22;
    this.player.damageReduction = barkRank * 0.06;
    this.player.maxWardCharges = 1 + Math.floor(barkRank / 2);
    this.player.critChance = 0.05 + critRank * 0.04;
    this.player.critMultiplier = 1.65 + critRank * 0.12;
    this.player.projectileDamage = MAIN_WEAPON.baseDamage * (1 + thornDamageRank * 0.16);
    this.player.projectileSpeed = MAIN_WEAPON.projectileSpeed + splitRank * 0.8;
    this.player.projectileLife = MAIN_WEAPON.projectileLife + splitRank * 0.05;
    this.player.projectileRadius = MAIN_WEAPON.projectileRadius + thornDamageRank * 0.01;
    this.player.fireInterval = Math.max(0.15, MAIN_WEAPON.fireInterval * (1 - cadenceRank * 0.1));
    this.player.multishot = 1 + splitRank;
    this.player.pierce = pierceRank;
    this.player.sporeLevel = this.progressionRanks.spore_orchid;
    this.player.rootLevel = this.progressionRanks.root_crown;
    this.player.ringLevel = this.progressionRanks.spirit_ring;
    this.player.dashBurstDamage = dashRank > 0 ? 10 + dashRank * 12 : 0;
    this.player.dashBurstRadius = 2.6 + dashRank * 0.18;
    this.player.magnetRadius =
      GAME_CONFIG.magnetRadius +
      magnetRank * 1.3 +
      (this.player.magnetBoostTimer > 0 ? 6.5 : 0);

    this.player.group.scale.setScalar(1 + barkRank * 0.012);
    this.player.aura.scale.setScalar(1 + this.player.ringLevel * 0.1);
    this.ensureRingOrbCount(this.player.ringLevel > 0 ? 2 + Math.floor((this.player.ringLevel - 1) / 2) : 0);
  }

  private updatePlayer(dt: number): void {
    const playerPosition = this.player.group.position;
    const movement = this.input.getMovementAxes();
    const dashPressed = this.input.isPressed("Space");

    this.player.fireTimer -= dt;
    this.player.dashCooldownRemaining = Math.max(0, this.player.dashCooldownRemaining - dt);
    this.player.invulnerableTimer = Math.max(0, this.player.invulnerableTimer - dt);
    this.player.hurtFlash = Math.max(0, this.player.hurtFlash - dt * 4);
    this.player.magnetBoostTimer = Math.max(0, this.player.magnetBoostTimer - dt);
    this.player.recoil = Math.max(0, this.player.recoil - dt * 6.5);
    if (this.player.magnetBoostTimer === 0) {
      this.recalculatePlayerStats();
    }

    if (dashPressed && !this.dashPressedLastFrame && this.player.dashTimer <= 0 && this.player.dashCooldownRemaining <= 0) {
      const dashVector = TEMP_VECTOR.set(movement.x, 0, -movement.y);
      if (dashVector.lengthSq() > 0.01) {
        this.player.dashDirection.copy(dashVector.normalize());
      } else {
        this.player.dashDirection.copy(this.aimPoint).sub(playerPosition).setY(0).normalize();
      }

      this.player.dashTimer = GAME_CONFIG.dashDuration;
      this.player.dashCooldownRemaining = GAME_CONFIG.dashCooldown * (1 - this.progressionRanks.dash_stride * 0.09);
      this.player.invulnerableTimer = 0.26;
      this.audio.play("dash");
      this.startCameraShake(0.16, 0.12);
    }
    this.dashPressedLastFrame = dashPressed;

    const velocity = TEMP_VECTOR_2.set(0, 0, 0);
    if (this.player.dashTimer > 0) {
      this.player.dashTimer -= dt;
      velocity.copy(this.player.dashDirection).multiplyScalar(GAME_CONFIG.dashSpeed);
    } else {
      velocity.set(movement.x, 0, -movement.y).multiplyScalar(this.player.speed);
    }

    playerPosition.addScaledVector(velocity, dt);
    this.keepInsideArena(playerPosition, this.player.radius);
    this.resolveObstacleCollision(playerPosition, this.player.radius);
    playerPosition.y = 0;

    const facing = this.aimPoint.clone().sub(playerPosition).setY(0);
    if (facing.lengthSq() > 0.001) {
      const angle = Math.atan2(facing.z, facing.x);
      this.player.weapon.rotation.y = -angle;
      this.player.body.rotation.y = THREE.MathUtils.lerp(
        this.player.body.rotation.y,
        -angle + Math.PI / 2,
        0.14,
      );
    }

    (this.player.aura.material as THREE.MeshBasicMaterial).opacity = 0.45 + this.player.hurtFlash * 0.4;

    if (this.player.fireTimer <= 0) {
      this.fireThornVolley();
      this.player.fireTimer = this.player.fireInterval;
    }

    if (this.player.sporeLevel > 0) {
      this.player.sporeTimer -= dt;
      if (this.player.sporeTimer <= 0) {
        this.triggerSporeVolley();
        this.player.sporeTimer = Math.max(0.9, 2.6 - this.player.sporeLevel * 0.32);
      }
    }

    if (this.player.rootLevel > 0) {
      this.player.rootTimer -= dt;
      if (this.player.rootTimer <= 0) {
        this.triggerRootBurst();
        this.player.rootTimer = Math.max(2.2, 4.1 - this.player.rootLevel * 0.38);
      }
    }

    this.updatePlayerMotion(dt, movement, velocity);
  }

  private updatePlayerMotion(
    dt: number,
    movement: { x: number; y: number },
    velocity: THREE.Vector3,
  ): void {
    const dashActive = this.player.dashTimer > 0;
    const speedRatio = THREE.MathUtils.clamp(
      velocity.length() / Math.max(this.player.speed, 0.001),
      0,
      1.45,
    );
    const targetBlend = dashActive ? 1 : Math.min(1, speedRatio);
    this.player.motionBlend = THREE.MathUtils.lerp(
      this.player.motionBlend,
      targetBlend,
      1 - Math.exp(-dt * 10),
    );
    this.player.animationClock += dt * THREE.MathUtils.lerp(1.5, 7.1, this.player.motionBlend);

    const stride = Math.sin(this.player.animationClock);
    const strideHalf = Math.sin(this.player.animationClock * 0.5 + 0.65);
    const breath = Math.sin(this.runTime * 2.2) * 0.024;
    const sway = Math.cos(this.player.animationClock * 0.55 + 0.2) * this.player.motionBlend;
    const hurtDip = this.player.hurtFlash * 0.04;
    const dashLift = dashActive ? 0.05 : 0;

    this.player.body.position.copy(this.player.bodyRestPosition);
    this.player.body.position.y +=
      breath + strideHalf * 0.055 * this.player.motionBlend + dashLift - hurtDip;

    const lateralLean = THREE.MathUtils.clamp(movement.x, -1, 1) * 0.12;
    const forwardLean =
      THREE.MathUtils.clamp(movement.y, -1, 1) * 0.09 * (0.4 + this.player.motionBlend * 0.6);
    const dashBank = dashActive
      ? THREE.MathUtils.clamp(this.player.dashDirection.x * 0.16, -0.16, 0.16)
      : 0;

    this.player.body.rotation.x =
      -0.04 -
      forwardLean -
      Math.abs(stride) * 0.055 * this.player.motionBlend +
      this.player.recoil * 0.12 +
      this.player.hurtFlash * 0.07;
    this.player.body.rotation.z =
      lateralLean +
      dashBank +
      sway * 0.04 -
      this.player.hurtFlash * 0.08;

    this.player.weapon.position.copy(this.player.weaponRestPosition);
    this.player.weapon.position.y +=
      0.03 + strideHalf * 0.04 * this.player.motionBlend + dashLift * 0.35;
    this.player.weapon.position.x -= this.player.recoil * 0.12;
    this.player.weapon.position.z += stride * 0.035 * this.player.motionBlend;
    this.player.weapon.rotation.x =
      this.player.recoil * 0.38 -
      Math.abs(stride) * 0.05 * this.player.motionBlend -
      (dashActive ? 0.08 : 0);
    this.player.weapon.rotation.z = lateralLean * 0.45 + sway * 0.05;

    const auraPulse = 1 + breath * 1.8 + this.player.motionBlend * 0.035 + this.player.hurtFlash * 0.08;
    this.player.aura.scale.setScalar(auraPulse);
  }

  private updateSpawning(dt: number): void {
    const wave = this.getCurrentWave();
    this.currentWaveLabel = wave.label;
    this.spawnBudget += wave.budgetRate * dt;

    if (this.bossSpawned) {
      this.spawnBudget += dt * 0.35;
    }

    const enemyCap = GAME_CONFIG.maxEnemiesByQuality[this.settings.quality];
    while (this.spawnBudget >= 1 && this.countActiveEnemies() < enemyCap) {
      const entry = chooseWeighted(wave.entries);
      const enemyDef = ENEMY_BY_ID[entry.enemyId];
      if (this.spawnBudget < enemyDef.cost) {
        break;
      }
      this.spawnEnemy(entry.enemyId);
      this.spawnBudget -= enemyDef.cost;
    }
  }

  private updateEnemies(dt: number): void {
    const playerPosition = this.player.group.position;
    for (const enemy of this.enemies) {
      if (!enemy.active) {
        continue;
      }

      enemy.flash = Math.max(0, enemy.flash - dt * 5);
      enemy.cooldown -= dt;
      enemy.secondaryCooldown -= dt;
      enemy.chargeTime = Math.max(0, enemy.chargeTime - dt);
      enemy.ringCooldown = Math.max(0, enemy.ringCooldown - dt);

      const enemyPosition = enemy.mesh.position;
      const toPlayer = TEMP_VECTOR.copy(playerPosition).sub(enemyPosition);
      const distance = Math.max(0.001, toPlayer.length());
      const direction = toPlayer.normalize();

      switch (enemy.def.behavior) {
        case "melee":
          enemy.velocity.copy(direction).multiplyScalar(enemy.def.speed);
          break;
        case "charger":
          if (enemy.chargeTime > 0) {
            enemy.velocity.copy(enemy.chargeDirection).multiplyScalar(enemy.def.speed * 4.2);
          } else {
            enemy.velocity.copy(direction).multiplyScalar(enemy.def.speed);
            if (enemy.cooldown <= 0 && distance < 11) {
              enemy.chargeDirection.copy(direction);
              enemy.chargeTime = 0.55;
              enemy.cooldown = enemy.def.chargeCooldown ?? 4.2;
            }
          }
          break;
        case "ranged": {
          const strafe = TEMP_VECTOR_2.set(-direction.z, 0, direction.x);
          if (distance > 10) {
            enemy.velocity.copy(direction).multiplyScalar(enemy.def.speed);
          } else if (distance < 6) {
            enemy.velocity.copy(direction).multiplyScalar(-enemy.def.speed * 0.9);
          } else {
            enemy.velocity.copy(strafe).multiplyScalar(enemy.def.speed * 0.8);
          }

          if (enemy.cooldown <= 0) {
            this.spawnEnemyProjectile(enemyPosition, playerPosition, "enemyBolt", 10 + this.runTime * 0.01, 0.28, 11);
            enemy.cooldown = enemy.def.projectileCooldown ?? 2.2;
          }
          break;
        }
        case "elite":
          enemy.velocity.copy(direction).multiplyScalar(enemy.def.speed);
          if (enemy.cooldown <= 0) {
            this.emitEnemyShockwave(enemyPosition, 8, 11, 12);
            enemy.cooldown = enemy.def.chargeCooldown ?? 5.5;
            enemy.flash = 0.22;
          }
          break;
        case "boss":
          enemy.velocity.copy(direction).multiplyScalar(enemy.def.speed * (distance > 7 ? 1 : 0.55));
          if (enemy.cooldown <= 0) {
            this.emitEnemyShockwave(enemyPosition, 10, 12.5, 16, "bossSeed");
            enemy.cooldown = enemy.def.projectileCooldown ?? 3.8;
          }
          if (enemy.secondaryCooldown <= 0) {
            this.spawnEnemy("sporeling", enemyPosition.clone().add(new THREE.Vector3(randRange(-2.5, 2.5), 0, randRange(-2.5, 2.5))));
            this.spawnEnemy("vinebeast", enemyPosition.clone().add(new THREE.Vector3(randRange(-2.8, 2.8), 0, randRange(-2.8, 2.8))));
            enemy.secondaryCooldown = enemy.def.chargeCooldown ?? 7;
            this.startCameraShake(0.25, 0.22);
          }
          break;
      }

      enemyPosition.addScaledVector(enemy.velocity, dt);
      this.keepInsideArena(enemyPosition, enemy.def.radius);
      this.resolveObstacleCollision(enemyPosition, enemy.def.radius);
      enemyPosition.y = 0;

      if (enemy.velocity.lengthSq() > 0.04) {
        const targetRotation = Math.atan2(enemy.velocity.x, enemy.velocity.z);
        enemy.mesh.rotation.y = lerpAngle(enemy.mesh.rotation.y, targetRotation, 0.14);
      }
      enemy.mesh.scale.setScalar(1 + enemy.flash * 0.08);

      const collisionDistance = enemy.def.radius + this.player.radius;
      if (distance < collisionDistance) {
        this.damagePlayer(enemy.def.contactDamage);
        const push = TEMP_VECTOR.copy(enemyPosition).sub(playerPosition).setY(0).normalize();
        enemyPosition.addScaledVector(push, 0.2);
      }

      if (this.player.ringLevel > 0 && enemy.ringCooldown <= 0) {
        for (const orb of this.ringOrbs) {
          if (!orb.mesh.visible) {
            continue;
          }
          const orbWorldPosition = orb.mesh.getWorldPosition(TEMP_VECTOR_2);
          if (orbWorldPosition.distanceTo(enemyPosition) < 0.95 + enemy.def.radius) {
            this.damageEnemy(enemy, 10 + this.player.ringLevel * 6);
            enemy.ringCooldown = 0.22;
            break;
          }
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const playerPosition = this.player.group.position;

    for (const projectile of this.projectiles) {
      if (!projectile.active) {
        continue;
      }

      projectile.life -= dt;
      if (projectile.life <= 0) {
        this.deactivateProjectile(projectile);
        continue;
      }

      if (projectile.kind === "spore" && projectile.friendly) {
        const target = this.findNearestEnemy(projectile.mesh.position, 12);
        if (target) {
          TEMP_VECTOR.copy(target.mesh.position).sub(projectile.mesh.position).setY(0).normalize();
          projectile.velocity.lerp(TEMP_VECTOR.multiplyScalar(projectile.velocity.length()), Math.min(1, projectile.homing * dt));
        }
      }

      projectile.mesh.position.addScaledVector(projectile.velocity, dt);
      projectile.mesh.position.y = projectile.kind === "root" ? 0.35 : 0.95;
      updateProjectileVisual(projectile, dt);

      if (projectile.mesh.position.length() > GAME_CONFIG.worldRadius + 4) {
        this.deactivateProjectile(projectile);
        continue;
      }

      if (projectile.friendly) {
        for (const enemy of this.enemies) {
          if (!enemy.active) {
            continue;
          }
          if (projectile.hitEnemies.has(enemy)) {
            continue;
          }
          const hitDistance = projectile.radius + enemy.def.radius;
          if (distanceSquared2D(projectile.mesh.position, enemy.mesh.position) < hitDistance * hitDistance) {
            this.damageEnemy(enemy, this.rollDamage(projectile.damage));
            projectile.hitEnemies.add(enemy);
            projectile.pierce -= 1;
            if (projectile.pierce < 0) {
              this.deactivateProjectile(projectile);
              break;
            }
          }
        }
      } else if (
        distanceSquared2D(projectile.mesh.position, playerPosition) <
        (projectile.radius + this.player.radius) * (projectile.radius + this.player.radius)
      ) {
        this.damagePlayer(projectile.damage);
        this.deactivateProjectile(projectile);
      }
    }
  }

  private updatePickups(dt: number): void {
    const playerPosition = this.player.group.position;

    for (const pickup of this.pickups) {
      if (!pickup.active) {
        continue;
      }

      pickup.life -= dt;
      pickup.bob += dt * 1.8;
      pickup.mesh.position.y = 0.45 + Math.sin(pickup.bob) * 0.16;
      pickup.mesh.rotation.y += dt * 1.2;
      pickup.mesh.position.addScaledVector(pickup.velocity, dt);
      pickup.velocity.multiplyScalar(0.94);

      if (pickup.life <= 0) {
        pickup.active = false;
        pickup.mesh.visible = false;
        continue;
      }

      const distance = pickup.mesh.position.distanceTo(playerPosition);
      if (distance < this.player.magnetRadius) {
        TEMP_VECTOR.copy(playerPosition).sub(pickup.mesh.position).setY(0).normalize();
        pickup.velocity.addScaledVector(TEMP_VECTOR, dt * 8.5);
      }

      if (distance < this.player.radius + pickup.radius + 0.35) {
        this.collectPickup(pickup);
      }
    }
  }

  private updateParticles(dt: number): void {
    for (const particle of this.particles) {
      if (!particle.active) {
        continue;
      }

      particle.life -= dt;
      if (particle.life <= 0) {
        particle.active = false;
        particle.sprite.visible = false;
        continue;
      }

      particle.sprite.position.addScaledVector(particle.velocity, dt);
      particle.velocity.multiplyScalar(0.95);
      const material = particle.sprite.material as THREE.SpriteMaterial;
      material.rotation += particle.spin * dt;
      material.opacity = (particle.life / particle.maxLife) * 0.8;
      const scale = 0.2 + (particle.life / particle.maxLife) * 0.35;
      particle.sprite.scale.setScalar(scale);
    }
  }

  private updateRingOrbs(dt: number): void {
    if (this.player.ringLevel <= 0) {
      return;
    }

    const radius = 2.2 + this.player.ringLevel * 0.12;
    const orbitSpeed = 1.6 + this.player.ringLevel * 0.12;
    const playerPosition = this.player.group.position;

    this.ringGroup.position.copy(playerPosition);
    for (const orb of this.ringOrbs) {
      if (!orb.mesh.visible) {
        continue;
      }
      orb.angle += dt * orbitSpeed;
      orb.mesh.position.set(
        Math.cos(orb.angle) * radius,
        1.1 + Math.sin(orb.angle * 2.2) * 0.2,
        Math.sin(orb.angle) * radius,
      );
      orb.mesh.rotation.y += dt * 6;
    }
  }

  private updateCombo(dt: number): void {
    if (this.runStats.combo > 0) {
      this.runStats.comboTimer -= dt;
      if (this.runStats.comboTimer <= 0) {
        this.runStats.combo = 0;
        this.runStats.comboTimer = 0;
      }
    }
  }

  private updateCrosshair(): void {
    const mouse = this.input.getMousePosition();
    this.ui.updateCrosshair(mouse.x, mouse.y, this.input.isPointerInside());
  }

  private updateAimPoint(): void {
    if (!this.input.isPointerInside()) {
      const target = this.findNearestEnemy(this.player.group.position, 24);
      if (target) {
        this.aimPoint.copy(target.mesh.position);
        this.aimPoint.y = 0;
        return;
      }
      this.aimPoint.copy(this.player.group.position).add(new THREE.Vector3(0, 0, -8));
      return;
    }

    const mouse = this.input.getMouseNdc();
    this.raycaster.setFromCamera(new THREE.Vector2(mouse.x, mouse.y), this.camera);
    this.raycaster.ray.intersectPlane(this.aimPlane, this.aimPoint);
    this.aimPoint.y = 0;
  }

  private updateCamera(): void {
    const playerPosition = this.player.group.position;
    const mouse = this.input.getMouseNdc();
    const offsetStrength = 1.2 * this.settings.mouseSensitivity;
    this.cameraTarget.set(
      playerPosition.x + mouse.x * offsetStrength,
      18 + mouse.y * 0.5,
      playerPosition.z + 13 - mouse.y * offsetStrength,
    );

    this.camera.position.lerp(this.cameraTarget, this.phase === "menu" ? 0.04 : 0.12);
    if (this.phase === "menu") {
      this.camera.position.x += Math.cos(this.idleTime * 0.35) * 0.5;
      this.camera.position.z += Math.sin(this.idleTime * 0.28) * 0.4;
    }

    if (this.cameraShakeTimer > 0) {
      this.cameraShakeTimer -= 1 / 60;
      this.camera.position.x += randRange(-this.cameraShakeStrength, this.cameraShakeStrength);
      this.camera.position.y += randRange(-this.cameraShakeStrength * 0.45, this.cameraShakeStrength * 0.45);
      this.camera.position.z += randRange(-this.cameraShakeStrength, this.cameraShakeStrength);
    }

    this.camera.lookAt(playerPosition.x, 0, playerPosition.z);
  }

  private updateAmbient(dt: number): void {
    this.worldGroup.rotation.y += dt * 0.012;
  }

  private fireThornVolley(): void {
    const baseDirection = TEMP_VECTOR.copy(this.aimPoint).sub(this.player.group.position).setY(0);
    if (baseDirection.lengthSq() < 0.001) {
      baseDirection.set(1, 0, 0);
    }
    baseDirection.normalize();

    const count = this.player.multishot;
    const spread = 0.18;
    for (let shotIndex = 0; shotIndex < count; shotIndex += 1) {
      const centeredIndex = shotIndex - (count - 1) / 2;
      const angle = centeredIndex * spread;
      const direction = baseDirection.clone().applyAxisAngle(UP_AXIS, angle);
      const projectile = this.spawnProjectile("thorn", true);
      projectile.mesh.position.copy(this.player.group.position).addScaledVector(direction, 1.35);
      projectile.velocity.copy(direction).multiplyScalar(this.player.projectileSpeed);
      projectile.life = this.player.projectileLife;
      projectile.radius = this.player.projectileRadius;
      projectile.damage = this.player.projectileDamage;
      projectile.pierce = this.player.pierce;
      projectile.homing = 0;
    }
    this.player.recoil = Math.max(this.player.recoil, 1);
    this.audio.play("shoot");
  }

  private triggerSporeVolley(): void {
    const count = 1 + Math.floor((this.player.sporeLevel - 1) / 2);
    for (let index = 0; index < count; index += 1) {
      const target = this.findNearestEnemy(this.player.group.position, 18);
      const direction = target
        ? TEMP_VECTOR.copy(target.mesh.position).sub(this.player.group.position).setY(0).normalize().clone()
        : randomDirection2D();
      const projectile = this.spawnProjectile("spore", true);
      projectile.mesh.position.copy(this.player.group.position).addScaledVector(direction, 0.9);
      projectile.velocity.copy(direction).multiplyScalar(9 + this.player.sporeLevel * 0.8);
      projectile.life = 4.2;
      projectile.radius = 0.28;
      projectile.damage = 14 + this.player.sporeLevel * 8;
      projectile.pierce = 0;
      projectile.homing = 2.8;
    }
    this.player.recoil = Math.max(this.player.recoil, 0.35);
  }

  private triggerRootBurst(): void {
    const spikes = 6 + this.player.rootLevel * 2;
    for (let index = 0; index < spikes; index += 1) {
      const angle = (index / spikes) * Math.PI * 2;
      const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const projectile = this.spawnProjectile("root", true);
      projectile.mesh.position.copy(this.player.group.position).addScaledVector(direction, 1.3);
      projectile.velocity.copy(direction).multiplyScalar(10 + this.player.rootLevel * 0.9);
      projectile.life = 0.42;
      projectile.radius = 0.34;
      projectile.damage = 18 + this.player.rootLevel * 8;
      projectile.pierce = 1;
      projectile.homing = 0;
    }
    this.player.recoil = Math.max(this.player.recoil, 0.55);
  }

  private emitEnemyShockwave(
    origin: THREE.Vector3,
    count: number,
    speed: number,
    damage: number,
    kind: ProjectileState["kind"] = "enemyBolt",
  ): void {
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + randRange(-0.08, 0.08);
      const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      this.spawnEnemyProjectile(origin, origin.clone().add(direction), kind, damage, 0.28, speed);
    }
  }

  private spawnEnemyProjectile(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    kind: ProjectileState["kind"],
    damage: number,
    radius: number,
    speed: number,
  ): void {
    const direction = TEMP_VECTOR.copy(target).sub(origin).setY(0);
    if (direction.lengthSq() < 0.001) {
      direction.set(1, 0, 0);
    }
    direction.normalize();
    const projectile = this.spawnProjectile(kind, false);
    projectile.mesh.position.copy(origin).addScaledVector(direction, 1.4);
    projectile.velocity.copy(direction).multiplyScalar(speed);
    projectile.life = kind === "bossSeed" ? 3.8 : 3.2;
    projectile.radius = radius;
    projectile.damage = damage;
    projectile.pierce = 0;
    projectile.homing = 0;
  }

  private spawnEnemy(enemyId: EnemyId, positionOverride?: THREE.Vector3): void {
    const state = this.obtainEnemy(enemyId);
    const spawnPoint =
      positionOverride?.clone() ??
      findSpawnPoint(this.player.group.position, GAME_CONFIG.worldRadius - 2, this.obstacleStates);

    state.mesh.position.set(spawnPoint.x, 0, spawnPoint.z);
    state.mesh.visible = true;
    state.active = true;
    state.health = state.def.maxHealth;
    state.cooldown = randRange(0.3, 1.4);
    state.secondaryCooldown = randRange(2.6, 4.2);
    state.chargeTime = 0;
    state.flash = 0;
    state.velocity.set(0, 0, 0);
  }

  private spawnBoss(): void {
    this.bossSpawned = true;
    this.audio.play("boss");
    this.spawnEnemy("corruptheart", new THREE.Vector3(0, 0, -10));
    this.ui.updateBossBar(true, "腐心古树", 1);
    this.startCameraShake(0.5, 0.28);
    this.spawnParticleBurst(new THREE.Vector3(0, 1.2, -10), 0xf2be71, 28);
  }

  private spawnPickup(kind: DropKind, position: THREE.Vector3, value: number): void {
    const pickup = this.obtainPickup(kind);
    pickup.active = true;
    pickup.value = value;
    pickup.life = 20;
    pickup.bob = Math.random() * Math.PI * 2;
    pickup.mesh.position.copy(position);
    pickup.mesh.position.y = 0.45;
    pickup.mesh.visible = true;
    pickup.velocity.set(randRange(-1.2, 1.2), 0, randRange(-1.2, 1.2));
  }

  private spawnParticleBurst(position: THREE.Vector3, color: number, count: number): void {
    const particleBudget = GAME_CONFIG.particleBudgetByQuality[this.settings.quality];
    let spawned = 0;
    for (const particle of this.particles) {
      if (particle.active) {
        spawned += 1;
      }
    }
    if (spawned >= particleBudget) {
      return;
    }

    for (let index = 0; index < count && spawned < particleBudget; index += 1, spawned += 1) {
      const particle = this.obtainParticle(color);
      particle.active = true;
      particle.maxLife = randRange(0.25, 0.55);
      particle.life = particle.maxLife;
      particle.sprite.position.copy(position);
      particle.velocity.copy(randomDirection3D()).multiplyScalar(randRange(1.8, 4.8));
      particle.spin = randRange(-3.5, 3.5);
      particle.sprite.visible = true;
    }
  }

  private collectPickup(pickup: PickupState): void {
    pickup.active = false;
    pickup.mesh.visible = false;

    switch (pickup.kind) {
      case "xp":
        this.gainXp(pickup.value);
        this.audio.play("pickup");
        break;
      case "heal":
        this.player.health = Math.min(this.player.maxHealth, this.player.health + pickup.value);
        this.audio.play("heal");
        break;
      case "magnet":
        this.player.magnetBoostTimer = 10 + pickup.value * 0.2;
        this.recalculatePlayerStats();
        this.audio.play("pickup");
        break;
      case "shield":
        this.player.wardCharges = Math.min(this.player.maxWardCharges, this.player.wardCharges + pickup.value);
        this.audio.play("pickup");
        break;
    }
  }

  private gainXp(amount: number): void {
    this.player.xp += amount;
    while (this.player.xp >= this.player.xpToNext) {
      this.player.xp -= this.player.xpToNext;
      this.player.level += 1;
      this.player.xpToNext = xpForLevel(this.player.level);
      this.pendingLevels += 1;
    }

    if (this.pendingLevels > 0 && this.phase === "running") {
      this.presentUpgradeChoices();
    }
  }

  private presentUpgradeChoices(): void {
    const cards = this.rollUpgradeChoices().map((id) => {
      const definition = UPGRADE_BY_ID[id];
      const nextRank = this.progressionRanks[id] + 1;
      return {
        id,
        name: definition.name,
        description: definition.description,
        rankText: `RANK ${nextRank} / ${definition.maxRank}`,
        icon: definition.icon,
      } satisfies UpgradeCardViewModel;
    });

    this.ui.showUpgradeChoices(cards);
    this.setPhase("upgrade");
  }

  private rollUpgradeChoices(): UpgradeId[] {
    const available = UPGRADE_DEFINITIONS.filter(
      (upgrade) => this.progressionRanks[upgrade.id] < upgrade.maxRank,
    ).map((upgrade) => upgrade.id);

    const choices: UpgradeId[] = [];
    while (choices.length < Math.min(3, available.length)) {
      const candidate = available[Math.floor(Math.random() * available.length)];
      if (!choices.includes(candidate)) {
        choices.push(candidate);
      }
    }
    return choices;
  }

  private applyUpgradeSideEffects(id: UpgradeId): void {
    switch (id) {
      case "vitality_seed":
        this.player.health = Math.min(this.player.maxHealth + 24, this.player.health + 20);
        break;
      case "bark_guard":
        this.player.wardCharges = Math.min(this.player.maxWardCharges + 1, this.player.wardCharges + 1);
        break;
      case "pollen_magnet":
        this.player.magnetBoostTimer = Math.max(this.player.magnetBoostTimer, 5);
        break;
      default:
        break;
    }
  }

  private damagePlayer(amount: number): void {
    if (this.player.invulnerableTimer > 0) {
      return;
    }

    if (this.player.wardCharges > 0) {
      this.player.wardCharges -= 1;
      this.player.invulnerableTimer = 0.18;
      this.spawnParticleBurst(this.player.group.position.clone().setY(1.2), 0x7ce0d0, 10);
      return;
    }

    const finalDamage = amount * (1 - this.player.damageReduction);
    this.player.health -= finalDamage;
    this.player.invulnerableTimer = 0.55;
    this.player.hurtFlash = 1;
    this.startCameraShake(0.2, 0.14);
    this.spawnParticleBurst(this.player.group.position.clone().setY(1.3), 0xf09169, 8);
    this.audio.play("hurt");
  }

  private damageEnemy(enemy: EnemyState, amount: number): void {
    if (!enemy.active) {
      return;
    }

    enemy.health -= amount;
    enemy.flash = 0.24;
    this.spawnParticleBurst(enemy.mesh.position.clone().setY(1.2), 0xf0cf8c, 5);
    this.audio.play("hit");

    if (enemy.def.id === "corruptheart") {
      this.ui.updateBossBar(true, enemy.def.name, Math.max(0, enemy.health / enemy.def.maxHealth));
    }

    if (enemy.health <= 0) {
      this.killEnemy(enemy);
    }
  }

  private killEnemy(enemy: EnemyState): void {
    enemy.active = false;
    enemy.mesh.visible = false;
    this.runStats.kills += 1;
    this.runStats.combo += 1;
    this.runStats.comboTimer = 3.6;
    this.runStats.bestCombo = Math.max(this.runStats.bestCombo, this.runStats.combo);
    this.spawnParticleBurst(enemy.mesh.position.clone().setY(1.1), 0x8fe4c8, enemy.def.id === "corruptheart" ? 34 : 12);

    const absorbedXp = Math.max(1, Math.ceil(enemy.def.xpValue * 0.35));
    const droppedXp = Math.max(0, enemy.def.xpValue - absorbedXp);
    this.gainXp(absorbedXp);

    const seedCount = droppedXp > 0 ? Math.max(1, Math.round(droppedXp / 12)) : 0;
    for (let index = 0; index < seedCount; index += 1) {
      this.spawnPickup("xp", enemy.mesh.position, Math.ceil(droppedXp / seedCount));
    }

    const dropModifier = enemy.def.behavior === "boss" ? 0.85 : enemy.def.behavior === "elite" ? 0.38 : 0.12;
    if (Math.random() < dropModifier) {
      this.spawnPickup("heal", enemy.mesh.position, 20);
    }
    if (Math.random() < dropModifier * 0.8) {
      this.spawnPickup("shield", enemy.mesh.position, 1);
    }
    if (Math.random() < dropModifier * 0.9) {
      this.spawnPickup("magnet", enemy.mesh.position, 6);
    }

    if (enemy.def.id === "corruptheart") {
      this.bossDefeated = true;
      this.ui.updateBossBar(false);
    }
  }

  private finishRun(outcome: "victory" | "defeat"): void {
    const resultModel: ResultViewModel = {
      title: outcome === "victory" ? "净化完成" : "遗迹失守",
      subtitle:
        outcome === "victory"
          ? "腐心古树在你的自然火力下崩裂，森林重获喘息。"
          : "守护者倒下了，但这片遗迹仍等待下一次重生。",
      timeText: formatTime(this.runTime),
      killsText: String(this.runStats.kills),
      levelText: String(this.player.level),
      comboText: String(this.runStats.combo),
    };

    this.ui.showResult(resultModel);
    this.setPhase(outcome);
    this.ui.updateBossBar(false);
  }

  private updateHud(): void {
    const buffs: string[] = [];
    if (this.player.wardCharges > 0) {
      buffs.push(`护盾 ${this.player.wardCharges}`);
    }
    if (this.player.magnetBoostTimer > 0) {
      buffs.push(`磁吸花粉 ${Math.ceil(this.player.magnetBoostTimer)}s`);
    }
    if (this.player.damageReduction > 0) {
      buffs.push(`树皮减伤 ${Math.round(this.player.damageReduction * 100)}%`);
    }

    const hudModel: HudViewModel = {
      timeText: formatTime(this.runTime),
      waveText: this.currentWaveLabel,
      enemiesText: String(this.countActiveEnemies()),
      killsText: String(this.runStats.kills),
      comboText: String(this.runStats.bestCombo),
      levelText: `Lv.${this.player.level}`,
      healthText: `${Math.max(0, Math.ceil(this.player.health))} / ${this.player.maxHealth}`,
      xpText: `${this.player.xp} / ${this.player.xpToNext}`,
      buffs,
      abilities: [
        {
          icon: "thorn",
          label: "荆棘连射",
          detail: `${this.player.multishot} 发 / ${this.player.projectileDamage.toFixed(0)} 伤害`,
        },
        {
          icon: "spore",
          label: "孢子追踪",
          detail: this.player.sporeLevel > 0 ? `Lv.${this.player.sporeLevel}` : "未解锁",
        },
        {
          icon: "root",
          label: "根须爆裂",
          detail: this.player.rootLevel > 0 ? `Lv.${this.player.rootLevel}` : "未解锁",
        },
        {
          icon: "ring",
          label: "守护灵环",
          detail: this.player.ringLevel > 0 ? `Lv.${this.player.ringLevel}` : "未解锁",
        },
      ],
      healthRatio: this.player.health / this.player.maxHealth,
      xpRatio: this.player.xp / this.player.xpToNext,
      dashRatio:
        this.player.dashCooldownRemaining <= 0
          ? 1
          : 1 - this.player.dashCooldownRemaining / (GAME_CONFIG.dashCooldown * (1 - this.progressionRanks.dash_stride * 0.09)),
    };

    this.ui.updateHud(hudModel);
  }

  private countActiveEnemies(): number {
    return this.enemies.reduce((count, enemy) => count + Number(enemy.active), 0);
  }

  private getCurrentWave() {
    return (
      WAVE_DEFINITIONS.find(
        (wave) => this.runTime >= wave.startTime && this.runTime < wave.endTime,
      ) ?? WAVE_DEFINITIONS[WAVE_DEFINITIONS.length - 1]
    );
  }

  private findNearestEnemy(origin: THREE.Vector3, maxDistance: number): EnemyState | undefined {
    let best: EnemyState | undefined;
    let bestDistance = maxDistance;
    for (const enemy of this.enemies) {
      if (!enemy.active) {
        continue;
      }
      const distance = origin.distanceTo(enemy.mesh.position);
      if (distance < bestDistance) {
        best = enemy;
        bestDistance = distance;
      }
    }
    return best;
  }

  private rollDamage(baseDamage: number): number {
    const crit = Math.random() < this.player.critChance;
    return crit ? baseDamage * this.player.critMultiplier : baseDamage;
  }

  private keepInsideArena(position: THREE.Vector3, radius: number): void {
    const maxDistance = GAME_CONFIG.worldRadius - radius;
    const planar = TEMP_VECTOR.copy(position).setY(0);
    const length = planar.length();
    if (length > maxDistance) {
      planar.normalize().multiplyScalar(maxDistance);
      position.x = planar.x;
      position.z = planar.z;
    }
  }

  private resolveObstacleCollision(position: THREE.Vector3, radius: number): void {
    for (const obstacle of this.obstacleStates) {
      const delta = TEMP_VECTOR.copy(position).sub(obstacle.position).setY(0);
      const distance = delta.length();
      const minimum = obstacle.radius + radius;
      if (distance > 0 && distance < minimum) {
        delta.normalize().multiplyScalar(minimum - distance + 0.01);
        position.add(delta);
      }
    }
  }

  private startCameraShake(duration: number, strength: number): void {
    this.cameraShakeTimer = Math.max(this.cameraShakeTimer, duration);
    this.cameraShakeStrength = Math.max(this.cameraShakeStrength, strength);
  }

  private ensureRingOrbCount(count: number): void {
    while (this.ringOrbs.length < count) {
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), this.materials.tealGlow.clone());
      this.ringGroup.add(orb);
      this.ringOrbs.push({
        mesh: orb,
        angle: Math.random() * Math.PI * 2,
      });
    }

    this.ringOrbs.forEach((orb, index) => {
      orb.mesh.visible = index < count;
      orb.angle = (index / Math.max(1, count)) * Math.PI * 2;
    });
  }

  private obtainEnemy(enemyId: EnemyId): EnemyState {
    const existing = this.enemies.find((enemy) => !enemy.active && enemy.def.id === enemyId);
    if (existing) {
      return existing;
    }

    const def = ENEMY_BY_ID[enemyId];
    const mesh = this.modelLibrary.cloneEnemy(def.id) ?? createEnemyMesh(def, this.materials);
    mesh.visible = false;
    this.enemyGroup.add(mesh);
    const state: EnemyState = {
      active: false,
      def,
      mesh,
      velocity: new THREE.Vector3(),
      chargeDirection: new THREE.Vector3(1, 0, 0),
      health: def.maxHealth,
      cooldown: 0,
      secondaryCooldown: 0,
      chargeTime: 0,
      flash: 0,
      ringCooldown: 0,
    };
    this.enemies.push(state);
    return state;
  }

  private spawnProjectile(
    kind: ProjectileState["kind"],
    friendly: boolean,
  ): ProjectileState {
    const existing = this.projectiles.find(
      (projectile) => !projectile.active && projectile.kind === kind && projectile.friendly === friendly,
    );
    if (existing) {
      existing.active = true;
      existing.mesh.visible = true;
      existing.hitEnemies.clear();
      return existing;
    }

    const mesh = createProjectileMesh(kind, friendly, this.materials);
    mesh.visible = false;
    this.projectileGroup.add(mesh);
    const state: ProjectileState = {
      active: true,
      friendly,
      kind,
      mesh,
      velocity: new THREE.Vector3(),
      life: 0,
      radius: 0.2,
      damage: 0,
      pierce: 0,
      homing: 0,
      hitEnemies: new Set<EnemyState>(),
    };
    this.projectiles.push(state);
    return state;
  }

  private deactivateProjectile(projectile: ProjectileState): void {
    projectile.active = false;
    projectile.mesh.visible = false;
    projectile.hitEnemies.clear();
  }

  private obtainPickup(kind: DropKind): PickupState {
    const existing = this.pickups.find((pickup) => !pickup.active && pickup.kind === kind);
    if (existing) {
      return existing;
    }

    const mesh = this.modelLibrary.clonePickup(kind) ?? createPickupMesh(kind, this.materials);
    mesh.visible = false;
    this.pickupGroup.add(mesh);
    const state: PickupState = {
      active: false,
      kind,
      value: 0,
      mesh,
      velocity: new THREE.Vector3(),
      life: 0,
      radius: 0.58,
      bob: 0,
    };
    this.pickups.push(state);
    return state;
  }

  private obtainParticle(color: number): ParticleState {
    const existing = this.particles.find((particle) => !particle.active);
    if (existing) {
      (existing.sprite.material as THREE.SpriteMaterial).color.setHex(color);
      return existing;
    }

    const material = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.8,
    });
    const sprite = new THREE.Sprite(material);
    sprite.visible = false;
    this.particleGroup.add(sprite);
    const state: ParticleState = {
      active: false,
      sprite,
      velocity: new THREE.Vector3(),
      life: 0,
      maxLife: 0,
      spin: 0,
    };
    this.particles.push(state);
    return state;
  }
}

function createMaterialSet(glowTexture: THREE.Texture, groundTexture: THREE.Texture) {
  return {
    ground: new THREE.MeshStandardMaterial({
      color: 0x547050,
      roughness: 1,
      metalness: 0,
      map: groundTexture,
    }),
    boundary: new THREE.MeshBasicMaterial({
      color: 0x12423b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    }),
    stone: new THREE.MeshStandardMaterial({
      color: 0x556864,
      roughness: 0.98,
      metalness: 0.04,
    }),
    bark: new THREE.MeshStandardMaterial({
      color: 0x654c38,
      roughness: 0.95,
      metalness: 0,
    }),
    leaf: new THREE.MeshStandardMaterial({
      color: 0x6b9a59,
      roughness: 0.88,
      metalness: 0,
    }),
    spirit: new THREE.MeshStandardMaterial({
      color: 0x8fd7c8,
      emissive: 0x1f645c,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.05,
    }),
    amberGlow: new THREE.MeshStandardMaterial({
      color: 0xe9c882,
      emissive: 0xba6e27,
      emissiveIntensity: 1.2,
      roughness: 0.28,
      metalness: 0.08,
    }),
    tealGlow: new THREE.MeshStandardMaterial({
      color: 0x8fe0d8,
      emissive: 0x2b7a72,
      emissiveIntensity: 1.15,
      roughness: 0.18,
      metalness: 0.04,
    }),
    playerBody: new THREE.MeshStandardMaterial({
      color: 0xeff1cf,
      roughness: 0.68,
      metalness: 0.05,
    }),
    playerCloak: new THREE.MeshStandardMaterial({
      color: 0x355940,
      roughness: 0.94,
      metalness: 0,
    }),
    playerAura: new THREE.MeshBasicMaterial({
      color: 0x7ce4d5,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
    }),
    weaponWood: new THREE.MeshStandardMaterial({
      color: 0x7f5835,
      roughness: 0.88,
      metalness: 0.02,
    }),
    glowSprite: new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x7ce4d5,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.9,
    }),
  };
}

function createProceduralAltar(
  materials: ReturnType<typeof createMaterialSet>,
): THREE.Group {
  const altar = new THREE.Group();
  const altarBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.8, 0.8, 8),
    materials.stone,
  );
  const altarRune = new THREE.Mesh(
    new THREE.TorusGeometry(1.9, 0.12, 8, 24),
    materials.amberGlow,
  );
  altarRune.rotation.x = Math.PI / 2;
  altarRune.position.y = 0.48;
  altar.add(altarBase, altarRune);
  return altar;
}

function createEnemyMesh(def: EnemyDefinition, materials: ReturnType<typeof createMaterialSet>): THREE.Group {
  const group = new THREE.Group();
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: def.color,
    emissive: def.emissive,
    emissiveIntensity: def.behavior === "boss" ? 1.15 : 0.6,
    roughness: 0.84,
    metalness: 0.02,
  });

  if (def.id === "sporeling") {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.58, 10, 10), bodyMaterial);
    body.position.y = 0.72;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.64, 10, 10), materials.leaf.clone());
    cap.scale.set(1.1, 0.55, 1.1);
    cap.position.y = 1.1;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), materials.amberGlow.clone());
    eye.position.set(0.25, 0.76, 0.38);
    group.add(body, cap, eye);
  } else if (def.id === "vinebeast") {
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 1.5), bodyMaterial);
    trunk.position.y = 0.8;
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 6), materials.amberGlow.clone());
    horn.position.set(0, 1.45, 0.6);
    horn.rotation.x = Math.PI;
    group.add(trunk, horn);
  } else if (def.id === "treespirit") {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.7, 1.8, 7), bodyMaterial);
    torso.position.y = 1;
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), materials.spirit.clone());
    crown.position.y = 2.05;
    group.add(torso, crown);
  } else if (def.id === "elderhulk") {
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.3, 1.7), bodyMaterial);
    trunk.position.y = 1.3;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), materials.amberGlow.clone());
    core.position.set(0, 1.6, 0.65);
    group.add(trunk, core);
  } else {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.1, 4.6, 8), bodyMaterial);
    body.position.y = 2.35;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 12), materials.amberGlow.clone());
    core.position.set(0, 2.6, 1.05);
    const antler = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 8, 18, Math.PI), materials.leaf.clone());
    antler.position.set(0, 4.4, 0.3);
    antler.rotation.z = Math.PI;
    group.add(body, core, antler);
  }

  return group;
}

function createProjectileMesh(
  kind: ProjectileState["kind"],
  friendly: boolean,
  materials: ReturnType<typeof createMaterialSet>,
): THREE.Object3D {
  if (kind === "thorn") {
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.075, 0.7, 6),
      materials.weaponWood.clone(),
    );
    shaft.rotation.z = Math.PI / 2;

    const thornTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.13, 0.44, 6),
      materials.amberGlow.clone(),
    );
    thornTip.rotation.z = -Math.PI / 2;
    thornTip.position.x = 0.47;

    const thornBase = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.24, 5),
      materials.bark.clone(),
    );
    thornBase.rotation.z = Math.PI / 2;
    thornBase.position.x = -0.34;

    const finA = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.3, 5), materials.leaf.clone());
    finA.position.set(-0.05, 0.15, 0);
    finA.rotation.z = 0.75;
    const finB = finA.clone();
    finB.position.y *= -1;
    finB.rotation.z *= -1;

    const runeRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.028, 6, 14),
      materials.tealGlow.clone(),
    );
    runeRing.rotation.y = Math.PI / 2;
    runeRing.position.x = 0.18;

    group.add(
      shaft,
      thornTip,
      thornBase,
      finA,
      finB,
      runeRing,
      createProjectileGlow(materials, 0xa7f5cf, 0.74, 0.34),
    );
    return group;
  }
  if (kind === "spore") {
    const group = new THREE.Group();
    const shellMaterial = materials.spirit.clone();
    shellMaterial.transparent = true;
    shellMaterial.opacity = 0.52;

    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), shellMaterial);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), materials.tealGlow.clone());
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.035, 6, 16),
      materials.leaf.clone(),
    );
    haloRing.rotation.x = Math.PI / 2;
    haloRing.rotation.z = 0.35;

    const moteA = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), materials.amberGlow.clone());
    moteA.position.set(0.19, 0.1, -0.08);
    const moteB = moteA.clone();
    moteB.position.set(-0.16, -0.12, 0.12);
    const moteC = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), materials.spirit.clone());
    moteC.position.set(0.02, 0.2, 0.18);

    group.add(
      shell,
      core,
      haloRing,
      moteA,
      moteB,
      moteC,
      createProjectileGlow(materials, 0x9fffe7, 0.94, 0.48),
    );
    return group;
  }
  if (kind === "root") {
    const group = new THREE.Group();
    const rootTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.17, 0.56, 5),
      materials.bark.clone(),
    );
    rootTip.rotation.z = -Math.PI / 2;
    rootTip.position.x = 0.28;

    const branchA = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.52, 5),
      materials.bark.clone(),
    );
    branchA.position.set(0.05, 0.1, 0);
    branchA.rotation.z = -0.95;

    const branchB = branchA.clone();
    branchB.position.y *= -1;
    branchB.rotation.z *= -1;

    const splinter = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.34, 4),
      materials.leaf.clone(),
    );
    splinter.position.set(-0.12, 0, 0.09);
    splinter.rotation.y = Math.PI / 2;
    splinter.rotation.z = Math.PI / 2;

    const coreRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.03, 5, 12),
      materials.amberGlow.clone(),
    );
    coreRing.rotation.y = Math.PI / 2;
    coreRing.position.x = 0.02;

    group.add(
      rootTip,
      branchA,
      branchB,
      splinter,
      coreRing,
      createProjectileGlow(materials, 0xe5c07a, 0.68, 0.3),
    );
    return group;
  }
  if (kind === "enemyBolt") {
    const group = new THREE.Group();
    const shardMaterial = materials.amberGlow.clone();
    shardMaterial.emissiveIntensity = 1.35;

    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), shardMaterial);
    shard.scale.set(1.9, 0.8, 0.8);
    shard.rotation.z = Math.PI / 4;

    const wingA = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 4), materials.bark.clone());
    wingA.position.set(-0.1, 0.12, 0);
    wingA.rotation.z = 0.8;
    const wingB = wingA.clone();
    wingB.position.y *= -1;
    wingB.rotation.z *= -1;

    const emberRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.09, 0.022, 5, 12),
      materials.spirit.clone(),
    );
    emberRing.rotation.y = Math.PI / 2;
    emberRing.position.x = -0.02;

    group.add(
      shard,
      wingA,
      wingB,
      emberRing,
      createProjectileGlow(materials, 0xf4b978, 0.7, 0.36),
    );
    return group;
  }
  if (kind === "bossSeed") {
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), materials.amberGlow.clone());
    const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), materials.spirit.clone());
    shell.scale.set(1.1, 0.95, 1.1);

    const crown = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.04, 6, 16),
      materials.bark.clone(),
    );
    crown.rotation.x = Math.PI / 2;
    crown.rotation.z = 0.38;

    const thornA = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.28, 4), materials.bark.clone());
    thornA.position.set(0.2, 0.08, 0);
    thornA.rotation.z = -0.88;
    const thornB = thornA.clone();
    thornB.position.set(-0.2, -0.08, 0.02);
    thornB.rotation.z = thornA.rotation.z + Math.PI;

    group.add(
      shell,
      core,
      crown,
      thornA,
      thornB,
      createProjectileGlow(materials, 0xffca83, 0.9, 0.52),
    );
    return group;
  }
  return new THREE.Mesh(
    new THREE.SphereGeometry(friendly ? 0.22 : 0.18, 8, 8),
    friendly ? materials.tealGlow.clone() : materials.spirit.clone(),
  );
}

function createProjectileGlow(
  materials: ReturnType<typeof createMaterialSet>,
  color: number,
  scale: number,
  opacity: number,
): THREE.Sprite {
  const spriteMaterial = materials.glowSprite.clone();
  spriteMaterial.color = new THREE.Color(color);
  spriteMaterial.opacity = opacity;
  const glow = new THREE.Sprite(spriteMaterial);
  glow.scale.setScalar(scale);
  return glow;
}

function updateProjectileVisual(projectile: ProjectileState, dt: number): void {
  if (projectile.kind === "spore") {
    projectile.mesh.rotation.y += dt * 4.8;
    projectile.mesh.rotation.z += dt * 2.6;
    return;
  }

  if (projectile.kind === "bossSeed") {
    projectile.mesh.rotation.x += dt * 2.6;
    projectile.mesh.rotation.y += dt * 4.4;
    return;
  }

  if (projectile.velocity.lengthSq() <= 0.0001) {
    return;
  }

  TEMP_QUATERNION.setFromUnitVectors(
    PROJECTILE_FORWARD,
    TEMP_VECTOR_2.copy(projectile.velocity).normalize(),
  );
  projectile.mesh.quaternion.copy(TEMP_QUATERNION);
}

function createPickupMesh(kind: DropKind, materials: ReturnType<typeof createMaterialSet>): THREE.Group {
  const group = new THREE.Group();
  if (kind === "xp") {
    group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), materials.tealGlow.clone()));
  } else if (kind === "heal") {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), materials.amberGlow.clone());
    fruit.scale.set(1, 1.15, 1);
    group.add(fruit);
  } else if (kind === "magnet") {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 8, 18), materials.spirit.clone());
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
  } else {
    const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), materials.spirit.clone());
    group.add(shell);
  }
  return group;
}

function createRuinsCluster(materials: ReturnType<typeof createMaterialSet>): THREE.Group {
  const group = new THREE.Group();
  const pillarA = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.9), materials.stone.clone());
  const pillarB = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.4, 0.6), materials.stone.clone());
  const moss = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.9, 6), materials.leaf.clone());
  pillarA.position.set(-0.4, 0.9, 0);
  pillarB.position.set(0.5, 0.7, 0.3);
  moss.position.set(0.2, 1.5, -0.2);
  group.add(pillarA, pillarB, moss);
  return group;
}

function createForestPlant(materials: ReturnType<typeof createMaterialSet>): THREE.Group {
  const group = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.7, 5), materials.bark.clone());
  stem.position.y = 0.35;
  const leafA = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.7, 5), materials.leaf.clone());
  leafA.position.set(0.18, 0.7, 0);
  leafA.rotation.z = -0.7;
  const leafB = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6, 5), materials.leaf.clone());
  leafB.position.set(-0.14, 0.66, 0.1);
  leafB.rotation.z = 0.64;
  group.add(stem, leafA, leafB);
  return group;
}

function createGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Unable to create ground texture context.");
  }

  const gradient = context.createLinearGradient(0, 0, 256, 256);
  gradient.addColorStop(0, "#4f6a4c");
  gradient.addColorStop(1, "#263a2e");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);

  for (let index = 0; index < 2000; index += 1) {
    context.fillStyle = index % 7 === 0 ? "rgba(178, 156, 94, 0.08)" : "rgba(17, 37, 32, 0.09)";
    const size = randRange(2, 6);
    context.beginPath();
    context.arc(randRange(0, 256), randRange(0, 256), size, 0, Math.PI * 2);
    context.fill();
  }

  context.strokeStyle = "rgba(145, 218, 193, 0.08)";
  context.lineWidth = 4;
  for (let index = 0; index < 10; index += 1) {
    context.beginPath();
    context.arc(randRange(0, 256), randRange(0, 256), randRange(14, 38), 0, Math.PI * 2);
    context.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5.5, 5.5);
  return texture;
}

function createGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Unable to create glow texture context.");
  }

  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(159,255,229,0.9)");
  gradient.addColorStop(1, "rgba(159,255,229,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function lerpAngle(current: number, target: number, alpha: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * alpha;
}

function distanceSquared2D(a: THREE.Vector3, b: THREE.Vector3): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

function findSpawnPoint(
  around: THREE.Vector3,
  radius: number,
  obstacles: ObstacleState[],
): THREE.Vector3 {
  for (let attempts = 0; attempts < 40; attempts += 1) {
    const angle = Math.random() * Math.PI * 2;
    const distance = randRange(radius * 0.72, radius);
    const point = new THREE.Vector3(
      around.x + Math.cos(angle) * distance,
      0,
      around.z + Math.sin(angle) * distance,
    );
    if (point.length() > GAME_CONFIG.worldRadius - 1.5) {
      point.normalize().multiplyScalar(GAME_CONFIG.worldRadius - 1.5);
    }
    const nearObstacle = obstacles.some((obstacle) => point.distanceTo(obstacle.position) < obstacle.radius + 1.1);
    if (!nearObstacle && point.distanceTo(around) > 7.5) {
      return point;
    }
  }
  return randomPointOnRing(GAME_CONFIG.worldRadius - 1.5);
}

function chooseWeighted<T extends { weight: number }>(entries: T[]): T {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let cursor = Math.random() * total;
  for (const entry of entries) {
    cursor -= entry.weight;
    if (cursor <= 0) {
      return entry;
    }
  }
  return entries[entries.length - 1];
}

function randomPointInArena(radius: number): THREE.Vector3 {
  const angle = Math.random() * Math.PI * 2;
  const distance = Math.sqrt(Math.random()) * radius;
  return new THREE.Vector3(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
}

function randomPointOnRing(radius: number): THREE.Vector3 {
  const angle = Math.random() * Math.PI * 2;
  return new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
}

function randomDirection2D(): THREE.Vector3 {
  const angle = Math.random() * Math.PI * 2;
  return new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
}

function randomDirection3D(): THREE.Vector3 {
  return new THREE.Vector3(randRange(-1, 1), randRange(0.2, 1), randRange(-1, 1)).normalize();
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function formatTime(value: number): string {
  const totalSeconds = Math.max(0, Math.floor(value));
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}
