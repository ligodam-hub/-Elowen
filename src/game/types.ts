export type GamePhase =
  | "menu"
  | "running"
  | "paused"
  | "upgrade"
  | "victory"
  | "defeat";

export type QualityLevel = "low" | "medium" | "high";

export type AbilityKind = "thorn" | "spore" | "root" | "ring";

export type EnemyId =
  | "sporeling"
  | "vinebeast"
  | "treespirit"
  | "elderhulk"
  | "corruptheart";

export type EnemyBehavior = "melee" | "charger" | "ranged" | "elite" | "boss";

export type DropKind = "xp" | "heal" | "magnet" | "shield";

export type UpgradeId =
  | "thorn_damage"
  | "thorn_cadence"
  | "thorn_split"
  | "thorn_pierce"
  | "crit_bloom"
  | "vitality_seed"
  | "bark_guard"
  | "dash_stride"
  | "spore_orchid"
  | "root_crown"
  | "spirit_ring"
  | "pollen_magnet";

export interface Settings {
  volume: number;
  quality: QualityLevel;
  mouseSensitivity: number;
}

export interface GameConfig {
  worldRadius: number;
  playerBaseSpeed: number;
  playerBaseHealth: number;
  dashSpeed: number;
  dashDuration: number;
  dashCooldown: number;
  magnetRadius: number;
  runDuration: number;
  bossSpawnTime: number;
  maxEnemiesByQuality: Record<QualityLevel, number>;
  particleBudgetByQuality: Record<QualityLevel, number>;
}

export interface WeaponDefinition {
  id: AbilityKind;
  name: string;
  fireInterval: number;
  projectileSpeed: number;
  projectileLife: number;
  projectileRadius: number;
  baseDamage: number;
}

export interface EnemyDefinition {
  id: EnemyId;
  name: string;
  behavior: EnemyBehavior;
  maxHealth: number;
  speed: number;
  radius: number;
  contactDamage: number;
  xpValue: number;
  cost: number;
  color: number;
  emissive: number;
  projectileCooldown?: number;
  chargeCooldown?: number;
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  icon: string;
  maxRank: number;
  tags: string[];
}

export interface WaveDefinition {
  id: string;
  label: string;
  startTime: number;
  endTime: number;
  budgetRate: number;
  entries: Array<{
    enemyId: EnemyId;
    weight: number;
  }>;
}
