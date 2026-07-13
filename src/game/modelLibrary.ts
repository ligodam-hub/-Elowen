import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";

import type { DropKind, EnemyId } from "./types";

export type EnvironmentAssetId =
  | "altarShrine"
  | "standingStone"
  | "ruinsPillar"
  | "rootArch";

type PickupAssetId = `pickup:${DropKind}`;
type ModelAssetId = "player" | EnemyId | EnvironmentAssetId | PickupAssetId;

interface ModelAssetDefinition {
  url: string;
  targetHeight: number;
  rotationY?: number;
}

const MODEL_ASSET_DEFINITIONS: Record<ModelAssetId, ModelAssetDefinition> = {
  player: {
    url: "/models/player/forest-guardian.glb",
    targetHeight: 2.55,
  },
  sporeling: {
    url: "/models/enemies/sporeling.glb",
    targetHeight: 1.35,
  },
  vinebeast: {
    url: "/models/enemies/vinebeast.glb",
    targetHeight: 1.95,
  },
  treespirit: {
    url: "/models/enemies/treespirit.glb",
    targetHeight: 2.6,
  },
  elderhulk: {
    url: "/models/enemies/elderhulk.glb",
    targetHeight: 3.25,
  },
  corruptheart: {
    url: "/models/enemies/corruptheart.glb",
    targetHeight: 5.35,
  },
  altarShrine: {
    url: "/models/environment/altar-shrine.glb",
    targetHeight: 3.4,
  },
  standingStone: {
    url: "/models/environment/standing-stone.glb",
    targetHeight: 3.5,
  },
  ruinsPillar: {
    url: "/models/environment/ruins-pillar.glb",
    targetHeight: 2.8,
  },
  rootArch: {
    url: "/models/environment/root-arch.glb",
    targetHeight: 1.75,
  },
  "pickup:xp": {
    url: "/models/pickups/xp-seed.glb",
    targetHeight: 1.05,
  },
  "pickup:heal": {
    url: "/models/pickups/heal-fruit.glb",
    targetHeight: 1.05,
  },
  "pickup:magnet": {
    url: "/models/pickups/magnet-pollen.glb",
    targetHeight: 1,
  },
  "pickup:shield": {
    url: "/models/pickups/temp-shield.glb",
    targetHeight: 1.02,
  },
};

export class ModelLibrary {
  private readonly loader = new GLTFLoader();
  private readonly templates = new Map<ModelAssetId, THREE.Group | null>();

  static async load(): Promise<ModelLibrary> {
    const library = new ModelLibrary();
    await library.preload();
    return library;
  }

  clonePlayer(): THREE.Group | null {
    return this.cloneAsset("player");
  }

  cloneEnemy(enemyId: EnemyId): THREE.Group | null {
    return this.cloneAsset(enemyId);
  }

  clonePickup(kind: DropKind): THREE.Group | null {
    return this.cloneAsset(`pickup:${kind}`);
  }

  cloneEnvironment(assetId: EnvironmentAssetId): THREE.Group | null {
    return this.cloneAsset(assetId);
  }

  private cloneAsset(assetId: ModelAssetId): THREE.Group | null {
    const template = this.templates.get(assetId);
    if (!template) {
      return null;
    }

    return clone(template) as THREE.Group;
  }

  private async preload(): Promise<void> {
    const entries = Object.entries(MODEL_ASSET_DEFINITIONS) as Array<
      [ModelAssetId, ModelAssetDefinition]
    >;

    await Promise.all(
      entries.map(async ([assetId, definition]) => {
        const loaded = await this.loadAsset(assetId, definition);
        this.templates.set(assetId, loaded);
      }),
    );
  }

  private async loadAsset(
    assetId: ModelAssetId,
    definition: ModelAssetDefinition,
  ): Promise<THREE.Group | null> {
    try {
      const gltf = await this.loader.loadAsync(definition.url);
      const root = gltf.scene;
      if (!root) {
        return null;
      }

      this.prepareModel(root);
      this.normalizeModel(root, definition);

      const wrapper = new THREE.Group();
      wrapper.name = `asset:${assetId}`;
      wrapper.add(root);
      return wrapper;
    } catch (error) {
      console.warn(`[Elowen] Failed to load model asset "${assetId}".`, error);
      return null;
    }
  }

  private prepareModel(root: THREE.Object3D): void {
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) {
        return;
      }

      mesh.castShadow = false;
      mesh.receiveShadow = false;

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneMaterial);
      } else {
        mesh.material = cloneMaterial(mesh.material);
      }
    });
  }

  private normalizeModel(
    root: THREE.Object3D,
    definition: ModelAssetDefinition,
  ): void {
    root.rotation.set(0, definition.rotationY ?? 0, 0);
    root.updateMatrixWorld(true);

    let bounds = new THREE.Box3().setFromObject(root);
    const size = bounds.getSize(new THREE.Vector3());
    const scale = size.y > 0.0001 ? definition.targetHeight / size.y : 1;
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);

    bounds = new THREE.Box3().setFromObject(root);
    const center = bounds.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -bounds.min.y, -center.z);
    root.updateMatrixWorld(true);
  }
}

function cloneMaterial(material: THREE.Material): THREE.Material {
  const cloned = material.clone();
  if ("transparent" in cloned && cloned.transparent && "depthWrite" in cloned) {
    cloned.depthWrite = false;
  }
  return cloned;
}
