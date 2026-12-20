// Atelier WebGPU / TSL Acid Burn Braille & Post-Processing Filter Coterie
// Inspired by lastnpcalex.agency MIT-0 StudioBraille (space-braille-bh.js, signal-braille.js, acidburn.css).
// Pure three/tsl node pipeline targeting three r186.1 WebGPURenderer.

export const ACIDBURN_PALETTES = {
  scene: {
    label: 'Scene Color',
    invert: false,
    bg: '#06050c',
    ink: ['#b54cff', '#75fbfd', '#8cfdff'],
    dither: ['#06050c', '#3c2a6e', '#75fbfd', '#f2f7ff'],
  },
  'slop-loom': {
    label: 'Slop Loom',
    invert: false,
    bg: '#07060d',
    ink: ['#b54cff', '#75fbfd', '#8cfdff'],
    dither: ['#07060d', '#6c2bd9', '#b54cff', '#75fbfd'],
  },
  'cobalt-cyan': {
    label: 'Cobalt Cyan',
    invert: false,
    bg: '#060812',
    ink: ['#3b82f6', '#38bdf8', '#67e8f9'],
    dither: ['#060812', '#1d4ed8', '#38bdf8', '#99f6ff'],
  },
  'cobalt-violet': {
    label: 'Cobalt Violet',
    invert: false,
    bg: '#07060f',
    ink: ['#6d28d9', '#38bdf8', '#c084fc'],
    dither: ['#07060f', '#4c1d95', '#38bdf8', '#e9d5ff'],
  },
  'acidburn-og': {
    label: 'Acidburn OG',
    invert: false,
    bg: '#040308',
    ink: ['#bf00ff', '#00ffff', '#ff0099'],
    dither: ['#040308', '#bf00ff', '#ff0099', '#00ffff'],
  },
  'light-cobalt': {
    label: 'Light Cobalt',
    invert: true,
    bg: '#eef4fb',
    ink: ['#7c3aed', '#1d4ed8', '#0284c7'],
    dither: ['#eef4fb', '#93c5fd', '#1d4ed8', '#0b1630'],
  },
  crimson: {
    label: 'Crimson Snow',
    invert: false,
    bg: '#070409',
    ink: ['#9d174d', '#ff3b6b', '#ffd5e0'],
    dither: ['#070409', '#5c0c24', '#f43f5e', '#ffe4ea'],
  },
  gameboy: {
    label: 'DMG Phosphor',
    invert: false,
    bg: '#0f380f',
    ink: ['#306230', '#8bac0f', '#9bbc0f'],
    dither: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  },
};

export const ACIDBURN_PRESETS = {
  none: {
    label: 'Clean Render',
    mix: 1.0,
    braille: { enabled: false, mode: 'spatial', palette: 'slop-loom', cell: 8, threshold: 0.22, edge: 0.45, glow: 0.35 },
    dither: { enabled: false, mode: 'bayer8', palette: 'slop-loom', scale: 2, levels: 3 },
    glitch: { enabled: false, ca: 0.0, tear: 0.0, animate: true },
    crt: { enabled: false, scanlines: 0.0, grille: 0.0, halation: 0.0, curvature: 0.0, vignette: 0.0 },
  },
  braille_slop: {
    label: 'Acid Burn Braille · Slop Loom',
    mix: 1.0,
    braille: { enabled: true, mode: 'spatial', palette: 'slop-loom', cell: 8, threshold: 0.16, edge: 0.55, glow: 0.40 },
    dither: { enabled: false, mode: 'bayer8', palette: 'slop-loom', scale: 2, levels: 3 },
    glitch: { enabled: false, ca: 0.15, tear: 0.0, animate: true },
    crt: { enabled: true, scanlines: 0.14, grille: 0.0, halation: 0.22, curvature: 0.0, vignette: 0.18 },
  },
  braille_ramp: {
    label: 'StudioBraille · RAMP_BITS',
    mix: 1.0,
    braille: { enabled: true, mode: 'ramp', palette: 'cobalt-cyan', cell: 8, threshold: 0.14, edge: 0.35, glow: 0.32 },
    dither: { enabled: false, mode: 'bayer8', palette: 'cobalt-cyan', scale: 2, levels: 3 },
    glitch: { enabled: false, ca: 0.0, tear: 0.0, animate: true },
    crt: { enabled: false, scanlines: 0.0, grille: 0.0, halation: 0.18, curvature: 0.0, vignette: 0.12 },
  },
  braille_scene: {
    label: 'Scene Braille + Neon Glow',
    mix: 0.92,
    braille: { enabled: true, mode: 'spatial', palette: 'scene', cell: 7, threshold: 0.14, edge: 0.48, glow: 0.45 },
    dither: { enabled: false, mode: 'bayer8', palette: 'scene', scale: 2, levels: 4 },
    glitch: { enabled: false, ca: 0.22, tear: 0.0, animate: true },
    crt: { enabled: true, scanlines: 0.18, grille: 0.12, halation: 0.28, curvature: 0.0, vignette: 0.16 },
  },
  braille_og: {
    label: 'Acidburn OG · Cyber Braille',
    mix: 1.0,
    braille: { enabled: true, mode: 'spatial', palette: 'acidburn-og', cell: 7, threshold: 0.16, edge: 0.62, glow: 0.48 },
    dither: { enabled: false, mode: 'bayer8', palette: 'acidburn-og', scale: 2, levels: 3 },
    glitch: { enabled: true, ca: 0.38, tear: 0.12, animate: true },
    crt: { enabled: true, scanlines: 0.24, grille: 0.18, halation: 0.30, curvature: 0.04, vignette: 0.24 },
  },
  braille_light: {
    label: 'Light Cobalt · Alabaster Braille',
    mix: 1.0,
    braille: { enabled: true, mode: 'spatial', palette: 'light-cobalt', cell: 8, threshold: 0.24, edge: 0.58, glow: 0.0 },
    dither: { enabled: false, mode: 'bayer8', palette: 'light-cobalt', scale: 2, levels: 3 },
    glitch: { enabled: false, ca: 0.0, tear: 0.0, animate: true },
    crt: { enabled: false, scanlines: 0.0, grille: 0.0, halation: 0.0, curvature: 0.0, vignette: 0.05 },
  },
  bayer_acidburn: {
    label: 'Bayer 8×8 Acidburn Dither',
    mix: 0.95,
    braille: { enabled: false, mode: 'spatial', palette: 'acidburn-og', cell: 8, threshold: 0.18, edge: 0.4, glow: 0.25 },
    dither: { enabled: true, mode: 'bayer8', palette: 'acidburn-og', scale: 2, levels: 3 },
    glitch: { enabled: false, ca: 0.18, tear: 0.0, animate: true },
    crt: { enabled: true, scanlines: 0.22, grille: 0.15, halation: 0.24, curvature: 0.03, vignette: 0.20 },
  },
  crt_trinitron: {
    label: 'Trinitron CRT + Halation',
    mix: 0.92,
    braille: { enabled: false, mode: 'spatial', palette: 'slop-loom', cell: 8, threshold: 0.18, edge: 0.4, glow: 0.25 },
    dither: { enabled: false, mode: 'bayer8', palette: 'scene', scale: 2, levels: 4 },
    glitch: { enabled: false, ca: 0.24, tear: 0.0, animate: true },
    crt: { enabled: true, scanlines: 0.42, grille: 0.34, halation: 0.42, curvature: 0.08, vignette: 0.32 },
  },
  signal_glitch: {
    label: 'Signal Tear + Chromatic Glitch',
    mix: 0.95,
    braille: { enabled: false, mode: 'spatial', palette: 'acidburn-og', cell: 8, threshold: 0.18, edge: 0.4, glow: 0.25 },
    dither: { enabled: false, mode: 'bayer8', palette: 'scene', scale: 2, levels: 4 },
    glitch: { enabled: true, ca: 0.58, tear: 0.42, animate: true },
    crt: { enabled: true, scanlines: 0.26, grille: 0.20, halation: 0.28, curvature: 0.04, vignette: 0.22 },
  },
};

function hexToSrgbVec3(THREE, hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16) || 0;
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function cloneDefaultState() {
  return JSON.parse(JSON.stringify({ preset: 'none', ...ACIDBURN_PRESETS.none }));
}

export function createAcidburnPostStack(THREE, TSL, renderPipeline, linearSourceNode, opts = {}) {
  const {
    Fn,
    abs,
    clamp,
    cos,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    min,
    mix,
    mod,
    pow,
    renderOutput,
    screenCoordinate,
    screenSize,
    screenUV,
    select,
    sin,
    smoothstep,
    step,
    uniform,
    vec2,
    vec3,
    vec4,
    convertToTexture,
  } = TSL;

  const state = cloneDefaultState();
  let lastActive = false;

  // Uniforms
  const uMix = uniform(1.0);
  const uDpr = uniform(1.0);
  const uTime = uniform(0.0);

  // Glitch & Chromatic Aberration
  const uGlitchTear = uniform(0.0);
  const uGlitchAnim = uniform(1.0);
  const uCaStrength = uniform(0.0);
  const uCurvature = uniform(0.0);

  // Dither
  const uDitherMode = uniform(0.0); // 0=off, 1=bayer8, 2=halftone
  const uDitherScale = uniform(2.0);
  const uDitherLevels = uniform(3.0);
  const uDitherUsePal = uniform(1.0);
  const uDitherCol0 = uniform(hexToSrgbVec3(THREE, '#07060d'));
  const uDitherCol1 = uniform(hexToSrgbVec3(THREE, '#6c2bd9'));
  const uDitherCol2 = uniform(hexToSrgbVec3(THREE, '#b54cff'));
  const uDitherCol3 = uniform(hexToSrgbVec3(THREE, '#75fbfd'));

  // Braille
  const uBrailleMode = uniform(0.0); // 0=off, 1=spatial 2x4, 2=ramp RAMP_BITS
  const uBrailleCell = uniform(8.0);
  const uBrailleThresh = uniform(0.16);
  const uBrailleEdge = uniform(0.55);
  const uBrailleGlow = uniform(0.40);
  const uBrailleSceneCol = uniform(0.0);
  const uBrailleInvert = uniform(0.0);
  const uBrailleBg = uniform(hexToSrgbVec3(THREE, '#07060d'));
  const uInkTop = uniform(hexToSrgbVec3(THREE, '#b54cff'));
  const uInkMid = uniform(hexToSrgbVec3(THREE, '#75fbfd'));
  const uInkBot = uniform(hexToSrgbVec3(THREE, '#8cfdff'));

  // CRT
  const uCrtScan = uniform(0.0);
  const uCrtGrille = uniform(0.0);
  const uCrtHalation = uniform(0.0);
  const uCrtVignette = uniform(0.0);

  const displayTex = convertToTexture(renderOutput(linearSourceNode));

  // Pure float Bayer 8x8 matrix (matches classic recursive Bayer matrix [0..63] mapped to [-0.5..+0.5])
  const bayer2 = Fn(([p]) => {
    const mx = mod(floor(p.x), float(2.0));
    const my = mod(floor(p.y), float(2.0));
    return abs(mx.sub(my)).mul(2.0).add(my);
  });

  const bayer8 = Fn(([p]) => {
    const b0 = bayer2(p).mul(16.0);
    const b1 = bayer2(floor(p.div(2.0))).mul(4.0);
    const b2 = bayer2(floor(p.div(4.0)));
    return b0.add(b1).add(b2).add(0.5).div(64.0).sub(0.5);
  });

  const lumaOf = c => dot(c, vec3(0.2126, 0.7152, 0.0722));

  // Sample warped display UV (CRT curvature + Glitch slice tears + Radial chromatic dispersion)
  const sampleSceneAtUV = Fn(([uvIn]) => {
    const uvc = clamp(uvIn, vec2(0.0005), vec2(0.9995));
    const tSeed = floor(uTime.mul(14.0)).mul(uGlitchAnim);
    const bandY = floor(uvc.y.mul(42.0));
    const sliceRand = fract(sin(bandY.mul(127.1).add(tSeed.mul(311.7))).mul(43758.5453));
    const fineRand = fract(sin(floor(uvc.y.mul(220.0)).mul(19.3).add(tSeed.mul(71.9))).mul(19283.41));
    const sliceHit = step(float(1.0).sub(uGlitchTear.mul(0.45)), sliceRand);
    const sliceShift = sliceRand.sub(0.5).mul(0.11).mul(uGlitchTear).mul(sliceHit);
    const jitter = fineRand.sub(0.5).mul(0.012).mul(uGlitchTear).mul(step(0.84, fineRand));
    const warpedX = fract(uvc.x.add(sliceShift).add(jitter));
    const uvW = clamp(vec2(warpedX, uvc.y), vec2(0.0005), vec2(0.9995));

    const rad = uvW.sub(0.5);
    const rLen = length(rad);
    const caOff = rad.mul(uCaStrength.mul(0.011).mul(rLen.add(0.25))).add(vec2(uGlitchTear.mul(0.006), 0.0));
    const r = displayTex.sample(clamp(uvW.add(caOff), vec2(0.0005), vec2(0.9995))).r;
    const gSample = displayTex.sample(uvW);
    const b = displayTex.sample(clamp(uvW.sub(caOff), vec2(0.0005), vec2(0.9995))).b;
    return vec4(r, gSample.g, b, gSample.a);
  });

  // Apply optional Dither + Palette quantization to an sRGB color at physical pixel coordinate
  const applyDitherColor = Fn(([colIn, pixCoord]) => {
    const sc = max(float(1.0), uDitherScale.mul(uDpr));
    const cellP = floor(pixCoord.div(sc));
    const bVal = bayer8(cellP);
    const hAngle = dot(cellP, vec2(0.75, -0.45));
    const hOrtho = dot(cellP, vec2(0.45, 0.75));
    const hVal = sin(hAngle).mul(cos(hOrtho)).mul(0.45);
    const thresh = select(uDitherMode.lessThan(1.5), bVal, hVal);

    // Scene quantized RGB
    const lv = max(float(2.0), uDitherLevels);
    const steps = lv.sub(1.0);
    const qScene = clamp(floor(clamp(colIn.add(thresh.div(steps)), vec3(0.0), vec3(1.0)).mul(steps).add(0.5)).div(steps), vec3(0.0), vec3(1.0));

    // Palette 4-stop ramp quantization driven by dithered perceptual luminance
    const lumD = clamp(lumaOf(colIn).add(thresh.mul(0.32)), float(0.0), float(1.0));
    const idxP = clamp(floor(lumD.mul(3.999)), float(0.0), float(3.0));
    let qPal = uDitherCol0;
    qPal = select(idxP.greaterThan(0.5), uDitherCol1, qPal);
    qPal = select(idxP.greaterThan(1.5), uDitherCol2, qPal);
    qPal = select(idxP.greaterThan(2.5), uDitherCol3, qPal);

    const dithered = select(uDitherUsePal.greaterThan(0.5), qPal, qScene);
    return select(uDitherMode.greaterThan(0.5), dithered, colIn);
  });

  // Compute Sobel gradient magnitude around uvCenter for contour / isoline boost
  const edgeMagnitudeAt = Fn(([uvC, stepUv]) => {
    const lL = lumaOf(sampleSceneAtUV(uvC.sub(vec2(stepUv.x, 0.0))).rgb);
    const lR = lumaOf(sampleSceneAtUV(uvC.add(vec2(stepUv.x, 0.0))).rgb);
    const lU = lumaOf(sampleSceneAtUV(uvC.sub(vec2(0.0, stepUv.y))).rgb);
    const lD = lumaOf(sampleSceneAtUV(uvC.add(vec2(0.0, stepUv.y))).rgb);
    return length(vec2(lR.sub(lL), lD.sub(lU)));
  });

  const filteredOutputNode = Fn(() => {
    const rawUv = screenUV;
    // Gentle optional CRT barrel distortion
    const centered = rawUv.sub(0.5).mul(2.0);
    const r2 = dot(centered, centered);
    const distScale = float(1.0).sub(uCurvature.mul(r2));
    const cornerComp = float(1.0).sub(uCurvature.mul(2.0));
    const curvedUv = centered.div(max(float(0.25), distScale)).mul(cornerComp).mul(0.5).add(0.5);
    const activeUv = select(uCurvature.greaterThan(0.001), curvedUv, rawUv);
    const insideBezel = step(float(0.0), activeUv.x).mul(step(activeUv.x, float(1.0))).mul(step(float(0.0), activeUv.y)).mul(step(activeUv.y, float(1.0)));

    const pixCoord = activeUv.mul(screenSize);
    const baseDisplay = displayTex.sample(clamp(rawUv, vec2(0.0005), vec2(0.9995)));
    const warpedSample = sampleSceneAtUV(activeUv);
    let colorOut = applyDitherColor(warpedSample.rgb, pixCoord);

    // Stage 3: Acid Burn Braille (Spatial 2x4 sub-dot OR 9-level RAMP_BITS)
    const cellW = max(float(3.0), uBrailleCell.mul(uDpr));
    const cellH = cellW.mul(1.75); // exact 8:14 aspect from space-braille-bh.js
    const cellSize = vec2(cellW, cellH);
    const cellId = floor(pixCoord.div(cellSize));
    const cellLocal = pixCoord.sub(cellId.mul(cellSize));
    const normLocal = cellLocal.div(cellSize);

    // 2x4 sub-dot coordinate & SDF (matches space-braille-bh.js dot geometry)
    const sx = select(normLocal.x.lessThan(0.5), float(0.0), float(1.0));
    const sy = clamp(floor(normLocal.y.mul(4.0)), float(0.0), float(3.0));
    const dotCx = select(sx.lessThan(0.5), float(0.28), float(0.72));
    const dotCy = sy.add(0.5).div(4.0);
    const dx = abs(normLocal.x.sub(dotCx)).mul(cellW);
    const dy = abs(normLocal.y.sub(dotCy)).mul(cellH);
    const dotHalf = cellW.mul(0.142);
    const aa = float(0.52).mul(uDpr);
    const dotShape = float(1.0).sub(smoothstep(dotHalf.mul(0.68), dotHalf.mul(1.08), dx))
      .mul(float(1.0).sub(smoothstep(dotHalf.mul(0.68), dotHalf.mul(1.08), dy)));

    // Sub-dot spatial sample (each of the 8 dots tests its own UV!)
    const dotPix = cellId.mul(cellSize).add(vec2(dotCx.mul(cellW), dotCy.mul(cellH)));
    const dotUv = clamp(dotPix.div(screenSize), vec2(0.0005), vec2(0.9995));
    const dotRgb = applyDitherColor(sampleSceneAtUV(dotUv).rgb, dotPix);

    // Cell center + 4-corner 5-tap sample (peak preservation from space-braille-bh.js)
    const cellCenterPix = cellId.add(0.5).mul(cellSize);
    const cellUv = clamp(cellCenterPix.div(screenSize), vec2(0.0005), vec2(0.9995));
    const dCellUv = cellSize.mul(0.28).div(screenSize);
    const c0 = sampleSceneAtUV(cellUv).rgb;
    const c1 = sampleSceneAtUV(cellUv.add(vec2(dCellUv.x.negate(), dCellUv.y.negate()))).rgb;
    const c2 = sampleSceneAtUV(cellUv.add(vec2(dCellUv.x, dCellUv.y.negate()))).rgb;
    const c3 = sampleSceneAtUV(cellUv.add(vec2(dCellUv.x.negate(), dCellUv.y))).rgb;
    const c4 = sampleSceneAtUV(cellUv.add(vec2(dCellUv.x, dCellUv.y))).rgb;
    const avgRgb = c0.mul(2.0).add(c1).add(c2).add(c3).add(c4).div(6.0);
    const peakRgb = max(c0, max(max(c1, c2), max(c3, c4)));
    const cellRgb = applyDitherColor(mix(avgRgb, peakRgb, 0.45), cellCenterPix);

    // Light Cobalt inverts luminance so dark subject shapes draw dense dark ink on #eef4fb alabaster
    const dotLumRaw = max(lumaOf(dotRgb), max(dotRgb.r, max(dotRgb.g, dotRgb.b)).mul(0.88));
    const cellLumRaw = max(lumaOf(cellRgb), max(cellRgb.r, max(cellRgb.g, cellRgb.b)).mul(0.88));
    const dotLum = select(uBrailleInvert.greaterThan(0.5), float(1.0).sub(dotLumRaw), dotLumRaw);
    const cellLum = select(uBrailleInvert.greaterThan(0.5), float(1.0).sub(cellLumRaw), cellLumRaw);

    const edgeStep = vec2(float(1.5).mul(uDpr)).div(screenSize);
    const dotEdge = edgeMagnitudeAt(dotUv, edgeStep).mul(uBrailleEdge);
    const cellEdge = edgeMagnitudeAt(cellUv, edgeStep).mul(uBrailleEdge);

    const dotEnergy = clamp(dotLum.add(dotEdge.mul(0.75)), float(0.0), float(1.0));
    const cellEnergy = clamp(cellLum.add(cellEdge.mul(0.65)), float(0.0), float(1.0));

    // Sub-dot fill rank (matches StudioBraille RAMP_BITS ordering [0x02,0x10,0x20,0x04,0x01,0x40,0x08,0x80])
    let reqL = float(5.0);
    reqL = select(sy.lessThan(2.5), float(4.0), reqL);
    reqL = select(sy.lessThan(1.5), float(1.0), reqL);
    reqL = select(sy.lessThan(0.5), float(8.0), reqL);
    let reqR = float(6.0);
    reqR = select(sy.lessThan(2.5), float(3.0), reqR);
    reqR = select(sy.lessThan(1.5), float(2.0), reqR);
    reqR = select(sy.lessThan(0.5), float(7.0), reqR);
    const reqIdx = select(sx.lessThan(0.5), reqL, reqR);

    // Mode 1: Spatial 2x4 sub-dot activation with tonal rank gradation (preserves sub-cell contours + midtone shading)
    const dotRankFrac = reqIdx.sub(1.0).div(7.0);
    const dotCut = mix(uBrailleThresh, max(uBrailleThresh.add(0.18), float(0.84)), dotRankFrac.mul(0.72));
    const spatialOn = smoothstep(dotCut.sub(0.045), dotCut.add(0.065), dotEnergy);

    // Mode 2: StudioBraille 9-level RAMP_BITS [0x00,0x02,0x12,0x32,0x36,0x76,0xF6,0xFE,0xFF]
    const rampNorm = clamp(cellEnergy.sub(uBrailleThresh).div(max(float(0.08), float(1.0).sub(uBrailleThresh))), float(0.0), float(0.999));
    const rampIdx = select(cellEnergy.greaterThan(uBrailleThresh), floor(rampNorm.mul(8.0)).add(1.0), float(0.0));
    const rampOn = step(reqIdx.sub(0.5), rampIdx);

    const activeDot = select(uBrailleMode.lessThan(1.5), spatialOn, rampOn);

    // Acid Burn vertical + energy ink gradient
    const yFrac = clamp(activeUv.y, float(0.0), float(1.0));
    const gradInk = select(
      yFrac.lessThan(0.5),
      mix(uInkTop, uInkMid, yFrac.mul(2.0)),
      mix(uInkMid, uInkBot, yFrac.sub(0.5).mul(2.0))
    );
    const sceneInk = clamp(mix(dotRgb, cellRgb, step(float(1.5), uBrailleMode)).mul(1.22), vec3(0.0), vec3(1.0));
    const inkCol = select(uBrailleSceneCol.greaterThan(0.5), sceneInk, gradInk);

    const dotEnergyForAlpha = select(uBrailleMode.lessThan(1.5), dotEnergy, cellEnergy);
    const dotAlpha = clamp(float(0.38).add(dotEnergyForAlpha.mul(0.62)), float(0.0), float(1.0));
    let brailleCol = mix(uBrailleBg, inkCol, activeDot.mul(dotShape).mul(dotAlpha));

    // Subtle terminal phosphor glow on dark polarity
    const glowTerm = inkCol.mul(cellEnergy).mul(uBrailleGlow.mul(0.28)).mul(float(1.0).sub(uBrailleInvert));
    brailleCol = clamp(brailleCol.add(glowTerm), vec3(0.0), vec3(1.0));

    colorOut = select(uBrailleMode.greaterThan(0.5), brailleCol, colorOut);

    // Stage 4: CRT Scanlines + RGB Aperture Grille + Highlight Halation + Vignette
    const cssY = pixCoord.y.div(uDpr);
    const cssX = pixCoord.x.div(uDpr);
    const scanWave = sin(cssY.mul(Math.PI)).mul(0.5).add(0.5);
    const scanMul = float(1.0).sub(uCrtScan.mul(0.46).mul(scanWave));

    const triad = mod(floor(cssX), float(3.0));
    const gR = select(triad.lessThan(0.5), float(1.16), float(0.76));
    const gG = select(abs(triad.sub(1.0)).lessThan(0.5), float(1.16), float(0.76));
    const gB = select(triad.greaterThan(1.5), float(1.16), float(0.76));
    const grilleMul = mix(vec3(1.0), vec3(gR, gG, gB), uCrtGrille);

    // 4-tap phosphor halation around bright pixels
    const haloStep = vec2(float(3.0).mul(uDpr)).div(screenSize);
    const hAvg = sampleSceneAtUV(activeUv.add(vec2(haloStep.x, 0.0))).rgb
      .add(sampleSceneAtUV(activeUv.sub(vec2(haloStep.x, 0.0))).rgb)
      .add(sampleSceneAtUV(activeUv.add(vec2(0.0, haloStep.y))).rgb)
      .add(sampleSceneAtUV(activeUv.sub(vec2(0.0, haloStep.y))).rgb)
      .mul(0.25);
    const hPeak = clamp(lumaOf(hAvg).sub(0.55).div(0.45), float(0.0), float(1.0));
    const haloAdd = hAvg.mul(hPeak).mul(uCrtHalation.mul(0.42));

    const vig = clamp(float(1.0).sub(uCrtVignette.mul(r2).mul(0.42)), float(0.15), float(1.0));
    colorOut = clamp(colorOut.mul(scanMul).mul(grilleMul).add(haloAdd).mul(vig), vec3(0.0), vec3(1.0)).mul(insideBezel);

    // Master mix blend over clean tone-mapped display render
    const finalRgb = mix(baseDisplay.rgb, colorOut, uMix);
    return vec4(finalRgb, baseDisplay.a);
  })();

  function isActive() {
    if (state.mix <= 0.001) return false;
    return Boolean(
      state.braille.enabled ||
      state.dither.enabled ||
      state.glitch.enabled ||
      state.glitch.ca > 0.005 ||
      state.crt.enabled
    );
  }

  function syncUniforms() {
    uMix.value = THREE.MathUtils.clamp(Number(state.mix) || 0, 0, 1);

    // Glitch & CA
    uGlitchTear.value = state.glitch.enabled ? THREE.MathUtils.clamp(Number(state.glitch.tear) || 0, 0, 1) : 0.0;
    uGlitchAnim.value = state.glitch.animate !== false ? 1.0 : 0.0;
    uCaStrength.value = THREE.MathUtils.clamp(Number(state.glitch.ca) || 0, 0, 1.5);
    uCurvature.value = state.crt.enabled ? THREE.MathUtils.clamp(Number(state.crt.curvature) || 0, 0, 0.35) : 0.0;

    // Dither
    if (state.dither.enabled) {
      uDitherMode.value = state.dither.mode === 'halftone' ? 2.0 : 1.0;
    } else {
      uDitherMode.value = 0.0;
    }
    uDitherScale.value = THREE.MathUtils.clamp(Number(state.dither.scale) || 2, 1, 6);
    uDitherLevels.value = THREE.MathUtils.clamp(Number(state.dither.levels) || 3, 2, 8);
    const dPalKey = state.dither.palette || 'scene';
    const dPal = ACIDBURN_PALETTES[dPalKey];
    if (dPal && dPalKey !== 'scene' && dPal.dither) {
      uDitherUsePal.value = 1.0;
      uDitherCol0.value.copy(hexToSrgbVec3(THREE, dPal.dither[0]));
      uDitherCol1.value.copy(hexToSrgbVec3(THREE, dPal.dither[1]));
      uDitherCol2.value.copy(hexToSrgbVec3(THREE, dPal.dither[2]));
      uDitherCol3.value.copy(hexToSrgbVec3(THREE, dPal.dither[3]));
    } else {
      uDitherUsePal.value = 0.0;
    }

    // Braille
    if (state.braille.enabled) {
      uBrailleMode.value = state.braille.mode === 'ramp' ? 2.0 : 1.0;
    } else {
      uBrailleMode.value = 0.0;
    }
    uBrailleCell.value = THREE.MathUtils.clamp(Number(state.braille.cell) || 8, 4, 18);
    uBrailleThresh.value = THREE.MathUtils.clamp(Number(state.braille.threshold) || 0.16, 0.02, 0.85);
    uBrailleEdge.value = THREE.MathUtils.clamp(Number(state.braille.edge) || 0, 0, 1.5);
    uBrailleGlow.value = THREE.MathUtils.clamp(Number(state.braille.glow) || 0, 0, 1);

    const bPalKey = state.braille.palette || 'slop-loom';
    const bPal = ACIDBURN_PALETTES[bPalKey] || ACIDBURN_PALETTES['slop-loom'];
    uBrailleSceneCol.value = bPalKey === 'scene' ? 1.0 : 0.0;
    uBrailleInvert.value = bPal.invert ? 1.0 : 0.0;
    uBrailleBg.value.copy(hexToSrgbVec3(THREE, bPal.bg));
    uInkTop.value.copy(hexToSrgbVec3(THREE, bPal.ink[0]));
    uInkMid.value.copy(hexToSrgbVec3(THREE, bPal.ink[1]));
    uInkBot.value.copy(hexToSrgbVec3(THREE, bPal.ink[2]));

    // CRT
    if (state.crt.enabled) {
      uCrtScan.value = THREE.MathUtils.clamp(Number(state.crt.scanlines) || 0, 0, 1);
      uCrtGrille.value = THREE.MathUtils.clamp(Number(state.crt.grille) || 0, 0, 1);
      uCrtHalation.value = THREE.MathUtils.clamp(Number(state.crt.halation) || 0, 0, 1);
      uCrtVignette.value = THREE.MathUtils.clamp(Number(state.crt.vignette) || 0, 0, 1);
    } else {
      uCrtScan.value = 0.0;
      uCrtGrille.value = 0.0;
      uCrtHalation.value = 0.0;
      uCrtVignette.value = 0.0;
    }

    const active = isActive();
    if (active !== lastActive) {
      lastActive = active;
      if (active) {
        renderPipeline.outputColorTransform = false;
        renderPipeline.outputNode = filteredOutputNode;
      } else {
        renderPipeline.outputColorTransform = true;
        renderPipeline.outputNode = linearSourceNode;
      }
      renderPipeline.needsUpdate = true;
    }
    if (opts.onChange) opts.onChange(state, active);
  }

  function applyPreset(name) {
    const p = ACIDBURN_PRESETS[name];
    if (!p) return state;
    state.preset = name;
    state.mix = p.mix;
    Object.assign(state.braille, p.braille);
    Object.assign(state.dither, p.dither);
    Object.assign(state.glitch, p.glitch);
    Object.assign(state.crt, p.crt);
    syncUniforms();
    return state;
  }

  function setState(patch = {}) {
    const hasOverrides = patch.mix !== undefined || patch.braille || patch.dither || patch.glitch || patch.crt;
    if (patch.preset !== undefined) {
      applyPreset(patch.preset);
      if (!hasOverrides) return state;
    }
    if (patch.mix !== undefined) state.mix = Number(patch.mix);
    if (patch.braille) Object.assign(state.braille, patch.braille);
    if (patch.dither) Object.assign(state.dither, patch.dither);
    if (patch.glitch) Object.assign(state.glitch, patch.glitch);
    if (patch.crt) Object.assign(state.crt, patch.crt);
    if (hasOverrides && patch.preset === undefined) state.preset = 'custom';
    syncUniforms();
    return state;
  }

  function update(elapsedSec, dpr = 1) {
    uTime.value = Number(elapsedSec) || 0;
    uDpr.value = Math.max(0.5, Number(dpr) || 1);
  }

  return {
    state,
    isActive,
    applyPreset,
    setState,
    syncUniforms,
    update,
    presets: ACIDBURN_PRESETS,
    palettes: ACIDBURN_PALETTES,
  };
}
