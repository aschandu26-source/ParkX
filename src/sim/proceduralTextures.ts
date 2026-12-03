import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for procedural textures');
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  options: {
    colorSpace?: THREE.ColorSpace;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
    wrap?: THREE.Wrapping;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.colorSpace ?? THREE.NoColorSpace;
  const wrap = options.wrap ?? THREE.RepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  if (options.repeatX !== undefined || options.repeatY !== undefined) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  if (options.anisotropy) {
    tex.anisotropy = options.anisotropy;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Metallic Pearl-Flake Car Paint + Subtle Panel Seam & Micro-Flake Roughness/Bump
 */
export function createCarPaintTextures(
  baseHex: string,
  maxAnisotropy: number,
  repeatScale = 2,
): PbrTextureSet {
  const size = 256;
  const { canvas: cMap, ctx: mCtx } = makeCanvas(size, size);
  const { canvas: cBump, ctx: bCtx } = makeCanvas(size, size);
  const { canvas: cRough, ctx: rCtx } = makeCanvas(size, size);

  mCtx.fillStyle = baseHex;
  mCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#3c3c3c'; // ~0.23 base roughness modulated by material roughness
  rCtx.fillRect(0, 0, size, size);

  // Micro metallic pearl flakes (deterministic pseudo-random)
  for (let i = 0; i < 3200; i += 1) {
    const x = (i * 97 + (i % 13) * 19) % size;
    const y = (i * 53 + (i % 7) * 31) % size;
    const light = i % 3 === 0 ? 255 : 210;
    const alpha = 0.04 + (i % 5) * 0.012;
    mCtx.fillStyle = `rgba(${light}, ${light}, 255, ${alpha})`;
    mCtx.fillRect(x, y, 1, 1);

    const rv = 48 + (i % 24);
    rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
    rCtx.fillRect(x, y, 1, 1);
  }

  // Subtle aerodynamic body shutlines
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 2;
  bCtx.strokeRect(2, 2, size - 4, size - 4);
  mCtx.strokeStyle = 'rgba(10, 14, 24, 0.22)';
  mCtx.lineWidth = 1.5;
  mCtx.strokeRect(2, 2, size - 4, size - 4);

  const map = finalizeTexture(cMap, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: repeatScale,
    repeatY: repeatScale,
    anisotropy: maxAnisotropy,
  });
  const bumpMap = finalizeTexture(cBump, {
    repeatX: repeatScale,
    repeatY: repeatScale,
    anisotropy: maxAnisotropy,
  });
  const roughnessMap = finalizeTexture(cRough, {
    repeatX: repeatScale,
    repeatY: repeatScale,
    anisotropy: maxAnisotropy,
  });

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Woven 2x2 Carbon Fiber Trim for Rocker Skirts, Splitters & Diffusers
 */
export function createCarbonWeaveTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 128;
  const { canvas: cMap, ctx: mCtx } = makeCanvas(size, size);
  const { canvas: cBump, ctx: bCtx } = makeCanvas(size, size);
  const { canvas: cRough, ctx: rCtx } = makeCanvas(size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell + y / cell) & 1) === 0;
      mCtx.fillStyle = diag ? '#1a202c' : '#10141c';
      mCtx.fillRect(x, y, cell, cell);
      mCtx.fillStyle = diag ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
      mCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

      bCtx.fillStyle = diag ? '#b4b4b4' : '#5e5e5e';
      bCtx.fillRect(x, y, cell, cell);

      rCtx.fillStyle = diag ? '#909090' : '#cbcbcb';
      rCtx.fillRect(x, y, cell, cell);
    }
  }

  const map = finalizeTexture(cMap, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 16,
    repeatY: 4,
    anisotropy: maxAnisotropy,
  });
  const bumpMap = finalizeTexture(cBump, {
    repeatX: 16,
    repeatY: 4,
    anisotropy: maxAnisotropy,
  });
  const roughnessMap = finalizeTexture(cRough, {
    repeatX: 16,
    repeatY: 4,
    anisotropy: maxAnisotropy,
  });

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Ceramic Solar-Tinted Panoramic Cabin Glass with Frit Edge & Subtle Specular Gradient
 */
export function createGlassTintTexture(maxAnisotropy: number): PbrTextureSet {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#0a1322');
  grad.addColorStop(0.5, '#132238');
  grad.addColorStop(1, '#09101c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle ceramic dot-matrix frit border
  ctx.fillStyle = 'rgba(4, 7, 13, 0.85)';
  ctx.fillRect(0, 0, size, 12);
  ctx.fillRect(0, size - 12, size, 12);
  for (let x = 4; x < size; x += 6) {
    ctx.fillRect(x, 14, 2, 2);
    ctx.fillRect(x, size - 16, 2, 2);
  }

  const map = finalizeTexture(canvas, {
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: maxAnisotropy,
    wrap: THREE.ClampToEdgeWrapping,
  });

  return {
    map,
    dispose: () => map.dispose(),
  };
}

/**
 * Directional EV Performance Tire Tread & Sidewall Texture
 */
export function createTireTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 256;
  const { canvas: cMap, ctx: mCtx } = makeCanvas(size, size);
  const { canvas: cBump, ctx: bCtx } = makeCanvas(size, size);
  const { canvas: cRough, ctx: rCtx } = makeCanvas(size, size);

  mCtx.fillStyle = '#16181e';
  mCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#a8a8a8';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  // Circumferential rain channels
  const channels = [58, 108, 148, 198];
  channels.forEach((cx) => {
    mCtx.fillStyle = '#0c0d11';
    mCtx.fillRect(cx - 4, 0, 8, size);
    bCtx.fillStyle = '#222222';
    bCtx.fillRect(cx - 4, 0, 8, size);
  });

  // Diagonal directional sipes
  for (let y = 0; y < size; y += 16) {
    mCtx.strokeStyle = '#0b0c0f';
    mCtx.lineWidth = 4;
    mCtx.beginPath();
    mCtx.moveTo(16, y);
    mCtx.lineTo(100, y + 12);
    mCtx.moveTo(240, y);
    mCtx.lineTo(156, y + 12);
    mCtx.stroke();

    bCtx.strokeStyle = '#2c2c2c';
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.moveTo(16, y);
    bCtx.lineTo(100, y + 12);
    bCtx.moveTo(240, y);
    bCtx.lineTo(156, y + 12);
    bCtx.stroke();
  }

  const map = finalizeTexture(cMap, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 1,
    repeatY: 4,
    anisotropy: maxAnisotropy,
  });
  const bumpMap = finalizeTexture(cBump, {
    repeatX: 1,
    repeatY: 4,
    anisotropy: maxAnisotropy,
  });
  const roughnessMap = finalizeTexture(cRough, {
    repeatX: 1,
    repeatY: 4,
    anisotropy: maxAnisotropy,
  });

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Brushed Diamond-Cut Alloy & Machined Brake Caliper/Rotor Grain
 */
export function createBrushedMetalTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 256;
  const { canvas: cMap, ctx: mCtx } = makeCanvas(size, size);
  const { canvas: cRough, ctx: rCtx } = makeCanvas(size, size);

  mCtx.fillStyle = '#c4cedc';
  mCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#363636';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const shade = 186 + ((y * 17) % 34);
    mCtx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 14})`;
    mCtx.fillRect(0, y, size, 1);

    const rShade = 38 + ((y * 13) % 38);
    rCtx.fillStyle = `rgb(${rShade}, ${rShade}, ${rShade})`;
    rCtx.fillRect(0, y, size, 1);
  }

  const map = finalizeTexture(cMap, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 2,
    repeatY: 2,
    anisotropy: maxAnisotropy,
  });
  const roughnessMap = finalizeTexture(cRough, {
    repeatX: 2,
    repeatY: 2,
    anisotropy: maxAnisotropy,
  });

  return {
    map,
    roughnessMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Cross-Drilled Ventilated Brake Rotor Texture
 */
export function createBrakeRotorTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 256;
  const { canvas: cMap, ctx: mCtx } = makeCanvas(size, size);
  const { canvas: cBump, ctx: bCtx } = makeCanvas(size, size);

  mCtx.fillStyle = '#6e7785';
  mCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  for (let r = 34; r < 118; r += 6) {
    mCtx.strokeStyle = r % 12 === 0 ? '#8892a2' : '#57606e';
    mCtx.lineWidth = 2;
    mCtx.beginPath();
    mCtx.arc(cx, cy, r, 0, Math.PI * 2);
    mCtx.stroke();

    bCtx.strokeStyle = r % 12 === 0 ? '#a8a8a8' : '#646464';
    bCtx.lineWidth = 2;
    bCtx.beginPath();
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.stroke();
  }

  // Drilled cooling holes
  for (let a = 0; a < 12; a += 1) {
    const baseAngle = (a * Math.PI * 2) / 12;
    for (let k = 0; k < 3; k += 1) {
      const r = 52 + k * 22;
      const angle = baseAngle + k * 0.14;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      mCtx.fillStyle = '#1f2530';
      mCtx.beginPath();
      mCtx.arc(px, py, 3.2, 0, Math.PI * 2);
      mCtx.fill();

      bCtx.fillStyle = '#161616';
      bCtx.beginPath();
      bCtx.arc(px, py, 3.2, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  const map = finalizeTexture(cMap, {
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: maxAnisotropy,
    wrap: THREE.ClampToEdgeWrapping,
  });
  const bumpMap = finalizeTexture(cBump, {
    anisotropy: maxAnisotropy,
    wrap: THREE.ClampToEdgeWrapping,
  });

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * LED Prismatic Micro-Cell Lens Texture (Headlights & Taillights)
 */
export function createLedMatrixTexture(
  baseHex: string,
  cellHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 64);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 64);

  for (let x = 6; x < 252; x += 14) {
    ctx.fillStyle = cellHex;
    ctx.fillRect(x, 10, 10, 44);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 2, 22, 6, 20);
  }

  return finalizeTexture(canvas, {
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: maxAnisotropy,
    wrap: THREE.ClampToEdgeWrapping,
  });
}

/**
 * Crisp Vehicle License Plate Texture
 */
export function createLicensePlateTexture(
  plateText: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);

  // Left blue EV badge strip
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 34, 64);
  ctx.fillStyle = '#a3e635';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EV', 17, 37);

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 252, 60);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(plateText, 145, 42);

  return finalizeTexture(canvas, {
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: maxAnisotropy,
    wrap: THREE.ClampToEdgeWrapping,
  });
}

/**
 * Epoxy-Sealed Garage Asphalt Floor PBR Maps (Albedo, Bump & Roughness)
 */
export function createAsphaltPBRTextures(maxAnisotropy: number): PbrTextureSet {
  const size = 512;
  const { canvas: cMap, ctx: mCtx } = makeCanvas(size, size);
  const { canvas: cBump, ctx: bCtx } = makeCanvas(size, size);
  const { canvas: cRough, ctx: rCtx } = makeCanvas(size, size);

  mCtx.fillStyle = '#141923';
  mCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(0, 0, size, size);

  // Aggregate grit + subtle epoxy sheen variance
  for (let i = 0; i < 9500; i += 1) {
    const x = (i * 73 + (i % 19) * 11) % size;
    const y = (i * 137 + (i % 23) * 7) % size;
    const v = 18 + ((i * 29) % 22);
    mCtx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 10})`;
    mCtx.fillRect(x, y, 2, 2);

    const bv = 92 + ((i * 41) % 72);
    bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bCtx.fillRect(x, y, 2, 2);

    const rv = 115 + ((i * 31) % 85);
    rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
    rCtx.fillRect(x, y, 2, 2);
  }

  // Concrete control/expansion grid seams
  mCtx.strokeStyle = 'rgba(7, 10, 16, 0.72)';
  mCtx.lineWidth = 3;
  mCtx.strokeRect(1.5, 1.5, size - 3, size - 3);
  mCtx.beginPath();
  mCtx.moveTo(size / 2, 0);
  mCtx.lineTo(size / 2, size);
  mCtx.moveTo(0, size / 2);
  mCtx.lineTo(size, size / 2);
  mCtx.stroke();

  bCtx.strokeStyle = '#303030';
  bCtx.lineWidth = 3;
  bCtx.strokeRect(1.5, 1.5, size - 3, size - 3);
  bCtx.beginPath();
  bCtx.moveTo(size / 2, 0);
  bCtx.lineTo(size / 2, size);
  bCtx.moveTo(0, size / 2);
  bCtx.lineTo(size, size / 2);
  bCtx.stroke();

  const map = finalizeTexture(cMap, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 20,
    repeatY: 20,
    anisotropy: maxAnisotropy,
  });
  const bumpMap = finalizeTexture(cBump, {
    repeatX: 20,
    repeatY: 20,
    anisotropy: maxAnisotropy,
  });
  const roughnessMap = finalizeTexture(cRough, {
    repeatX: 20,
    repeatY: 20,
    anisotropy: maxAnisotropy,
  });

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Architectural Poured Concrete Formwork PBR Maps (Columns, Ceiling & Beams)
 */
export function createConcreteTextures(
  maxAnisotropy: number,
  repeatX = 6,
  repeatY = 6,
): PbrTextureSet {
  const size = 256;
  const { canvas: cMap, ctx: mCtx } = makeCanvas(size, size);
  const { canvas: cBump, ctx: bCtx } = makeCanvas(size, size);
  const { canvas: cRough, ctx: rCtx } = makeCanvas(size, size);

  mCtx.fillStyle = '#858b94';
  mCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#848484';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#bdbdbd';
  rCtx.fillRect(0, 0, size, size);

  // Subtle concrete mottling
  for (let i = 0; i < 3600; i += 1) {
    const x = (i * 89) % size;
    const y = (i * 149) % size;
    const v = 112 + ((i * 19) % 34);
    mCtx.fillStyle = `rgb(${v}, ${v + 6}, ${v + 14})`;
    mCtx.fillRect(x, y, 2, 2);

    const bv = 92 + ((i * 23) % 72);
    bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Formwork panel seams & tie holes
  mCtx.strokeStyle = 'rgba(10, 14, 22, 0.24)';
  mCtx.lineWidth = 2;
  mCtx.strokeRect(1, 1, size - 2, size - 2);
  mCtx.beginPath();
  mCtx.moveTo(0, size / 2);
  mCtx.lineTo(size, size / 2);
  mCtx.stroke();

  bCtx.strokeStyle = '#3a3a3a';
  bCtx.lineWidth = 2;
  bCtx.strokeRect(1, 1, size - 2, size - 2);

  [
    [32, 32],
    [size - 32, 32],
    [32, size - 32],
    [size - 32, size - 32],
  ].forEach(([hx, hy]) => {
    mCtx.fillStyle = '#141923';
    mCtx.beginPath();
    mCtx.arc(hx, hy, 4, 0, Math.PI * 2);
    mCtx.fill();
    bCtx.fillStyle = '#2a2a2a';
    bCtx.beginPath();
    bCtx.arc(hx, hy, 4, 0, Math.PI * 2);
    bCtx.fill();
  });

  const map = finalizeTexture(cMap, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX,
    repeatY,
    anisotropy: maxAnisotropy,
  });
  const bumpMap = finalizeTexture(cBump, {
    repeatX,
    repeatY,
    anisotropy: maxAnisotropy,
  });
  const roughnessMap = finalizeTexture(cRough, {
    repeatX,
    repeatY,
    anisotropy: maxAnisotropy,
  });

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Yellow/Black or Red/White Reflective Safety Chevron Texture (Column Bumpers, Curbs, Gate Bar)
 */
export function createSafetyChevronTexture(
  primaryHex: string,
  secondaryHex: string,
  maxAnisotropy: number,
  repeatX = 4,
): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = secondaryHex;
  for (let offset = -size; offset < size * 2; offset += 32) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + 16, 0);
    ctx.lineTo(offset + 16 - size * 0.65, size);
    ctx.lineTo(offset - size * 0.65, size);
    ctx.closePath();
    ctx.fill();
  }

  return finalizeTexture(canvas, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX,
    repeatY: 1,
    anisotropy: maxAnisotropy,
  });
}

/**
 * Illuminated Ceiling Luminaire Diffuser Grille Texture
 */
export function createLuminaireTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 64);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(0, 0, 256, 64);

  ctx.strokeStyle = 'rgba(30, 58, 138, 0.28)';
  ctx.lineWidth = 2;
  for (let x = 8; x < 256; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 64);
    ctx.stroke();
  }
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);

  return finalizeTexture(canvas, {
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: maxAnisotropy,
    wrap: THREE.ClampToEdgeWrapping,
  });
}

/**
 * Textured Thermoplastic Bay Paint Line (Slight Grit & Wear)
 */
export function createBayLineTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(64, 256);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 650; i += 1) {
    const x = (i * 23) % 64;
    const y = (i * 47) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(x, y, 2, 3);
  }
  return finalizeTexture(canvas, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 1,
    repeatY: 4,
    anisotropy: maxAnisotropy,
  });
}

/**
 * Assigned bay stencil with either EV charging or standard parking markings.
 */
export function createBayFloorStencilTexture(
  slotCode: string,
  maxAnisotropy: number,
  isElectric = true,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 512);
  const accent = isElectric ? '#a3e635' : '#60a5fa';
  ctx.fillStyle = isElectric ? '#141e18' : '#111a2a';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle epoxy floor sheen pattern
  ctx.fillStyle = isElectric
    ? 'rgba(163, 230, 53, 0.08)'
    : 'rgba(96, 165, 250, 0.08)';
  ctx.fillRect(10, 10, 236, 492);

  // Border brackets
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 232, 488);

  ctx.fillStyle = accent;
  if (isElectric) {
    ctx.beginPath();
    ctx.moveTo(136, 118);
    ctx.lineTo(100, 186);
    ctx.lineTo(126, 186);
    ctx.lineTo(116, 238);
    ctx.lineTo(158, 170);
    ctx.lineTo(132, 170);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.font = 'bold 92px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('P', 128, 210);
  }

  ctx.fillStyle = '#ecfccb';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(slotCode, 128, 308);

  ctx.fillStyle = accent;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(isElectric ? 'EV READY' : 'STANDARD BAY', 128, 350);

  return finalizeTexture(canvas, {
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: maxAnisotropy,
    wrap: THREE.ClampToEdgeWrapping,
  });
}

/**
 * Blue AR Guidance Route Chevron Pattern Texture
 */
export function createRouteChevronTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 128);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = '#60a5fa';
  for (let x = 20; x < 240; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 22);
    ctx.lineTo(x + 28, 64);
    ctx.lineTo(x, 106);
    ctx.lineTo(x + 18, 106);
    ctx.lineTo(x + 46, 64);
    ctx.lineTo(x + 18, 22);
    ctx.closePath();
    ctx.fill();
  }

  return finalizeTexture(canvas, {
    colorSpace: THREE.SRGBColorSpace,
    repeatX: 28,
    repeatY: 1,
    anisotropy: maxAnisotropy,
  });
}
