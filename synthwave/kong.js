// "NPC Alex rides the Tomahawk!" props: an anime-faced Tomahawk cruise missile ("PROUDLY POWERED BY
// ANTHROPIC") and a cattleman cowboy hat for the Major Kong (Dr. Strangelove) scene.
// Procedural, no imports: THREE is passed in. Units are metres.
//   createTomahawk(THREE, opts) -> {group, anchors, update(tSec), dispose}
//     +Z = nose, +Y = up, group origin = the saddle on top of the body, 40% of the way from tail to nose.
//   createCowboyHat(THREE, opts) -> {group, dispose}
//     origin = centre of the head opening, crown up (+Y), front +Z.

const L = 5.6, R = 0.26, TAIL = -0.4 * L, NOSE = 0.6 * L, AXY = -R;   // body axis sits one radius below the saddle
const PAINT = 0xc6c8cc, DARK = 0x6f747c;

export const FACE_DEFAULTS = {size: 1, openness: .45, gazeIn: .3, gazeUp: .15, brow: .5, blush: .78, tears: 1, mouth: 1};
export const FACE_RANGES = {size: [.65, 1.4], openness: [0, 1], gazeIn: [-1, 1], gazeUp: [-1, 1], brow: [-1, 1], blush: [0, 1], tears: [0, 1], mouth: [.5, 1.5]};
export function normalizeFace(values = {}) {
  return Object.fromEntries(Object.entries(FACE_DEFAULTS).map(([k, d]) => {
    const v = values[k], [lo, hi] = FACE_RANGES[k];
    return [k, Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d];
  }));
}

function canvasTex(THREE, cv, aniso = 8) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

// ---- the face: transparent decal drawn in a 1000-unit square whose half-width equals the nose radius ----
// Half-lidded glossy eyes, inward worried brows, a continuous blush across the
// bridge and cheeks, and the source's :3 mouth.
function drawFace(size = 2048, face = FACE_DEFAULTS, cv = document.createElement('canvas')) {
  if (cv.width !== size || cv.height !== size) cv.width = cv.height = size;
  const c = cv.getContext('2d'), s = size / 1000;
  c.clearRect(0, 0, size, size);
  c.save(); c.scale(s, s);
  const FY = 520;   // vertical centre of the face block
  // soft skin patch (feathered), a touch lighter and pinker than the paint
  const sg = c.createRadialGradient(500, FY, 40, 500, FY, 440);
  sg.addColorStop(0, 'rgba(238,222,226,0.92)'); sg.addColorStop(0.7, 'rgba(226,212,218,0.78)'); sg.addColorStop(1, 'rgba(214,204,212,0)');
  c.fillStyle = sg; c.beginPath(); c.ellipse(500, FY, 440, 430, 0, 0, Math.PI * 2); c.fill();
  // One feathered band crosses the bridge as well as both cheeks. Draw in
  // elliptical coordinates so the vertical edges fade instead of looking stamped.
  c.save(); c.translate(500, 618); c.scale(410, 122);
  const bg = c.createRadialGradient(0, 0, 0.08, 0, 0, 1);
  bg.addColorStop(0, `rgba(238,105,127,${face.blush})`);
  bg.addColorStop(0.56, `rgba(242,118,139,${face.blush * .63 / .78})`);
  bg.addColorStop(1, 'rgba(248,147,162,0)');
  c.fillStyle = bg; c.fillRect(-1, -1, 2, 2); c.restore();
  // eyes
  for (const sx of [-1, 1]) {
    const ex = 500 + sx * 188, ey = 482, o = sx;   // o = outward direction
    c.save(); c.translate(ex, ey);
    // A lowered upper lid cuts across the iris; the iris itself stays round.
    const lidLift = (face.openness - .45) * 160;
    const upperLid = () => {
      c.moveTo(-o * 122, 17);
      c.bezierCurveTo(-o * 65, -43 - lidLift, o * 48, -48 - lidLift, o * 126, -2);
    };
    const eyeOutline = () => {
      c.beginPath(); upperLid();
      c.bezierCurveTo(o * 108, 96, -o * 59, 126, -o * 122, 17);
      c.closePath();
    };
    // sclera with a little shading
    const sc = c.createLinearGradient(0, -130, 0, 140); sc.addColorStop(0, '#d9d2e0'); sc.addColorStop(0.35, '#f6f2f8'); sc.addColorStop(1, '#ece5f0');
    c.fillStyle = sc; eyeOutline(); c.fill();
    // Huge liquid violet irises, looking slightly upward and inward. Clip them
    // to the whites so the gaze reads as exaggerated sticker art on the nose.
    const ix=-o * face.gazeIn * (19 / .3), iy=-face.gazeUp * (13 / .15);
    c.save(); eyeOutline(); c.clip();
    const ig = c.createLinearGradient(0, -126, 0, 123);
    ig.addColorStop(0,'#20122f');ig.addColorStop(.35,'#62509d');ig.addColorStop(.7,'#b295e7');ig.addColorStop(1,'#f3d9ff');
    c.fillStyle=ig;c.beginPath();c.ellipse(ix,iy,106,127,0,0,Math.PI*2);c.fill();
    c.strokeStyle='#352044';c.lineWidth=7;c.stroke();
    c.fillStyle='#1c102b';c.beginPath();c.ellipse(ix,iy-16,37,66,0,0,Math.PI*2);c.fill();
    c.strokeStyle='rgba(248,207,255,.65)';c.lineWidth=4;
    for(let k=0;k<15;k++){const a=.1*Math.PI+k/14*.8*Math.PI;c.beginPath();c.moveTo(ix+Math.cos(a)*66,iy+Math.sin(a)*83);c.lineTo(ix+Math.cos(a)*92,iy+Math.sin(a)*112);c.stroke();}
    // Broad reflections, little star glints and the pooled lower tear line.
    c.fillStyle = '#ffffff';
    c.beginPath();c.ellipse(ix-33,iy-45,32,43,-.35,0,Math.PI*2);c.fill();
    c.beginPath();c.ellipse(ix+49,iy+37,16,21,.3,0,Math.PI*2);c.fill();
    c.fillStyle='rgba(255,249,255,.83)';c.beginPath();c.ellipse(ix,iy+96,59,15,0,0,Math.PI*2);c.fill();
    c.beginPath();c.moveTo(ix+49,iy-68);c.lineTo(ix+54,iy-55);c.lineTo(ix+67,iy-50);c.lineTo(ix+54,iy-45);c.lineTo(ix+49,iy-32);c.lineTo(ix+44,iy-45);c.lineTo(ix+31,iy-50);c.lineTo(ix+44,iy-55);c.closePath();c.fill();
    c.restore();
    // upper lid: heavy line + outward flick, lash tufts
    c.strokeStyle = '#150e1c'; c.lineCap = 'round'; c.lineJoin = 'round';
    c.lineWidth = 22; c.beginPath(); upperLid(); c.stroke();
    c.lineWidth = 15; c.beginPath(); c.moveTo(o * 117, -7); c.quadraticCurveTo(o * 151, -6, o * 174, -40); c.stroke();
    c.lineWidth = 9;
    c.beginPath(); c.moveTo(o * 112, 12); c.quadraticCurveTo(o * 149, 19, o * 172, 3); c.stroke();
    c.beginPath(); c.moveTo(o * 73, -25); c.quadraticCurveTo(o * 106, -39, o * 119, -55); c.stroke();
    // inner corner tick + lid crease
    c.lineWidth = 6; c.beginPath(); c.moveTo(-o * 119, 15); c.lineTo(-o * 124, 35); c.stroke();
    c.strokeStyle = 'rgba(40,24,50,0.45)'; c.lineWidth = 5; c.beginPath();
    c.moveTo(-o * 93, -24 - lidLift * .4); c.bezierCurveTo(-o * 32, -69 - lidLift * .8, o * 42, -69 - lidLift * .8, o * 97, -41 - lidLift * .4); c.stroke();
    // lower lid
    c.strokeStyle = 'rgba(60,40,78,0.75)'; c.lineWidth = 5; c.beginPath();
    c.moveTo(o * 126, -2); c.bezierCurveTo(o * 108, 96, -o * 59, 126, -o * 122, 17); c.stroke();
    c.save(); c.globalAlpha = face.tears;
    c.strokeStyle='rgba(238,251,255,.95)'; c.lineWidth=7; c.beginPath();
    c.moveTo(o * 103, 48); c.quadraticCurveTo(o * 17, 108, -o * 77, 65); c.stroke();
    const tg=c.createLinearGradient(o*126,71,o*126,153);tg.addColorStop(0,'rgba(213,225,255,.85)');tg.addColorStop(1,'rgba(252,252,255,.4)');
    c.fillStyle=tg;c.beginPath();c.moveTo(o*118,69);c.bezierCurveTo(o*143,105,o*150,135,o*131,145);c.bezierCurveTo(o*107,151,o*111,109,o*118,69);c.fill();
    c.strokeStyle='#fff';c.lineWidth=5;c.beginPath();c.moveTo(o*126,98);c.lineTo(o*134,126);c.stroke();
    c.restore();
    c.restore();
  }
  // Inner tips turn toward the bridge and lift, with the outer tails dropping.
  c.strokeStyle = '#2f2230'; c.lineWidth = 10; c.lineCap = 'round';
  for (const sx of [-1, 1]) {
    const b = face.brow - .5;
    c.beginPath(); c.moveTo(500 + sx * (62 - b * 24), 328 - b * 55);
    c.bezierCurveTo(500 + sx * 79, 351 - b * 35, 500 + sx * 190, 377 + b * 20, 500 + sx * 290, 386 + b * 35); c.stroke();
  }
  // bold ':3' cat mouth
  c.save(); c.translate(500, 704); c.scale(face.mouth, face.mouth); c.translate(-500, -704);
  c.strokeStyle = '#1b1218'; c.lineWidth = 13;
  c.beginPath(); c.arc(468, 704, 34, 0.04 * Math.PI, 0.96 * Math.PI); c.stroke();
  c.beginPath(); c.arc(536, 704, 34, 0.04 * Math.PI, 0.96 * Math.PI); c.stroke();
  c.restore();
  c.restore();
  return cv;
}

function drawText(size = 1024, mirror = false) {
  const cv = document.createElement('canvas'); cv.width = size; cv.height = size / 2;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, cv.width, cv.height);
  c.save();
  if (mirror) { c.translate(cv.width, 0); c.scale(-1, 1); }
  c.fillStyle = 'rgba(28,30,34,0.92)';
  c.font = `700 ${Math.round(size * 0.085)}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
  c.textBaseline = 'middle';
  const lines = ['PROUDLY', 'POWERED BY', 'ANTHROPIC'];
  lines.forEach((t, i) => c.fillText(t, size * 0.06, cv.height * (0.25 + i * 0.25)));
  // stencil bridges
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  for (let i = 0; i < 3; i++) for (let x = 0.09; x < 0.9; x += 0.083) c.fillRect(size * x, cv.height * (0.25 + i * 0.25) - 2, 3, 4);
  c.restore();
  return cv;
}

function drawBody(w = 2048, h = 512) {
  // u = around (0 = +x side going over the top), v = tail (0) -> nose (1)
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.fillStyle = '#c6c8cc'; c.fillRect(0, 0, w, h);
  // subtle weathering
  for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '60,60,70'},${Math.random() * 0.05})`; c.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 30, 1 + Math.random() * 3); }
  c.strokeStyle = 'rgba(70,74,82,0.55)'; c.lineWidth = 2;
  for (const v of [0.12, 0.31, 0.47, 0.63, 0.8]) { c.beginPath(); c.moveTo(0, h * (1 - v)); c.lineTo(w, h * (1 - v)); c.stroke(); }
  for (const u of [0.125, 0.375, 0.625, 0.875]) { c.beginPath(); c.moveTo(w * u, 0); c.lineTo(w * u, h); c.stroke(); }
  c.fillStyle = 'rgba(60,64,72,0.6)';
  for (const v of [0.12, 0.31, 0.47, 0.63, 0.8]) for (let u = 0; u < 1; u += 0.0125) { c.beginPath(); c.arc(w * u, h * (1 - v) + 6, 1.6, 0, Math.PI * 2); c.fill(); }
  // access hatches
  c.strokeStyle = 'rgba(60,64,72,0.7)';
  for (const [u, v] of [[0.25, 0.3], [0.75, 0.3], [0.5, 0.7], [0.25, 0.18]]) { c.strokeRect(w * u - 40, h * (1 - v) - 18, 80, 36); }
  // yellow band (live warhead) near the nose and a dark band near the tail
  c.fillStyle = 'rgba(214,170,40,0.9)'; c.fillRect(0, h * (1 - 0.875), w, h * 0.012);
  c.fillStyle = 'rgba(80,84,92,0.9)'; c.fillRect(0, h * (1 - 0.1), w, h * 0.02);
  return cv;
}

function lathe(THREE, prof, seg = 96) {
  // prof: [[r, z]] along the missile axis -> geometry around +Z with u around, v along
  const pts = prof.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4), z));
  const g = new THREE.LatheGeometry(pts, seg);
  g.rotateX(Math.PI / 2);       // lathe axis +Y -> +Z
  return g;
}

export function createTomahawk(THREE, opts = {}) {
  const {showText = true, exhaust = true, faceScale = 1} = opts;
  let face = normalizeFace({size: faceScale, ...opts.face});
  const group = new THREE.Group(); group.name = 'Anime Tomahawk cruise missile';
  const disposables = [];
  const keep = o => { disposables.push(o); return o; };
  const body = new THREE.Group(); body.position.y = AXY; group.add(body);

  const bodyTex = keep(canvasTex(THREE, drawBody()));
  const paint = keep(new THREE.MeshPhysicalMaterial({color: 0xffffff, map: bodyTex, metalness: 0.35, roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.4}));
  const dark = keep(new THREE.MeshStandardMaterial({color: DARK, metalness: 0.45, roughness: 0.5}));

  // fuselage: tail nozzle -> boat tail -> cylinder (the nose cap is separate, for the face)
  const zc = NOSE - 0.62;
  const prof = [[0.0, TAIL - 0.12], [0.12, TAIL - 0.12], [0.13, TAIL - 0.04], [0.19, TAIL], [0.235, TAIL + 0.16], [R, TAIL + 0.36]];
  for (let k = 1; k <= 24; k++) prof.push([R, TAIL + 0.36 + (zc - TAIL - 0.36) * k / 24]);
  const fus = keep(lathe(THREE, prof));
  // UVs: u around starting at +x, v along the length
  {
    const p = fus.attributes.position, uv = fus.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      let a = Math.atan2(y, x) / (Math.PI * 2); if (a < 0) a += 1;
      uv.setXY(i, a, (z - TAIL) / (NOSE - TAIL));
    }
  }
  const fusM = new THREE.Mesh(fus, paint); fusM.name = 'Tomahawk fuselage'; body.add(fusM);

  // nose: plain paint (no face baked in)
  const NL = 0.62;   // nose half-length
  const np = [];
  for (let k = 0; k <= 48; k++) { const t = k / 48, ang = t * Math.PI / 2; np.push([R * Math.cos(ang), zc + NL * Math.sin(ang)]); }
  const nose = keep(lathe(THREE, np));   // base -> tip, same direction as the fuselage profile
  {
    const p = nose.attributes.position, uv = nose.attributes.uv;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); uv.setXY(i, ((Math.atan2(p.getY(i), p.getX(i)) / (Math.PI * 2)) + 1) % 1, (z - TAIL) / (NOSE - TAIL)); }
  }
  const noseM = new THREE.Mesh(nose, paint); noseM.name = 'Tomahawk nose'; body.add(noseM);

  // face: a transparent decal shell that floats FACE_OFF in front of the nose (offset along the ellipsoid
  // normal), so it reads as a separate, slightly raised sticker. Planar projection along +Z; one canvas
  // half-width = the nose radius, so the face spans most of the nose.
  const FACE_OFF = 0.016, faceTex = keep(canvasTex(THREE, drawFace(2048, face)));
  faceTex.wrapS = faceTex.wrapT = THREE.ClampToEdgeWrapping;
  const faceMat = keep(new THREE.MeshPhysicalMaterial({color: 0xffffff, map: faceTex, transparent: true, depthWrite: false, metalness: 0.0, roughness: 0.32,
    clearcoat: 0.8, clearcoatRoughness: 0.2, polygonOffset: true, polygonOffsetFactor: -3}));
  const fp = [];
  const A0 = 20 * Math.PI / 180;
  for (let k = 0; k <= 48; k++) {
    const ang = A0 + (k / 48) * (Math.PI / 2 - A0);
    const nr = Math.cos(ang) / R, nz = Math.sin(ang) / NL, nl = Math.hypot(nr, nz);
    const tt = k / 48, off = FACE_OFF * (tt < 0.4 ? (tt / 0.4) ** 2 * (3 - 2 * tt / 0.4) : 1);   // meets the nose at the rim, floats at the centre
    fp.push([R * Math.cos(ang) + off * nr / nl, zc + NL * Math.sin(ang) + off * nz / nl]);
  }
  const faceG = keep(lathe(THREE, fp, 128));
  function updateFaceUV() {
    const p = faceG.attributes.position, uv = faceG.attributes.uv, half = R * face.size;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * half), 0.5 + (p.getY(i) + R * 0.02) / (2 * half));
    uv.needsUpdate = true;
  }
  updateFaceUV();
  function setFace(patch) {
    face = normalizeFace({...face, ...patch});
    drawFace(2048, face, faceTex.image); faceTex.needsUpdate = true; updateFaceUV();
    return {...face};
  }
  const faceM = new THREE.Mesh(faceG, faceMat); faceM.name = 'Tomahawk anime face decal'; faceM.renderOrder = 3; body.add(faceM);

  // bands
  for (const [z, w] of [[zc - 0.02, 0.025], [TAIL + 0.55, 0.03]]) {
    const b = new THREE.Mesh(keep(new THREE.CylinderGeometry(R + 0.004, R + 0.004, w, 96, 1, true)), dark);
    b.rotation.x = Math.PI / 2; b.position.z = z; body.add(b);
  }

  // wings: thin swept trapezoids, slightly below the centreline, mid body
  const wingShape = new THREE.Shape();
  const span = 1.3 - R, root = 0.46, tip = 0.28, sweep = 0.2;
  wingShape.moveTo(0, root / 2); wingShape.lineTo(span, root / 2 - sweep); wingShape.lineTo(span, root / 2 - sweep - tip); wingShape.lineTo(0, -root / 2); wingShape.closePath();
  const wingG = keep(new THREE.ExtrudeGeometry(wingShape, {depth: 0.018, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 3, curveSegments: 4}));
  wingG.translate(0, 0, -0.009);
  const wingMat = keep(new THREE.MeshPhysicalMaterial({color: 0xbcbfc4, metalness: 0.4, roughness: 0.42}));
  for (const s of [1, -1]) {
    const w = new THREE.Mesh(wingG, wingMat); w.name = 'Tomahawk wing';
    // shape x = span (out), shape y = chord (along +z)
    w.rotation.set(Math.PI / 2, 0, 0);
    w.scale.set(s, 1, 1);
    w.position.set(s * (R - 0.02), -0.07, -1.0);
    body.add(w);
  }
  // tail fins, X configuration
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0.22); finShape.lineTo(0.3, 0.02); finShape.lineTo(0.3, -0.1); finShape.lineTo(0, -0.12); finShape.closePath();
  const finG = keep(new THREE.ExtrudeGeometry(finShape, {depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.005, bevelSegments: 2}));
  finG.translate(0, 0, -0.007);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2;
    const holder = new THREE.Group(); holder.rotation.z = a; holder.position.z = TAIL + 0.2; body.add(holder);
    const f = new THREE.Mesh(finG, dark); f.name = 'Tomahawk tail fin';
    f.rotation.x = Math.PI / 2; f.position.x = 0.2; holder.add(f);
  }
  // belly air intake scoop (rear third)
  {
    const sc = new THREE.Mesh(keep(new THREE.BoxGeometry(0.16, 0.08, 0.5, 2, 2, 4)), dark);
    sc.position.set(0, -R - 0.02, TAIL + 1.15); body.add(sc);
    const lip = new THREE.Mesh(keep(new THREE.BoxGeometry(0.13, 0.05, 0.02)), keep(new THREE.MeshBasicMaterial({color: 0x111214})));
    lip.position.set(0, -R - 0.025, TAIL + 1.41); body.add(lip);
  }

  // "PROUDLY POWERED BY ANTHROPIC" side decals: cylindrical patches with their own UVs so the words read
  // left-to-right from either side (on +x the nose is on the viewer's left)
  if (showText) {
    const z0 = 1.05, z1 = 2.25, ph = 0.62;
    for (const s of [1, -1]) {
      const tex = keep(canvasTex(THREE, drawText(1024)));
      const mat = keep(new THREE.MeshStandardMaterial({map: tex, transparent: true, depthWrite: false, metalness: 0.2, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide}));
      const nu = 40, nv = 16, pos = [], uvs = [], idx = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv, phi = (v - 0.5) * ph * 2, z = s > 0 ? z1 - u * (z1 - z0) : z0 + u * (z1 - z0);
        pos.push(s * (R + 0.0015) * Math.cos(phi), (R + 0.0015) * Math.sin(phi), z); uvs.push(u, v);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (s > 0) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d); }
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.name = 'PROUDLY POWERED BY ANTHROPIC'; m.renderOrder = 2; body.add(m);
    }
  }

  // exhaust: layered additive cones + a glow card
  let flames = [];
  if (exhaust) {
    const cols = [0xff4fd8, 0xff9a3c, 0x5ff6ff];
    cols.forEach((col, k) => {
      const len = 0.9 - k * 0.22, rad = 0.12 - k * 0.025;
      const g = keep(new THREE.ConeGeometry(rad, len, 32, 1, true)); g.translate(0, -len / 2, 0); g.rotateX(-Math.PI / 2);
      const m = keep(new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: 0.55 - k * 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
      const f = new THREE.Mesh(g, m); f.position.z = TAIL - 0.12; f.name = 'Tomahawk exhaust'; body.add(f); flames.push(f);
    });
    const gc = document.createElement('canvas'); gc.width = gc.height = 128; const cx = gc.getContext('2d');
    const rg = cx.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, 'rgba(255,220,240,1)'); rg.addColorStop(0.3, 'rgba(255,90,200,0.6)'); rg.addColorStop(1, 'rgba(80,0,120,0)');
    cx.fillStyle = rg; cx.fillRect(0, 0, 128, 128);
    const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({map: keep(canvasTex(THREE, gc, 1)), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true})));
    sp.scale.set(0.8, 0.8, 1); sp.position.z = TAIL - 0.2; body.add(sp); flames.push(sp);
  }

  const anchors = {
    saddle: new THREE.Vector3(0, 0, 0),
    nose: new THREE.Vector3(0, AXY, NOSE),
    tail: new THREE.Vector3(0, AXY, TAIL - 0.12),
    leftWing: new THREE.Vector3(1.3, AXY - 0.07, -1.1),
    rightWing: new THREE.Vector3(-1.3, AXY - 0.07, -1.1),
    handGrip: new THREE.Vector3(0, 0.005, 0.42),
    footL: new THREE.Vector3(R * 0.95, AXY - 0.08, -0.12),
    footR: new THREE.Vector3(-R * 0.95, AXY - 0.08, -0.12),
    radius: R,
  };
  function update(t) {
    flames.forEach((f, k) => {
      if (f.isSprite) { const s = 0.75 + 0.12 * Math.sin(t * 31); f.scale.set(s, s, 1); return; }
      f.scale.z = 1 + 0.18 * Math.sin(t * (23 + k * 7)) + 0.08 * Math.sin(t * 57 + k);
      f.scale.x = f.scale.y = 1 + 0.06 * Math.sin(t * 41 + k * 2);
    });
  }
  return {group, anchors, update, setFace, get face() { return {...face}; }, dispose() { disposables.forEach(d => d.dispose && d.dispose()); }};
}

export function createCowboyHat(THREE, opts = {}) {
  const color = opts.color ?? 0x101117;
  const group = new THREE.Group(); group.name = 'Major Kong cowboy hat';
  const disposables = [];
  const sm = (e0, e1, u) => { const t = Math.min(1, Math.max(0, (u - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  // single-surface profile (r, y): outer crown -> brim top -> brim edge -> underside -> inner crown
  const prof = [[0.0, 0.128], [0.03, 0.1275], [0.06, 0.124], [0.078, 0.116], [0.087, 0.096], [0.091, 0.06], [0.093, 0.03], [0.096, 0.012], [0.104, 0.006],
                [0.13, 0.004], [0.16, 0.005], [0.19, 0.008], [0.205, 0.011], [0.212, 0.009], [0.213, 0.004], [0.207, 0.0], [0.18, -0.003], [0.14, -0.004],
                [0.1, -0.003], [0.09, 0.0], [0.086, 0.02], [0.084, 0.07], [0.078, 0.104], [0.06, 0.116], [0.0, 0.12]];
  // smooth the profile with a Catmull-Rom so the lathe has no kinks
  const curve = new THREE.SplineCurve(prof.map(([r, y]) => new THREE.Vector2(r, y)));
  const pts = curve.getPoints(160);
  const g = new THREE.LatheGeometry(pts, 128);
  const deform = geo => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const r = Math.hypot(x, z) || 1e-6, cx = x / r, cz = z / r;
      const brim = sm(0.095, 0.13, r);
      // oval: the crown is longer front-to-back, the brim a little wider than deep
      const zs = 1.16 * (1 - brim) + 0.86 * brim;
      // cattleman crease along the crown top + front side pinches
      const top = sm(0.09, 0.125, y) * (1 - brim);
      y -= 0.026 * top * Math.exp(-((x / 0.032) ** 2)) * (0.75 + 0.25 * cz * cz);
      const pinch = sm(0.0, 0.06, z) * sm(0.04, 0.11, y) * (1 - brim);
      x *= 1 - 0.16 * pinch;
      // brim: sides curl up, front and back dip
      const out = sm(0.1, 0.212, r);
      y += 0.075 * out * out * cx * cx - 0.012 * out * cz * cz;
      p.setXYZ(i, x, y, z * zs);
    }
    geo.computeVertexNormals();
  };
  deform(g);
  const felt = new THREE.MeshStandardMaterial({color, roughness: 0.94, metalness: 0.0, side: THREE.DoubleSide});
  const hat = new THREE.Mesh(g, felt); hat.name = 'Cowboy hat felt'; group.add(hat);
  // hat band
  const bp = [[0.0962, 0.012], [0.0952, 0.022], [0.0942, 0.032]].map(([r, y]) => new THREE.Vector2(r, y));
  const bg = new THREE.LatheGeometry(bp, 128); deform(bg);
  const bandMat = new THREE.MeshStandardMaterial({color: 0x050609, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide});
  const band = new THREE.Mesh(bg, bandMat); band.name = 'Cowboy hat band'; group.add(band);
  disposables.push(g, felt, bg, bandMat);
  return {group, dispose() { disposables.forEach(d => d.dispose()); }};
}
