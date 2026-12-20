// Atelier · Interactive WebGPU Navigable Vaporwave Wireframe World + Cyberpunk 2077-Style Photo Mode
// - True 3D-depth anatomical CGI wireframe skin (Albedo + Engraved Normal + Cavity ORM) + UE 5.9 Idle/Walk/Run/Jump mocap
// - 5-Bone Spring-Physics Wobbling Santa Hat GLB + Major Kong Cowboy Hat Inventory
// - Cyberpunk Photo Mode: Pause/Play freeze, Free Camera (FOV/Zoom/Roll/Collision-Off/1st-3rd/WASD Pan), DOF, Exposure/Contrast/Vignette,
//   Preset Slots, OG PFP Neon Rings, Mouse-Draggable AA Metallic Text, 3 Tomahawk Modes (Off / Mounted / Full Yeehaw!), & Tomahawk Hat!
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { pass, screenUV } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import { applyQuatroPBR, applyCompatMaterialState, detectWebGPUProfile, createFrameCallTracker } from './lib/studio_env.js';
import { createHatInventory, HAT_CATALOG } from './lib/hat_inventory.js';
import { createWebGPUTomahawk, createWebGPUCowboyHat } from './lib/kong_webgpu.js';
import { drawMetallicLettering, drawFrameGuides, drawPfpRing, DEFAULT_CAPTION } from './lib/metallic_lettering.js';
import { createAcidburnPostStack } from './lib/acidburn_filters.js';

const {
  Fn,
  abs,
  attribute,
  cameraPosition,
  clamp,
  color,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  mx_fractal_noise_float,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  time,
  uniform,
  vec2,
  vec3,
  vec4,
} = TSL;

const $ = id => document.getElementById(id);
const errors = [];
const logErr = (kind, msg) => {
  errors.push(`[${kind}] ${msg}`);
  const el = $('err');
  if (el) el.textContent = errors.slice(-5).join('\n');
};
window.addEventListener('error', e => logErr('error', e.message));
window.addEventListener('unhandledrejection', e => logErr('promise', String(e.reason?.stack || e.reason)));

const params = new URLSearchParams(location.search);
const MODEL_URL = params.get('model') || 'models/characters/lastnpc_canvasalex.glb';

// ---------- Dynamic Weather, Day/Night & Photo Mode Post Uniforms ----------
const uWetness = uniform(0.22);
const uRainIntensity = uniform(0.0);
const uNight = uniform(0.0);
const uSunElev = uniform(0.135);
const uMoonElev = uniform(-0.22);
const uContrast = uniform(1.0);
const uVignette = uniform(0.0);
const uDofAperture = uniform(0.0);

// ---------- Deterministic Terrain Height Function ----------
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbmRidged(x, z) {
  let sum = 0;
  let amp = 0.56;
  let freq = 1.0;
  for (let i = 0; i < 4; i++) {
    const n = valueNoise2D(x * freq, z * freq);
    const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += ridge * ridge * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

function smoothstepJS(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function evalTerrainHeight(x, z) {
  const corridorHalfW = 14.0 + 4.0 * Math.sin(z * 0.042);
  const sideMask = smoothstepJS(corridorHalfW, corridorHalfW + 24.0, Math.abs(x));
  const backRidgeMask = smoothstepJS(-50.0, -96.0, z) * (1.0 - 0.55 * smoothstepJS(16.0, 0.0, Math.abs(x)));
  const frontRimMask = smoothstepJS(34.0, 74.0, z);
  const env = Math.max(sideMask, backRidgeMask * 0.94, frontRimMask * 0.72);
  if (env <= 0.0001) return 0.0;

  const r1 = fbmRidged(x * 0.023 + 3.1, z * 0.023 - 1.7);
  const r2 = fbmRidged(x * 0.055 - 7.4, z * 0.055 + 4.2);
  const raw = Math.pow(r1 * 0.78 + r2 * 0.28, 1.38) * 35.0;
  return raw * env;
}

// ---------- Renderer & Optical HDR RenderPipeline + Acidburn Post Stack ----------
const canvas = $('view');
const overlayCanvas = $('letteringOverlay');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();

const BACKEND = renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2 (FALLBACK)';
const compatProfile = await detectWebGPUProfile(renderer);
const ADAPTER = compatProfile.adapter;
const compatMode = compatProfile.compat;

const badge = $('backendBadge');
if (badge) {
  badge.textContent = BACKEND;
  badge.className = BACKEND === 'WebGPU' ? 'badge' : 'badge bad';
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050312);
const sceneFog = new THREE.FogExp2(0x280a3d, 0.0064);
scene.fog = sceneFog;

const camera = new THREE.PerspectiveCamera(44, innerWidth / Math.max(1, innerHeight), 0.05, 520);
const callTracker = createFrameCallTracker();

const pipeline = new THREE.RenderPipeline(renderer);
const scenePass = pass(scene, camera);
const colTex = scenePass.getTextureNode('output');
const bloomNode = bloom(colTex, 0.24, 0.36, 1.35);

const opticalPostNode = Fn(() => {
  const uv = screenUV;
  const centered = uv.sub(0.5);
  const r2 = dot(centered, centered);

  // Subtle radial CA + Photo Mode radial aperture bokeh DOF
  const caShift = centered.mul(r2.mul(0.0038));
  const rCh = colTex.sample(clamp(uv.add(caShift), vec2(0.001), vec2(0.999))).r;
  const gCh = colTex.sample(uv).g;
  const bCh = colTex.sample(clamp(uv.sub(caShift), vec2(0.001), vec2(0.999))).b;
  let col = vec3(rCh, gCh, bCh);

  // Radial Portrait DOF blur when uDofAperture > 0
  const dofRad = smoothstep(float(0.05), float(0.42), r2).mul(uDofAperture).mul(0.0075);
  const d1 = colTex.sample(clamp(uv.add(vec2(dofRad, dofRad.mul(0.5))), vec2(0.001), vec2(0.999))).rgb;
  const d2 = colTex.sample(clamp(uv.add(vec2(dofRad.negate(), dofRad.mul(0.5))), vec2(0.001), vec2(0.999))).rgb;
  const d3 = colTex.sample(clamp(uv.add(vec2(dofRad.mul(0.5), dofRad.negate())), vec2(0.001), vec2(0.999))).rgb;
  const d4 = colTex.sample(clamp(uv.add(vec2(dofRad.mul(-0.5), dofRad.negate())), vec2(0.001), vec2(0.999))).rgb;
  const dofBlur = d1.add(d2).add(d3).add(d4).mul(0.25);
  col = mix(col, dofBlur, smoothstep(float(0.05), float(0.40), r2).mul(uDofAperture));

  // Horizontal anamorphic streaks + warm film halation
  const s1L = colTex.sample(clamp(uv.add(vec2(-0.0045, 0.0)), vec2(0.001), vec2(0.999))).rgb;
  const s1R = colTex.sample(clamp(uv.add(vec2(0.0045, 0.0)), vec2(0.001), vec2(0.999))).rgb;
  const s2L = colTex.sample(clamp(uv.add(vec2(-0.012, 0.0)), vec2(0.001), vec2(0.999))).rgb;
  const s2R = colTex.sample(clamp(uv.add(vec2(0.012, 0.0)), vec2(0.001), vec2(0.999))).rgb;
  const s3L = colTex.sample(clamp(uv.add(vec2(-0.024, 0.0)), vec2(0.001), vec2(0.999))).rgb;
  const s3R = colTex.sample(clamp(uv.add(vec2(0.024, 0.0)), vec2(0.001), vec2(0.999))).rgb;

  const bright1 = max(s1L.add(s1R).mul(0.5).sub(1.18), vec3(0.0));
  const bright2 = max(s2L.add(s2R).mul(0.5).sub(1.28), vec3(0.0));
  const bright3 = max(s3L.add(s3R).mul(0.5).sub(1.38), vec3(0.0));

  const streak = bright1.mul(0.09).add(bright2.mul(0.065)).add(bright3.mul(0.04));
  col = col.add(streak.mul(vec3(0.86, 0.96, 1.12)));

  const hU = colTex.sample(clamp(uv.add(vec2(0.0, 0.004)), vec2(0.001), vec2(0.999))).rgb;
  const hD = colTex.sample(clamp(uv.add(vec2(0.0, -0.004)), vec2(0.001), vec2(0.999))).rgb;
  const halLuma = max(dot(bright1.add(max(hU.add(hD).mul(0.5).sub(1.28), vec3(0.0))), vec3(0.25, 0.5, 0.25)), float(0.0));
  const halTint = mix(vec3(1.0, 0.24, 0.07), vec3(0.28, 0.72, 1.0), uNight);
  col = col.add(halTint.mul(halLuma.mul(0.08)));

  col = col.add(bloomNode.rgb);

  // Photo Mode Contrast + Vignette
  col = max(col.sub(0.5).mul(uContrast).add(0.5), vec3(0.0));
  const vig = float(1.0).sub(r2.mul(uVignette.mul(2.4)));
  col = col.mul(clamp(vig, float(0.15), float(1.0)));

  // Blue-noise / IGN dithering
  const px = uv.mul(vec2(1280.0, 720.0));
  const ign = fract(float(52.9829189).mul(fract(dot(px, vec2(0.06711056, 0.00583715)))));
  col = max(col.add(ign.sub(0.5).div(220.0)), vec3(0.0));

  return vec4(col, float(1.0));
})();

pipeline.outputNode = opticalPostNode;
const postFx = createAcidburnPostStack(THREE, TSL, pipeline, opticalPostNode);

// ---------- Rich Synthwave PMREM Environment (IBL) ----------
function buildRichSynthwaveEnv(r) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x08041a);
  const addPlate = (pos, rot, scale, hex, intensity) => {
    const c = new THREE.Color(hex).multiplyScalar(intensity);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.scale.set(...scale);
    envScene.add(m);
  };
  addPlate([0, 2.0, -6.5], [0, 0, 0], [4.6, 2.4, 1], 0xff7842, 2.1);
  addPlate([0, 0.35, -6.2], [0, 0, 0], [18.0, 2.0, 1], 0xdc1aa8, 1.7);
  addPlate([-6.2, 0.5, 0], [0, Math.PI / 2, 0], [16.0, 2.0, 1], 0x7b1eff, 1.5);
  addPlate([6.2, 0.5, 0], [0, -Math.PI / 2, 0], [16.0, 2.0, 1], 0x16d4ff, 1.65);
  addPlate([0, 1.2, 6.2], [0, Math.PI, 0], [14.0, 2.4, 1], 0x4898f2, 1.2);
  addPlate([0, 6.4, 0], [Math.PI / 2, 0, 0], [14.0, 14.0, 1], 0x162268, 1.1);
  addPlate([0, -5.2, 0], [-Math.PI / 2, 0, 0], [16.0, 16.0, 1], 0x053a54, 0.85);

  const pmrem = new THREE.PMREMGenerator(r);
  const rt = pmrem.fromScene(envScene, 0.015);
  pmrem.dispose();
  return rt.texture;
}

scene.environment = buildRichSynthwaveEnv(renderer);
scene.environmentIntensity = 0.58;

// ---------- Lighting ----------
try { THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init()); } catch (e) { logErr('ltc', e.message); }

const hemiLight = new THREE.HemisphereLight(0xff7ec8, 0x0d223e, 0.62);
scene.add(hemiLight);

const celestialLight = new THREE.DirectionalLight(0xff8e62, 0.85);
celestialLight.position.set(0, 18, -56);
scene.add(celestialLight);

const charLightRig = new THREE.Group();
scene.add(charLightRig);

const keyLight = new THREE.RectAreaLight(0xf6f8ff, 5.2, 1.4, 1.4);
keyLight.position.set(-1.1, 2.1, 1.8);
keyLight.lookAt(0, 1.2, 0);
charLightRig.add(keyLight);

const fillLight = new THREE.RectAreaLight(0x48d8ff, 2.5, 1.6, 1.5);
fillLight.position.set(1.5, 1.3, 1.2);
fillLight.lookAt(0, 1.1, 0);
charLightRig.add(fillLight);

const rimLight = new THREE.RectAreaLight(0xff2ad6, 5.8, 0.75, 1.8);
rimLight.position.set(-0.75, 1.9, -1.6);
rimLight.lookAt(0, 1.2, 0);
charLightRig.add(rimLight);

function makeWetAsphaltBumpTex(size = 256) {
  const data = new Uint8Array(size * size * 4);
  let seed = 41923;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 16) / 65536;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const seam = (x < 2 || y < 2) ? 0.12 : 0.56;
      const grain = 0.16 * Math.sin(x * 0.45 + y * 0.25) + 0.12 * Math.cos(y * 0.52 - x * 0.31) + 0.24 * (rand() - 0.5);
      const b = Math.round(Math.max(0, Math.min(1, seam + grain)) * 255);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(96, 96);
  tex.needsUpdate = true;
  return tex;
}

// ---------- High-Craft Vaporwave World ----------
function createVaporwaveWorld() {
  const worldGroup = new THREE.Group();
  worldGroup.name = 'VaporwaveWorld';

  const skyGeo = new THREE.SphereGeometry(290, 48, 32);
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  skyMat.colorNode = Fn(() => {
    const d = normalize(positionLocal);
    const elev = clamp(d.y, float(-0.2), float(1.0));

    const zenith = mix(color(0x05051c), color(0x01020a), uNight);
    const midSky = mix(color(0x1c0a3e), color(0x060922), uNight);
    const lowSky = mix(color(0x5a1068), color(0x11153e), uNight);
    const horizon = mix(color(0xd6228e), color(0x1e2c5c), uNight);

    let sky = mix(horizon, lowSky, smoothstep(float(0.0), float(0.11), elev));
    sky = mix(sky, midSky, smoothstep(float(0.09), float(0.32), elev));
    sky = mix(sky, zenith, smoothstep(float(0.28), float(0.75), elev));

    const mwCoord = d.x.mul(0.7).add(d.y.mul(0.55)).sub(d.z.mul(0.45));
    const mwBand = exp(mwCoord.mul(mwCoord).mul(-12.0));
    const mwNoise = clamp(mx_fractal_noise_float(d.mul(6.5)).mul(0.5).add(0.5), float(0.0), float(1.0));
    sky = sky.add(mix(color(0x3a2088), color(0x18b8ff), mwNoise).mul(mwBand.mul(mwNoise).mul(0.30).mul(uNight).mul(smoothstep(float(0.06), float(0.24), elev))));

    const cloudCoord = vec3(d.x.mul(5.2), d.y.mul(13.0), d.z.mul(5.2).add(time.mul(0.012)));
    const cloudN = clamp(mx_fractal_noise_float(cloudCoord).mul(0.5).add(0.5), float(0.0), float(1.0));
    const cloudBand = smoothstep(float(0.04), float(0.18), elev).mul(float(1.0).sub(smoothstep(float(0.24), float(0.50), elev)));
    sky = mix(sky, mix(color(0xff46b8), color(0x3668c8), uNight), smoothstep(float(0.48), float(0.84), cloudN).mul(cloudBand).mul(mix(float(0.30), float(0.16), uNight)));

    const starGrid = floor(d.mul(185.0));
    const starRnd = fract(sin(dot(starGrid, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
    const starCell = fract(d.mul(185.0)).sub(0.5);
    const starCore = smoothstep(float(0.22), float(0.03), length(starCell)).mul(smoothstep(mix(float(0.986), float(0.972), uNight), float(0.998), starRnd));
    const twinkle = float(0.72).add(float(0.28).mul(sin(time.mul(2.1).add(starRnd.mul(62.0)))));
    sky = sky.add(color(0xdcf6ff).mul(starCore.mul(smoothstep(float(0.08), float(0.26), elev)).mul(twinkle).mul(mix(float(1.5), float(2.6), uNight))));

    // Sophisticated Vaporwave Sun
    const sunDir = normalize(vec3(0.0, uSunElev, -1.0));
    const sunVis = smoothstep(float(-0.10), float(0.04), uSunElev);
    const angSun = max(float(0.0), float(1.0).sub(clamp(dot(d, sunDir), float(-1.0), float(1.0))));
    const sunRad = float(0.0052);
    const sunDisc = smoothstep(sunRad, sunRad.mul(0.88), angSun);
    const sunR = clamp(pow(angSun.div(sunRad), float(0.5)), float(0.0), float(1.0));
    const limb = pow(max(float(0.0), float(1.0).sub(sunR.mul(sunR))), float(0.42));
    const sunRelY = clamp(d.y.sub(uSunElev.sub(0.095)).div(0.195), float(0.0), float(1.0));
    const bandCoord = sunRelY.mul(11.0);
    const fwBand = max(fwidth(bandCoord), float(0.02));
    const cutGap = mix(float(0.46), float(0.0), smoothstep(float(0.0), float(0.58), sunRelY));
    const stripeMask = smoothstep(cutGap, cutGap.add(fwBand.mul(1.6)), fract(bandCoord));

    const plasma = clamp(mx_fractal_noise_float(vec3(d.x.mul(18.0), d.y.mul(28.0).sub(time.mul(0.35)), float(0.0))).mul(0.5).add(0.5), float(0.0), float(1.0));
    let sunGrad = mix(color(0xff106e), color(0xff5a22), smoothstep(float(0.05), float(0.42), sunRelY));
    sunGrad = mix(sunGrad, color(0xffc438), smoothstep(float(0.38), float(0.75), sunRelY));
    sunGrad = mix(sunGrad, color(0xfff9d8), smoothstep(float(0.70), float(1.0), sunRelY).mul(limb));
    const sunCol = sunGrad.mul(mix(float(0.88), float(1.16), plasma)).mul(mix(float(1.6), float(2.8), limb));

    const radialTheta = pow(angSun, float(0.5));
    const coronaRing = exp(pow(radialTheta.sub(0.165), float(2.0)).mul(-240.0));
    const spectralPhase = radialTheta.mul(52.0);
    const mieSpectral = vec3(sin(spectralPhase).mul(0.5).add(0.5), sin(spectralPhase.add(2.09)).mul(0.5).add(0.5), sin(spectralPhase.add(4.18)).mul(0.5).add(0.5));
    const sunHalo = exp(angSun.mul(-85.0)).mul(0.85).add(exp(angSun.mul(-16.0)).mul(0.26));
    sky = sky.add(color(0xff429e).mul(sunHalo.mul(sunVis)));
    sky = sky.add(mieSpectral.mul(coronaRing.mul(0.11).mul(sunVis)));
    sky = mix(sky, sunCol, sunDisc.mul(stripeMask).mul(sunVis));

    // Stylized Cratered Vaporwave Moon
    const moonDir = normalize(vec3(0.06, uMoonElev, -1.0));
    const moonVis = smoothstep(float(-0.08), float(0.04), uMoonElev);
    const angMoon = max(float(0.0), float(1.0).sub(clamp(dot(d, moonDir), float(-1.0), float(1.0))));
    const moonRad = float(0.0042);
    const moonDisc = smoothstep(moonRad, moonRad.mul(0.90), angMoon);
    const mx = d.x.sub(moonDir.x).mul(10.9);
    const my = d.y.sub(moonDir.y).mul(10.9);
    const mUV = vec2(mx, my);
    const moonR = clamp(length(mUV), float(0.0), float(1.0));
    const moonZ = pow(max(float(0.0), float(1.0).sub(moonR.mul(moonR))), float(0.5));

    const crater = (cx, cy, rad) => {
      const distC = length(mUV.sub(vec2(cx, cy)));
      const basin = float(1.0).sub(smoothstep(float(rad * 0.72), float(rad), distC));
      const rim = smoothstep(float(rad * 0.78), float(rad * 0.96), distC).mul(float(1.0).sub(smoothstep(float(rad * 0.96), float(rad * 1.15), distC)));
      return vec2(basin, rim);
    };
    const c1 = crater(-0.28, 0.24, 0.24);
    const c2 = crater(0.32, 0.12, 0.19);
    const c3 = crater(-0.06, -0.22, 0.28);
    const c4 = crater(0.24, -0.34, 0.14);
    const c5 = crater(-0.46, -0.10, 0.13);
    const c6 = crater(0.08, 0.44, 0.12);
    const totalBasin = clamp(c1.x.add(c2.x).add(c3.x).add(c4.x).add(c5.x).add(c6.x), float(0.0), float(1.0));
    const totalRim = clamp(c1.y.add(c2.y).add(c3.y).add(c4.y).add(c5.y).add(c6.y), float(0.0), float(1.0));

    const mLit = smoothstep(float(-0.18), float(0.75), dot(normalize(vec3(mx, my, moonZ)), normalize(vec3(0.55, 0.35, 0.75))));
    let moonBase = mix(color(0x283668), color(0xbce8ff), mLit);
    moonBase = mix(moonBase, color(0x1b244e), totalBasin.mul(0.46)).add(color(0xd8f8ff).mul(totalRim.mul(0.42).mul(mLit)));
    const moonCol = moonBase.mul(1.55).add(color(0x30f2ff).mul(pow(moonR, float(3.2)).mul(1.65)));

    const moonRelY = clamp(my.mul(0.5).add(0.5), float(0.0), float(1.0));
    const mCut = mix(float(0.34), float(0.0), smoothstep(float(0.0), float(0.38), moonRelY));
    const mStripe = smoothstep(mCut, mCut.add(0.08), fract(moonRelY.mul(12.0)));
    const moonHalo = exp(angMoon.mul(-105.0)).mul(0.68).add(exp(angMoon.mul(-20.0)).mul(0.24));
    const moonbow = exp(pow(pow(angMoon, float(0.5)).sub(0.145), float(2.0)).mul(-280.0));
    sky = sky.add(color(0x3ec8ff).mul(moonHalo.mul(moonVis))).add(color(0x98dcff).mul(moonbow.mul(0.13).mul(moonVis)));
    sky = mix(sky, moonCol, moonDisc.mul(mStripe).mul(moonVis));

    return sky;
  })();
  worldGroup.add(new THREE.Mesh(skyGeo, skyMat));

  // Single Unified 2.0m Grid Terrain
  const size = 280;
  const segs = 140;
  const indexedGeo = new THREE.PlaneGeometry(size, size, segs, segs);
  indexedGeo.rotateX(-Math.PI * 0.5);
  const iPos = indexedGeo.attributes.position;
  for (let i = 0; i < iPos.count; i++) iPos.setY(i, evalTerrainHeight(iPos.getX(i), iPos.getZ(i)));
  iPos.needsUpdate = true;
  indexedGeo.computeVertexNormals();

  const terrainGeo = indexedGeo.toNonIndexed();
  indexedGeo.dispose();
  const vCount = terrainGeo.attributes.position.count;
  const baryArr = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i += 3) {
    baryArr[i * 3 + 0] = 1; baryArr[i * 3 + 1] = 0; baryArr[i * 3 + 2] = 0;
    baryArr[(i + 1) * 3 + 0] = 0; baryArr[(i + 1) * 3 + 1] = 1; baryArr[(i + 1) * 3 + 2] = 0;
    baryArr[(i + 2) * 3 + 0] = 0; baryArr[(i + 2) * 3 + 1] = 0; baryArr[(i + 2) * 3 + 2] = 1;
  }
  terrainGeo.setAttribute('aBary', new THREE.BufferAttribute(baryArr, 3));

  const asphaltBump = makeWetAsphaltBumpTex(256);
  const terrainMat = new THREE.MeshPhysicalNodeMaterial({
    metalness: 0.08, roughness: 0.56, clearcoat: 1.0, clearcoatRoughness: 0.08, bumpMap: asphaltBump, bumpScale: 0.018,
  });

  const puddleMaskFn = Fn(() => {
    const wp = positionWorld;
    const flatMask = float(1.0).sub(smoothstep(float(0.05), float(0.60), wp.y));
    const nLarge = mx_fractal_noise_float(vec3(wp.x.mul(0.14), float(0.0), wp.z.mul(0.14))).mul(0.5).add(0.5);
    const nDetail = mx_fractal_noise_float(vec3(wp.x.mul(0.42).add(11.3), float(0.0), wp.z.mul(0.42).sub(5.7))).mul(0.5).add(0.5);
    return smoothstep(float(0.52), float(0.70), clamp(nLarge.mul(0.68).add(nDetail.mul(0.32)), float(0.0), float(1.0))).mul(flatMask).mul(uWetness);
  });

  const specOcclusionFn = Fn(() => {
    const wp = positionWorld;
    const seamAO = smoothstep(float(0.0), float(0.045), min(abs(fract(wp.x.mul(0.5)).sub(0.5)), abs(fract(wp.z.mul(0.5)).sub(0.5))));
    return mix(float(0.45), float(1.0), seamAO).mul(smoothstep(float(0.0), float(2.5), wp.y).mul(0.25).add(0.75));
  });

  terrainMat.colorNode = Fn(() => {
    const wp = positionWorld;
    const puddle = puddleMaskFn();
    const concreteVar = clamp(mx_fractal_noise_float(vec3(wp.x.mul(0.55), float(0.0), wp.z.mul(0.55))).mul(0.5).add(0.5), float(0.0), float(1.0));
    const dryAsphalt = mix(color(0x0c081e), color(0x181230), concreteVar);
    return mix(mix(dryAsphalt.mul(mix(float(1.0), float(0.55), uWetness)), dryAsphalt.mul(0.44), puddle), color(0x070314), smoothstep(float(0.15), float(1.8), wp.y));
  })();

  terrainMat.roughnessNode = Fn(() => {
    const wp = positionWorld;
    const puddle = puddleMaskFn();
    const micro = clamp(mx_fractal_noise_float(vec3(wp.x.mul(1.8), float(0.0), wp.z.mul(1.8))).mul(0.5).add(0.5), float(0.0), float(1.0));
    const baseGround = mix(mix(float(0.56), float(0.76), micro), mix(float(0.42), float(0.58), micro), uWetness);
    return mix(mix(baseGround, float(0.055), puddle), mix(float(0.68), float(0.86), micro), smoothstep(float(0.2), float(2.2), wp.y));
  })();

  terrainMat.clearcoatNode = Fn(() => mix(float(0.02), float(0.92), puddleMaskFn()).mul(specOcclusionFn()))();
  terrainMat.clearcoatRoughnessNode = Fn(() => mix(float(0.50), float(0.045), puddleMaskFn()))();
  terrainMat.metalnessNode = Fn(() => {
    const wp = positionWorld;
    const track = float(1.0).sub(smoothstep(float(0.0), float(0.04), min(abs(fract(wp.x.mul(0.5).add(0.5)).sub(0.5)), abs(fract(wp.z.mul(0.5).add(0.5)).sub(0.5)))));
    return mix(float(0.06), float(0.65), track.mul(float(1.0).sub(smoothstep(float(0.1), float(0.9), wp.y))));
  })();

  terrainMat.emissiveNode = Fn(() => {
    const wp = positionWorld;
    const dist = length(wp.xz.sub(cameraPosition.xz));
    const ndotv = clamp(dot(normalize(normalWorld), normalize(cameraPosition.sub(wp))), float(0.0), float(1.0));
    const isMtn = smoothstep(float(0.18), float(0.85), wp.y);
    const puddle = puddleMaskFn();
    const distFade = exp(dist.mul(-0.0105));
    const farWidth = mix(float(1.15), float(2.35), smoothstep(float(18.0), float(120.0), dist));

    const hT = clamp(wp.y.div(24.0), float(0.0), float(1.0));
    const midCol = mix(color(0xff1cb8), color(0x8838ff), uNight);
    let elevCol = mix(color(0x3a1cff), midCol, smoothstep(float(0.02), float(0.45), hT));
    elevCol = mix(elevCol, color(0x00f6ff), smoothstep(float(0.42), float(0.82), hT));
    elevCol = mix(elevCol, mix(color(0xffd6b8), color(0x98f6ff), uNight), smoothstep(float(0.78), float(1.0), hT));

    const scanWave = pow(sin(wp.z.mul(0.14).add(time.mul(1.55))).mul(0.5).add(0.5), float(18.0));
    const bary = attribute('aBary', 'vec3');
    const edgeA3 = smoothstep(vec3(0.0), max(fwidth(bary), vec3(0.0005)).mul(farWidth), bary);
    const baryWire = float(1.0).sub(min(min(edgeA3.x, edgeA3.y), edgeA3.z));

    const isoCoord = wp.y.mul(0.58);
    const isoLine = float(1.0).sub(smoothstep(float(0.0), farWidth, abs(fract(isoCoord.sub(0.5)).sub(0.5)).div(max(fwidth(isoCoord), float(0.002)))));
    const mtnLines = elevCol.mul(max(baryWire.mul(1.15), isoLine.mul(1.30)).mul(isMtn).mul(distFade).mul(float(1.0).add(scanWave.mul(1.45))));

    const fresnel = pow(float(1.0).sub(ndotv), float(3.0));
    const mtnFresnel = mix(color(0x00e8ff), midCol, smoothstep(float(0.1), float(0.7), hT)).mul(fresnel.mul(0.30).mul(isMtn).mul(distFade));

    const coordMajor = wp.xz.mul(0.5);
    const gridMajor = abs(fract(coordMajor.sub(0.5)).sub(0.5)).div(max(fwidth(coordMajor), vec2(0.001)));
    const lineMajor = float(1.0).sub(min(min(gridMajor.x, gridMajor.y), float(1.0)));
    const groundGrid = color(0x00f4ff).mul(lineMajor.mul(2.05).mul(distFade).mul(float(1.0).sub(isMtn)).mul(float(1.0).add(scanWave.mul(0.42))));

    const laneLine = float(1.0).sub(smoothstep(float(0.02), float(0.10), min(abs(wp.x.sub(6.0)), abs(wp.x.add(6.0)))));
    const laneGlow = mix(color(0xff2ad6), color(0x50d8ff), uNight).mul(laneLine.mul(2.3).mul(float(1.0).sub(isMtn)).mul(distFade));

    const filmThick = clamp(mx_fractal_noise_float(vec3(wp.x.mul(0.85), float(0.0), wp.z.mul(0.85))).mul(0.5).add(0.5), float(0.0), float(1.0));
    const iridPhase = ndotv.mul(7.0).add(filmThick.mul(5.5));
    const oilSlick = vec3(sin(iridPhase).mul(0.5).add(0.5), sin(iridPhase.add(2.09)).mul(0.5).add(0.5), sin(iridPhase.add(4.18)).mul(0.5).add(0.5))
      .mul(fresnel.mul(0.065).mul(puddle).mul(exp(dist.mul(-0.04))));

    const dropR = length(fract(wp.xz.mul(0.45)).sub(0.5));
    const rippleGlow = color(0x70e8ff).mul(pow(sin(dropR.mul(36.0).sub(time.mul(6.0))).mul(0.5).add(0.5), float(7.0)).mul(smoothstep(float(0.48), float(0.05), dropR)).mul(puddle).mul(uRainIntensity).mul(0.09).mul(exp(dist.mul(-0.045))));

    const cUV1 = wp.xz.mul(0.72).add(vec2(time.mul(0.10), time.mul(-0.07)));
    const cUV2 = wp.xz.mul(0.95).sub(vec2(time.mul(0.08), time.mul(0.09)));
    const n2 = clamp(mx_fractal_noise_float(vec3(cUV2.x, float(0.0), cUV2.y)).mul(0.5).add(0.5), float(0.001), float(1.0));
    const nR = clamp(mx_fractal_noise_float(vec3(cUV1.x.add(0.035), float(0.0), cUV1.y)).mul(0.5).add(0.5), float(0.001), float(1.0));
    const nG = clamp(mx_fractal_noise_float(vec3(cUV1.x, float(0.0), cUV1.y)).mul(0.5).add(0.5), float(0.001), float(1.0));
    const nB = clamp(mx_fractal_noise_float(vec3(cUV1.x.sub(0.035), float(0.0), cUV1.y)).mul(0.5).add(0.5), float(0.001), float(1.0));
    const caustics = vec3(pow(nR.mul(n2), float(2.4)), pow(nG.mul(n2), float(2.4)), pow(nB.mul(n2), float(2.4))).mul(puddle).mul(0.09).mul(exp(dist.mul(-0.045)));

    const mistDrift = clamp(mx_fractal_noise_float(vec3(wp.x.mul(0.035).add(time.mul(0.04)), wp.y.mul(0.08), wp.z.mul(0.035).sub(time.mul(0.05)))).mul(0.5).add(0.5), float(0.0), float(1.0));
    const mistCol = mix(color(0x6e147c), color(0x162c64), uNight).mul(exp(wp.y.mul(-0.15)).mul(smoothstep(float(24.0), float(110.0), dist)).mul(mix(float(0.7), float(1.35), mistDrift)).mul(0.38));

    return groundGrid.add(mtnLines).add(mtnFresnel).add(laneGlow).add(oilSlick).add(rippleGlow).add(caustics).add(mistCol);
  })();

  worldGroup.add(new THREE.Mesh(terrainGeo, terrainMat));

  // Boulevard Arches
  const archGroup = new THREE.Group();
  const obsidianMat = new THREE.MeshPhysicalNodeMaterial({ color: 0x101122, metalness: 0.90, roughness: 0.20, clearcoat: 0.60, clearcoatRoughness: 0.10, bumpMap: asphaltBump, bumpScale: 0.004 });
  const cyanStripMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0x00f6ff).multiplyScalar(2.6) });
  const pinkStripMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xff2ad6).multiplyScalar(2.6) });
  const pillarGeo = new THREE.BoxGeometry(0.42, 6.2, 0.48);
  const stripGeo = new THREE.BoxGeometry(0.07, 5.8, 0.52);
  const capGeo = new THREE.BoxGeometry(13.2, 0.34, 0.44);
  const capStripGeo = new THREE.BoxGeometry(12.6, 0.07, 0.48);
  [-12, -28, -44].forEach((zPos, idx) => {
    const g = new THREE.Group();
    g.position.set(0, 0, zPos);
    const stripMat = idx % 2 === 0 ? cyanStripMat : pinkStripMat;
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, obsidianMat); p.position.set(sx * 6.3, 3.1, 0); g.add(p);
      const st = new THREE.Mesh(stripGeo, stripMat); st.position.set(sx * 6.08, 3.1, 0); g.add(st);
    }
    const cap = new THREE.Mesh(capGeo, obsidianMat); cap.position.set(0, 6.25, 0); g.add(cap);
    const cst = new THREE.Mesh(capStripGeo, stripMat); cst.position.set(0, 6.08, 0); g.add(cst);
    archGroup.add(g);
  });
  worldGroup.add(archGroup);

  // Rain Streaks
  const rainCount = 420;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(rainCount * 2 * 3);
  const rainSeeds = [];
  for (let i = 0; i < rainCount; i++) {
    const rx = (Math.random() - 0.5) * 30, ry = Math.random() * 14, rz = (Math.random() - 0.5) * 30;
    rainSeeds.push({ x: rx, y: ry, z: rz, spd: 14 + Math.random() * 6 });
    rainPos[i * 6 + 0] = rx; rainPos[i * 6 + 1] = ry; rainPos[i * 6 + 2] = rz;
    rainPos[i * 6 + 3] = rx; rainPos[i * 6 + 4] = ry - 0.48; rainPos[i * 6 + 5] = rz;
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0x8ceeff, transparent: true, opacity: 0.0, depthWrite: false });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  worldGroup.add(rainLines);

  function updateRain(dt, centerPos, intensity) {
    rainLines.visible = intensity > 0.04;
    if (!rainLines.visible) return;
    rainMat.opacity = intensity * 0.42;
    const arr = rainGeo.attributes.position.array;
    for (let i = 0; i < rainCount; i++) {
      const s = rainSeeds[i];
      s.y -= s.spd * dt;
      if (s.y < 0) s.y += 14.0;
      const wx = centerPos.x + s.x, wz = centerPos.z + s.z;
      arr[i * 6 + 0] = wx; arr[i * 6 + 1] = s.y; arr[i * 6 + 2] = wz;
      arr[i * 6 + 3] = wx - 0.04; arr[i * 6 + 4] = s.y - 0.52; arr[i * 6 + 5] = wz;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  scene.add(worldGroup);
  return { worldGroup, updateRain, worldTriangles: segs * segs * 2 + 48 * 32 * 2 + 3 * 6 * 12 };
}

const worldData = createVaporwaveWorld();

// ---------- Anthropic Tomahawk Modes ('off' | 'riding' | 'yeehaw') + Tomahawk Missile Hat ----------
const tomahawkState = {
  mode: 'off',       // 'off' | 'riding' | 'yeehaw'
  missileHat: 'none', // 'none' | 'cowboy' | 'santa'
  missile: null,
  waveHat: null,
  missileCowboy: null,
  missileSanta: null,
  animTime: 0,
};

function ensureTomahawkProps() {
  if (!tomahawkState.missile) {
    tomahawkState.missile = createWebGPUTomahawk({ exhaust: true, showText: true });
    tomahawkState.missile.group.visible = false;
    scene.add(tomahawkState.missile.group);
  }
  if (!tomahawkState.waveHat) {
    tomahawkState.waveHat = createWebGPUCowboyHat({ color: 0x1e1512, bandColor: 0x4b2b18 });
    tomahawkState.waveHat.group.visible = false;
    scene.add(tomahawkState.waveHat.group);
  }
}

async function ensureMissileHat(kind) {
  ensureTomahawkProps();
  if (kind === 'cowboy' && !tomahawkState.missileCowboy) {
    tomahawkState.missileCowboy = createWebGPUCowboyHat({ color: 0x1e1512, bandColor: 0x4b2b18 });
    tomahawkState.missileCowboy.group.position.set(0.0, 0.005, 2.72);
    tomahawkState.missileCowboy.group.rotation.set(0.14, 0.0, 0.04, 'YXZ');
    tomahawkState.missileCowboy.group.scale.setScalar(1.34);
    tomahawkState.missile.group.add(tomahawkState.missileCowboy.group);
  } else if (kind === 'santa' && !tomahawkState.missileSanta) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('models/props/santa_hat_rigged.glb');
    const g = gltf.scene;
    g.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const old = o.material;
      const isCard = /card/i.test(o.name) || /card/i.test(old.name || '');
      o.material = new THREE.MeshPhysicalNodeMaterial({
        color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
        map: old.map || null, normalMap: old.normalMap || null, roughnessMap: old.roughnessMap || null,
        roughness: 0.85, sheen: 0.9, side: THREE.DoubleSide, alphaTest: isCard ? 0.34 : 0.0,
      });
    });
    g.position.set(0.0, 0.012, 2.72);
    g.rotation.set(0.10, 0.0, 0.04, 'YXZ');
    g.scale.setScalar(1.38);
    tomahawkState.missileSanta = g;
    tomahawkState.missile.group.add(g);
  }
  if (tomahawkState.missileCowboy) tomahawkState.missileCowboy.group.visible = (kind === 'cowboy');
  if (tomahawkState.missileSanta) tomahawkState.missileSanta.visible = (kind === 'santa');
}

function setTomahawkMode(mode) {
  tomahawkState.mode = ['off', 'riding', 'yeehaw'].includes(mode) ? mode : 'off';
  const active = tomahawkState.mode !== 'off';
  if (active) ensureTomahawkProps();
  if (tomahawkState.missile) {
    tomahawkState.missile.group.visible = active;
    tomahawkState.missile.setContrail(active);
  }
  if (tomahawkState.waveHat) {
    tomahawkState.waveHat.group.visible = (tomahawkState.mode === 'yeehaw');
  }
  // In Full Yeehaw!, Alex waves the Cowboy Hat overhead so hide worn head hat; in Mounted/Riding, Alex keeps wearing whatever Inventory hat you pick!
  if (tomahawkState.mode === 'yeehaw') {
    hatInventory.equip('none');
    syncInventoryUI();
  }
  if (player.mixer && tomahawkState.mode === 'off') {
    for (const [k, a] of Object.entries(player.actions)) {
      a.setEffectiveWeight(k === 'Idle' ? 1.0 : 0.0);
    }
    player.mixer.update(0.016);
  }
  document.querySelectorAll('#studioPanel [data-toma]').forEach(b => b.classList.toggle('on', b.dataset.toma === tomahawkState.mode));
}

function setTomahawkHat(kind) {
  tomahawkState.missileHat = ['none', 'cowboy', 'santa'].includes(kind) ? kind : 'none';
  document.querySelectorAll('#studioPanel [data-tomahat]').forEach(b => b.classList.toggle('on', b.dataset.tomahat === tomahawkState.missileHat));
  if (tomahawkState.missileHat !== 'none') ensureMissileHat(tomahawkState.missileHat).catch(() => {});
  else {
    if (tomahawkState.missileCowboy) tomahawkState.missileCowboy.group.visible = false;
    if (tomahawkState.missileSanta) tomahawkState.missileSanta.visible = false;
  }
}

const DEG = Math.PI / 180;
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();
const _qHatHand = new THREE.Quaternion();
// v36: wave-hat <-> right-hand socket rotation. Base fit measured at clip fraction 0.5 from the v34 pinch fit
// (handQ^-1 * hatQ = (-0.4345, -0.8144, -0.2672, 0.2766)); v36 composes a 180 deg flip about the in-brim axis
// at 80 deg (hat-local XZ plane: Q = (cos80, 0, sin80, 0) = (0.173648, 0, 0.984808, 0)) so the hat is held the
// other way (crown toward the hand, opening outward). Chosen by work/diag/hat_socket_search.mjs: welded-skin
// pinch penetration 1.02 mm (<= 3 mm), gap 0 mm at fraction 0.5.
const HAT_HAND_SOCKET = new THREE.Quaternion(-0.754019, 0.381511, 0.413829, 0.338601).normalize();
const _kPos = new THREE.Vector3();
const _kOff = new THREE.Vector3();
const _kHand = new THREE.Vector3();
const _kIdx = new THREE.Vector3();
const _kMid = new THREE.Vector3();
const _kRng = new THREE.Vector3();
const _kFingerDir = new THREE.Vector3();
const _kAcross = new THREE.Vector3();
const _kPalmNorm = new THREE.Vector3();
const _gripWorld = new THREE.Vector3();

// Measured rest-pose palmar skin thickness on lastnpc_canvasalex.glb at middle_01_l (22.96 mm median).
// True cylindrical grip-cavity center = metacarpal_row_center + inward_palmar_normal * (bar_radius + palmar_skin_thickness).
const LEFT_PALMAR_SKIN_THICKNESS_M = 0.023;
const TOMAHAWK_SLEEVE_LOCAL_RADIUS_M = 0.020;
// Cowboy hat front brim outer edge is z = 0.213 * 0.86 = 0.1832 m local; z = 0.170 m local places pinch 13.2 mm local (12.7 mm world at scale 0.96) radially inward.
const COWBOY_HAT_BRIM_PINCH_LOCAL_Z = 0.170;

// Pure UE 5.9 MetaHuman Control Rig animation playback (TomahawkRide / TomahawkYeehaw) + exact socket attachment.
// ZERO hardcoded JS Euler bone hacks, ZERO JS IK wrist distortion!
function updateTomahawkMounted(dt) {
  if (tomahawkState.mode === 'off' || !player.ready) return;
  ensureTomahawkProps();
  if (!photoMode.paused) tomahawkState.animTime += dt;
  const t = tomahawkState.animTime;
  const isYeehaw = tomahawkState.mode === 'yeehaw';
  const clipName = isYeehaw ? 'TomahawkYeehaw' : 'TomahawkRide';

  if (player.mixer && player.actions[clipName]) {
    for (const [k, a] of Object.entries(player.actions)) {
      a.setEffectiveWeight(k === clipName ? 1.0 : 0.0);
    }
    const act = player.actions[clipName];
    act.time = t % Math.max(0.01, act.getClip().duration);
    player.mixer.update(0.0);
  }

  player.root.position.set(player.pos.x, player.pos.y + 1.05, player.pos.z);
  player.root.rotation.y = player.yaw;
  player.root.updateMatrixWorld(true);

  // Align Tomahawk saddle grip sleeve center to Alex's true left-hand cylindrical grip-cavity center
  const mScale = 0.64;
  tomahawkState.missile.group.rotation.set(0.06, player.yaw, Math.sin(t * 2.1) * 0.018, 'YXZ');
  tomahawkState.missile.group.scale.setScalar(mScale);

  const handL = player.bones.hand_l?.bone;
  const idx1 = player.bones.index_01_l?.bone;
  const mid1 = player.bones.middle_01_l?.bone;
  const rng1 = player.bones.ring_01_l?.bone;
  if (tomahawkState.missile.gripAnchor && handL && idx1 && mid1 && rng1) {
    handL.getWorldPosition(_kHand);
    idx1.getWorldPosition(_kIdx);
    mid1.getWorldPosition(_kMid);
    rng1.getWorldPosition(_kRng);
    _kFingerDir.subVectors(_kMid, _kHand).normalize();
    _kAcross.subVectors(_kIdx, _kRng).normalize();
    _kPalmNorm.crossVectors(_kFingerDir, _kAcross).normalize();
    // Metacarpal row center + inward palmar normal * (12.8 mm cylinder radius + 23.0 mm palmar skin thickness)
    _kPos.copy(_kIdx).add(_kMid).add(_kRng).multiplyScalar(1 / 3);
    const gripCavityOffset = TOMAHAWK_SLEEVE_LOCAL_RADIUS_M * mScale + LEFT_PALMAR_SKIN_THICKNESS_M;
    _kPos.addScaledVector(_kPalmNorm, gripCavityOffset);
    _kOff.copy(tomahawkState.missile.gripAnchor.position).multiplyScalar(mScale).applyQuaternion(tomahawkState.missile.group.quaternion);
    tomahawkState.missile.group.position.copy(_kPos).sub(_kOff);
  } else if (handL) {
    handL.getWorldPosition(_kPos);
    tomahawkState.missile.group.position.set(_kPos.x, _kPos.y - 0.14, _kPos.z - 0.25);
  } else {
    tomahawkState.missile.group.position.set(player.pos.x, player.pos.y + 1.45, player.pos.z);
  }
  tomahawkState.missile.group.updateMatrixWorld(true);
  if (tomahawkState.missile.gripAnchor) tomahawkState.missile.gripAnchor.getWorldPosition(_gripWorld);
  if (tomahawkState.missile.update) tomahawkState.missile.update(t);

  // In Full Yeehaw!, attach Cowboy Hat front brim pinch locus directly to 0.5 * (index_02_r + thumb_02_r)
  if (isYeehaw && tomahawkState.waveHat) {
    const idx2 = player.bones.index_02_r?.bone;
    const thm2 = player.bones.thumb_02_r?.bone;
    const handR = player.bones.hand_r?.bone;
    if (handR) {
      const hScale = 0.96;
      if (idx2 && thm2) {
        idx2.getWorldPosition(_kPos);
        thm2.getWorldPosition(_kOff);
        _kPos.lerp(_kOff, 0.5);
      } else {
        handR.getWorldPosition(_kPos);
        _kPos.y += 0.08;
      }
      // v35: the wave hat is socketed to the right hand (hat = handQ * HAT_HAND_SOCKET, measured from the v34
      // pinch fit) so the UE-authored right-arm wave carries the hat instead of a scripted Euler wobble.
      handR.getWorldQuaternion(_qHatHand);
      tomahawkState.waveHat.group.quaternion.copy(_qHatHand).multiply(HAT_HAND_SOCKET);
      tomahawkState.waveHat.group.scale.setScalar(hScale);
      if (tomahawkState.waveHat.brimGripAnchor) {
        const brimSample = typeof tomahawkState.waveHat.sampleBrimSurface === 'function'
          ? tomahawkState.waveHat.sampleBrimSurface(0.0, COWBOY_HAT_BRIM_PINCH_LOCAL_Z)
          : null;
        const pinchY = brimSample?.valid ? brimSample.yMid : tomahawkState.waveHat.brimGripAnchor.position.y;
        _kOff.set(0.0, pinchY, COWBOY_HAT_BRIM_PINCH_LOCAL_Z);
        _kOff.multiplyScalar(hScale).applyQuaternion(tomahawkState.waveHat.group.quaternion);
        tomahawkState.waveHat.group.position.copy(_kPos).sub(_kOff);
      } else {
        tomahawkState.waveHat.group.position.copy(_kPos);
      }
      tomahawkState.waveHat.group.updateMatrixWorld(true);
    }
  } else if (tomahawkState.mode === 'riding') {
    hatInventory.update(player.bones.head?.bone, dt, t, 0.45);
  }
}

// ---------- Cyberpunk 2077-Style Photo Mode State ----------
const photoMode = {
  open: false,
  paused: true,          // Entering Photo Mode freezes world/locomotion until Play is pressed
  fov: 44,
  rollDeg: 0,
  noClip: false,
  camPreset: 'third',    // 'third' | 'portrait' | 'first'
  panOffset: new THREE.Vector3(),
  lookAtCamera: false,
  playerVisible: true,
  frameMode: 'free',     // 'free' | 'pfp' | 'banner'
  ring: { palette: 'vaporwave', width: 0.026 },
  caption: { ...DEFAULT_CAPTION },
  exposure: 1.04,
  contrast: 1.0,
  vignette: 0.0,
  dof: 0.0,
  filter: 'none',
  light: {
    custom: false,
    keyColor: '#ffe8f4',
    keyInt: 1.55,
    keyAz: 32,
    keyEl: 38,
    rimColor: '#ff38c8',
    rimInt: 1.15,
    rimAz: 210,
    fillInt: 0.62,
    envInt: 0.58,
  },
};

function applyPhotoLighting() {
  const L = photoMode.light;
  L.custom = true;
  const kAz = L.keyAz * DEG, kEl = L.keyEl * DEG, kDist = 2.4;
  keyLight.color.set(L.keyColor);
  keyLight.intensity = L.keyInt * 3.4;
  keyLight.position.set(Math.sin(kAz) * Math.cos(kEl) * kDist, 1.2 + Math.sin(kEl) * kDist, Math.cos(kAz) * Math.cos(kEl) * kDist);
  keyLight.lookAt(0, 1.2, 0);

  const rAz = L.rimAz * DEG, rDist = 2.1;
  rimLight.color.set(L.rimColor);
  rimLight.intensity = L.rimInt * 5.0;
  rimLight.position.set(Math.sin(rAz) * rDist, 1.85, Math.cos(rAz) * rDist);
  rimLight.lookAt(0, 1.2, 0);

  fillLight.intensity = L.fillInt * 4.0;
  hemiLight.intensity = L.fillInt;
  scene.environmentIntensity = L.envInt;
}

function resetPhotoLighting() {
  Object.assign(photoMode.light, {
    custom: false, keyColor: '#ffe8f4', keyInt: 1.55, keyAz: 32, keyEl: 38,
    rimColor: '#ff38c8', rimInt: 1.15, rimAz: 210, fillInt: 0.62, envInt: 0.58,
  });
  keyLight.color.set(0xf6f8ff); keyLight.intensity = 5.2; keyLight.position.set(-1.1, 2.1, 1.8); keyLight.lookAt(0, 1.2, 0);
  fillLight.color.set(0x48d8ff); fillLight.intensity = 2.5;
  rimLight.color.set(0xff2ad6); rimLight.intensity = 5.8; rimLight.position.set(-0.75, 1.9, -1.6); rimLight.lookAt(0, 1.2, 0);
  setTimeOfDay(dayNight.mode);
  if ($('pmKeyCol')) $('pmKeyCol').value = photoMode.light.keyColor;
  if ($('pmKeyInt')) { $('pmKeyInt').value = '1.55'; $('pmKeyInto').textContent = '1.55'; }
  if ($('pmKeyAz')) { $('pmKeyAz').value = '32'; $('pmKeyAzo').textContent = '32'; }
  if ($('pmKeyEl')) { $('pmKeyEl').value = '38'; $('pmKeyElo').textContent = '38'; }
  if ($('pmRimCol')) $('pmRimCol').value = photoMode.light.rimColor;
  if ($('pmRimInt')) { $('pmRimInt').value = '1.15'; $('pmRimInto').textContent = '1.15'; }
  if ($('pmRimAz')) { $('pmRimAz').value = '210'; $('pmRimAzo').textContent = '210'; }
  if ($('pmFillInt')) { $('pmFillInt').value = '0.62'; $('pmFillInto').textContent = '0.62'; }
  if ($('pmEnvInt')) { $('pmEnvInt').value = '0.58'; $('pmEnvInto').textContent = '0.58'; }
}

function redrawOverlay() {
  if (!overlayCanvas) return;
  const dpr = Math.min(devicePixelRatio, 2);
  const w = Math.max(1, innerWidth);
  const h = Math.max(1, innerHeight);
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (overlayCanvas.width !== pw || overlayCanvas.height !== ph) {
    overlayCanvas.width = pw;
    overlayCanvas.height = ph;
  }
  drawMetallicLettering(overlayCanvas, photoMode.caption, w, h, dpr);
  // Draw PFP Ring even in clean captures when frameMode === 'pfp' & ring is enabled
  if (photoMode.frameMode === 'pfp' && document.body.classList.contains('qa-clean')) {
    drawPfpRing(overlayCanvas, photoMode.ring, w, h, dpr, false);
  } else if (!document.body.classList.contains('qa-clean')) {
    drawFrameGuides(overlayCanvas, photoMode.frameMode, w, h, dpr, photoMode.ring);
  }
}

function exportStudioPng() {
  pipeline.render();
  const out = document.createElement('canvas');
  let tw = canvas.width, th = canvas.height;
  let sx = 0, sy = 0, sw = canvas.width, sh = canvas.height;

  if (photoMode.frameMode === 'pfp') {
    tw = th = 1024;
    const s = Math.min(canvas.width, canvas.height) * 0.88;
    sw = sh = s; sx = (canvas.width - s) * 0.5; sy = (canvas.height - s) * 0.5;
  } else if (photoMode.frameMode === 'banner') {
    tw = 2400; th = 800;
    sw = canvas.width * 0.94; sh = Math.min(canvas.height * 0.72, sw / 3.0);
    sx = (canvas.width - sw) * 0.5; sy = (canvas.height - sh) * 0.5;
  }

  out.width = tw; out.height = th;
  const ctx = out.getContext('2d');
  if (photoMode.frameMode === 'pfp') {
    ctx.beginPath(); ctx.arc(tw * 0.5, th * 0.5, tw * 0.5, 0, Math.PI * 2); ctx.clip();
  }
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, tw, th);
  if (photoMode.frameMode === 'pfp' && photoMode.ring.palette !== 'none') {
    drawPfpRing(out, photoMode.ring, tw, th, 1, true);
  }
  if (photoMode.caption.enabled && photoMode.caption.text.trim()) {
    const tmp = document.createElement('canvas');
    tmp.width = tw; tmp.height = th;
    drawMetallicLettering(tmp, photoMode.caption, tw, th, 1);
    ctx.drawImage(tmp, 0, 0);
  }
  const a = document.createElement('a');
  a.download = `vaporwave_${photoMode.frameMode}_${Date.now()}.png`;
  a.href = out.toDataURL('image/png');
  a.click();
}

// ---------- Weather & Day/Night ----------
const weather = { mode: 'auto', phase: 'dry', timer: 24 + Math.random() * 18, wetness: 0.14, rain: 0.0 };
function setWeatherMode(mode) {
  weather.mode = mode;
  if (mode === 'dry') { weather.wetness = 0.06; weather.rain = 0.0; }
  else if (mode === 'rain') { weather.wetness = 0.88; weather.rain = 0.90; }
  else if (mode === 'wet') { weather.wetness = 0.72; weather.rain = 0.0; }
  uWetness.value = weather.wetness; uRainIntensity.value = weather.rain;
  syncEnvButtons();
}
function stepWeather(dt) {
  let targetWet = weather.wetness, targetRain = weather.rain;
  if (weather.mode === 'auto') {
    weather.timer -= dt;
    if (weather.timer <= 0) {
      if (weather.phase === 'dry') { weather.phase = 'rain'; weather.timer = 18 + Math.random() * 16; }
      else if (weather.phase === 'rain') { weather.phase = 'wet'; weather.timer = 22 + Math.random() * 18; }
      else { weather.phase = 'dry'; weather.timer = 26 + Math.random() * 20; }
    }
    if (weather.phase === 'dry') { targetWet = 0.06; targetRain = 0.0; }
    else if (weather.phase === 'rain') { targetWet = 0.90; targetRain = 0.85; }
    else { targetWet = 0.55; targetRain = 0.0; }
  } else if (weather.mode === 'dry') { targetWet = 0.06; targetRain = 0.0; }
  else if (weather.mode === 'rain') { targetWet = 0.90; targetRain = 0.90; }
  else { targetWet = 0.72; targetRain = 0.0; }
  weather.wetness += (targetWet - weather.wetness) * Math.min(1, dt * 0.45);
  weather.rain += (targetRain - weather.rain) * Math.min(1, dt * 0.9);
  uWetness.value = weather.wetness; uRainIntensity.value = weather.rain;
  worldData.updateRain(dt, player.pos, weather.rain);
}

const dayNight = { mode: 'sunset', cycleAngle: 0.15 };
const _fogSunset = new THREE.Color(0x280a3d), _fogNight = new THREE.Color(0x09102c);
const _hemiTopSun = new THREE.Color(0xff7ec8), _hemiTopNight = new THREE.Color(0x52a8ff);
const _hemiBotSun = new THREE.Color(0x0d223e), _hemiBotNight = new THREE.Color(0x060c20);
const _celSun = new THREE.Color(0xff8e62), _celMoon = new THREE.Color(0x8ee6ff);

function applyDayNightState(nightFactor, sunElev, moonElev) {
  uNight.value = nightFactor; uSunElev.value = sunElev; uMoonElev.value = moonElev;
  sceneFog.color.copy(_fogSunset).lerp(_fogNight, nightFactor);
  hemiLight.color.copy(_hemiTopSun).lerp(_hemiTopNight, nightFactor);
  hemiLight.groundColor.copy(_hemiBotSun).lerp(_hemiBotNight, nightFactor);
  hemiLight.intensity = 0.62 - 0.14 * nightFactor;
  celestialLight.color.copy(_celSun).lerp(_celMoon, nightFactor);
  celestialLight.intensity = 0.85 - 0.15 * nightFactor;
  celestialLight.position.set(nightFactor > 0.5 ? 5 : 0, Math.max(0.12, nightFactor > 0.5 ? moonElev : sunElev) * 90, -56);
  scene.environmentIntensity = 0.58 - 0.14 * nightFactor;
}
function setTimeOfDay(mode) {
  dayNight.mode = mode;
  if (mode === 'sunset') applyDayNightState(0.0, 0.135, -0.22);
  else if (mode === 'night') applyDayNightState(1.0, -0.24, 0.19);
  else if (mode === 'day') applyDayNightState(0.0, 0.28, -0.30);
  syncEnvButtons();
}
function stepDayNight(dt) {
  if (dayNight.mode !== 'auto') return;
  dayNight.cycleAngle = (dayNight.cycleAngle + dt * 0.045) % (Math.PI * 2);
  const s = Math.sin(dayNight.cycleAngle);
  applyDayNightState(smoothstepJS(-0.15, 0.45, s), -s * 0.24 + 0.06, s * 0.24 - 0.02);
}
function syncEnvButtons() {
  const tb = $('timeBtn');
  if (tb) tb.textContent = ({ sunset: 'Sunset', night: 'Night', day: 'Day', auto: 'Cycle' })[dayNight.mode] || 'Sunset';
  const wb = $('weatherBtn');
  if (wb) wb.textContent = ({ auto: 'Auto Weather', dry: 'Dry', rain: 'Rain', wet: 'Wet' })[weather.mode] || 'Auto Weather';
}

// ---------- Hat Inventory & Character ----------
const hatInventory = createHatInventory(scene);
const player = {
  root: new THREE.Group(), model: null, mixer: null, actions: {}, bones: {},
  meshes: [], mats: [], triangles: 0, ready: false,
  pos: new THREE.Vector3(0, 0, 2.0), velY: 0, grounded: true, wasGrounded: true,
  yaw: 0, speed: 0, idleTime: 0,
};
player.root.position.copy(player.pos);
player.root.name = 'CanvasAlexPlayerRoot'; // Stable Object3D name for deterministic pose QA (SPEC_POSE_QA.md)
scene.add(player.root);

function classifyRole(mesh) {
  const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const s = `${mesh.name || ''} ${(m && m.name) || ''}`.toLowerCase();
  if (/quatro|sunglass|visor/.test(s)) return /lens|glass/.test(s) ? 'quatro_lens' : (/frame|temple|bridge|hinge|rim/.test(s) ? 'quatro_frame' : 'quatro_part');
  if (/eye|cornea|sclera|iris/.test(s)) return 'eye';
  if (/shirt|tee|torso_cloth/.test(s)) return 'shirt';
  if (/short|pant/.test(s)) return 'pants';
  if (/shoe|sneaker|sock|boot/.test(s)) return 'shoes';
  if (/beard|mustache|stubble/.test(s)) return 'beard';
  if (/hair|brow|lash/.test(s)) return 'hair';
  if (/head|body|skin|face|arm|leg/.test(s)) return 'skin';
  return 'other';
}

function upgradeMaterial(old, role) {
  const m = new THREE.MeshPhysicalNodeMaterial({
    color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
    map: old.map || null, normalMap: old.normalMap || null,
    roughnessMap: old.roughnessMap || null, metalnessMap: old.metalnessMap || null,
    aoMap: old.aoMap || null, emissiveMap: old.emissiveMap || null,
    emissive: old.emissive ? old.emissive.clone() : new THREE.Color(0x000000),
    roughness: old.roughness !== undefined ? old.roughness : 0.7,
    metalness: old.metalness !== undefined ? old.metalness : 0.0,
    side: old.side ?? THREE.FrontSide, transparent: Boolean(old.transparent),
    opacity: old.opacity !== undefined ? old.opacity : 1.0, alphaTest: old.alphaTest || 0,
  });
  m.name = old.name || '';
  if (role.startsWith('quatro_')) applyQuatroPBR(m, role, compatMode);
  else if (role === 'skin') {
    // True 3D-depth engraved CGI wireframe skin (preserves baked engraved normalMap + ORM roughness/metal contrast!)
    m.roughness = m.roughnessMap ? 1.0 : 0.56;
    m.metalness = m.metalnessMap ? 1.0 : 0.0;
    m.clearcoat = 0.22;
    m.clearcoatRoughness = 0.28;
    m.sheen = 0.28;
    m.sheenRoughness = 0.65;
    m.sheenColor = new THREE.Color(0xb8dcff);
  } else if (role === 'shirt') { m.roughness = m.roughnessMap ? 1.0 : 0.88; m.metalness = 0.0; m.sheen = 0.18; m.sheenColor = new THREE.Color(0x90a0bc); }
  else if (role === 'pants') { m.roughness = m.roughnessMap ? 1.0 : 0.88; m.metalness = 0.0; }
  else if (role === 'shoes') { m.roughness = m.roughnessMap ? 1.0 : 0.58; m.clearcoat = 0.08; m.clearcoatRoughness = 0.34; }
  else if (role === 'beard' || role === 'hair') {
    m.roughness = 0.72; m.metalness = 0.0; m.sheen = 0.32; m.sheenColor = new THREE.Color(0x9aa4b8); m.side = THREE.DoubleSide;
    if (m.map && /cards|whisker|hair/i.test(m.name || '')) { m.alphaTest = 0.32; m.transparent = false; }
  } else if (role === 'eye') { m.roughness = 0.06; m.clearcoat = 1.0; m.clearcoatRoughness = 0.02; }
  if (!role.startsWith('quatro_')) applyCompatMaterialState(m, compatMode);
  return m;
}

async function loadCharacter() {
  const statusEl = $('loadStatus');
  if (statusEl) statusEl.textContent = 'Loading UE 5.9 BP_LastNPC_CanvasAlex + 3D-Depth CGI Wireframe...';

  const ktx2 = new KTX2Loader().setTranscoderPath('./lab/vendor/node_modules/three/examples/jsm/libs/basis/').detectSupport(renderer);
  const loader = new GLTFLoader();
  loader.setKTX2Loader(ktx2);
  loader.setMeshoptDecoder(MeshoptDecoder);

  const [gltf] = await Promise.all([loader.loadAsync(MODEL_URL), hatInventory.preload()]);
  const sceneObj = gltf.scene;

  let box = new THREE.Box3().setFromObject(sceneObj);
  const sz = box.getSize(new THREE.Vector3());
  sceneObj.scale.multiplyScalar(1.75 / Math.max(sz.y, 1e-5));
  box.setFromObject(sceneObj);
  const center = box.getCenter(new THREE.Vector3());
  sceneObj.position.set(-center.x, -box.min.y, -center.z);

  const matCache = new Map();
  let tris = 0;
  sceneObj.traverse(o => {
    if (o.isBone && o.name && !player.bones[o.name]) player.bones[o.name] = { bone: o, baseQ: o.quaternion.clone(), baseP: o.position.clone() };
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) o.frustumCulled = false;
    player.meshes.push(o);
    const r = classifyRole(o);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const upgraded = mats.map(old => {
      const k = old.uuid + r;
      if (!matCache.has(k)) { const nm = upgradeMaterial(old, r); matCache.set(k, nm); player.mats.push(nm); }
      return matCache.get(k);
    });
    o.material = Array.isArray(o.material) ? upgraded : upgraded[0];
    const idx = o.geometry.index;
    tris += (idx ? idx.count : o.geometry.attributes.position.count) / 3;
  });

  player.model = sceneObj;
  player.triangles = Math.round(tris);
  player.root.add(sceneObj);

  if (gltf.animations && gltf.animations.length > 0) {
    player.mixer = new THREE.AnimationMixer(sceneObj);
    for (const clip of gltf.animations) {
      const action = player.mixer.clipAction(clip);
      action.enabled = true;
      if (clip.name === 'Jump') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; action.setEffectiveWeight(0.0); }
      else { action.setLoop(THREE.LoopRepeat, Infinity); action.setEffectiveWeight(clip.name === 'Idle' ? 1.0 : 0.0); }
      action.play();
      player.actions[clip.name] = action;
    }
    player.mixer.update(0.016);
  }

  // v37 — rigid Quatro sunglasses mounted on socket_head_eyewear (standalone accessories/quatro_sunglasses.glb;
  // the skinned eyewear meshes were removed from the 129-bone character GLB).
  try {
    const accGltf = await loader.loadAsync('accessories/quatro_sunglasses.glb');
    const glassesRoot = accGltf.scene;
    const socket = sceneObj.getObjectByName('socket_head_eyewear');
    const hasSkinnedGlasses = !!sceneObj.getObjectByName('Shield_Lens_Front');
    if (socket && !hasSkinnedGlasses) {
      player.root.updateMatrixWorld(true);
      const ws = socket.getWorldScale(new THREE.Vector3()).x;   // page normalisation scale of the skeleton
      // nose-bridge centre offset from the head BONE (glTF axes, model units); the socket node sits at the bone tail
      const worldDelta = new THREE.Vector3(-0.0017, 0.0778, 0.0508).multiplyScalar(ws);
      const headBone = player.bones.head && player.bones.head.bone;
      const anchor = headBone ? headBone.getWorldPosition(new THREE.Vector3()) : socket.getWorldPosition(new THREE.Vector3());
      const inv = new THREE.Matrix4().copy(socket.matrixWorld).invert();
      glassesRoot.position.copy(anchor.clone().add(worldDelta).applyMatrix4(inv));
      glassesRoot.quaternion.copy(socket.getWorldQuaternion(new THREE.Quaternion()).invert());
      glassesRoot.scale.setScalar(1);
      socket.add(glassesRoot);
      player.glasses = glassesRoot;
    }
  } catch (e) { console.warn('quatro glasses attach skipped:', e && e.message); }

  player.ready = true;
  player.root.updateMatrixWorld(true);
  $('loadingOverlay')?.classList.add('hidden');
}

function updateMocapBlending(dt) {
  if (!player.mixer) return;
  const idleAct = player.actions.Idle, walkAct = player.actions.Walk, runAct = player.actions.Run, jumpAct = player.actions.Jump;
  if (player.wasGrounded && !player.grounded && jumpAct) { jumpAct.reset(); jumpAct.play(); }
  player.wasGrounded = player.grounded;

  const spd = player.speed;
  let wIdle = 0, wWalk = 0, wRun = 0, wJump = 0;
  if (!player.grounded && jumpAct) wJump = 1.0;
  else if (spd < 0.15) wIdle = 1.0;
  else if (spd < 3.4) { const t = clampJS((spd - 0.15) / 2.2, 0, 1); wIdle = 1 - t; wWalk = t; }
  else { const t = clampJS((spd - 3.4) / 2.0, 0, 1); wWalk = 1 - t; wRun = t; }

  const blendRate = Math.min(1, dt * (wJump > 0.5 ? 18 : 11));
  if (idleAct) idleAct.setEffectiveWeight(idleAct.getEffectiveWeight() + (wIdle - idleAct.getEffectiveWeight()) * blendRate);
  if (walkAct) { walkAct.setEffectiveWeight(walkAct.getEffectiveWeight() + (wWalk - walkAct.getEffectiveWeight()) * blendRate); walkAct.setEffectiveTimeScale(clampJS(spd / 2.2, 0.7, 1.45)); }
  if (runAct) { runAct.setEffectiveWeight(runAct.getEffectiveWeight() + (wRun - runAct.getEffectiveWeight()) * blendRate); runAct.setEffectiveTimeScale(clampJS(spd / 5.0, 0.85, 1.35)); }
  if (jumpAct) jumpAct.setEffectiveWeight(jumpAct.getEffectiveWeight() + (wJump - jumpAct.getEffectiveWeight()) * blendRate);
  player.mixer.update(dt);
}

function applyLookAtCamera() {
  if (!photoMode.lookAtCamera || !player.ready) return;
  const head = player.bones.head?.bone;
  const neck = player.bones.neck_01?.bone;
  if (!head) return;
  head.getWorldPosition(_kPos);
  const dx = camera.position.x - _kPos.x;
  const dy = camera.position.y - _kPos.y;
  const dz = camera.position.z - _kPos.z;
  const worldYaw = Math.atan2(dx, dz);
  let relYaw = worldYaw - player.yaw;
  while (relYaw > Math.PI) relYaw -= Math.PI * 2;
  while (relYaw < -Math.PI) relYaw += Math.PI * 2;
  relYaw = clampJS(relYaw, -0.85, 0.85);
  const horiz = Math.hypot(dx, dz);
  const relPitch = clampJS(-Math.atan2(dy, Math.max(0.1, horiz)), -0.45, 0.45);
  if (neck) {
    _e.set(relPitch * 0.35, relYaw * 0.35, 0, 'YXZ');
    _q.setFromEuler(_e);
    neck.quaternion.copy(player.bones.neck_01.baseQ).multiply(_q);
  }
  _e.set(relPitch * 0.65, relYaw * 0.65, 0, 'YXZ');
  _q.setFromEuler(_e);
  head.quaternion.copy(player.bones.head.baseQ).multiply(_q);
  player.root.updateMatrixWorld(true);
}

function clampJS(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// ---------- Orbit + Cyberpunk Photo Camera ----------
const camState = { yaw: 0.36, pitch: 0.16, dist: 4.35, targetY: 1.15, override: null };

function updateCamera() {
  if (camState.override) {
    const o = camState.override;
    camera.fov = o.fov ?? photoMode.fov;
    camera.updateProjectionMatrix();
    camera.position.set(o.pos[0], o.pos[1], o.pos[2]);
    camera.lookAt(o.target[0], o.target[1], o.target[2]);
    if (Math.abs(photoMode.rollDeg) > 0.1) camera.rotateZ(photoMode.rollDeg * DEG);
    return;
  }

  if (photoMode.open && photoMode.camPreset === 'first') {
    const head = player.bones.head?.bone;
    if (head) { head.getWorldPosition(_kPos); }
    else { _kPos.set(player.pos.x, player.pos.y + 1.62, player.pos.z); }
    camera.fov = photoMode.fov;
    camera.updateProjectionMatrix();
    camera.position.copy(_kPos).add(photoMode.panOffset);
    camera.position.y += 0.04;
    const lookX = camera.position.x - Math.sin(camState.yaw) * Math.cos(camState.pitch);
    const lookY = camera.position.y - Math.sin(camState.pitch);
    const lookZ = camera.position.z - Math.cos(camState.yaw) * Math.cos(camState.pitch);
    camera.lookAt(lookX, lookY, lookZ);
    if (Math.abs(photoMode.rollDeg) > 0.1) camera.rotateZ(photoMode.rollDeg * DEG);
    return;
  }

  const tx = player.pos.x + photoMode.panOffset.x;
  const ty = player.pos.y + camState.targetY + (tomahawkState.mode !== 'off' ? 0.85 : 0.0) + photoMode.panOffset.y;
  const tz = player.pos.z + photoMode.panOffset.z;

  const cp = Math.cos(camState.pitch);
  const sp = Math.sin(camState.pitch);
  const sy = Math.sin(camState.yaw);
  const cy = Math.cos(camState.yaw);

  const cx = tx + sy * cp * camState.dist;
  let cyPos = ty + sp * camState.dist;
  const cz = tz + cy * cp * camState.dist;

  if (!photoMode.noClip) {
    cyPos = Math.max(cyPos, evalTerrainHeight(cx, cz) + 0.32);
  }

  camera.fov = photoMode.fov;
  camera.updateProjectionMatrix();
  camera.position.set(cx, cyPos, cz);
  camera.lookAt(tx, ty, tz);
  if (Math.abs(photoMode.rollDeg) > 0.1) camera.rotateZ(photoMode.rollDeg * DEG);
}

// ---------- Controls + Mouse-Draggable Metallic Text ----------
const input = { keys: new Set(), joyX: 0, joyY: 0, touchSprint: false, jumpQueued: false };

window.addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
  const code = e.code;
  input.keys.add(code);
  if (code === 'Space' && !photoMode.open) { input.jumpQueued = true; e.preventDefault(); }
  else if (code === 'Digit1') equipHat('none');
  else if (code === 'Digit2') equipHat('cowboy');
  else if (code === 'Digit3') equipHat('santa');
  else if (code === 'KeyI') toggleInventory();
  else if (code === 'KeyP') togglePhotoMode();
  else if (code === 'KeyR') resetCamera();
  else if (code === 'KeyT') cycleTimeOfDay();
});
window.addEventListener('keyup', e => input.keys.delete(e.code));

const activePointers = new Map();
let lastPinchDist = 0;
let draggingText = false;

function isNearCaption(clientX, clientY) {
  if (!photoMode.caption.enabled || !photoMode.caption.text.trim()) return false;
  const cx = (photoMode.caption.x / 100) * innerWidth;
  const cy = (photoMode.caption.y / 100) * innerHeight;
  return Math.abs(clientX - cx) < innerWidth * 0.24 && Math.abs(clientY - cy) < innerHeight * 0.12;
}

canvas.addEventListener('pointerdown', e => {
  if (photoMode.caption.enabled && (e.shiftKey || (photoMode.open && isNearCaption(e.clientX, e.clientY)))) {
    draggingText = true;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('text-drag');
    return;
  }
  camState.override = null;
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.classList.add('dragging');
  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
});

canvas.addEventListener('pointermove', e => {
  if (draggingText) {
    photoMode.caption.x = clampJS((e.clientX / Math.max(1, innerWidth)) * 100, 5, 95);
    photoMode.caption.y = clampJS((e.clientY / Math.max(1, innerHeight)) * 100, 5, 95);
    redrawOverlay();
    return;
  }
  const prev = activePointers.get(e.pointerId);
  if (!prev) return;
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  prev.x = e.clientX; prev.y = e.clientY;
  if (activePointers.size === 1) {
    camState.yaw -= dx * 0.0065;
    camState.pitch = clampJS(camState.pitch + dy * 0.0055, photoMode.noClip ? -1.4 : -0.18, 1.35);
  } else if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (lastPinchDist > 0) setCamZoom(camState.dist * (lastPinchDist / Math.max(10, d)));
    lastPinchDist = d;
  }
});

function releasePointer(e) {
  if (draggingText) { draggingText = false; canvas.classList.remove('text-drag'); return; }
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) lastPinchDist = 0;
  if (activePointers.size === 0) canvas.classList.remove('dragging');
}
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

canvas.addEventListener('wheel', e => {
  camState.override = null;
  setCamZoom(camState.dist + e.deltaY * 0.0035);
  e.preventDefault();
}, { passive: false });

function setCamZoom(v) {
  camState.dist = clampJS(v, 0.8, 12.0);
  if ($('pmZoom')) $('pmZoom').value = camState.dist.toFixed(1);
  if ($('pmZoomo')) $('pmZoomo').textContent = camState.dist.toFixed(1);
}

// Virtual Thumbstick
const joyZone = $('joyZone'), joyKnob = $('joyKnob');
let joyPointerId = null;
function updateJoy(clientX, clientY) {
  const rect = joyZone.getBoundingClientRect();
  const maxR = rect.width * 0.38;
  let dx = clientX - (rect.left + rect.width * 0.5), dy = clientY - (rect.top + rect.height * 0.5);
  const d = Math.hypot(dx, dy);
  if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
  joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  input.joyX = dx / maxR; input.joyY = dy / maxR;
}
if (joyZone) {
  joyZone.addEventListener('pointerdown', e => { e.stopPropagation(); joyPointerId = e.pointerId; joyZone.setPointerCapture(e.pointerId); updateJoy(e.clientX, e.clientY); });
  joyZone.addEventListener('pointermove', e => { if (e.pointerId !== joyPointerId) return; e.stopPropagation(); updateJoy(e.clientX, e.clientY); });
  const endJoy = e => { if (e.pointerId !== joyPointerId) return; joyPointerId = null; input.joyX = 0; input.joyY = 0; joyKnob.style.transform = 'translate(0px, 0px)'; };
  joyZone.addEventListener('pointerup', endJoy);
  joyZone.addEventListener('pointercancel', endJoy);
}
$('touchJumpBtn')?.addEventListener('pointerdown', e => { e.stopPropagation(); input.jumpQueued = true; });
$('touchSprintBtn')?.addEventListener('pointerdown', e => { e.stopPropagation(); input.touchSprint = !input.touchSprint; $('touchSprintBtn').classList.toggle('on', input.touchSprint); });

const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
if (isTouchDevice) { document.body.classList.add('touch-ui'); $('touchToggleBtn')?.classList.add('active'); }

// ---------- UI Wiring ----------
function buildInventoryUI() {
  const host = $('invList');
  if (!host) return;
  host.innerHTML = '';
  for (const item of HAT_CATALOG) {
    const btn = document.createElement('button');
    btn.className = 'inv-item';
    btn.dataset.hat = item.id;
    btn.innerHTML = `<div class="inv-icon">${item.key}</div><div class="inv-meta"><div class="inv-name">${item.name}</div><div class="inv-desc">${item.desc}</div></div><div class="inv-key">${item.key}</div>`;
    btn.onclick = () => equipHat(item.id);
    host.appendChild(btn);
  }
  syncInventoryUI();
}
function syncInventoryUI() {
  const cur = hatInventory.getActive();
  document.querySelectorAll('#invList .inv-item').forEach(el => el.classList.toggle('equipped', el.dataset.hat === cur));
}
function equipHat(id) {
  if (id !== 'none' && tomahawkState.mode === 'yeehaw') setTomahawkMode('riding');
  hatInventory.equip(id);
  syncInventoryUI();
  if (player.ready) {
    player.root.updateMatrixWorld(true);
    hatInventory.update(player.bones.head?.bone, 0.016, player.idleTime, clampJS(player.speed / 5.4, 0, 1));
  }
}
function toggleInventory(force) {
  const panel = $('inventoryPanel'); if (!panel) return;
  const open = force !== undefined ? force : panel.classList.contains('closed');
  panel.classList.toggle('closed', !open);
  $('invToggleBtn')?.classList.toggle('active', open);
}
function togglePhotoMode(force) {
  const panel = $('studioPanel'); if (!panel) return;
  const open = force !== undefined ? force : panel.classList.contains('closed');
  photoMode.open = open;
  if (open) {
    photoMode.paused = true;
    syncPauseBtn();
  } else {
    photoMode.paused = false;
    photoMode.panOffset.set(0, 0, 0);
    photoMode.camPreset = 'third';
    photoMode.rollDeg = 0;
  }
  panel.classList.toggle('closed', !open);
  $('photoBtn')?.classList.toggle('active', open);
  redrawOverlay();
}
function syncPauseBtn() {
  const b = $('pmPauseBtn');
  if (!b) return;
  b.classList.toggle('on', photoMode.paused);
  b.textContent = photoMode.paused ? 'Frozen' : 'Playing';
}
function resetCamera() {
  camState.override = null;
  camState.yaw = 0.36; camState.pitch = 0.16;
  setCamZoom(4.35);
  photoMode.fov = 44; photoMode.rollDeg = 0; photoMode.panOffset.set(0, 0, 0);
  if ($('pmFov')) $('pmFov').value = '44'; if ($('pmFovo')) $('pmFovo').textContent = '44';
  if ($('pmRoll')) $('pmRoll').value = '0'; if ($('pmRollo')) $('pmRollo').textContent = '0';
}

const TIME_ORDER = ['sunset', 'night', 'day', 'auto'];
function cycleTimeOfDay() { setTimeOfDay(TIME_ORDER[(TIME_ORDER.indexOf(dayNight.mode) + 1) % TIME_ORDER.length]); }
const WEATHER_ORDER = ['auto', 'dry', 'rain', 'wet'];
function cycleWeather() { setWeatherMode(WEATHER_ORDER[(WEATHER_ORDER.indexOf(weather.mode) + 1) % WEATHER_ORDER.length]); }

$('photoBtn')?.addEventListener('click', () => togglePhotoMode());
$('pmPauseBtn')?.addEventListener('click', () => { photoMode.paused = !photoMode.paused; syncPauseBtn(); });
$('exportPngBtn')?.addEventListener('click', exportStudioPng);
$('timeBtn')?.addEventListener('click', cycleTimeOfDay);
$('weatherBtn')?.addEventListener('click', cycleWeather);
$('invToggleBtn')?.addEventListener('click', () => toggleInventory());
$('resetCamBtn')?.addEventListener('click', resetCamera);
$('touchToggleBtn')?.addEventListener('click', () => { const on = document.body.classList.toggle('touch-ui'); $('touchToggleBtn').classList.toggle('active', on); });

let toneMode = 'AgX';
$('toneBtn')?.addEventListener('click', () => {
  toneMode = toneMode === 'AgX' ? 'ACES' : 'AgX';
  renderer.toneMapping = toneMode === 'AgX' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
  $('toneBtn').textContent = toneMode;
});

// Photo Mode 4 Tabs
document.querySelectorAll('.pm-tab').forEach(tab => {
  tab.onclick = () => {
    document.querySelectorAll('.pm-tab').forEach(t => t.classList.toggle('on', t === tab));
    document.querySelectorAll('.pm-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === tab.dataset.tab));
  };
});

// Camera Tab
document.querySelectorAll('[data-campreset]').forEach(btn => {
  btn.onclick = () => {
    photoMode.camPreset = btn.dataset.campreset;
    document.querySelectorAll('[data-campreset]').forEach(b => b.classList.toggle('on', b === btn));
    camState.override = null;
    photoMode.panOffset.set(0, 0, 0);
    if (photoMode.camPreset === 'portrait') { setCamZoom(1.45); photoMode.fov = 30; camState.targetY = 1.56; }
    else if (photoMode.camPreset === 'third') { setCamZoom(4.35); photoMode.fov = 44; camState.targetY = 1.15; }
    else if (photoMode.camPreset === 'first') { photoMode.fov = 62; }
    if ($('pmFov')) $('pmFov').value = String(photoMode.fov);
    if ($('pmFovo')) $('pmFovo').textContent = String(photoMode.fov);
  };
});
$('pmFov')?.addEventListener('input', e => { photoMode.fov = parseFloat(e.target.value); if ($('pmFovo')) $('pmFovo').textContent = e.target.value; });
$('pmZoom')?.addEventListener('input', e => { camState.override = null; setCamZoom(parseFloat(e.target.value)); });
$('pmRoll')?.addEventListener('input', e => { photoMode.rollDeg = parseFloat(e.target.value); if ($('pmRollo')) $('pmRollo').textContent = e.target.value; });
$('pmNoClipBtn')?.addEventListener('click', () => {
  photoMode.noClip = !photoMode.noClip;
  $('pmNoClipBtn').classList.toggle('on', photoMode.noClip);
  $('pmNoClipBtn').textContent = photoMode.noClip ? 'Cam Collision: OFF' : 'Cam Collision: ON';
});
$('pmDof')?.addEventListener('input', e => { photoMode.dof = parseFloat(e.target.value); uDofAperture.value = photoMode.dof; if ($('pmDofo')) $('pmDofo').textContent = photoMode.dof.toFixed(2); });

// Pose & Tomahawk Tab
document.querySelectorAll('[data-toma]').forEach(b => b.onclick = () => setTomahawkMode(b.dataset.toma));
document.querySelectorAll('[data-tomahat]').forEach(b => b.onclick = () => setTomahawkHat(b.dataset.tomahat));
$('pmLookCamBtn')?.addEventListener('click', () => { photoMode.lookAtCamera = !photoMode.lookAtCamera; $('pmLookCamBtn').classList.toggle('on', photoMode.lookAtCamera); });
$('pmVisBtn')?.addEventListener('click', () => {
  photoMode.playerVisible = !photoMode.playerVisible;
  player.root.visible = photoMode.playerVisible;
  $('pmVisBtn').classList.toggle('on', photoMode.playerVisible);
  $('pmVisBtn').textContent = photoMode.playerVisible ? 'Visible' : 'Hidden';
});
document.querySelectorAll('[data-pose]').forEach(btn => {
  btn.onclick = () => {
    setTomahawkMode('off');
    const name = btn.dataset.pose;
    if (player.mixer && player.actions[name]) {
      for (const [k, a] of Object.entries(player.actions)) {
        a.setEffectiveWeight(k === name ? 1.0 : 0.0);
        if (k === name) { a.reset(); a.play(); }
      }
      player.mixer.update(0.32);
      player.root.updateMatrixWorld(true);
      hatInventory.update(player.bones.head?.bone, 0.016, player.idleTime, 0.5);
    }
  };
});

// Light Tab
$('pmKeyCol')?.addEventListener('input', e => { photoMode.light.keyColor = e.target.value; applyPhotoLighting(); });
$('pmRimCol')?.addEventListener('input', e => { photoMode.light.rimColor = e.target.value; applyPhotoLighting(); });
for (const [id, key, dec] of [
  ['pmKeyInt', 'keyInt', 2], ['pmKeyAz', 'keyAz', 0], ['pmKeyEl', 'keyEl', 0],
  ['pmRimInt', 'rimInt', 2], ['pmRimAz', 'rimAz', 0], ['pmFillInt', 'fillInt', 2], ['pmEnvInt', 'envInt', 2],
]) {
  $(id)?.addEventListener('input', e => {
    photoMode.light[key] = parseFloat(e.target.value);
    if ($(id + 'o')) $(id + 'o').textContent = photoMode.light[key].toFixed(dec);
    applyPhotoLighting();
  });
}
$('pmLightResetBtn')?.addEventListener('click', resetPhotoLighting);

// Effects & Presets Tab
$('pmExpo')?.addEventListener('input', e => { photoMode.exposure = parseFloat(e.target.value); renderer.toneMappingExposure = photoMode.exposure; if ($('pmExpoo')) $('pmExpoo').textContent = photoMode.exposure.toFixed(2); });
$('pmContrast')?.addEventListener('input', e => { photoMode.contrast = parseFloat(e.target.value); uContrast.value = photoMode.contrast; if ($('pmContrasto')) $('pmContrasto').textContent = photoMode.contrast.toFixed(2); });
$('pmVig')?.addEventListener('input', e => { photoMode.vignette = parseFloat(e.target.value); uVignette.value = photoMode.vignette; if ($('pmVigo')) $('pmVigo').textContent = photoMode.vignette.toFixed(2); });
$('fxPresetSel')?.addEventListener('change', e => { photoMode.filter = e.target.value; postFx.applyPreset(photoMode.filter); });

document.querySelectorAll('[data-save-slot]').forEach(b => {
  b.onclick = () => {
    const slot = b.dataset.saveSlot;
    localStorage.setItem(`vw_pm_slot_${slot}`, JSON.stringify({
      fov: photoMode.fov, rollDeg: photoMode.rollDeg, exposure: photoMode.exposure,
      contrast: photoMode.contrast, vignette: photoMode.vignette, dof: photoMode.dof,
      filter: photoMode.filter, frameMode: photoMode.frameMode, ring: photoMode.ring, caption: photoMode.caption,
    }));
    b.textContent = `Saved ${slot}!`;
    setTimeout(() => { b.textContent = `Save ${slot}`; }, 900);
  };
});
document.querySelectorAll('[data-load-slot]').forEach(b => {
  b.onclick = () => {
    const raw = localStorage.getItem(`vw_pm_slot_${b.dataset.loadSlot}`);
    if (!raw) return;
    try {
      const p = JSON.parse(raw);
      photoMode.fov = p.fov ?? 44; photoMode.rollDeg = p.rollDeg ?? 0;
      photoMode.exposure = p.exposure ?? 1.04; renderer.toneMappingExposure = photoMode.exposure;
      photoMode.contrast = p.contrast ?? 1.0; uContrast.value = photoMode.contrast;
      photoMode.vignette = p.vignette ?? 0.0; uVignette.value = photoMode.vignette;
      photoMode.dof = p.dof ?? 0.0; uDofAperture.value = photoMode.dof;
      photoMode.filter = p.filter ?? 'none'; postFx.applyPreset(photoMode.filter);
      if (p.frameMode) photoMode.frameMode = p.frameMode;
      if (p.ring) Object.assign(photoMode.ring, p.ring);
      if (p.caption) Object.assign(photoMode.caption, p.caption);
      redrawOverlay();
    } catch { /* ignore */ }
  };
});

// Frame & Text Tab
document.querySelectorAll('[data-frame]').forEach(btn => {
  btn.onclick = () => {
    photoMode.frameMode = btn.dataset.frame;
    document.querySelectorAll('[data-frame]').forEach(b => b.classList.toggle('on', b === btn));
    redrawOverlay();
  };
});
$('pmRingPal')?.addEventListener('change', e => { photoMode.ring.palette = e.target.value; redrawOverlay(); });
$('pmRingW')?.addEventListener('input', e => { photoMode.ring.width = parseFloat(e.target.value); if ($('pmRingWo')) $('pmRingWo').textContent = (photoMode.ring.width * 100).toFixed(1) + '%'; redrawOverlay(); });

$('capEnabledBtn')?.addEventListener('click', () => { photoMode.caption.enabled = !photoMode.caption.enabled; $('capEnabledBtn').classList.toggle('on', photoMode.caption.enabled); redrawOverlay(); });
$('capGridBtn')?.addEventListener('click', () => { photoMode.caption.grid = photoMode.caption.grid > 0 ? 0 : 0.78; $('capGridBtn').classList.toggle('on', photoMode.caption.grid > 0); redrawOverlay(); });
$('capText')?.addEventListener('input', e => { photoMode.caption.text = e.target.value; redrawOverlay(); });
$('capStyle')?.addEventListener('change', e => { photoMode.caption.style = e.target.value; redrawOverlay(); });
$('capFont')?.addEventListener('change', e => { photoMode.caption.font = e.target.value; redrawOverlay(); });
$('capTint')?.addEventListener('input', e => { photoMode.caption.tint_color = e.target.value; redrawOverlay(); });
for (const [id, key] of [['capSize', 'size'], ['capCurve', 'curve'], ['capBevel', 'bevel'], ['capGlow', 'glow']]) {
  $(id)?.addEventListener('input', e => { photoMode.caption[key] = parseFloat(e.target.value); if ($(id + 'o')) $(id + 'o').textContent = e.target.value; redrawOverlay(); });
}

buildInventoryUI();
setTimeOfDay('sunset');
setWeatherMode('auto');

// ---------- Simulation Step ----------
function stepSimulation(dt, syntheticInput = null) {
  const clampedDt = Math.min(dt, 0.05);

  // In Photo Mode, WASD pans the free camera instead of moving Alex!
  if (photoMode.open && !syntheticInput) {
    const panSpd = 3.2 * clampedDt;
    const sy = Math.sin(camState.yaw), cy = Math.cos(camState.yaw);
    if (input.keys.has('KeyW') || input.keys.has('ArrowUp')) { photoMode.panOffset.x -= sy * panSpd; photoMode.panOffset.z -= cy * panSpd; }
    if (input.keys.has('KeyS') || input.keys.has('ArrowDown')) { photoMode.panOffset.x += sy * panSpd; photoMode.panOffset.z += cy * panSpd; }
    if (input.keys.has('KeyA') || input.keys.has('ArrowLeft')) { photoMode.panOffset.x -= cy * panSpd; photoMode.panOffset.z += sy * panSpd; }
    if (input.keys.has('KeyD') || input.keys.has('ArrowRight')) { photoMode.panOffset.x += cy * panSpd; photoMode.panOffset.z -= sy * panSpd; }
    if (input.keys.has('KeyE')) photoMode.panOffset.y += panSpd;
    if (input.keys.has('KeyQ')) photoMode.panOffset.y -= panSpd;

    if (tomahawkState.mode !== 'off') {
      charLightRig.position.set(player.pos.x, player.pos.y + 1.0, player.pos.z);
      updateTomahawkMounted(clampedDt);
    } else if (!photoMode.paused && player.ready) {
      player.idleTime += clampedDt;
      updateMocapBlending(clampedDt);
      player.root.updateMatrixWorld(true);
      hatInventory.update(player.bones.head?.bone, clampedDt, player.idleTime, 0);
    }
    applyLookAtCamera();
    return;
  }

  player.idleTime += clampedDt;
  if (tomahawkState.mode !== 'off') {
    stepWeather(clampedDt);
    stepDayNight(clampedDt);
    charLightRig.position.set(player.pos.x, player.pos.y + 1.0, player.pos.z);
    updateTomahawkMounted(clampedDt);
    applyLookAtCamera();
    return;
  }

  let moveX = 0, moveZ = 0, sprint = false;
  if (syntheticInput) {
    moveX = syntheticInput.vx ?? 0; moveZ = syntheticInput.vz ?? 0; sprint = Boolean(syntheticInput.sprint);
    if (syntheticInput.jump) input.jumpQueued = true;
  } else {
    if (input.keys.has('KeyW') || input.keys.has('ArrowUp')) moveZ -= 1;
    if (input.keys.has('KeyS') || input.keys.has('ArrowDown')) moveZ += 1;
    if (input.keys.has('KeyA') || input.keys.has('ArrowLeft')) moveX -= 1;
    if (input.keys.has('KeyD') || input.keys.has('ArrowRight')) moveX += 1;
    moveX += input.joyX; moveZ += input.joyY;
    sprint = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || input.touchSprint;
  }

  const mag = Math.hypot(moveX, moveZ);
  if (mag > 0.04) {
    const nx = moveX / Math.max(1, mag), nz = moveZ / Math.max(1, mag);
    const sy = Math.sin(camState.yaw), cy = Math.cos(camState.yaw);
    const wx0 = nx * cy + nz * sy, wz0 = -nx * sy + nz * cy;
    const len = Math.hypot(wx0, wz0) || 1;
    const wx = wx0 / len, wz = wz0 / len;
    const targetSpd = (sprint ? 5.6 : 2.6) * Math.min(1, mag);
    player.speed += (targetSpd - player.speed) * Math.min(1, clampedDt * 10);

    const nextX = clampJS(player.pos.x + wx * player.speed * clampedDt, -110, 110);
    const nextZ = clampJS(player.pos.z + wz * player.speed * clampedDt, -100, 100);
    if (evalTerrainHeight(nextX, nextZ) - evalTerrainHeight(player.pos.x, player.pos.z) < 0.72 * Math.max(0.05, player.speed * clampedDt) + 0.12) {
      player.pos.x = nextX; player.pos.z = nextZ;
    }
    const desiredYaw = Math.atan2(wx, wz);
    let diff = desiredYaw - player.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.yaw += diff * Math.min(1, clampedDt * 12);
  } else {
    player.speed += (0 - player.speed) * Math.min(1, clampedDt * 10);
    if (player.speed < 0.03) player.speed = 0;
  }

  if (input.jumpQueued && player.grounded) { player.velY = 5.8; player.grounded = false; }
  input.jumpQueued = false;

  const groundY = evalTerrainHeight(player.pos.x, player.pos.z);
  if (!player.grounded || player.pos.y > groundY + 0.005) {
    player.velY -= 15.5 * clampedDt;
    player.pos.y += player.velY * clampedDt;
    if (player.pos.y <= groundY) { player.pos.y = groundY; player.velY = 0; player.grounded = true; }
  } else { player.pos.y = groundY; player.velY = 0; player.grounded = true; }

  player.root.position.copy(player.pos);
  player.root.rotation.y = player.yaw;
  charLightRig.position.copy(player.pos);

  stepWeather(clampedDt);
  stepDayNight(clampedDt);

  if (player.ready) {
    updateMocapBlending(clampedDt);
    player.root.updateMatrixWorld(true);
    hatInventory.update(player.bones.head?.bone, clampedDt, player.idleTime, clampJS(player.speed / 5.4, 0, 1.2));
    applyLookAtCamera();
  }
}

// ---------- Resize & Main Loop ----------
function resize() {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  redrawOverlay();
}
window.addEventListener('resize', resize);
resize();

let lastTime = performance.now();
let fps = 60;
let firstFrameRendered = false;

function refreshSkeletons() {
  if (player.root) player.root.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.update(); });
}

function animate(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  fps = fps * 0.92 + (1 / dt) * 0.08;

  if (!window.__atelierQA || !window.__atelierQA.qaFrozen) {
    stepSimulation(dt);
    updateCamera();
    if (photoMode.paused) refreshSkeletons();   // frozen Photomode frames: keep 341-bone boneMatrices crisp
    pipeline.render();
    callTracker.sample(renderer);
    firstFrameRendered = true;
  }

  const statsEl = $('statsText');
  if (statsEl && player.ready) {
    const tag = photoMode.open ? (photoMode.paused ? 'Photo (Frozen)' : 'Photo (Live)') : (weather.rain > 0.2 ? 'Rain' : (weather.wetness > 0.35 ? 'Wet' : 'Dry'));
    statsEl.textContent = `${Math.round(fps)} fps · ${tag} · ${tomahawkState.mode !== 'off' ? tomahawkState.mode : hatInventory.getActive()}`;
  }
  requestAnimationFrame(animate);
}

// ---------- Deterministic QA Views & window.__atelierQA ----------
function setQAView(name) {
  const px = player.pos.x, py = player.pos.y, pz = player.pos.z;
  const headPos = new THREE.Vector3(px, py + 1.62, pz);
  if (player.bones.head?.bone) { player.root.updateMatrixWorld(true); player.bones.head.bone.getWorldPosition(headPos); }
  const fX = Math.sin(player.yaw), fZ = Math.cos(player.yaw), rX = Math.cos(player.yaw), rZ = -Math.sin(player.yaw);

  if (name === 'cgi_wire_closeup') {
    camState.override = { pos: [px + 0.56, py + 1.12, pz + 1.05], target: [px + 0.14, py + 1.05, pz], fov: 32 };
  } else if (name === 'handle_grip_closeup') {
    const gx = _gripWorld.x || px, gy = _gripWorld.y || (py + 1.85), gz = _gripWorld.z || (pz + 0.25);
    camState.override = { pos: [gx - 0.62, gy + 0.36, gz + 0.52], target: [gx, gy + 0.02, gz], fov: 32 };
  } else if (name === 'hat_pinch_closeup') {
    const hx = tomahawkState.waveHat ? tomahawkState.waveHat.group.position.x : (px - 0.38);
    const hy = tomahawkState.waveHat ? tomahawkState.waveHat.group.position.y : (py + 2.85);
    const hz = tomahawkState.waveHat ? tomahawkState.waveHat.group.position.z : (pz + 0.12);
    camState.override = { pos: [hx + 0.25, hy + 0.12, hz + 0.85], target: [hx, hy + 0.02, hz], fov: 32 };
  } else if (name === 'hat_pinch_top_check') {
    const hx = tomahawkState.waveHat ? tomahawkState.waveHat.group.position.x : (px - 0.38);
    const hy = tomahawkState.waveHat ? tomahawkState.waveHat.group.position.y : (py + 2.85);
    const hz = tomahawkState.waveHat ? tomahawkState.waveHat.group.position.z : (pz + 0.12);
    camState.override = { pos: [hx - 0.22, hy + 0.42, hz + 0.58], target: [hx, hy + 0.02, hz], fov: 32 };
  } else if (name === 'yeehaw_front_check') {
    camState.override = { pos: [px + 0.22, py + 2.32, pz + 3.45], target: [px, py + 2.25, pz], fov: 36 };
  } else if (name === 'yeehaw_banner') {
    camState.override = { pos: [px - 3.0, py + 2.45, pz + 4.35], target: [px + 0.15, py + 2.15, pz + 0.15], fov: 38 };
  } else if (name === 'pfp_ring_portrait') {
    camState.override = { pos: [headPos.x + fX * 0.78 + rX * 0.22, headPos.y + 0.04, headPos.z + fZ * 0.78 + rZ * 0.22], target: [headPos.x, headPos.y + 0.02, headPos.z], fov: 32 };
  } else if (name === 'night_moon_vista') {
    camState.override = { pos: [px + 1.85, py + 1.25, pz + 4.55], target: [px + 0.4, py + 2.55, pz - 12.0], fov: 45 };
  } else {
    camState.override = null;
  }
  updateCamera();
}

window.__atelierQA = {
  ready: () => Boolean(player.ready && firstFrameRendered),
  getInfo: () => ({
    backend: BACKEND, adapter: ADAPTER, compat: compatMode,
    triangles: Math.round(player.triangles + (worldData.worldTriangles || 0)),
    calls: callTracker.calls, fps: Math.round(fps),
    activeHat: hatInventory.getActive(), tomahawkMode: tomahawkState.mode, tomahawkHat: tomahawkState.missileHat,
    photoMode: photoMode.open, animClips: Object.keys(player.actions),
    boneCount: Object.keys(player.bones).length, errors: errors.slice(),
  }),
  setControl: async (id, value) => {
    if (id === 'hat') equipHat(String(value || 'none'));
    else if (id === 'view') setQAView(String(value || 'free'));
    else if (id === 'timeOfDay') setTimeOfDay(String(value || 'sunset'));
    else if (id === 'weather') setWeatherMode(String(value || 'dry'));
    else if (id === 'tomahawkMode') { setTomahawkMode(String(value || 'off')); updateTomahawkMounted(0.016); }
    else if (id === 'tomahawkHat') { await ensureMissileHat(String(value || 'none')); setTomahawkHat(String(value || 'none')); }
    else if (id === 'caption' && value && typeof value === 'object') { Object.assign(photoMode.caption, value); redrawOverlay(); }
    else if (id === 'frameMode') { photoMode.frameMode = String(value || 'free'); redrawOverlay(); }
    else if (id === 'ring' && value && typeof value === 'object') { Object.assign(photoMode.ring, value); redrawOverlay(); }
    else if (id === 'filter') postFx.applyPreset(String(value || 'none'));
    else if (id === 'light' && value && typeof value === 'object') { Object.assign(photoMode.light, value); applyPhotoLighting(); }
    else if (id === 'lightReset') resetPhotoLighting();
    else if (id === 'photoTab') {
      const t = String(value || 'cam');
      document.querySelectorAll('.pm-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
      document.querySelectorAll('.pm-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
    }
    else if (id === 'dof') { photoMode.dof = Number(value) || 0; uDofAperture.value = photoMode.dof; }
    else if (id === 'photoMode') togglePhotoMode(Boolean(value));
    else if (id === 'hud') { document.body.classList.toggle('qa-clean', !value); redrawOverlay(); }
    else if (id === 'inventoryOpen') toggleInventory(Boolean(value));
    else if (id === 'resetPlayer') {
      setTomahawkMode('off');
      player.pos.set(0, evalTerrainHeight(0, 2.0), 2.0);
      player.velY = 0; player.grounded = true; player.wasGrounded = true; player.yaw = 0; player.speed = 0;
      player.root.position.copy(player.pos); player.root.rotation.y = 0;
      if (player.mixer) {
        for (const [k, a] of Object.entries(player.actions)) a.setEffectiveWeight(k === 'Idle' ? 1.0 : 0.0);
        player.mixer.update(0.016);
      }
      player.root.updateMatrixWorld(true);
      hatInventory.update(player.bones.head?.bone, 0.016, player.idleTime, 0);
    }
    pipeline.render();
  },

  // ---- Deterministic pose QA hooks (SPEC_POSE_QA.md Gate 1) ----
  qaFrozen: false,
  qaFreeze: (on) => { window.__atelierQA.qaFrozen = Boolean(on); },
  qaGetRefs: () => ({ scene, renderer, camera, player, tomahawkState }),
  // Deterministically step the AnimationMixer to an absolute clip fraction and
  // re-stage the Tomahawk/hat socket attachment. Returns the resolved time.
  qaStepClip: (clipName, fraction) => {
    if (!player.mixer || !player.actions[clipName]) {
      return { ok: false, error: `qaStepClip: unknown clip '${clipName}'` };
    }
    const act = player.actions[clipName];
    const dur = Math.max(0.01, act.getClip().duration);
    const clamped = Math.min(0.999999, Math.max(0, Number(fraction) || 0));
    const t = clamped * dur;
    tomahawkState.animTime = t;
    act.reset();
    act.play();
    act.setEffectiveWeight(1.0);
    player.mixer.setTime(t);
    player.root.updateMatrixWorld(true); // bone world matrices from the stepped clip pose
    // only the Tomahawk clips re-stage the mounted prop/hat sockets — never silently override Idle/Walk/Run/Jump
    if ((clipName === 'TomahawkYeehaw' || clipName === 'TomahawkRide') && tomahawkState.mode !== 'off') {
      updateTomahawkMounted(0); // hat/prop socket sync reads fresh bone world positions (incl. active rider hat)
    }
    player.root.updateMatrixWorld(true);
    if (tomahawkState.waveHat) tomahawkState.waveHat.group.updateMatrixWorld(true);
    scene.updateMatrixWorld(true); // hat/prop socket transforms fully synced for the deterministic audit
    // fresh skeleton.boneMatrices for the stepped pose (three.webgpu skinning reads them; prevents 1-frame-stale skin)
    player.root.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.update(); });
    return { ok: true, clip: clipName, duration: dur, time: t };
  },
};

loadCharacter().catch(e => {
  logErr('load', e.stack || e.message);
  if ($('loadStatus')) $('loadStatus').textContent = `Load failed: ${e.message}`;
});
requestAnimationFrame(animate);
