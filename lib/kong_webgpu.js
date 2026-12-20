// WebGPU/TSL PBR Upgrades for Major Kong Props (Tomahawk Missile + Cattleman Cowboy Hat)
// Reuses procedural geometry, :3 anime face decal, and banner markings from ../synthwave/kong.js
// while upgrading materials to WebGPU NodeMaterials with procedural micro-felt, brushed metal, and plasma plume.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import {
  createTomahawk,
  createCowboyHat,
  FACE_DEFAULTS,
  FACE_RANGES,
  normalizeFace,
} from '../synthwave/kong.js';

export { FACE_DEFAULTS, FACE_RANGES, normalizeFace };

const {
  Fn,
  abs,
  clamp,
  color,
  float,
  mix,
  mx_fractal_noise_float,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  time,
  uv,
  vec3,
} = TSL;

function makeMicroFeltBumpTex(size = 256) {
  const data = new Uint8Array(size * size * 4);
  let seed = 5281;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 16) / 65536;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave =
        0.5 +
        0.24 * Math.sin(x * 0.65 + y * 0.35) +
        0.16 * Math.cos(y * 0.72 - x * 0.25) +
        0.25 * (rand() - 0.5);
      const b = Math.round(Math.max(0, Math.min(1, weave)) * 255);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.needsUpdate = true;
  return tex;
}

function makeAerospaceBumpTex(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const seamY = y === 0 || y === 1 || Math.abs(y - 128) < 2;
    for (let x = 0; x < size; x++) {
      const seamX = x === 0 || x === 1 || Math.abs(x - 128) < 2;
      const grain = 0.56 + 0.14 * Math.sin(y * 0.9 + x * 0.08);
      const v = seamX || seamY ? 0.12 : grain;
      const b = Math.round(Math.max(0, Math.min(1, v)) * 255);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  tex.needsUpdate = true;
  return tex;
}

export function createWebGPUTomahawk(opts = {}) {
  const base = createTomahawk(THREE, opts);
  const bumpTex = makeAerospaceBumpTex(256);
  const disposables = [bumpTex];

  base.group.traverse(obj => {
    if (!obj.isMesh || !obj.material) return;
    const n = obj.name || '';
    if (n === 'Tomahawk anime face decal' || n === 'PROUDLY POWERED BY ANTHROPIC') {
      // Preserve crisp canvas decal alpha & readability while upgrading to MeshPhysicalNodeMaterial
      const old = obj.material;
      const m = new THREE.MeshPhysicalNodeMaterial({
        color: 0xffffff,
        map: old.map,
        transparent: true,
        depthWrite: false,
        metalness: n === 'Tomahawk anime face decal' ? 0.0 : 0.12,
        roughness: n === 'Tomahawk anime face decal' ? 0.24 : 0.52,
        clearcoat: n === 'Tomahawk anime face decal' ? 0.85 : 0.2,
        clearcoatRoughness: 0.16,
        polygonOffset: true,
        polygonOffsetFactor: old.polygonOffsetFactor || -3,
        side: old.side ?? THREE.FrontSide,
      });
      obj.material = m;
      disposables.push(m);
      return;
    }
    if (n === 'Tomahawk exhaust') {
      const m = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        opacity: 0.94,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      });
      m.colorNode = Fn(() => {
        const u = uv();
        // Richly saturated vaporwave gradient that resists AgX whiteout:
        // u.y: electric cyan nozzle -> hot neon magenta mid-plume -> deep ultraviolet tail
        const shock = smoothstep(float(0.25), float(0.95), sin(u.y.mul(22.0).add(time.mul(26.0))).mul(0.5).add(0.5));
        const deepViolet = color(0x5b14ff);
        const hotMagenta = color(0xff14b8);
        const laserCyan = color(0x00f6ff);
        const grad1 = mix(deepViolet, hotMagenta, smoothstep(float(0.08), float(0.52), u.y));
        const grad2 = mix(grad1, laserCyan, smoothstep(float(0.54), float(0.92), u.y));
        return grad2.mul(float(0.95).add(shock.mul(0.55)));
      })();
      m.opacityNode = Fn(() => {
        const u = uv();
        const fadeTail = smoothstep(float(0.0), float(0.22), u.y);
        const fadeNozzle = float(1.0).sub(smoothstep(float(0.86), float(1.0), u.y));
        return fadeTail.mul(fadeNozzle).mul(0.88);
      })();
      obj.material = m;
      disposables.push(m);
      return;
    }

    // Main airframe hull, nose, wings, tail fins, bands & intake
    const old = obj.material;
    const isDark = old.color && old.color.getHex() < 0x8a8e94;
    const hex = old.color ? old.color.getHex() : 0xc6c8cc;
    const m = new THREE.MeshPhysicalNodeMaterial({
      metalness: isDark ? 0.68 : 0.52,
      roughness: isDark ? 0.34 : 0.28,
      clearcoat: isDark ? 0.22 : 0.45,
      clearcoatRoughness: 0.22,
      bumpMap: bumpTex,
      bumpScale: 0.008,
      side: old.side ?? THREE.FrontSide,
    });
    m.colorNode = Fn(() => {
      const lp = positionLocal;
      const panelGrain = mx_fractal_noise_float(vec3(lp.x.mul(12.0), lp.y.mul(12.0), lp.z.mul(4.5)));
      const seam = smoothstep(float(0.015), float(0.0), abs(lp.z.mul(1.25).fract().sub(0.5)));
      return color(hex).mul(mix(float(0.88), float(1.10), panelGrain)).mul(float(1.0).sub(seam.mul(0.16)));
    })();
    obj.material = m;
    disposables.push(m);
  });

  // Contoured solid titanium saddle strap + normal-tilted mounting bosses + lower wider U-bar grab handle
  const strapArc = 0.54;
  const strapShape = new THREE.Shape();
  const sA0 = Math.PI * 0.5 - strapArc;
  const sA1 = Math.PI * 0.5 + strapArc;
  strapShape.absarc(0, 0, 0.265, sA0, sA1, false);
  strapShape.lineTo(0.256 * Math.cos(sA1), 0.256 * Math.sin(sA1));
  strapShape.absarc(0, 0, 0.256, sA1, sA0, true);
  strapShape.closePath();
  const strapGeo = new THREE.ExtrudeGeometry(strapShape, {
    depth: 0.086,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 28,
  });
  strapGeo.translate(0, -0.26, 0.44 - 0.043);
  const strapMat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x3b414b,
    metalness: 0.86,
    roughness: 0.30,
    clearcoat: 0.22,
    bumpMap: bumpTex,
    bumpScale: 0.004,
  });
  const saddleStrap = new THREE.Mesh(strapGeo, strapMat);
  saddleStrap.name = 'Tomahawk saddle strap';
  base.group.add(saddleStrap);
  disposables.push(strapGeo, strapMat);

  const barPts = [
    new THREE.Vector3(-0.114, -0.042, 0.44),
    new THREE.Vector3(-0.110, 0.098, 0.44),
    new THREE.Vector3(-0.096, 0.128, 0.44),
    new THREE.Vector3(0.0, 0.128, 0.44),
    new THREE.Vector3(0.096, 0.128, 0.44),
    new THREE.Vector3(0.110, 0.098, 0.44),
    new THREE.Vector3(0.114, -0.042, 0.44),
  ];
  const barCurve = new THREE.CatmullRomCurve3(barPts, false, 'catmullrom', 0.20);
  const railGeo = new THREE.TubeGeometry(barCurve, 36, 0.0155, 12, false);
  const railMat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x6b7280,
    metalness: 0.88,
    roughness: 0.28,
    clearcoat: 0.25,
    bumpMap: bumpTex,
    bumpScale: 0.004,
  });
  const gripRail = new THREE.Mesh(railGeo, railMat);
  gripRail.name = 'Tomahawk saddle grip';
  base.group.add(gripRail);
  disposables.push(railGeo, railMat);

  // Full-width knurled rubberized grip sleeve along straight crossbar (x in [-0.088, +0.088] at y=0.128, z=0.44)
  const sleeveGeo = new THREE.CylinderGeometry(0.020, 0.020, 0.176, 20);
  sleeveGeo.rotateZ(Math.PI / 2);
  const sleeveMat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x1e222a,
    metalness: 0.12,
    roughness: 0.72,
    clearcoat: 0.05,
    bumpMap: bumpTex,
    bumpScale: 0.006,
  });
  sleeveMat.colorNode = Fn(() => {
    const lp = positionLocal;
    const ribX = sin(lp.x.mul(220.0)).mul(0.5).add(0.5);
    const ribA = sin(lp.y.mul(260.0).add(lp.z.mul(260.0))).mul(0.5).add(0.5);
    const knurl = ribX.mul(ribA);
    return mix(color(0x161920), color(0x2d3340), knurl.mul(0.65));
  })();
  const gripSleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  gripSleeve.position.set(0, 0.128, 0.44);
  gripSleeve.name = 'Tomahawk saddle grip sleeve';
  base.group.add(gripSleeve);
  disposables.push(sleeveGeo, sleeveMat);

  // Tapered metallic end-ferrules flanking the rubberized sleeve
  const ferruleGeo = new THREE.CylinderGeometry(0.017, 0.0205, 0.012, 16);
  ferruleGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const fer = new THREE.Mesh(ferruleGeo, strapMat);
    fer.position.set(sx * 0.090, 0.128, 0.44);
    if (sx < 0) fer.rotation.y = Math.PI;
    fer.name = `Tomahawk grip ferrule ${sx < 0 ? 'R' : 'L'}`;
    base.group.add(fer);
  }
  disposables.push(ferruleGeo);

  // Two surface-normal tilted mounting bosses seated flush into fuselage & strap
  const bossGeo = new THREE.CylinderGeometry(0.024, 0.029, 0.032, 16);
  const bossMat = new THREE.MeshPhysicalNodeMaterial({
    color: 0x454b56,
    metalness: 0.86,
    roughness: 0.30,
    bumpMap: bumpTex,
    bumpScale: 0.004,
  });
  const bossTilt = Math.asin(0.114 / 0.26);
  for (const sx of [-1, 1]) {
    const fl = new THREE.Mesh(bossGeo, bossMat);
    fl.position.set(sx * 0.114, -0.028, 0.44);
    fl.rotation.z = -sx * bossTilt;
    fl.name = `Tomahawk saddle flange ${sx < 0 ? 'R' : 'L'}`;
    base.group.add(fl);
  }
  disposables.push(bossGeo, bossMat);

  // Exact grip target on the center of the horizontal crossbar
  const gripAnchor = new THREE.Object3D();
  gripAnchor.name = 'TomahawkGripAnchor';
  gripAnchor.position.set(0, 0.128, 0.44);
  base.group.add(gripAnchor);
  const gripSpec = { x: 0, y: 0.128, z: 0.44, halfLen: 0.088, radius: 0.020 };

  // Diagonal additive cyan plasma contrail beam behind the nozzle (shown in flight / Banner Kong mode)
  const contrailLen = 14.0;
  const contrailGeo = new THREE.CylinderGeometry(0.065, 0.36, contrailLen, 20, 10, true);
  contrailGeo.rotateX(Math.PI / 2);
  contrailGeo.translate(0, -0.26, -2.36 - contrailLen * 0.5);
  const contrailMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
  });
  contrailMat.colorNode = Fn(() => {
    const u = uv();
    const along = u.y; // 1.0 at nozzle, 0.0 at wake tail
    const shock = pow(sin(along.mul(36.0).add(time.mul(22.0))).mul(0.5).add(0.5), float(2.8));
    // Richly saturated vaporwave gradient: deep violet tail -> vivid hot magenta mid -> laser cyan nozzle
    const tailViolet = color(0x6b1bff);
    const midMagenta = color(0xff14c8);
    const nozzleCyan = color(0x00f6ff);
    const g1 = mix(tailViolet, midMagenta, smoothstep(float(0.12), float(0.55), along));
    const g2 = mix(g1, nozzleCyan, smoothstep(float(0.62), float(0.95), along));
    return g2.mul(float(1.05).add(shock.mul(0.55)));
  })();
  contrailMat.opacityNode = Fn(() => {
    const along = uv().y;
    return smoothstep(float(0.02), float(0.65), along).mul(smoothstep(float(1.0), float(0.95), along)).mul(0.84);
  })();
  const contrail = new THREE.Mesh(contrailGeo, contrailMat);
  contrail.name = 'Tomahawk plasma contrail';
  contrail.visible = false;
  contrail.renderOrder = 4;
  base.group.add(contrail);
  disposables.push(contrailGeo, contrailMat);

  return {
    ...base,
    gripAnchor,
    gripSpec,
    contrail,
    setContrail(on) {
      contrail.visible = Boolean(on);
    },
    dispose() {
      base.dispose();
      disposables.forEach(d => d.dispose && d.dispose());
    },
  };
}

export function createWebGPUCowboyHat(opts = {}) {
  const hatColorHex = opts.color ?? 0x241914;
  const bandColorHex = opts.bandColor ?? 0x422618;
  const base = createCowboyHat(THREE, { color: hatColorHex });
  const feltTex = makeMicroFeltBumpTex(256);
  const disposables = [feltTex];

  let feltPos = null;
  base.group.traverse(obj => {
    if (!obj.isMesh) return;
    if (obj.name === 'Cowboy hat band') {
      const m = new THREE.MeshPhysicalNodeMaterial({
        roughness: 0.48,
        metalness: 0.14,
        clearcoat: 0.18,
        bumpMap: feltTex,
        bumpScale: 0.004,
        side: THREE.DoubleSide,
      });
      m.colorNode = Fn(() => {
        const u = uv();
        const stitch = smoothstep(float(0.06), float(0.015), abs(u.y.sub(0.22))).add(smoothstep(float(0.06), float(0.015), abs(u.y.sub(0.78))));
        const leather = mix(color(bandColorHex), color(0x784426), mx_fractal_noise_float(positionLocal.mul(36.0)).mul(0.45));
        return mix(leather, color(0xd8a852), clamp(stitch, float(0.0), float(1.0)).mul(0.75));
      })();
      obj.material = m;
      disposables.push(m);
    } else {
      if (obj.name === 'Cowboy hat felt' && obj.geometry?.attributes?.position) {
        feltPos = new Float32Array(obj.geometry.attributes.position.array);
      }
      const m = new THREE.MeshPhysicalNodeMaterial({
        roughness: 0.90,
        metalness: 0.0,
        sheen: 0.72,
        sheenRoughness: 0.78,
        sheenColor: new THREE.Color(0x886c5a),
        bumpMap: feltTex,
        bumpScale: 0.007,
        side: THREE.DoubleSide,
      });
      m.colorNode = Fn(() => {
        const wp = positionLocal;
        const fiber = mx_fractal_noise_float(wp.mul(65.0));
        const crownCreaseTint = smoothstep(float(0.08), float(0.12), wp.y);
        const col = mix(color(hatColorHex), color(0x4a352a), fiber.mul(0.32).add(crownCreaseTint.mul(0.18)));
        return col;
      })();
      obj.material = m;
      disposables.push(m);
    }
  });

  function isInsideCrown(x, y, z) {
    return Math.hypot(x, z / 1.15) < 0.098 && y > 0.005 && y < 0.132;
  }

  function sampleBrimSurface(x, z) {
    const rNorm = Math.hypot(x, z / 0.86);
    if (!feltPos || Math.hypot(x, z / 1.16) < 0.097 || rNorm > 0.216) {
      return { valid: false, yTop: 0, yBot: 0, yMid: 0, thickness: 0, rNorm };
    }
    const collect = radSq => {
      const ys = [];
      for (let i = 0; i < feltPos.length; i += 3) {
        const vx = feltPos[i];
        const vy = feltPos[i + 1];
        const vz = feltPos[i + 2];
        if (Math.hypot(vx, vz / 1.16) < 0.099 && vy > 0.014) continue;
        const dx = vx - x;
        const dz = vz - z;
        if (dx * dx + dz * dz <= radSq) ys.push(vy);
      }
      return ys;
    };
    let ys = collect(0.013 * 0.013);
    if (ys.length < 4) ys = collect(0.022 * 0.022);
    if (ys.length < 2) {
      return { valid: false, yTop: 0, yBot: 0, yMid: 0, thickness: 0, rNorm };
    }
    let yTop = -Infinity;
    let yBot = Infinity;
    for (let i = 0; i < ys.length; i++) {
      if (ys[i] > yTop) yTop = ys[i];
      if (ys[i] < yBot) yBot = ys[i];
    }
    return {
      valid: true,
      yTop,
      yBot,
      yMid: 0.5 * (yTop + yBot),
      thickness: Math.max(0, yTop - yBot),
      rNorm,
    };
  }

  // Small brass frontier buckle on left hatband
  const buckleMat = new THREE.MeshPhysicalNodeMaterial({ color: 0xe2b856, metalness: 0.94, roughness: 0.20 });
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.026), buckleMat);
  buckle.position.set(0.097, 0.022, 0.018);
  base.group.add(buckle);
  disposables.push(buckle.geometry, buckleMat);

  // Sample exact vertex mid-surface & slope on the flat front brim center (x=0, z=+0.156)
  const sCenter = sampleBrimSurface(0.0, 0.156);
  const sIn = sampleBrimSurface(0.0, 0.140);
  const sOut = sampleBrimSurface(0.0, 0.172);
  const yMid = sCenter.valid ? sCenter.yMid : 0.002;
  const yTop = sCenter.valid ? sCenter.yTop : 0.007;
  const yBot = sCenter.valid ? sCenter.yBot : -0.003;
  const thickness = sCenter.valid ? sCenter.thickness : 0.010;
  const dySlope = (sIn.valid && sOut.valid) ? (sOut.yMid - sIn.yMid) : -0.004;
  const dzSlope = (sIn.valid && sOut.valid) ? 0.032 : 0.032;
  const outwardLocal = new THREE.Vector3(0, dySlope, dzSlope).normalize();
  const inwardLocal = outwardLocal.clone().negate();
  const rightLocal = new THREE.Vector3(1, 0, 0);
  const normalLocal = new THREE.Vector3().crossVectors(outwardLocal, rightLocal).normalize();
  const tiltMatrix = new THREE.Matrix4().makeBasis(rightLocal, normalLocal, outwardLocal);
  const tiltQ = new THREE.Quaternion().setFromRotationMatrix(tiltMatrix);

  const brimGripAnchor = new THREE.Object3D();
  brimGripAnchor.name = 'CowboyHatBrimGripAnchor';
  brimGripAnchor.position.set(0.0, yMid, 0.156);
  base.group.add(brimGripAnchor);

  const brimFrame = {
    anchorLocal: brimGripAnchor.position.clone(),
    normalLocal,
    inwardLocal,
    outwardLocal,
    tiltQ,
    yTop,
    yBot,
    yMid,
    thickness,
  };

  return {
    ...base,
    brimGripAnchor,
    brimFrame,
    sampleBrimSurface,
    isInsideCrown,
    dispose() {
      base.dispose();
      disposables.forEach(d => d.dispose && d.dispose());
    },
  };
}
