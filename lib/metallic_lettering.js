// AA Metallic Gradient, Bevel, Glow & Reflected-Grid Text Renderer
// Ported cleanly from the Neon Black Hole Viewer lettering spec (chrome, ice, ruby, iridescent, mixed;
// Sculpted vector Path2D glyphs + Teko/Orbitron/Block fonts, 24-angle bevel silhouette, undulating skyline gradient,
// diagonal specular shine, perspective reflected neon grid, and surface micro-grain fuzz).

export const METALLIC_STYLES = ['chrome', 'ice', 'ruby', 'iridescent', 'mixed'];
export const METALLIC_FONTS = ['Sculpted', 'block', 'Orbitron'];

export const DEFAULT_CAPTION = {
  enabled: false,
  text: 'YEEHAW|ALL NIGHTMARES',
  style: 'mixed',
  font: 'Sculpted',
  size: 11,
  x: 50,
  y: 74,
  width: 90,
  uppercase: true,
  bevel: 1.0,
  grid: 0.78,
  stretch: 1.0,
  line_gap: 1.12,
  angular: true,
  metal: 0.65,
  glow: 0.85,
  fuzz: 0.18,
  curve: 0,
  tint_color: '#ffffff',
  neon_color: '#00f6ff',
};

const artifactGlyphs = {
  B: [67, 'M0 0H35Q65 0 65 25Q65 43 51 49Q67 56 67 76Q67 100 35 100H0Z M14 14V42H31Q49 42 49 27Q49 14 31 14Z M14 56V86H32Q51 86 51 72Q51 56 32 56Z'],
  E: [55, 'M0 0H55V14H14V41H47V55H14V86H55V100H0Z'],
  Y: [65, 'M0 0H16L32 39L49 0H65L40 58V100H25V58Z'],
  O: [68, 'M34 0Q68 0 68 28V72Q68 100 34 100Q0 100 0 72V28Q0 0 34 0Z M34 14Q15 14 15 31V69Q15 86 34 86Q53 86 53 69V31Q53 14 34 14Z'],
  N: [67, 'M0 0H16L52 68V0H67V100H51L15 33V100H0Z'],
  D: [67, 'M0 0H31Q67 0 67 30V70Q67 100 31 100H0Z M15 14V86H30Q52 86 52 66V34Q52 14 30 14Z'],
  H: [64, 'M0 0H14V42H50V0H64V100H50V56H14V100H0Z'],
  U: [66, 'M0 0H15V69Q15 86 33 86Q51 86 51 69V0H66V72Q66 100 33 100Q0 100 0 72Z'],
  M: [80, 'M0 0H17L40 63L63 0H80V100H65V34L40 95L15 34V100H0Z'],
  A: [72, 'M27 0H45L72 100H56L49 76H23L16 100H0Z M36 23L27 62H45Z'],
  F: [55, 'M0 0H55V14H14V41H47V55H14V100H0Z'],
  I: [22, 'M4 0H18V100H4Z'],
  L: [55, 'M0 0H15V86H55V100H0Z'],
  T: [64, 'M0 0H64V14H40V100H24V14H0Z'],
  V: [68, 'M0 0H16L34 74L52 0H68L42 100H26Z'],
  W: [94, 'M0 0H15L27 74L40 0H54L67 74L79 0H94L76 100H59L47 34L35 100H18Z'],
  X: [66, 'M0 0H17L33 34L49 0H66L42 49L66 100H49L33 65L17 100H0L24 49Z'],
  Z: [60, 'M0 0H60V14L18 86H60V100H0V86L42 14H0Z'],
  P: [64, 'M0 0H32Q64 0 64 28Q64 57 32 57H15V100H0Z M15 14V43H31Q49 43 49 28Q49 14 31 14Z'],
  R: [67, 'M0 0H32Q64 0 64 28Q64 48 47 55L67 100H50L32 58H15V100H0Z M15 14V43H31Q49 43 49 28Q49 14 31 14Z'],
  C: [65, 'M65 22L51 27Q49 14 33 14Q15 14 15 31V69Q15 86 33 86Q49 86 51 73L65 78Q61 100 33 100Q0 100 0 72V28Q0 0 33 0Q61 0 65 22Z'],
  G: [67, 'M65 22L51 27Q49 14 33 14Q15 14 15 31V69Q15 86 33 86Q52 86 52 70V61H35V47H67V73Q67 100 33 100Q0 100 0 72V28Q0 0 33 0Q61 0 65 22Z'],
  J: [55, 'M40 0H55V73Q55 100 27 100Q0 100 0 76V67H15V73Q15 86 27 86Q40 86 40 71Z'],
  K: [67, 'M0 0H15V43L48 0H66L29 48L67 100H49L15 55V100H0Z'],
  Q: [70, 'M34 0Q68 0 68 28V72Q68 88 57 94L70 106H51L43 99Q39 100 34 100Q0 100 0 72V28Q0 0 34 0Z M34 14Q15 14 15 31V69Q15 86 34 86Q53 86 53 69V31Q53 14 34 14Z'],
  S: [64, 'M63 24L48 27Q47 14 32 14Q15 14 15 26Q15 36 35 43Q64 53 64 75Q64 100 32 100Q1 100 0 76L15 73Q16 86 32 86Q49 86 49 74Q49 63 29 56Q0 46 0 26Q0 0 32 0Q61 0 63 24Z'],
};

function artifactLine(line, size, target, cx, cy, angular) {
  const chars = [...line];
  const glyphs = chars.map(ch => artifactGlyphs[ch]);
  const widths = chars.map((ch, i) => (glyphs[i] ? glyphs[i][0] : ch === ' ' ? 30 : 60));
  const units = widths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * 5;
  if (target) {
    let x = cx - (units * size) / 200;
    chars.forEach((ch, i) => {
      target.save();
      target.translate(x, cy - size / 2);
      target.scale(size / 100, size / 100);
      if (glyphs[i]) {
        let path = glyphs[i][1];
        if (angular && i === 0 && ch === 'H') path = 'M0 0H14V42H50V0H64V100H50V56H14V100L0 125Z';
        if (angular && i === chars.length - 1 && ch === 'N') path = 'M0 0H16L52 68V0H67V125L51 100L15 33V100H0Z';
        target.fill(new Path2D(path), 'evenodd');
      } else if (ch !== ' ') {
        target.textAlign = 'left';
        target.textBaseline = 'alphabetic';
        const m = target.measureText(ch);
        const height = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
        target.translate(4, 0);
        target.scale(52 / Math.max(m.width, 1), 100 / height);
        target.fillText(ch, 0, m.actualBoundingBoxAscent);
      }
      target.restore();
      x += ((widths[i] + 5) * size) / 100;
    });
  }
  return (units * size) / 100;
}

export function drawMetallicLettering(canvas, captionOpts, logicalW, logicalH, dpr = 1) {
  const c = { ...DEFAULT_CAPTION, ...captionOpts };
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = Math.max(1, logicalW);
  const h = Math.max(1, logicalH);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if (!c.enabled || !c.text || !c.text.trim()) {
    ctx.restore();
    return;
  }

  const lines = (c.uppercase ? c.text.toUpperCase() : c.text).split(/[|\n]/).slice(0, 6);
  const size = (h * c.size) / 100;
  const lineHeight = size * c.line_gap;
  const sculpted = c.font === 'Sculpted';
  ctx.font = `${sculpted ? 700 : 900} ${size}px ${c.font === 'Orbitron' ? 'Orbitron, sans-serif' : 'Impact, "Arial Black", sans-serif'}`;

  const measured = Math.max(...lines.map(line => (sculpted ? artifactLine(line, size) : ctx.measureText(line).width)), 1);
  const maxW = (w * c.width) / 100;
  const fit = Math.min(1.0, maxW / Math.max(measured * c.stretch, 1));
  const scaleX = fit * c.stretch;
  const scaleY = fit;

  ctx.translate((w * c.x) / 100, (h * c.y) / 100);
  ctx.scale(scaleX, scaleY);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 2;

  const neon = c.neon_color || '#e879ef';

  lines.forEach((line, index) => {
    const y = (index - (lines.length - 1) / 2) * lineHeight;
    const lineWidth = sculpted ? artifactLine(line, size) : ctx.measureText(line).width;
    const metrics = sculpted
      ? { actualBoundingBoxAscent: size / 2, actualBoundingBoxDescent: size / 2, actualBoundingBoxLeft: lineWidth / 2, actualBoundingBoxRight: lineWidth / 2 }
      : ctx.measureText(line);
    const base = metrics.actualBoundingBoxDescent;

    const fw = Math.max(4, Math.ceil(lineWidth + size * 0.24));
    const fh = Math.max(4, Math.ceil(size * 1.85));
    const face = document.createElement('canvas');
    face.width = Math.ceil(fw * dpr);
    face.height = Math.ceil(fh * dpr);
    const fc = face.getContext('2d');
    fc.scale(dpr, dpr);
    fc.font = ctx.font;
    fc.textAlign = 'center';
    fc.textBaseline = 'middle';
    fc.fillStyle = '#fff';
    if (sculpted) {
      artifactLine(line, size, fc, fw / 2, fh / 2, c.angular && index > 0);
    } else {
      fc.fillText(line, fw / 2, fh / 2);
      if (c.angular && index > 0 && line.trim()) {
        const left = fw / 2 - metrics.actualBoundingBoxLeft;
        const right = fw / 2 + metrics.actualBoundingBoxRight;
        const bottom = fh / 2 + base;
        fc.beginPath();
        fc.moveTo(left, bottom - size * 0.035);
        fc.lineTo(left, bottom + size * 0.2);
        fc.lineTo(left + size * 0.09, bottom - size * 0.035);
        fc.closePath();
        fc.moveTo(right, bottom - size * 0.035);
        fc.lineTo(right, bottom + size * 0.2);
        fc.lineTo(right - size * 0.09, bottom - size * 0.035);
        fc.closePath();
        fc.fill();
      }
    }

    const mask = document.createElement('canvas');
    mask.width = face.width;
    mask.height = face.height;
    mask.getContext('2d').drawImage(face, 0, 0);

    const top = fh / 2 - metrics.actualBoundingBoxAscent;
    const bottom = fh / 2 + base;
    const inkHeight = Math.max(1, bottom - top);
    const bevel = size * 0.028 * c.bevel;

    const metalGradient = stops => {
      const g = fc.createLinearGradient(0, top, 0, bottom);
      stops.forEach(([at, col]) => g.addColorStop(at, col));
      return g;
    };

    const pad = Math.ceil(size * 0.28);
    const lw = fw + pad * 2;
    const lh = fh + pad * 2;
    const lineBuf = document.createElement('canvas');
    lineBuf.width = Math.ceil(lw * dpr);
    lineBuf.height = Math.ceil(lh * dpr);
    const lctx = lineBuf.getContext('2d');
    lctx.scale(dpr, dpr);

    const silhouette = (radius, fill, dx = 0, dy = 0, blur = 0) => {
      const layer = document.createElement('canvas');
      layer.width = face.width;
      layer.height = face.height;
      const lc = layer.getContext('2d');
      lc.drawImage(mask, 0, 0);
      if (radius > 0) {
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12;
          lc.drawImage(mask, Math.cos(a) * radius * dpr, Math.sin(a) * radius * dpr);
        }
      }
      lc.scale(dpr, dpr);
      lc.globalCompositeOperation = 'source-in';
      lc.fillStyle = fill;
      lc.fillRect(0, 0, fw, fh);
      lctx.shadowColor = neon;
      lctx.shadowBlur = blur;
      lctx.drawImage(layer, pad + dx, pad + dy, fw, fh);
      lctx.shadowBlur = 0;
    };

    const style = c.style === 'mixed' ? (index === 0 ? 'chrome' : 'iridescent') : c.style;
    let sideColors, bevel1, bevel2, stops;
    if (style === 'ice') {
      sideColors = [[0, '#0d1527'], [0.45, '#182844'], [0.65, '#0a101e'], [1, '#2c4568']];
      bevel1 = [[0, '#f2f8ff'], [0.25, '#5b7ea6'], [0.5, '#d9ebfc'], [0.7, '#334c69'], [1, '#b5d5f2']];
      bevel2 = [[0, '#e6f2ff'], [0.48, '#a6cbed'], [0.55, '#41638a'], [1, '#e0f0ff']];
      stops = [[0, '#151d38'], [0.24, '#354c73'], [0.44, '#9ec8ed'], [0.51, '#ffffff'], [0.55, '#f0f7ff'], [0.59, '#0f1c30'], [0.69, '#16233d'], [0.84, '#384870'], [1, '#8da3cf']];
    } else if (style === 'ruby') {
      sideColors = [[0, '#24060d'], [0.45, '#420d18'], [0.65, '#180308'], [1, '#5c1422']];
      bevel1 = [[0, '#ffedf0'], [0.25, '#99243d'], [0.5, '#ffb8c6'], [0.7, '#591322'], [1, '#e8728a']];
      bevel2 = [[0, '#ffe6eb'], [0.48, '#f0899d'], [0.55, '#7d1a2e'], [1, '#ffccd6']];
      stops = [[0, '#380a14'], [0.24, '#8c162f'], [0.44, '#f2687f'], [0.51, '#fff0f3'], [0.55, '#ffe0e6'], [0.59, '#24060d'], [0.69, '#3b0a16'], [0.84, '#521436'], [1, '#c93c68']];
    } else if (style === 'iridescent') {
      sideColors = [[0, '#221910'], [0.45, '#31483b'], [0.65, '#121915'], [1, '#7b4931']];
      bevel1 = [[0, '#fff0cf'], [0.25, '#b87351'], [0.5, '#ffdeb5'], [0.7, '#79402d'], [1, '#efbf8c']];
      bevel2 = [[0, '#fff0d0'], [0.48, '#f4cba1'], [0.55, '#a15e43'], [1, '#ffe3bb']];
      stops = [[0, '#0e3026'], [0.25, '#224a35'], [0.44, '#87a568'], [0.53, '#eef0ba'], [0.58, '#f7f8d8'], [0.62, '#182b24'], [0.77, '#252535'], [0.92, '#aa759d'], [1, '#e2a87b']];
    } else {
      sideColors = [[0, '#221910'], [0.45, '#31483b'], [0.65, '#121915'], [1, '#7b4931']];
      bevel1 = [[0, '#fff0cf'], [0.25, '#b87351'], [0.5, '#ffdeb5'], [0.7, '#79402d'], [1, '#efbf8c']];
      bevel2 = [[0, '#fff0d0'], [0.48, '#f4cba1'], [0.55, '#a15e43'], [1, '#ffe3bb']];
      stops = [[0, '#5d3022'], [0.24, '#a86242'], [0.44, '#e7ad78'], [0.51, '#fff4d2'], [0.55, '#fff7da'], [0.59, '#1a3427'], [0.69, '#17291f'], [0.84, '#46344c'], [1, '#c38b92']];
    }

    const side = metalGradient(sideColors);
    for (let i = 5; i > 0; i--) silhouette(bevel, side, size * 0.005 * i, size * 0.007 * i);
    if (c.glow > 0) {
      silhouette(bevel * 1.1, neon, 0, 0, size * 0.045 * c.glow);
      lctx.globalAlpha = 0.18;
      silhouette(bevel * 1.1, neon, 0, 0, size * 0.12 * c.glow);
      lctx.globalAlpha = 1;
    }
    if (bevel > 0) {
      silhouette(bevel, metalGradient(bevel1));
      silhouette(bevel * 0.74, style === 'ice' ? '#1b283d' : style === 'ruby' ? '#3d0c15' : '#48291f');
      silhouette(bevel * 0.44, metalGradient(bevel2));
      silhouette(bevel * 0.15, style === 'ice' ? '#182436' : style === 'ruby' ? '#330810' : '#44291e');
    }

    fc.clearRect(0, 0, fw, fh);
    fc.globalCompositeOperation = 'source-over';
    for (let x = 0; x < fw; x += 2) {
      const wave = inkHeight * 0.022 * (Math.sin((x / fw) * 32) + 0.45 * Math.sin((x / fw) * 61));
      const g = fc.createLinearGradient(0, top + wave, 0, bottom + wave);
      stops.forEach(([at, col]) => g.addColorStop(at, col));
      fc.fillStyle = g;
      fc.fillRect(x, 0, 2, fh);
    }
    fc.globalCompositeOperation = 'destination-in';
    fc.drawImage(mask, 0, 0, fw, fh);

    if (c.tint_color && c.tint_color.toLowerCase() !== '#ffffff') {
      fc.save();
      fc.globalCompositeOperation = 'color';
      fc.fillStyle = c.tint_color;
      fc.globalAlpha = 0.5;
      fc.fillRect(0, 0, fw, fh);
      fc.restore();
    }

    fc.globalCompositeOperation = 'source-atop';
    if (c.metal > 0) {
      const shine = fc.createLinearGradient(0, 0, fw, fh * 0.6);
      [
        [0, 'rgba(255,250,223,0)'],
        [0.38, `rgba(255,250,223,${c.metal * 0.03})`],
        [0.47, `rgba(255,250,223,${c.metal * 0.23})`],
        [0.52, 'rgba(255,250,223,0)'],
        [1, 'rgba(255,250,223,0)'],
      ].forEach(([at, col]) => shine.addColorStop(at, col));
      fc.fillStyle = shine;
      fc.fillRect(0, 0, fw, fh);
    }

    if (c.grid > 0 && style !== 'iridescent') {
      const hex = neon.replace('#', '');
      const rgb = parseInt(hex.length === 3 ? hex.split('').map(ch => ch + ch).join('') : hex, 16);
      fc.strokeStyle = `rgba(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255},${c.grid * 0.55})`;
      fc.lineWidth = Math.max(0.4, size * 0.004);
      const horizon = top + inkHeight * 0.68;
      fc.beginPath();
      for (let i = 1; i <= 5; i++) {
        const gy = horizon + (bottom - horizon) * Math.pow(i / 5, 1.7);
        fc.moveTo(0, gy);
        fc.lineTo(fw, gy);
      }
      for (let i = -9; i <= 9; i++) {
        fc.moveTo(fw * 0.5 + i * size * 0.11, horizon);
        fc.lineTo(fw * 0.5 + i * size * 0.48, bottom + size * 0.2);
      }
      fc.stroke();
    }

    if (c.fuzz > 0) {
      const grain = document.createElement('canvas');
      grain.width = grain.height = 64;
      const gc = grain.getContext('2d');
      const pixels = gc.createImageData(64, 64);
      let seed = 9217;
      for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        const value = seed >>> 24;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
        pixels.data[i + 3] = Math.round(c.fuzz * 32);
      }
      gc.putImageData(pixels, 0, 0);
      fc.fillStyle = fc.createPattern(grain, 'repeat');
      fc.fillRect(0, 0, fw, fh);
    }

    lctx.drawImage(face, pad, pad, fw, fh);

    const curveAmt = Number(c.curve) || 0;
    if (Math.abs(curveAmt) < 0.5) {
      ctx.drawImage(lineBuf, -lw / 2, y - lh / 2, lw, lh);
    } else {
      // Smooth arc warp: curve > 0 = upward U-smile (like "all nightmares"), curve < 0 = rainbow arch
      const totalAngle = (Math.abs(curveAmt) / 100) * Math.PI * 0.85;
      const R = Math.max(lh * 0.95, lw / Math.max(0.05, totalAngle));
      const sign = curveAmt > 0 ? -1 : 1; // -1 = U-smile (ends curve UP), +1 = rainbow arch (ends curve DOWN)
      const stripPx = 2.0;
      const steps = Math.max(8, Math.ceil(lw / stripPx));
      const sw = lw / steps;
      const srcSw = (lineBuf.width / steps);
      for (let i = 0; i < steps; i++) {
        const u = (i + 0.5) / steps - 0.5; // -0.5 (left) .. +0.5 (right)
        const ang = u * totalAngle;        // ALWAYS left-to-right!
        const arcX = Math.sin(ang) * R;
        const arcY = (1 - Math.cos(ang)) * R * sign;
        ctx.save();
        ctx.translate(arcX, y + arcY);
        ctx.rotate(ang * sign);
        // Overlap +0.6px to prevent subpixel hairline gaps between curved slices
        ctx.drawImage(lineBuf, i * srcSw, 0, srcSw + 0.6 * dpr, lineBuf.height, -sw * 0.5, -lh * 0.5, sw + 0.6, lh);
        ctx.restore();
      }
    }
  });

  ctx.restore();
}

export const PFP_RING_PALETTES = {
  none: { label: 'No Ring', stops: null },
  vaporwave: { label: 'OG Vaporwave', stops: ['#00f6ff', '#bf00ff', '#ff2fd0', '#00f6ff'] },
  sunset: { label: 'Outrun Sunset', stops: ['#fff0a8', '#ff7e28', '#ff1888', '#7a1cff'] },
  ice: { label: 'Ice Chrome', stops: ['#ffffff', '#8ceeff', '#3b82f6', '#ffffff'] },
  acid: { label: 'Acid Burn', stops: ['#00ffff', '#ff0099', '#bf00ff', '#00ffff'] },
};

export function drawPfpRing(canvas, ringOpts, logicalW, logicalH, dpr = 1, exportCircular = false) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !ringOpts || !ringOpts.palette || ringOpts.palette === 'none') return;
  const spec = PFP_RING_PALETTES[ringOpts.palette];
  if (!spec || !spec.stops) return;

  const r = exportCircular ? (Math.min(logicalW, logicalH) * 0.485) : (Math.min(logicalW, logicalH) * 0.44);
  const cx = logicalW * 0.5;
  const cy = logicalH * 0.5;
  const thickness = Math.max(4, Math.min(logicalW, logicalH) * (ringOpts.width ?? 0.026));

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  spec.stops.forEach((col, i) => grad.addColorStop(i / Math.max(1, spec.stops.length - 1), col));

  // Outer neon glow
  ctx.shadowColor = spec.stops[0];
  ctx.shadowBlur = thickness * 1.4;
  ctx.strokeStyle = grad;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Inner crisp chrome bevel hairline
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = Math.max(1.2, thickness * 0.14);
  ctx.beginPath();
  ctx.arc(cx, cy, r - thickness * 0.48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawFrameGuides(canvas, frameMode, logicalW, logicalH, dpr = 1, ringOpts = null) {
  const ctx = canvas.getContext('2d');
  if (!ctx || frameMode === 'free') return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (frameMode === 'pfp') {
    const r = Math.min(logicalW, logicalH) * 0.44;
    const cx = logicalW * 0.5;
    const cy = logicalH * 0.5;
    ctx.fillStyle = 'rgba(4, 3, 14, 0.58)';
    ctx.beginPath();
    ctx.rect(0, 0, logicalW, logicalH);
    ctx.arc(cx, cy, r, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    if (!ringOpts || !ringOpts.palette || ringOpts.palette === 'none') {
      ctx.strokeStyle = 'rgba(0, 246, 255, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (frameMode === 'banner') {
    const bw = logicalW * 0.94;
    const bh = Math.min(logicalH * 0.72, bw / 3.0);
    const x = (logicalW - bw) * 0.5;
    const y = (logicalH - bh) * 0.5;
    ctx.fillStyle = 'rgba(4, 3, 14, 0.52)';
    ctx.fillRect(0, 0, logicalW, y);
    ctx.fillRect(0, y + bh, logicalW, logicalH - (y + bh));
    ctx.fillRect(0, y, x, bh);
    ctx.fillRect(x + bw, y, logicalW - (x + bw), bh);
    ctx.strokeStyle = 'rgba(255, 47, 208, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, bw, bh);
  }
  ctx.restore();
  if (frameMode === 'pfp' && ringOpts && ringOpts.palette && ringOpts.palette !== 'none') {
    drawPfpRing(canvas, ringOpts, logicalW, logicalH, dpr, false);
  }
}
