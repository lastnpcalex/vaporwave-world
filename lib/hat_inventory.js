// WebGPU/TSL Hat Inventory for LastNpcAlex (None, Cowboy Hat, 5-Bone Wobbling Velvet Santa Hat GLB)
// Attaches cleanly in world-space to the character's `head` bone; drives the 5-bone Santa Hat
// with a real 2nd-order spring-damper inertia chain reacting to head velocity, turns, footsteps, and jumps.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWebGPUCowboyHat } from './kong_webgpu.js';

export const HAT_CATALOG = [
  { id: 'none', name: 'No Hat', icon: '○', key: '1', desc: 'Bare head + Quatro shades' },
  { id: 'cowboy', name: 'Cowboy Hat', icon: '🤠', key: '2', desc: 'Major Kong felt cattleman hat' },
  { id: 'santa', name: 'Santa Hat', icon: '🎅', key: '3', desc: '5-bone wobbling velvet & fur' },
];

const SANTA_GLB_URL = 'models/props/santa_hat_rigged.glb';
const WOBBLE_CHAIN = ['hat_mid1', 'hat_mid2', 'hat_tip', 'hat_pom'];

async function loadRiggedSantaHat() {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(SANTA_GLB_URL);
  const group = gltf.scene;
  group.name = 'Rigged 5-Bone Santa Hat';

  const bones = {};
  const disposables = [];

  group.traverse(o => {
    if (o.isBone && o.name) {
      bones[o.name] = { bone: o, baseQ: o.quaternion.clone() };
    }
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) o.frustumCulled = false;
    const old = o.material;
    if (!old) return;
    const isCard = /card/i.test(o.name) || /card/i.test(old.name || '');
    const isVelvet = /velvet|crown/i.test(o.name) || /velvet/i.test(old.name || '');
    const m = new THREE.MeshPhysicalNodeMaterial({
      color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
      map: old.map || null,
      normalMap: old.normalMap || null,
      roughnessMap: old.roughnessMap || null,
      metalnessMap: old.metalnessMap || null,
      roughness: old.roughness !== undefined ? old.roughness : (isVelvet ? 0.84 : 0.90),
      metalness: 0.0,
      sheen: isVelvet ? 0.95 : 0.85,
      sheenRoughness: isVelvet ? 0.50 : 0.68,
      sheenColor: isVelvet ? new THREE.Color(0xff5268) : new THREE.Color(0xffffff),
      side: THREE.DoubleSide,
      alphaTest: isCard ? 0.34 : 0.0,
      transparent: false,
    });
    o.material = m;
    disposables.push(m);
  });

  // 2nd-order spring-damper state per wobble bone (pitch X, roll Z)
  const spring = WOBBLE_CHAIN.map((name, idx) => ({
    name,
    weight: 0.35 + idx * 0.42, // tip & pom-pom flex progressively more
    stiffness: 62 - idx * 8,
    damping: 7.2 - idx * 0.8,
    rx: 0, vx: 0,
    rz: 0, vz: 0,
  }));

  const _prevHeadPos = new THREE.Vector3();
  const _prevVel = new THREE.Vector3();
  const _curVel = new THREE.Vector3();
  const _acc = new THREE.Vector3();
  const _localAcc = new THREE.Vector3();
  const _invQ = new THREE.Quaternion();
  const _e = new THREE.Euler(0, 0, 0, 'YXZ');
  const _qDelta = new THREE.Quaternion();
  let hasPrev = false;

  function stepPhysics(headWorldPos, headWorldQuat, dt, elapsed, speedRatio = 0) {
    const cdt = Math.min(Math.max(dt, 0.004), 0.04);
    if (!hasPrev) {
      _prevHeadPos.copy(headWorldPos);
      _prevVel.set(0, 0, 0);
      hasPrev = true;
    } else {
      _curVel.subVectors(headWorldPos, _prevHeadPos).divideScalar(cdt);
      _acc.subVectors(_curVel, _prevVel).divideScalar(cdt);
      _acc.clampLength(0, 32);
      _prevHeadPos.copy(headWorldPos);
      _prevVel.copy(_curVel);
    }

    // Transform world acceleration into hat-local space so inertia lags naturally opposite motion
    _invQ.copy(headWorldQuat).invert();
    _localAcc.copy(_acc).applyQuaternion(_invQ);

    // Subtle idle breeze + stride bounce harmonic
    const breezeX = Math.sin(elapsed * 2.3) * 0.035 + Math.sin(elapsed * 8.2) * 0.14 * speedRatio;
    const breezeZ = Math.cos(elapsed * 1.9) * 0.030 + Math.cos(elapsed * 4.1) * 0.11 * speedRatio;

    for (const s of spring) {
      const entry = bones[s.name];
      if (!entry) continue;

      // Inertia torque from head acceleration + stride bounce
      const forceX = (-_localAcc.z * 0.022 - _localAcc.y * 0.028) * s.weight + breezeX * s.weight * 12.0;
      const forceZ = (_localAcc.x * 0.026) * s.weight + breezeZ * s.weight * 10.0;

      const ax = forceX - s.stiffness * s.rx - s.damping * s.vx;
      const az = forceZ - s.stiffness * s.rz - s.damping * s.vz;
      s.vx += ax * cdt;
      s.vz += az * cdt;
      s.rx = Math.max(-0.55, Math.min(0.55, s.rx + s.vx * cdt));
      s.rz = Math.max(-0.55, Math.min(0.55, s.rz + s.vz * cdt));

      _e.set(s.rx, 0, s.rz, 'YXZ');
      _qDelta.setFromEuler(_e);
      entry.bone.quaternion.copy(entry.baseQ).multiply(_qDelta);
    }
  }

  return {
    group,
    bones,
    stepPhysics,
    dispose() {
      disposables.forEach(d => d && d.dispose && d.dispose());
    },
  };
}

/**
 * Manages equipping hats onto LastNpcAlex's head bone cleanly in world space.
 */
export function createHatInventory(scene) {
  const root = new THREE.Group();
  root.name = 'LastNpcAlex Hat Inventory';
  scene.add(root);

  const hats = {
    cowboy: null,
    santa: null,
  };
  let santaPromise = null;
  let activeId = 'none';

  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _off = new THREE.Vector3();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _qLocal = new THREE.Quaternion();

  const FIT_SPECS = {
    cowboy: {
      offset: [0.0, 0.088, 0.012],
      rot: [-0.14, 0.0, 0.035],
      scale: 0.92,
    },
    santa: {
      offset: [0.0, 0.098, -0.004],
      rot: [-0.22, 0.0, 0.02],
      scale: 0.98,
    },
  };

  function ensureCowboy() {
    if (!hats.cowboy) {
      hats.cowboy = createWebGPUCowboyHat({ color: 0x1e1512, bandColor: 0x4b2b18 });
      hats.cowboy.group.visible = activeId === 'cowboy';
      root.add(hats.cowboy.group);
    }
  }

  async function preload() {
    ensureCowboy();
    if (!santaPromise) {
      santaPromise = loadRiggedSantaHat().then(h => {
        hats.santa = h;
        h.group.visible = activeId === 'santa';
        root.add(h.group);
        return h;
      });
    }
    await santaPromise;
  }

  function equip(id) {
    const clean = HAT_CATALOG.some(h => h.id === id) ? id : 'none';
    activeId = clean;
    if (clean === 'cowboy') ensureCowboy();
    if (clean === 'santa' && !hats.santa && !santaPromise) preload().catch(() => {});
    if (hats.cowboy) hats.cowboy.group.visible = clean === 'cowboy';
    if (hats.santa) hats.santa.group.visible = clean === 'santa';
    return activeId;
  }

  function update(headBone, dt = 0.016, elapsed = 0, speedRatio = 0) {
    if (activeId === 'none' || !headBone) return;
    const hat = hats[activeId];
    const spec = FIT_SPECS[activeId];
    if (!hat || !spec) return;

    headBone.getWorldPosition(_pos);
    headBone.getWorldQuaternion(_quat);

    _off.set(spec.offset[0], spec.offset[1], spec.offset[2]).applyQuaternion(_quat);
    hat.group.position.copy(_pos).add(_off);

    _euler.set(spec.rot[0], spec.rot[1], spec.rot[2], 'YXZ');
    _qLocal.setFromEuler(_euler);
    hat.group.quaternion.copy(_quat).multiply(_qLocal);
    hat.group.scale.setScalar(spec.scale);

    if (hat.stepPhysics) {
      hat.stepPhysics(_pos, hat.group.quaternion, dt, elapsed, speedRatio);
    }
    hat.group.updateMatrixWorld(true);
  }

  function dispose() {
    scene.remove(root);
    if (hats.cowboy) hats.cowboy.dispose();
    if (hats.santa) hats.santa.dispose();
  }

  return {
    catalog: HAT_CATALOG,
    preload,
    equip,
    getActive: () => activeId,
    update,
    dispose,
  };
}
