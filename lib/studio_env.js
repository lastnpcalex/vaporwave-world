// Shared Atelier WebGPU Studio Look-Dev Substrate
// Single source of truth for Studio Softbox HDRI, backdrops, Heat Wave Quatro PBR shaders,
// and accurate per-frame WebGPU draw-call tracking across prop_lab.html and character_lab.js.

export const STUDIO_BACKDROPS = {
  Light: 0xeff2f6,
  'Neutral Gray': 0xc8cdd6,
  Studio: 0x141722,
  Dark: 0x07080d,
};

/**
 * Build calibrated Studio Softbox HDRI PMREM texture for optical mirrors, translucent
 * polycarbonate, eyes, and matte NPC clay without blowing out specular highlights.
 */
export function buildStudioSoftboxEnv(renderer, THREE) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x10131c);

  const addBox = (pos, rot, scale, rgb, intensity) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(rgb[0] * intensity, rgb[1] * intensity, rgb[2] * intensity),
        side: THREE.DoubleSide,
      })
    );
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.scale.set(...scale);
    envScene.add(m);
  };

  // Overhead studio softbox
  addBox([0, 6.0, 1.0], [Math.PI / 2, 0, 0], [6.8, 3.6, 1], [1.0, 0.98, 0.98], 3.2);
  // Front-left key softbox strip (clean vertical specular sweep across curved shield)
  addBox([-5.0, 2.2, 4.6], [0, Math.PI / 3.5, 0], [1.4, 5.2, 1], [0.90, 0.95, 1.0], 4.2);
  // Front-right aqua-violet fill strip (balanced so front ortho lens stays deep Ultra Violet)
  addBox([5.6, 1.6, 4.0], [0, -Math.PI / 3.0, 0], [1.1, 4.2, 1], [0.58, 0.88, 1.0], 2.4);
  // Upper-front subtle violet dichroic bounce band
  addBox([0.0, 3.6, 6.2], [0.42, 0, 0], [5.2, 1.2, 1], [0.55, 0.16, 0.95], 1.5);
  // Back-left violet/magenta rim accent
  addBox([-3.5, 2.5, -5.0], [0, -Math.PI / 5, 0], [4.5, 3.2, 1], [0.75, 0.25, 1.0], 2.8);
  // Soft neutral floor bounce
  addBox([0, -4.5, 0], [-Math.PI / 2, 0, 0], [14.0, 14.0, 1], [0.45, 0.48, 0.55], 0.85);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.015);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Classify and configure calibrated Heat Wave Visual Quatro (Aqua Frost) WebGPU materials.
 * Returns the matched role string, or null if this mesh/material is not a Quatro part.
 */
export function applyQuatroPBR(m, nameHint, { envScale = 1.0, transmission = true } = {}) {
  const nm = String(nameHint || '').toLowerCase();
  const prevTrans = m.transmission || 0;
  const prevTransparent = !!m.transparent;
  if (/quatro_lens|shield_lens|mirror_lens|lens_front/.test(nm)) {
    m.color.setHex(m.map ? 0xd2b0ff : 0x5c14c8);
    m.roughness = 0.028;
    m.metalness = 0.70;
    m.clearcoat = 1.0;
    m.clearcoatRoughness = 0.02;
    m.iridescence = 0.74;
    m.iridescenceIOR = 1.46;
    m.iridescenceThicknessRange = [290, 490];
    m.envMapIntensity = 1.25 * envScale;
    return 'quatro_lens';
  }
  if (/quatro_side_shield|side_shield/.test(nm)) {
    m.color.setHex(0x5212a8);
    m.roughness = 0.16;
    m.metalness = 0.06;
    m.clearcoat = 0.95;
    m.clearcoatRoughness = 0.06;
    if (transmission) {
      m.transmission = 0.16;
      m.transparent = false;
      m.opacity = 1.0;
    } else {
      m.transmission = 0;
      m.transparent = true;
      m.opacity = 0.84;
    }
    m.depthWrite = true;
    m.thickness = 0.006;
    m.ior = 1.52;
    m.attenuationColor.setHex(0x380878);
    m.attenuationDistance = 0.012;
    m.envMapIntensity = 1.25 * envScale;
    if (prevTrans !== m.transmission || prevTransparent !== m.transparent) m.needsUpdate = true;
    return 'quatro_side_shield';
  }
  if (/quatro_grip|purple_hytrel|purple_nose|grip|rubber/.test(nm)) {
    m.color.setHex(0x5c18b8);
    m.roughness = 0.80;
    m.metalness = 0.0;
    m.clearcoat = 0.0;
    return 'quatro_grip';
  }
  if (/quatro_black|bridge_bar|black_hinge|z87/.test(nm)) {
    m.color.setHex(0x14171d);
    m.roughness = 0.50;
    m.metalness = 0.16;
    return 'quatro_black';
  }
  if (/quatro_pin|front_pin|pin|rivet/.test(nm)) {
    m.color.setHex(0x0b0d11);
    m.roughness = 0.20;
    m.metalness = 0.92;
    return 'quatro_pin';
  }
  if (/quatro_emblem|palm_emblem|emblem|logo/.test(nm)) {
    m.roughness = 0.25;
    m.metalness = 0.15;
    m.clearcoat = 0.60;
    return 'quatro_emblem';
  }
  if (/quatro_aqua|aqua_frame|aqua_temple|aqua_frost/.test(nm)) {
    m.color.setHex(0x0ed8e2);
    m.roughness = 0.21;
    m.metalness = 0.0;
    m.clearcoat = 0.85;
    m.clearcoatRoughness = 0.12;
    if (transmission) {
      m.transmission = 0.20;
      m.transparent = false;
      m.opacity = 1.0;
    } else {
      m.transmission = 0;
      m.transparent = true;
      m.opacity = 0.88;
    }
    m.depthWrite = true;
    m.thickness = 0.012;
    m.ior = 1.54;
    m.attenuationColor.setHex(0x00b4c2);
    m.attenuationDistance = 0.014;
    m.envMapIntensity = 1.25 * envScale;
    if (prevTrans !== m.transmission || prevTransparent !== m.transparent) m.needsUpdate = true;
    return 'quatro_aqua';
  }
  return null;
}

const COMPAT_STORAGE_KEY = 'atelier_webgpu_compat';

function normalizeCompatToken(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === '1' || s === 'true' || s === 'on' || s === 'safe' || s === 'compat' || s === 'off_refraction') return 'on';
  if (s === '0' || s === 'false' || s === 'off' || s === 'hq' || s === 'full') return 'off';
  if (s === 'auto') return 'auto';
  return '';
}

/** Read manual WebGPU compat mode override ('on' | 'off' | 'auto') from URL query or localStorage. */
export function getCompatPref() {
  try {
    const q = new URLSearchParams(location.search);
    const qCompat = normalizeCompatToken(q.get('compat'));
    if (qCompat) return qCompat;
    const qRefr = String(q.get('refraction') || '').trim().toLowerCase();
    if (qRefr === 'off' || qRefr === '0' || qRefr === 'false') return 'on';
    if (qRefr === 'on' || qRefr === '1' || qRefr === 'true') return 'off';
    if (qRefr === 'auto') return 'auto';
    const stored = normalizeCompatToken(localStorage.getItem(COMPAT_STORAGE_KEY));
    if (stored) return stored;
  } catch (e) { /* storage disabled */ }
  return 'auto';
}

/** Persist manual WebGPU compat mode ('on' | 'off' | 'auto') to localStorage. */
export function setCompatPref(mode) {
  const norm = normalizeCompatToken(mode) || 'auto';
  try {
    if (norm === 'auto') localStorage.removeItem(COMPAT_STORAGE_KEY);
    else localStorage.setItem(COMPAT_STORAGE_KEY, norm);
  } catch (e) { /* storage disabled */ }
  return norm;
}

/**
 * Inspect the active WebGPU adapter and decide whether mid-pass framebuffer-copy transmission
 * should be disabled in favor of alpha-blended translucent shading (integrated/TBDR/software GPUs).
 */
export async function detectWebGPUProfile(renderer) {
  const pref = getCompatPref();
  const isWebGPU = !!renderer?.backend?.isWebGPUBackend;
  if (!isWebGPU) {
    return {
      compat: false,
      autoCompat: false,
      pref,
      reason: 'webgl-fallback',
      adapter: null,
    };
  }

  let adapterObj = renderer.backend?.adapter || null;
  if (!adapterObj && navigator.gpu?.requestAdapter) {
    try { adapterObj = await navigator.gpu.requestAdapter(); } catch (e) { /* ignore */ }
  }
  let info = null;
  try {
    info = adapterObj?.info || (adapterObj?.requestAdapterInfo ? await adapterObj.requestAdapterInfo() : null);
  } catch (e) { /* ignore */ }

  const vendor = String(info?.vendor || '').toLowerCase();
  const architecture = String(info?.architecture || '').toLowerCase();
  const description = String(info?.description || '').toLowerCase();
  const isFallback = Boolean(
    info?.isFallbackAdapter ||
    adapterObj?.isFallbackAdapter ||
    /swiftshader|warp|basic render|llvmpipe/.test(`${vendor} ${description}`)
  );
  const isMobile = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || '');

  // Chrome sanitizes description/device to ""; only discrete NVIDIA (non-fallback, desktop)
  // reliably handles MSAA HalfFloat PassNode -> copyFramebufferToTexture -> mipmaps -> loadOp:'load'.
  let autoCompat = true;
  let autoReason = `gpu:${vendor || 'unknown'}`;
  if (isFallback) {
    autoReason = 'fallback-adapter';
  } else if (isMobile) {
    autoReason = 'mobile-tbdr';
  } else if (vendor === 'nvidia') {
    autoCompat = false;
    autoReason = architecture ? `nvidia:${architecture}` : 'nvidia';
  }

  const compat = pref === 'on' ? true : pref === 'off' ? false : autoCompat;
  const reason = pref === 'on' ? 'manual-on' : pref === 'off' ? 'manual-off' : autoReason;
  return {
    compat,
    autoCompat,
    pref,
    reason,
    adapter: { vendor, architecture, isFallback },
  };
}

/**
 * Clamp or restore native glTF transmission on non-Quatro materials when compat mode toggles.
 */
export function applyCompatMaterialState(m, compat) {
  if (!m) return;
  if (m.userData.origTransmission === undefined) {
    m.userData.origTransmission = Number(m.transmission || 0);
    m.userData.origTransparent = Boolean(m.transparent);
    m.userData.origOpacity = m.opacity !== undefined ? Number(m.opacity) : 1.0;
  }
  const origT = m.userData.origTransmission;
  if (!(origT > 0)) return;
  const prevTrans = m.transmission || 0;
  const prevTransparent = !!m.transparent;
  if (compat) {
    m.transmission = 0;
    m.transparent = true;
    m.opacity = Math.min(m.userData.origOpacity, Math.max(0.28, 1.0 - origT * 0.72));
  } else {
    m.transmission = origT;
    m.transparent = m.userData.origTransparent;
    m.opacity = m.userData.origOpacity;
  }
  if (prevTrans !== m.transmission || prevTransparent !== m.transparent) {
    m.needsUpdate = true;
  }
}

/**
 * Track true per-frame draw calls and triangles in Three.js WebGPU (where renderer.info.render.calls
 * accumulates across frames unless delta-sampled).
 */
export function createFrameCallTracker() {
  let prevCalls = 0;
  let lastFrameCalls = 0;
  return {
    sample(renderer) {
      const cur = renderer.info?.render?.calls ?? 0;
      if (cur >= prevCalls) {
        const delta = cur - prevCalls;
        if (delta > 0) lastFrameCalls = delta;
      } else {
        lastFrameCalls = cur;
      }
      prevCalls = cur;
      return lastFrameCalls;
    },
    get calls() {
      return lastFrameCalls;
    },
  };
}
