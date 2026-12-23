import * as THREE from 'three';

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function createGroundPbr(
  baseHex: string,
  grainHex: string,
  darkHex: string,
  gridLines: boolean,
  repeat: number,
  anisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size);
  const [cBmp, bCtx] = makeCanvas(size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle macro tonal variation patches
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 28 + Math.random() * 88;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, rad);
    grad.addColorStop(0, i % 2 === 0 ? grainHex : darkHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.08 + Math.random() * 0.08;
    ctx.fillStyle = grad;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  ctx.globalAlpha = 1;

  // Fine aggregate pebbles & relief
  for (let i = 0; i < 5600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1 + Math.random() * 3.2;
    const bright = Math.random() > 0.48;
    ctx.fillStyle = bright ? grainHex : darkHex;
    ctx.globalAlpha = 0.09 + Math.random() * 0.16;
    ctx.fillRect(x, y, r, r);

    bCtx.fillStyle = bright ? '#b8b8b8' : '#4a4a4a';
    bCtx.globalAlpha = 0.2 + Math.random() * 0.25;
    bCtx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  if (gridLines) {
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 4;
    bCtx.strokeStyle = '#202020';
    bCtx.lineWidth = 5;
    for (let i = 0; i <= 4; i++) {
      const p = (i * size) / 4;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(p, 0);
      bCtx.lineTo(p, size);
      bCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(0, p);
      bCtx.lineTo(size, p);
      bCtx.stroke();
    }
    // Expansion joint highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const p = (i * size) / 4 + 3;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
    }
  }

  return {
    map: finalizeTexture(cCol, repeat, repeat, anisotropy, true),
    bumpMap: finalizeTexture(cBmp, repeat, repeat, anisotropy, false),
  };
}

export function createCratePbr(
  accentHex: string,
  anisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const [cCol, ctx] = makeCanvas(size);
  const [cBmp, bCtx] = makeCanvas(size);

  ctx.fillStyle = '#6f5437';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? '#7c5e3e' : '#654c32';
    ctx.fillRect(0, y, size, 30);
    ctx.fillStyle = '#332518';
    ctx.fillRect(0, y + 30, size, 2);

    bCtx.fillStyle = y % 64 === 0 ? '#9c9c9c' : '#858585';
    bCtx.fillRect(0, y, size, 30);
    bCtx.fillStyle = '#181818';
    bCtx.fillRect(0, y + 30, size, 2);
  }

  // Wood grain streaks
  for (let i = 0; i < 320; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,235,205,0.06)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 24 + Math.random() * 48, 2);
  }

  // Heavy framed timber edges
  ctx.strokeStyle = '#473420';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, size - 24, size - 24);
  bCtx.strokeStyle = '#dcdcdc';
  bCtx.lineWidth = 24;
  bCtx.strokeRect(12, 12, size - 24, size - 24);

  // Diagonal brace
  ctx.beginPath();
  ctx.moveTo(22, 22);
  ctx.lineTo(size - 22, size - 22);
  ctx.lineWidth = 20;
  ctx.strokeStyle = '#523c25';
  ctx.stroke();

  bCtx.beginPath();
  bCtx.moveTo(22, 22);
  bCtx.lineTo(size - 22, size - 22);
  bCtx.lineWidth = 20;
  bCtx.strokeStyle = '#c8c8c8';
  bCtx.stroke();

  // Steel corner brackets + rivets
  ctx.fillStyle = '#252a30';
  const cSz = 26;
  const corners: Array<[number, number]> = [
    [0, 0],
    [size - cSz, 0],
    [0, size - cSz],
    [size - cSz, size - cSz],
  ];
  corners.forEach(([cx, cy]) => {
    ctx.fillRect(cx, cy, cSz, cSz);
    bCtx.fillStyle = '#f0f0f0';
    bCtx.fillRect(cx, cy, cSz, cSz);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(cx + 6, cy + 6, 4, 4);
    ctx.fillRect(cx + cSz - 10, cy + cSz - 10, 4, 4);
    ctx.fillStyle = '#252a30';
  });

  // Stencil stripe
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(42, 42, 60, 14);
  ctx.fillRect(42, 62, 34, 6);
  ctx.globalAlpha = 1;

  return {
    map: finalizeTexture(cCol, 1, 1, anisotropy, true),
    bumpMap: finalizeTexture(cBmp, 1, 1, anisotropy, false),
  };
}

export function createContainerPbr(
  baseHex: string,
  anisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size);
  const [cBmp, bCtx] = makeCanvas(size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Corrugated steel vertical ribs with real relief
  for (let x = 0; x < size; x += 24) {
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(x, 0, 8, size);
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fillRect(x + 12, 0, 9, size);

    bCtx.fillStyle = '#e0e0e0';
    bCtx.fillRect(x, 0, 9, size);
    bCtx.fillStyle = '#2a2a2a';
    bCtx.fillRect(x + 12, 0, 9, size);
  }

  // Structural corner frame
  ctx.strokeStyle = 'rgba(0,0,0,0.42)';
  ctx.lineWidth = 26;
  ctx.strokeRect(13, 13, size - 26, size - 26);
  bCtx.strokeStyle = '#ffffff';
  bCtx.lineWidth = 24;
  bCtx.strokeRect(12, 12, size - 24, size - 24);

  // Rust / grime weathering streaks
  for (let i = 0; i < 65; i++) {
    const x = Math.random() * size;
    const h = 40 + Math.random() * 140;
    const grad = ctx.createLinearGradient(x, size - h, x, size);
    grad.addColorStop(0, 'rgba(60,30,15,0)');
    grad.addColorStop(1, 'rgba(42,24,14,0.48)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, size - h, 8 + Math.random() * 16, h);
  }

  // Subtle white stencil marks
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('EW-402', 42, 74);
  ctx.fillRect(42, 86, 84, 5);

  return {
    map: finalizeTexture(cCol, 1, 1, anisotropy, true),
    bumpMap: finalizeTexture(cBmp, 1, 1, anisotropy, false),
  };
}

export function createBuildingFacadePbr(
  baseHex: string,
  windowHex: string,
  litColor: string,
  litChance: number,
  anisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size);
  const [cBmp, bCtx] = makeCanvas(size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  // Plaster / concrete speckle
  for (let i = 0; i < 2200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 3, 3);
    bCtx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#707070';
    bCtx.fillRect(x, y, 3, 3);
  }

  // Concrete horizontal cornice bands
  for (let y = 0; y < size; y += 128) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y, size, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, y + 10, size, 4);

    bCtx.fillStyle = '#e8e8e8';
    bCtx.fillRect(0, y, size, 10);
  }

  // Windows with recessed sills & mullions
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 26 + col * 124;
      const wy = 28 + row * 128;
      const lit = Math.random() < litChance;
      // Recessed outer frame
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(wx - 4, wy - 4, 84, 78);

      // Glass interior
      if (lit) {
        const wGrad = ctx.createLinearGradient(wx, wy, wx, wy + 68);
        wGrad.addColorStop(0, litColor);
        wGrad.addColorStop(1, '#4d3616');
        ctx.fillStyle = wGrad;
      } else {
        const wGrad = ctx.createLinearGradient(wx, wy, wx + 76, wy + 68);
        wGrad.addColorStop(0, windowHex);
        wGrad.addColorStop(1, '#0b1017');
        ctx.fillStyle = wGrad;
      }
      ctx.fillRect(wx, wy, 76, 68);

      // Specular glass streak
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(wx + 6, wy + 68);
      ctx.lineTo(wx + 32, wy);
      ctx.lineTo(wx + 46, wy);
      ctx.lineTo(wx + 20, wy + 68);
      ctx.closePath();
      ctx.fill();

      // Mullion cross
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx, wy, 76, 68);
      ctx.beginPath();
      ctx.moveTo(wx + 38, wy);
      ctx.lineTo(wx + 38, wy + 68);
      ctx.moveTo(wx, wy + 34);
      ctx.lineTo(wx + 76, wy + 34);
      ctx.stroke();

      // Window sill relief
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(wx - 6, wy + 68, 88, 6);

      bCtx.fillStyle = '#202020';
      bCtx.fillRect(wx, wy, 76, 68);
      bCtx.fillStyle = '#f5f5f5';
      bCtx.fillRect(wx - 6, wy + 68, 88, 8);
    }
  }

  return {
    map: finalizeTexture(cCol, 2, 1, anisotropy, true),
    bumpMap: finalizeTexture(cBmp, 2, 1, anisotropy, false),
  };
}

export function createSiteDecalTexture(label: 'A' | 'B', color: string): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = color;
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  // Corner hazard ticks
  ctx.fillStyle = color;
  ctx.fillRect(10, 10, 28, 10);
  ctx.fillRect(size - 38, 10, 28, 10);
  ctx.fillRect(10, size - 20, 28, 10);
  ctx.fillRect(size - 38, size - 20, 28, 10);

  ctx.globalAlpha = 0.22;
  ctx.fillRect(24, 24, size - 48, size - 48);

  ctx.globalAlpha = 0.92;
  ctx.font = 'bold 148px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size / 2, size / 2 + 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHelipadTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 10;
  ctx.setLineDash([24, 18]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 238, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = '#e5a00d';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 206, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 34;
  ctx.beginPath();
  ctx.moveTo(175, 140);
  ctx.lineTo(175, 372);
  ctx.moveTo(337, 140);
  ctx.lineTo(337, 372);
  ctx.moveTo(175, 256);
  ctx.lineTo(337, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSkyDomeTexture(
  topHex: string,
  bottomHex: string,
  sunHex: string,
  mode: 'day' | 'sunset' | 'night' | 'snow' | 'overcast',
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.46, bottomHex);
  grad.addColorStop(0.55, bottomHex);
  grad.addColorStop(1, topHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (mode === 'night') {
    // Crisp star field
    for (let i = 0; i < 420; i++) {
      const sx = Math.random() * w;
      const sy = Math.random() * h * 0.48;
      const sr = Math.random() < 0.12 ? 1.8 : 0.9;
      ctx.fillStyle = 'rgba(225,240,255,0.85)';
      ctx.globalAlpha = 0.25 + Math.random() * 0.7;
      ctx.fillRect(sx, sy, sr, sr);
    }
    ctx.globalAlpha = 1;
    // Soft moon halo
    const mx = w * 0.28;
    const my = h * 0.22;
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 92);
    mg.addColorStop(0, 'rgba(210,230,255,0.95)');
    mg.addColorStop(0.22, 'rgba(140,180,225,0.35)');
    mg.addColorStop(1, 'rgba(140,180,225,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(mx - 100, my - 100, 200, 200);
  } else {
    // Atmospheric sun glow halo
    const sx = w * 0.68;
    const sy = mode === 'sunset' ? h * 0.39 : h * 0.24;
    const sg = ctx.createRadialGradient(sx, sy, 6, sx, sy, mode === 'sunset' ? 190 : 120);
    sg.addColorStop(0, '#ffffff');
    sg.addColorStop(0.18, sunHex);
    sg.addColorStop(1, 'rgba(255,220,170,0)');
    ctx.globalAlpha = mode === 'overcast' ? 0.32 : 0.88;
    ctx.fillStyle = sg;
    ctx.fillRect(sx - 200, sy - 200, 400, 400);
    ctx.globalAlpha = 1;

    // Soft layered clouds
    const cloudCount = mode === 'overcast' ? 56 : 28;
    for (let i = 0; i < cloudCount; i++) {
      const cx = Math.random() * w;
      const cy = h * (0.14 + Math.random() * 0.29);
      const cw = 90 + Math.random() * 190;
      const ch = 14 + Math.random() * 28;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, cw * 0.5);
      cg.addColorStop(0, mode === 'sunset' ? 'rgba(255,205,165,0.34)' : 'rgba(255,255,255,0.28)');
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ch / (cw * 0.5));
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, cw * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTargetTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const rings: Array<[number, string]> = [
    [116, '#1f2937'],
    [92, '#f3f4f6'],
    [68, '#1f2937'],
    [44, '#ef4444'],
    [18, '#facc15'],
  ];
  for (const [r, c] of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function createBulletHoleTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 28);
  g.addColorStop(0, 'rgba(8,8,10,0.95)');
  g.addColorStop(0.32, 'rgba(24,24,28,0.8)');
  g.addColorStop(0.65, 'rgba(40,36,30,0.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMuzzleFlashTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);
  const cx = 64;
  const cy = 64;
  const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 58);
  g.addColorStop(0, 'rgba(255,255,235,1)');
  g.addColorStop(0.28, 'rgba(255,195,75,0.95)');
  g.addColorStop(0.62, 'rgba(249,115,22,0.45)');
  g.addColorStop(1, 'rgba(249,115,22,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 58, 0, Math.PI * 2);
  ctx.fill();

  // Sharp flash spikes
  ctx.strokeStyle = 'rgba(255,238,160,0.9)';
  ctx.lineWidth = 8;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 56, cy + Math.sin(a) * 56);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSmokeTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(200,206,214,0.48)');
  g.addColorStop(0.55, 'rgba(130,138,148,0.2)');
  g.addColorStop(1, 'rgba(100,108,118,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
