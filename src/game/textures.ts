import * as THREE from 'three';

export interface TextureLibrary {
  pineBark: THREE.CanvasTexture;
  deadBark: THREE.CanvasTexture;
  mossStone: THREE.CanvasTexture;
  ruinBrick: THREE.CanvasTexture;
  obsidianRune: THREE.CanvasTexture;
  forestDirt: THREE.CanvasTexture;
  cobbleRoad: THREE.CanvasTexture;
  marshMud: THREE.CanvasTexture;
  barrowGrass: THREE.CanvasTexture;
  fungalSoil: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  rustedIron: THREE.CanvasTexture;
  cursedPlate: THREE.CanvasTexture;
  bone: THREE.CanvasTexture;
  crimsonCloth: THREE.CanvasTexture;
  waterTex: THREE.CanvasTexture;
  pineFoliage: THREE.CanvasTexture;
  glowMushroom: THREE.CanvasTexture;
  bloodMoon: THREE.CanvasTexture;
  skyStars: THREE.CanvasTexture;
  bannerCloth: THREE.CanvasTexture;
  chestWood: THREE.CanvasTexture;
}

type RGB = readonly [number, number, number];

// ---------------------------------------------------------------------------
// Local deterministic PRNG, periodic noise & PS1 ordered dithering utilities
// ---------------------------------------------------------------------------

class LocalRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
    if (this.state === 0) this.state = 0x9e3779b9;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  int(min: number, maxInclusive: number): number {
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }
}

// 4x4 Bayer ordered dithering matrix normalized to [-0.5, 0.5)
const BAYER4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => v / 16 - 0.5);

function bayerAt(x: number, y: number): number {
  return BAYER4[((y & 3) << 2) | (x & 3)];
}

function wrapInt(v: number, size: number): number {
  return ((v % size) + size) % size;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function mixRgb(a: RGB, b: RGB, t: number): [number, number, number] {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function ditherMixRgb(x: number, y: number, a: RGB, b: RGB, t: number, spread = 0.28): [number, number, number] {
  const d = clamp01(t + bayerAt(x, y) * spread);
  return mixRgb(a, b, d);
}

function scaleRgb(c: RGB, mult: number): [number, number, number] {
  return [c[0] * mult, c[1] * mult, c[2] * mult];
}

function addRgb(a: RGB, b: RGB, scale = 1): [number, number, number] {
  return [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileValueNoise(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number,
): number {
  const fx = u * periodX;
  const fy = v * periodY;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = smoothstep(fx - x0);
  const ty = smoothstep(fy - y0);

  const ix0 = wrapInt(x0, periodX);
  const iy0 = wrapInt(y0, periodY);
  const ix1 = wrapInt(x0 + 1, periodX);
  const iy1 = wrapInt(y0 + 1, periodY);

  const n00 = hash2D(ix0, iy0, seed);
  const n10 = hash2D(ix1, iy0, seed);
  const n01 = hash2D(ix0, iy1, seed);
  const n11 = hash2D(ix1, iy1, seed);

  return lerp(lerp(n00, n10, tx), lerp(n01, n11, tx), ty);
}

function tileFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePeriodX;
  let py = basePeriodY;

  for (let o = 0; o < octaves; o++) {
    sum += amp * tileValueNoise(u, v, px, py, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

interface VoronoiSample {
  d1: number;
  d2: number;
  edge: number;
  cellId: number;
  dx: number;
  dy: number;
}

function tileVoronoi(
  u: number,
  v: number,
  cellsX: number,
  cellsY: number,
  seed: number,
  jitter = 0.85,
): VoronoiSample {
  const gx = u * cellsX;
  const gy = v * cellsY;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);

  let d1 = 999;
  let d2 = 999;
  let bestId = 0;
  let bestDx = 0;
  let bestDy = 0;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const wx = wrapInt(cx, cellsX);
      const wy = wrapInt(cy, cellsY);

      const rx = 0.5 + (hash2D(wx, wy, seed) - 0.5) * jitter;
      const ry = 0.5 + (hash2D(wx, wy, seed + 521) - 0.5) * jitter;

      const px = cx + rx;
      const py = cy + ry;
      const dx = gx - px;
      const dy = gy - py;
      const dist = Math.hypot(dx, dy);

      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        bestId = wx + wy * cellsX;
        bestDx = dx;
        bestDy = dy;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }

  return {
    d1,
    d2,
    edge: d2 - d1,
    cellId: bestId,
    dx: bestDx,
    dy: bestDy,
  };
}

// ---------------------------------------------------------------------------
// PixelSurface: direct RGBA pixel buffer for sharp PS1/PS2 procedural textures
// ---------------------------------------------------------------------------

class PixelSurface {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
  readonly wrapEdges: boolean;

  constructor(width: number, height: number, wrapEdges = true) {
    this.width = width;
    this.height = height;
    this.wrapEdges = wrapEdges;
    this.data = new Uint8ClampedArray(width * height * 4);
  }

  private index(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    if (this.wrapEdges) {
      const wx = wrapInt(xi, this.width);
      const wy = wrapInt(yi, this.height);
      return (wy * this.width + wx) * 4;
    }
    if (xi < 0 || xi >= this.width || yi < 0 || yi >= this.height) {
      return -1;
    }
    return (yi * this.width + xi) * 4;
  }

  set(x: number, y: number, rgb: RGB, alpha = 255): void {
    const idx = this.index(x, y);
    if (idx < 0) return;
    this.data[idx] = clampByte(rgb[0]);
    this.data[idx + 1] = clampByte(rgb[1]);
    this.data[idx + 2] = clampByte(rgb[2]);
    this.data[idx + 3] = clampByte(alpha);
  }

  blend(x: number, y: number, rgb: RGB, alpha: number): void {
    const idx = this.index(x, y);
    if (idx < 0) return;
    const a = clamp01(alpha);
    const inv = 1 - a;
    this.data[idx] = clampByte(this.data[idx] * inv + rgb[0] * a);
    this.data[idx + 1] = clampByte(this.data[idx + 1] * inv + rgb[1] * a);
    this.data[idx + 2] = clampByte(this.data[idx + 2] * inv + rgb[2] * a);
    if (this.data[idx + 3] < 255) {
      this.data[idx + 3] = clampByte(Math.min(255, this.data[idx + 3] + a * 255));
    }
  }

  addLight(x: number, y: number, rgb: RGB, strength: number): void {
    const idx = this.index(x, y);
    if (idx < 0) return;
    this.data[idx] = clampByte(this.data[idx] + rgb[0] * strength);
    this.data[idx + 1] = clampByte(this.data[idx + 1] + rgb[1] * strength);
    this.data[idx + 2] = clampByte(this.data[idx + 2] + rgb[2] * strength);
  }

  fill(fn: (x: number, y: number, u: number, v: number) => [number, number, number, number?]): void {
    const invW = 1 / this.width;
    const invH = 1 / this.height;
    for (let y = 0; y < this.height; y++) {
      const v = y * invH;
      for (let x = 0; x < this.width; x++) {
        const res = fn(x, y, x * invW, v);
        const idx = (y * this.width + x) * 4;
        this.data[idx] = clampByte(res[0]);
        this.data[idx + 1] = clampByte(res[1]);
        this.data[idx + 2] = clampByte(res[2]);
        this.data[idx + 3] = res[3] === undefined ? 255 : clampByte(res[3]);
      }
    }
  }

  drawLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rgb: RGB,
    alpha = 1,
    thickness = 1,
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    const sx = dx / steps;
    const sy = dy / steps;
    const r = Math.floor(thickness / 2);

    for (let i = 0; i <= steps; i++) {
      const px = Math.round(x0 + sx * i);
      const py = Math.round(y0 + sy * i);
      if (thickness <= 1) {
        if (alpha >= 0.999) this.set(px, py, rgb);
        else this.blend(px, py, rgb, alpha);
      } else {
        for (let oy = -r; oy <= r; oy++) {
          for (let ox = -r; ox <= r; ox++) {
            if (ox * ox + oy * oy <= r * r + 0.5) {
              if (alpha >= 0.999) this.set(px + ox, py + oy, rgb);
              else this.blend(px + ox, py + oy, rgb, alpha);
            }
          }
        }
      }
    }
  }

  drawCrack(
    startX: number,
    startY: number,
    steps: number,
    rng: LocalRng,
    darkRgb: RGB,
    rimRgb: RGB | null,
    dirX: number,
    dirY: number,
    alpha = 0.85,
    branchChance = 0.08,
  ): void {
    let x = startX;
    let y = startY;
    let vx = dirX;
    let vy = dirY;

    for (let i = 0; i < steps; i++) {
      const px = Math.round(x);
      const py = Math.round(y);
      if (rimRgb) {
        this.blend(px - 1, py - 1, rimRgb, alpha * 0.42);
      }
      this.blend(px, py, darkRgb, alpha);

      if (branchChance > 0 && steps > 6 && i > 2 && i < steps - 3 && rng.chance(branchChance)) {
        const bvx = -vy * 0.7 + rng.range(-0.4, 0.4);
        const bvy = vx * 0.7 + rng.range(-0.4, 0.4);
        this.drawCrack(
          x,
          y,
          Math.floor((steps - i) * 0.55),
          rng,
          darkRgb,
          rimRgb,
          bvx,
          bvy,
          alpha * 0.78,
          0,
        );
      }

      vx += rng.range(-0.38, 0.38);
      vy += rng.range(-0.38, 0.38);
      const mag = Math.hypot(vx, vy) || 1;
      vx /= mag;
      vy /= mag;
      x += vx * 0.95;
      y += vy * 0.95;
    }
  }

  drawDitherBlob(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    coreRgb: RGB,
    edgeRgb: RGB,
    seed: number,
    opacity = 0.9,
  ): void {
    const padX = Math.ceil(rx + 2);
    const padY = Math.ceil(ry + 2);
    for (let oy = -padY; oy <= padY; oy++) {
      for (let ox = -padX; ox <= padX; ox++) {
        const px = Math.round(cx + ox);
        const py = Math.round(cy + oy);
        const nx = ox / Math.max(1, rx);
        const ny = oy / Math.max(1, ry);
        const n = hash2D(px, py, seed) * 0.35;
        const d = Math.hypot(nx, ny) + n - 0.17;
        if (d < 1.05) {
          const t = clamp01(1 - d);
          const dithered = t + bayerAt(px, py) * 0.38;
          if (dithered > 0.15) {
            const col = mixRgb(edgeRgb, coreRgb, clamp01(t * 1.4));
            this.blend(px, py, col, clamp01(dithered * opacity));
          }
        }
      }
    }
  }

  /**
   * Subtle PS1/PS2 ordered-dither color quantization pass (gives cohesive 15/16-bit texture crunch).
   */
  applyPs1Dither(levels = 28, ditherScale = 0.85): void {
    const step = 255 / (levels - 1);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = (y * this.width + x) * 4;
        if (this.data[idx + 3] === 0) continue;
        const b = bayerAt(x, y) * step * ditherScale;
        this.data[idx] = clampByte(Math.round((this.data[idx] + b) / step) * step);
        this.data[idx + 1] = clampByte(Math.round((this.data[idx + 1] + b) / step) * step);
        this.data[idx + 2] = clampByte(Math.round((this.data[idx + 2] + b) / step) * step);
      }
    }
  }

  toCanvasTexture(clampEdges = false): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to acquire 2D canvas context for procedural texture generation.');
    }
    const imageData = ctx.createImageData(this.width, this.height);
    imageData.data.set(this.data);
    ctx.putImageData(imageData, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = clampEdges ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    texture.wrapT = clampEdges ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }
}

// ---------------------------------------------------------------------------
// 1. pineBark — dark spruce/pine bark with deep fissures & damp moss crevices
// ---------------------------------------------------------------------------
function genPineBark(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(1013);

  const deepCrevice: RGB = [16, 11, 9];
  const darkBark: RGB = [42, 30, 22];
  const midBark: RGB = [68, 50, 36];
  const paleRidge: RGB = [98, 78, 58];
  const mossDark: RGB = [26, 52, 31];
  const mossLight: RGB = [50, 86, 48];

  s.fill((x, y, u, v) => {
    // Stretched vertical Voronoi plates create authentic overlapping pine bark scales
    const warpU = (tileFbm(u, v, 4, 2, 3, 11) - 0.5) * 0.08;
    const vor = tileVoronoi(u + warpU, v, 10, 4, 17, 0.72);
    const grain = tileFbm(u, v, 16, 4, 3, 29);
    const fine = hash2D(x, y, 41);

    // Ridge height falls sharply into plate fissures
    let h = smoothstep((vor.edge - 0.05) * 2.8);
    h = clamp01(h * 0.72 + grain * 0.32 + (fine - 0.5) * 0.1);

    // Directional left-lit bevel on vertical bark ridges
    const bevel = clamp01(0.5 - vor.dx * 1.4);
    let col: [number, number, number];
    if (h < 0.28) {
      col = mixRgb(deepCrevice, darkBark, h / 0.28);
    } else if (h < 0.7) {
      col = ditherMixRgb(x, y, darkBark, midBark, (h - 0.28) / 0.42);
    } else {
      col = ditherMixRgb(x, y, midBark, paleRidge, (h - 0.7) / 0.3);
    }

    col = scaleRgb(col, 0.84 + bevel * 0.32);

    // Damp moss & pale lichen clinging in vertical fissures
    const mossMask = tileFbm(u, v, 4, 4, 3, 73);
    if (mossMask > 0.62 && h < 0.52) {
      const mt = clamp01((mossMask - 0.62) * 3.8);
      const mossCol = ditherMixRgb(x, y, mossDark, mossLight, fine);
      col = mixRgb(col, mossCol, mt * 0.85);
    }

    return [col[0], col[1], col[2], 255];
  });

  // Extra jagged vertical bark splits and flaky horizontal cross-breaks
  for (let i = 0; i < 14; i++) {
    const sx = rng.int(0, 63);
    const sy = rng.int(0, 63);
    s.drawCrack(sx, sy, rng.int(10, 22), rng, [12, 8, 7], [108, 88, 68], 0.08, 1, 0.82, 0.06);
  }
  for (let i = 0; i < 18; i++) {
    const sx = rng.int(0, 63);
    const sy = rng.int(0, 63);
    const len = rng.int(3, 6);
    s.drawLine(sx, sy, sx + len, sy + rng.int(-1, 1), [18, 12, 10], 0.7);
    s.drawLine(sx, sy - 1, sx + len, sy - 1, [94, 76, 58], 0.35);
  }

  s.applyPs1Dither(26, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 2. deadBark — bleached skeletal ash-grey deadwood with deep twisted splits
// ---------------------------------------------------------------------------
function genDeadBark(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(2027);

  const charred: RGB = [18, 17, 21];
  const darkAsh: RGB = [48, 46, 53];
  const silverWood: RGB = [86, 84, 92];
  const boneSplinter: RGB = [132, 129, 136];

  s.fill((x, y, u, v) => {
    // Twisting deadwood grain
    const twist = Math.sin(v * Math.PI * 2) * 0.07 + (tileFbm(u, v, 3, 2, 3, 211) - 0.5) * 0.14;
    const fiber = tileFbm(u + twist, v, 14, 3, 4, 223);
    const splits = tileVoronoi(u + twist, v, 8, 3, 239, 0.6);
    const micro = hash2D(x, y, 251);

    let val = fiber * 0.65 + smoothstep((splits.edge - 0.04) * 3.0) * 0.35;
    val = clamp01(val + (micro - 0.5) * 0.12);

    let col: [number, number, number];
    if (val < 0.25) {
      col = mixRgb(charred, darkAsh, val / 0.25);
    } else if (val < 0.68) {
      col = ditherMixRgb(x, y, darkAsh, silverWood, (val - 0.25) / 0.43);
    } else {
      col = ditherMixRgb(x, y, silverWood, boneSplinter, (val - 0.68) / 0.32);
    }

    // Subtle dusty lichen flecks
    if (micro > 0.94 && val > 0.55) {
      col = mixRgb(col, [120, 134, 114], 0.45);
    }
    return [col[0], col[1], col[2], 255];
  });

  // Deep gnarled knot hollows
  for (let i = 0; i < 3; i++) {
    const kx = rng.int(6, 58);
    const ky = rng.int(6, 58);
    s.drawDitherBlob(kx, ky, rng.range(3, 5), rng.range(5, 8), [14, 13, 17], [56, 54, 62], 271 + i, 0.95);
    s.drawDitherBlob(kx - 1, ky - 2, 2, 3, [124, 122, 130], [74, 72, 80], 291 + i, 0.35);
  }

  // Long dark splinter cracks
  for (let i = 0; i < 12; i++) {
    s.drawCrack(
      rng.int(0, 63),
      rng.int(0, 63),
      rng.int(12, 28),
      rng,
      [14, 13, 17],
      [142, 138, 146],
      rng.range(-0.22, 0.22),
      1,
      0.88,
      0.1,
    );
  }

  s.applyPs1Dither(26, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 3. mossStone — cracked grey ashlar blocks with dark emerald moss patches
// ---------------------------------------------------------------------------
function genMossStone(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(3037);

  // 4 irregular ashlar courses totaling 64px
  const rowHeights = [16, 16, 16, 16];
  const rowBreaks: readonly (readonly number[])[] = [
    [0, 22, 46, 64],
    [0, 12, 38, 54, 64],
    [0, 28, 48, 64],
    [0, 16, 36, 58, 64],
  ];

  const mortarDark: RGB = [20, 24, 24];
  const stoneShadow: RGB = [56, 63, 66];
  const stoneMid: RGB = [88, 97, 99];
  const stoneLight: RGB = [122, 131, 132];
  const mossDeep: RGB = [20, 48, 28];
  const mossMid: RGB = [38, 82, 45];
  const mossBright: RGB = [68, 118, 62];

  s.fill((x, y, u, v) => {
    const rowIdx = Math.floor(y / 16) & 3;
    const localY = y - rowIdx * 16;
    const breaks = rowBreaks[rowIdx];
    let blockStart = 0;
    let blockEnd = 64;
    let blockIdx = 0;
    for (let i = 0; i < breaks.length - 1; i++) {
      if (x >= breaks[i] && x < breaks[i + 1]) {
        blockStart = breaks[i];
        blockEnd = breaks[i + 1];
        blockIdx = i;
        break;
      }
    }

    const blockSeed = hash2D(blockIdx + rowIdx * 7, rowIdx, 311);
    const localX = x - blockStart;
    const blockW = blockEnd - blockStart;
    const rowH = rowHeights[rowIdx];

    // Slightly wavy mortar joints
    const wobY = Math.round((tileFbm(u, v, 8, 8, 2, 317) - 0.5) * 1.4);
    const isHJoint = localY === 0 || (localY === rowH - 1 && wobY > 0);
    const isVJoint = localX === 0 || (localX === blockW - 1 && wobY < 0);

    const surfaceNoise = tileFbm(u, v, 8, 8, 3, 331);
    const fine = hash2D(x, y, 337);

    let col: [number, number, number];
    if (isHJoint || isVJoint) {
      col = mixRgb(mortarDark, [34, 42, 38], fine * 0.4);
    } else {
      const shade = clamp01(0.28 + blockSeed * 0.34 + (surfaceNoise - 0.5) * 0.38 + (fine - 0.5) * 0.14);
      col = shade < 0.52
        ? ditherMixRgb(x, y, stoneShadow, stoneMid, shade / 0.52)
        : ditherMixRgb(x, y, stoneMid, stoneLight, (shade - 0.52) / 0.48);

      // Subtle warm/cool mineral tint per ashlar block
      if (blockSeed > 0.65) {
        col = addRgb(col, [6, 4, -3], 1);
      } else if (blockSeed < 0.3) {
        col = addRgb(col, [-5, 3, 6], 1);
      }

      // Chiseled top/left bevel highlight & bottom/right shadow
      if (localY === 1 || localX === 1) {
        col = mixRgb(col, [148, 158, 156], 0.48);
      } else if (localY === rowH - 1 || localX === blockW - 1) {
        col = scaleRgb(col, 0.62);
      }

      // Pitted stone erosion
      if (fine < 0.06 && surfaceNoise < 0.45) {
        col = scaleRgb(col, 0.58);
      }
    }

    // Lush emerald moss growing heavily along mortar crevices and creeping across stones
    const mossField = tileFbm(u, v, 4, 4, 3, 353);
    const nearJoint =
      localY <= 2 || localY >= rowH - 2 || localX <= 1 || localX >= blockW - 1;
    const mossBoost = nearJoint ? 0.2 : 0;
    const mVal = mossField + mossBoost + (fine - 0.5) * 0.14;

    if (mVal > 0.64) {
      const mt = clamp01((mVal - 0.64) * 3.4);
      const mossTone = clamp01((mossField - 0.45) * 2.1 + (localY <= 3 ? 0.25 : 0));
      const mCol =
        mossTone < 0.55
          ? ditherMixRgb(x, y, mossDeep, mossMid, mossTone / 0.55)
          : ditherMixRgb(x, y, mossMid, mossBright, (mossTone - 0.55) / 0.45);
      col = mixRgb(col, mCol, clamp01(mt + bayerAt(x, y) * 0.22));
    }

    return [col[0], col[1], col[2], 255];
  });

  // Cracks across stone blocks
  for (let i = 0; i < 9; i++) {
    s.drawCrack(
      rng.int(0, 63),
      rng.int(0, 63),
      rng.int(8, 16),
      rng,
      [18, 22, 22],
      [134, 144, 142],
      rng.range(-0.9, 0.9),
      rng.range(-0.9, 0.9),
      0.82,
      0.12,
    );
  }

  // Extra thick moss cushions nestled on ledges
  for (let i = 0; i < 5; i++) {
    const mx = rng.int(0, 63);
    const my = rng.int(0, 3) * 16 + rng.int(-1, 2);
    s.drawDitherBlob(mx, my, rng.range(4, 9), rng.range(2.5, 4.5), mossBright, mossDeep, 389 + i, 0.88);
  }

  s.applyPs1Dither(28, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 4. ruinBrick — gritty medieval dungeon/chapel running-bond bricks with grime
// ---------------------------------------------------------------------------
function genRuinBrick(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(4049);

  const mortar: RGB = [20, 17, 16];
  const darkBrick: RGB = [62, 50, 44];
  const warmBrick: RGB = [94, 70, 56];
  const slateBrick: RGB = [76, 72, 72];
  const paleEdge: RGB = [126, 108, 92];

  s.fill((x, y, u, v) => {
    const row = Math.floor(y / 8); // 8 courses
    const ly = y % 8;
    const offset = (row & 1) * 8;
    const bx = wrapInt(x + offset, 64);
    const colIdx = Math.floor(bx / 16); // 4 bricks wide
    const lx = bx % 16;

    const brickHash = hash2D(colIdx, row, 409);
    const brickTint = hash2D(colIdx, row, 419);
    const grain = tileFbm(u, v, 8, 8, 3, 431);
    const grime = tileFbm(u, v * 0.5, 6, 3, 3, 443);
    const fine = hash2D(x, y, 449);

    // Chipped corners make ruins look centuries old
    const cornerDist = Math.min(lx, 15 - lx) + Math.min(ly, 7 - ly);
    const chipped = cornerDist <= 1 && hash2D(colIdx + lx, row + ly, 457) > 0.62;

    let col: [number, number, number];
    if (ly === 0 || lx === 0 || chipped) {
      col = mixRgb(mortar, [38, 33, 30], fine * 0.45);
    } else {
      const base =
        brickTint < 0.45
          ? mixRgb(darkBrick, warmBrick, brickHash)
          : mixRgb(darkBrick, slateBrick, brickHash);
      const t = clamp01(0.28 + grain * 0.52 + (fine - 0.5) * 0.16);
      col = ditherMixRgb(x, y, scaleRgb(base, 0.72), mixRgb(base, paleEdge, 0.48), t);

      if (ly === 1) {
        col = mixRgb(col, paleEdge, 0.36);
      } else if (ly === 7 || lx === 15) {
        col = scaleRgb(col, 0.62);
      }
      if (lx === 1) {
        col = scaleRgb(col, 1.12);
      }
    }

    // Vertical rainwater & soot grime streaks
    if (grime > 0.58) {
      const gt = clamp01((grime - 0.58) * 2.2);
      col = mixRgb(col, [24, 22, 20], gt * 0.58);
    }

    // Subtle mossy dampness in deep crevices
    if (ly === 0 && grime > 0.66 && fine > 0.5) {
      col = mixRgb(col, [36, 58, 34], 0.55);
    }

    return [col[0], col[1], col[2], 255];
  });

  // Crumbling mortar fractures
  for (let i = 0; i < 8; i++) {
    s.drawCrack(
      rng.int(0, 63),
      rng.int(0, 63),
      rng.int(7, 15),
      rng,
      [15, 12, 12],
      [118, 104, 92],
      rng.range(-0.6, 0.6),
      rng.range(0.5, 1.0),
      0.78,
      0.08,
    );
  }

  s.applyPs1Dither(28, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 5. obsidianRune — volcanic black basalt etched with glowing crimson/amber runes
// ---------------------------------------------------------------------------
function genObsidianRune(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(5051);

  const deepVoid: RGB = [14, 12, 20];
  const basaltDark: RGB = [26, 23, 36];
  const basaltFacet: RGB = [46, 41, 60];
  const glassyGlint: RGB = [86, 78, 108];

  // Glassy conchoidal fractured obsidian base
  s.fill((x, y, u, v) => {
    const vor = tileVoronoi(u, v, 5, 5, 509, 0.9);
    const fbm = tileFbm(u, v, 8, 8, 3, 521);
    const fine = hash2D(x, y, 541);

    const facetShade = hash2D(vor.cellId, 13, 547);
    const sharpRidge = clamp01(1 - vor.edge * 4.5);

    let col = ditherMixRgb(x, y, deepVoid, basaltDark, clamp01(facetShade * 0.7 + fbm * 0.4));
    if (vor.dx + vor.dy < -0.1) {
      col = mixRgb(col, basaltFacet, clamp01((facetShade + fbm) * 0.48));
    }
    if (sharpRidge > 0.55) {
      const glint = sharpRidge > 0.78 && fine > 0.45 ? glassyGlint : basaltFacet;
      col = mixRgb(col, glint, (sharpRidge - 0.55) * 1.4);
    }

    // Subtle carved monolithic slab border
    if (x === 0 || y === 0 || x === 63 || y === 63) {
      col = scaleRgb(col, 0.45);
    } else if (x === 1 || y === 1) {
      col = mixRgb(col, glassyGlint, 0.35);
    }
    return [col[0], col[1], col[2], 255];
  });

  // Helper to etch glowing crimson/amber runes with dark groove + soft bloom + hot core
  const runeMask = new Uint8Array(64 * 64);
  const plotRuneSeg = (x0: number, y0: number, x1: number, y1: number) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const px = wrapInt(Math.round(x0 + ((x1 - x0) * i) / steps), 64);
      const py = wrapInt(Math.round(y0 + ((y1 - y0) * i) / steps), 64);
      runeMask[py * 64 + px] = 2;
    }
  };

  // Carved geometric corner brackets
  plotRuneSeg(6, 6, 15, 6);
  plotRuneSeg(6, 6, 6, 15);
  plotRuneSeg(48, 6, 57, 6);
  plotRuneSeg(57, 6, 57, 15);
  plotRuneSeg(6, 57, 15, 57);
  plotRuneSeg(6, 48, 6, 57);
  plotRuneSeg(48, 57, 57, 57);
  plotRuneSeg(57, 48, 57, 57);

  // Central Eldritch Seal: vertical binding pillar + diamond eye + horned prongs
  plotRuneSeg(32, 10, 32, 54);
  plotRuneSeg(32, 16, 44, 32);
  plotRuneSeg(44, 32, 32, 48);
  plotRuneSeg(32, 48, 20, 32);
  plotRuneSeg(20, 32, 32, 16);
  // Inner eye / cross-sigil
  plotRuneSeg(26, 32, 38, 32);
  plotRuneSeg(27, 24, 37, 24);
  plotRuneSeg(27, 40, 37, 40);
  // Top crown chevrons
  plotRuneSeg(24, 14, 32, 20);
  plotRuneSeg(40, 14, 32, 20);
  // Bottom inverted chevron
  plotRuneSeg(24, 50, 32, 44);
  plotRuneSeg(40, 50, 32, 44);

  // Side eldritch runic glyphs (left & right columns)
  // Left rune
  plotRuneSeg(12, 22, 12, 42);
  plotRuneSeg(12, 25, 16, 29);
  plotRuneSeg(12, 31, 8, 35);
  plotRuneSeg(12, 36, 16, 40);
  // Right rune
  plotRuneSeg(51, 22, 51, 42);
  plotRuneSeg(51, 25, 47, 29);
  plotRuneSeg(51, 31, 55, 35);
  plotRuneSeg(51, 36, 47, 40);

  // Paint soft crimson halo first, then etched bevel, then glowing crimson-amber rune core
  const haloCol: RGB = [138, 20, 28];
  const crimsonGlow: RGB = [214, 46, 32];
  const amberCore: RGB = [255, 178, 72];

  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      if (runeMask[y * 64 + x] !== 2) continue;
      for (let oy = -3; oy <= 3; oy++) {
        for (let ox = -3; ox <= 3; ox++) {
          const d = Math.hypot(ox, oy);
          if (d > 0 && d <= 3.1) {
            const falloff = clamp01((1 - d / 3.2) * 0.45 + bayerAt(x + ox, y + oy) * 0.12);
            s.addLight(x + ox, y + oy, haloCol, falloff);
          }
        }
      }
    }
  }

  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      if (runeMask[y * 64 + x] !== 2) continue;
      // Subtle chiseled dark shadow on bottom-right
      if (runeMask[wrapInt(y + 1, 64) * 64 + wrapInt(x + 1, 64)] !== 2) {
        s.blend(x + 1, y + 1, [10, 4, 8], 0.65);
      }
      const pulse = tileFbm(x / 64, y / 64, 6, 6, 2, 563);
      const isCenter = Math.hypot(x - 32, y - 32) < 9;
      const heat = clamp01(pulse * 0.85 + (isCenter ? 0.35 : 0) + (hash2D(x, y, 571) - 0.5) * 0.25);
      const col = heat > 0.56
        ? mixRgb(crimsonGlow, amberCore, (heat - 0.56) / 0.44)
        : mixRgb([156, 24, 28], crimsonGlow, heat / 0.56);
      s.set(x, y, col);
    }
  }

  // Hairline basalt fracture cracks
  for (let i = 0; i < 6; i++) {
    s.drawCrack(
      rng.int(0, 63),
      rng.int(0, 63),
      rng.int(10, 18),
      rng,
      [8, 7, 13],
      [74, 68, 94],
      rng.range(-1, 1),
      rng.range(-1, 1),
      0.7,
      0.08,
    );
  }

  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 6. forestDirt — damp dark woodland loam, pine needles, pebbles & moss flecks
// ---------------------------------------------------------------------------
function genForestDirt(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(6067);

  const deepSoil: RGB = [26, 20, 15];
  const midSoil: RGB = [52, 40, 29];
  const drySoil: RGB = [78, 62, 45];
  const mossTint: RGB = [42, 62, 38];

  s.fill((x, y, u, v) => {
    const n1 = tileFbm(u, v, 4, 4, 4, 607);
    const n2 = tileFbm(u, v, 10, 10, 2, 619);
    const fine = hash2D(x, y, 631);

    const h = clamp01(n1 * 0.65 + n2 * 0.25 + (fine - 0.5) * 0.22);
    let col = h < 0.52
      ? ditherMixRgb(x, y, deepSoil, midSoil, h / 0.52)
      : ditherMixRgb(x, y, midSoil, drySoil, (h - 0.52) / 0.48);

    // Occasional damp moss flecks
    if (n1 < 0.42 && n2 > 0.56) {
      col = mixRgb(col, mossTint, clamp01((n2 - 0.56) * 2.2));
    }

    return [col[0], col[1], col[2], 255];
  });

  // Scattered fallen pine needles
  const needleCols: readonly RGB[] = [
    [94, 66, 40],
    [76, 52, 32],
    [58, 72, 42],
    [110, 82, 52],
  ];
  for (let i = 0; i < 62; i++) {
    const x0 = rng.int(0, 63);
    const y0 = rng.int(0, 63);
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(2.2, 4.8);
    const col = needleCols[rng.int(0, needleCols.length - 1)];
    s.drawLine(x0, y0, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len, col, 0.72);
  }

  // Tiny embedded woodland pebbles
  for (let i = 0; i < 16; i++) {
    const px = rng.int(0, 63);
    const py = rng.int(0, 63);
    const shade = rng.range(84, 118);
    s.set(px, py, [shade, shade - 4, shade - 10]);
    if (rng.chance(0.55)) s.set(px + 1, py, [shade - 18, shade - 20, shade - 24]);
    s.blend(px + 1, py + 1, [16, 12, 9], 0.7);
  }

  s.applyPs1Dither(26, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 7. cobbleRoad — worn medieval flagstones set in damp soil & creeping moss
// ---------------------------------------------------------------------------
function genCobbleRoad(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(7079);

  const mudGap: RGB = [26, 22, 18];
  const mossGap: RGB = [34, 58, 34];
  const stoneDark: RGB = [64, 68, 74];
  const stoneMid: RGB = [96, 101, 106];
  const stoneWorn: RGB = [132, 136, 140];

  s.fill((x, y, u, v) => {
    const vor = tileVoronoi(u, v, 6, 6, 709, 0.76);
    const grain = tileFbm(u, v, 10, 10, 3, 719);
    const mossNoise = tileFbm(u, v, 4, 4, 2, 727);
    const fine = hash2D(x, y, 733);

    const cellTint = hash2D(vor.cellId, 3, 739);
    const cellVal = hash2D(vor.cellId, 9, 743);

    // Crevice between stones
    const gapWidth = 0.085 + (grain - 0.5) * 0.03;
    if (vor.edge < gapWidth) {
      let gapCol: [number, number, number] = mixRgb(mudGap, [42, 36, 29], fine * 0.45);
      if (mossNoise > 0.52) {
        gapCol = mixRgb(gapCol, mossGap, clamp01((mossNoise - 0.52) * 2.4));
      }
      return [gapCol[0], gapCol[1], gapCol[2], 255];
    }

    // Domed worn stone top
    const bevel = smoothstep((vor.edge - gapWidth) * 5.2);
    const directional = clamp01(0.55 - (vor.dx + vor.dy) * 0.65);
    const tone = clamp01(0.2 + cellVal * 0.36 + bevel * 0.25 + directional * 0.2 + (grain - 0.5) * 0.22);

    let col = tone < 0.55
      ? ditherMixRgb(x, y, stoneDark, stoneMid, tone / 0.55)
      : ditherMixRgb(x, y, stoneMid, stoneWorn, (tone - 0.55) / 0.45);

    // Subtle medieval stone variety (cool slate vs weathered sandstone)
    if (cellTint > 0.68) {
      col = addRgb(col, [10, 6, -4], 1);
    } else if (cellTint < 0.28) {
      col = addRgb(col, [-6, 0, 10], 1);
    }

    // Darkened rim right next to mud gap
    if (vor.edge < gapWidth + 0.045) {
      col = scaleRgb(col, 0.72);
    }

    // Fine stone grain
    col = addRgb(col, [(fine - 0.5) * 14, (fine - 0.5) * 14, (fine - 0.5) * 14], 1);

    return [col[0], col[1], col[2], 255];
  });

  // Occasional weathered cracks on flagstones
  for (let i = 0; i < 6; i++) {
    s.drawCrack(
      rng.int(0, 63),
      rng.int(0, 63),
      rng.int(6, 12),
      rng,
      [24, 24, 26],
      [140, 144, 148],
      rng.range(-1, 1),
      rng.range(-1, 1),
      0.72,
      0.06,
    );
  }

  s.applyPs1Dither(28, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 8. marshMud — blackwater bog mire, glossy puddles & sickly fen algae
// ---------------------------------------------------------------------------
function genMarshMud(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(8087);

  const bogBlack: RGB = [14, 20, 18];
  const peatBrown: RGB = [34, 42, 34];
  const wetClay: RGB = [52, 62, 52];
  const puddleSheen: RGB = [66, 98, 92];
  const moonGlint: RGB = [108, 146, 138];
  const algaeGreen: RGB = [54, 94, 52];

  s.fill((x, y, u, v) => {
    const h = tileFbm(u, v, 4, 4, 4, 811);
    const detail = tileFbm(u, v, 10, 10, 2, 821);
    const fine = hash2D(x, y, 827);

    let col: [number, number, number];
    if (h < 0.42) {
      // Glossy standing waterlogged bog puddle
      const wave = Math.sin(u * Math.PI * 6 + v * Math.PI * 4 + detail * 3) * 0.5 + 0.5;
      const depth = clamp01(h / 0.42);
      col = ditherMixRgb(x, y, bogBlack, [24, 44, 42], depth * 0.8 + wave * 0.25);
      if (wave > 0.72 && depth > 0.25) {
        col = ditherMixRgb(x, y, col, puddleSheen, (wave - 0.72) * 3.2);
      }
      if (wave > 0.9 && fine > 0.65) {
        col = mixRgb(col, moonGlint, 0.7);
      }
    } else {
      // Squelching peat mud mounds
      const mt = clamp01((h - 0.42) / 0.58);
      col = ditherMixRgb(x, y, peatBrown, wetClay, mt * 0.75 + detail * 0.3);
      // Wet specular edge around puddle rim
      if (h < 0.48) {
        col = mixRgb(col, puddleSheen, 0.35);
      }
    }

    // Sickly bog algae/duckweed slicks
    if (detail > 0.66 && h > 0.3 && h < 0.6) {
      const at = clamp01((detail - 0.66) * 3.2);
      col = mixRgb(col, algaeGreen, at * 0.75);
    }

    return [col[0], col[1], col[2], 255];
  });

  // Decayed flattened marsh reeds & bog bubbles
  for (let i = 0; i < 18; i++) {
    const x0 = rng.int(0, 63);
    const y0 = rng.int(0, 63);
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(3, 7);
    s.drawLine(x0, y0, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len, [68, 72, 46], 0.65);
  }
  for (let i = 0; i < 8; i++) {
    const bx = rng.int(0, 63);
    const by = rng.int(0, 63);
    s.blend(bx, by, [10, 16, 14], 0.8);
    s.blend(bx - 1, by - 1, [94, 126, 118], 0.55);
  }

  s.applyPs1Dither(26, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 9. barrowGrass — frost-touched silvered nocturnal moorland turf
// ---------------------------------------------------------------------------
function genBarrowGrass(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(9091);

  const darkEarth: RGB = [24, 30, 32];
  const deepTurf: RGB = [34, 48, 46];
  const midTurf: RGB = [52, 72, 66];
  const paleTurf: RGB = [78, 98, 92];
  const frostTip: RGB = [118, 134, 128];

  s.fill((x, y, u, v) => {
    const n1 = tileFbm(u, v, 4, 4, 4, 911);
    const n2 = tileFbm(u, v, 12, 12, 2, 919);
    const fine = hash2D(x, y, 929);

    const t = clamp01(n1 * 0.68 + n2 * 0.25 + (fine - 0.5) * 0.16);
    const col = t < 0.45
      ? ditherMixRgb(x, y, darkEarth, deepTurf, t / 0.45)
      : ditherMixRgb(x, y, deepTurf, midTurf, (t - 0.45) / 0.55);

    return [col[0], col[1], col[2], 255];
  });

  // Layered wind-bent moorland grass blades (dark base -> moonlit pale tip)
  for (let i = 0; i < 165; i++) {
    const gx = rng.int(0, 63);
    const gy = rng.int(0, 63);
    const h = rng.int(2, 5);
    const lean = rng.int(-1, 2);
    const isFrosted = rng.chance(0.28);
    const isWithered = !isFrosted && rng.chance(0.18);

    const baseCol: RGB = [28, 40, 38];
    const tipCol: RGB = isFrosted
      ? frostTip
      : isWithered
        ? [102, 102, 86]
        : paleTurf;

    s.blend(gx, gy, baseCol, 0.7);
    for (let k = 1; k <= h; k++) {
      const f = k / h;
      const px = gx + Math.round(lean * f);
      const py = gy - k;
      s.blend(px, py, mixRgb(midTurf, tipCol, f), 0.78);
    }
  }

  // Scattered burial cairn pebbles
  for (let i = 0; i < 10; i++) {
    const px = rng.int(0, 63);
    const py = rng.int(0, 63);
    s.set(px, py, [104, 110, 118]);
    s.blend(px + 1, py + 1, [20, 24, 28], 0.75);
  }

  s.applyPs1Dither(26, 0.75);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 10. fungalSoil — bruised violet-umber rot laced with bioluminescent mycelium
// ---------------------------------------------------------------------------
function genFungalSoil(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(10007);

  const rotDeep: RGB = [20, 14, 28];
  const rotMid: RGB = [42, 30, 56];
  const rotPale: RGB = [66, 48, 84];
  const mycLavender: RGB = [118, 96, 158];
  const sporeCyan: RGB = [72, 214, 198];
  const sporeViolet: RGB = [176, 112, 255];

  s.fill((x, y, u, v) => {
    const soil = tileFbm(u, v, 5, 5, 4, 1009);
    const vor = tileVoronoi(u, v, 6, 6, 1019, 0.9);
    const fine = hash2D(x, y, 1031);

    let col = soil < 0.5
      ? ditherMixRgb(x, y, rotDeep, rotMid, soil / 0.5)
      : ditherMixRgb(x, y, rotMid, rotPale, (soil - 0.5) / 0.5);

    // Webbed pale-lavender mycelium tendrils along Voronoi boundaries
    const veinMask = tileFbm(u, v, 3, 3, 2, 1039);
    if (vor.edge < 0.085 && veinMask > 0.36) {
      const vt = clamp01((0.085 - vor.edge) / 0.085);
      const glow = veinMask > 0.64;
      const veinCol = glow ? mixRgb(mycLavender, sporeCyan, 0.55) : mycLavender;
      col = mixRgb(col, veinCol, vt * 0.78);
    }

    // Subtle organic grain
    col = addRgb(col, [(fine - 0.5) * 12, (fine - 0.5) * 10, (fine - 0.5) * 14], 1);
    return [col[0], col[1], col[2], 255];
  });

  // Tangled dark briar rootlets
  for (let i = 0; i < 8; i++) {
    s.drawCrack(
      rng.int(0, 63),
      rng.int(0, 63),
      rng.int(10, 20),
      rng,
      [14, 9, 18],
      [78, 58, 92],
      rng.range(-1, 1),
      rng.range(-1, 1),
      0.75,
      0.1,
    );
  }

  // Glowing spore clusters sprinkled across soil
  for (let i = 0; i < 24; i++) {
    const sx = rng.int(0, 63);
    const sy = rng.int(0, 63);
    const isCyan = rng.chance(0.55);
    const core = isCyan ? sporeCyan : sporeViolet;
    const halo: RGB = isCyan ? [28, 92, 96] : [78, 38, 128];
    s.addLight(sx - 1, sy, halo, 0.45);
    s.addLight(sx + 1, sy, halo, 0.45);
    s.addLight(sx, sy - 1, halo, 0.45);
    s.addLight(sx, sy + 1, halo, 0.45);
    s.blend(sx, sy, core, 0.9);
  }

  s.applyPs1Dither(28, 0.75);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 11. woodPlank — rough-hewn aged timber planks with woodgrain & iron nails
// ---------------------------------------------------------------------------
function genWoodPlank(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);

  const plankH = 16; // 4 planks per 64px
  const buttXs = [10, 42, 24, 54]; // staggered vertical plank seams

  const gapCol: RGB = [15, 11, 8];
  const darkOak: RGB = [50, 36, 25];
  const midOak: RGB = [78, 58, 40];
  const paleOak: RGB = [110, 86, 62];

  s.fill((x, y, u, v) => {
    const plankIdx = Math.floor(y / plankH) & 3;
    const ly = y % plankH;
    const buttX = buttXs[plankIdx];
    const segIdx = x < buttX ? 0 : 1;

    const plankTone = hash2D(plankIdx, segIdx, 1103);
    const isHSeam = ly === 0;
    const isVSeam = x === buttX;

    if (isHSeam || isVSeam) {
      return [gapCol[0], gapCol[1], gapCol[2], 255];
    }

    // Flowing horizontal wood grain with subtle wave & knot distortion
    const warp = tileFbm(u, v, 3, 6, 3, 1117 + plankIdx * 17) * 0.25;
    const rings = Math.sin((ly * 0.85 + warp * 14 + plankTone * 6) * Math.PI * 0.5) * 0.5 + 0.5;
    const streak = tileFbm(u, v, 4, 16, 3, 1129 + plankIdx * 23);
    const fine = hash2D(x, y, 1151);

    const tone = clamp01(0.18 + plankTone * 0.26 + rings * 0.26 + streak * 0.28 + (fine - 0.5) * 0.1);
    let col = tone < 0.5
      ? ditherMixRgb(x, y, darkOak, midOak, tone / 0.5)
      : ditherMixRgb(x, y, midOak, paleOak, (tone - 0.5) / 0.5);

    // Slight cool weathered grey variation on one plank
    if (plankIdx === 2 && segIdx === 1) {
      col = mixRgb(col, [78, 72, 66], 0.35);
    }

    // Beveled edges along seams
    if (ly === 1) col = mixRgb(col, paleOak, 0.38);
    if (ly === plankH - 1) col = scaleRgb(col, 0.58);
    if (x === wrapInt(buttX + 1, 64)) col = mixRgb(col, paleOak, 0.25);
    if (x === wrapInt(buttX - 1, 64)) col = scaleRgb(col, 0.65);

    return [col[0], col[1], col[2], 255];
  });

  // Iron nails near each plank butt seam with faint rust drips
  for (let p = 0; p < 4; p++) {
    const by = p * plankH;
    const bx = buttXs[p];
    const nailXs = [wrapInt(bx - 3, 64), wrapInt(bx + 3, 64)];
    const nailYs = [by + 4, by + plankH - 4];

    for (const nx of nailXs) {
      for (const ny of nailYs) {
        // Rust stain below nail
        s.blend(nx, ny + 1, [82, 38, 20], 0.55);
        s.blend(nx, ny + 2, [68, 32, 18], 0.32);
        // Nail head
        s.set(nx, ny, [30, 32, 36]);
        s.set(nx + 1, ny, [22, 24, 28]);
        s.set(nx, ny - 1, [92, 96, 104]);
      }
    }
  }

  s.applyPs1Dither(28, 0.78);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 12. rustedIron — pitted forged wrought iron with corroded orange-umber rust
// ---------------------------------------------------------------------------
function genRustedIron(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(12011);

  const ironPit: RGB = [24, 26, 31];
  const ironMid: RGB = [58, 62, 70];
  const ironGlint: RGB = [108, 114, 126];
  const rustDark: RGB = [88, 38, 20];
  const rustMid: RGB = [138, 62, 26];
  const rustBright: RGB = [178, 94, 42];

  s.fill((x, y, u, v) => {
    const hammer = tileFbm(u, v, 8, 8, 3, 1213);
    const rustField = tileFbm(u, v, 4, 4, 4, 1223);
    const pits = tileVoronoi(u, v, 10, 10, 1231, 0.85);
    const fine = hash2D(x, y, 1237);

    const metalVal = clamp01(hammer * 0.65 + (1 - pits.d1) * 0.25 + (fine - 0.5) * 0.18);
    let col = metalVal < 0.6
      ? ditherMixRgb(x, y, ironPit, ironMid, metalVal / 0.6)
      : ditherMixRgb(x, y, ironMid, ironGlint, (metalVal - 0.6) / 0.4);

    // Corroded rust blooms
    const rAmt = rustField + (pits.d1 < 0.28 ? 0.12 : 0) + (fine - 0.5) * 0.14;
    if (rAmt > 0.54) {
      const rt = clamp01((rAmt - 0.54) * 2.8);
      const rCol = rt < 0.5
        ? ditherMixRgb(x, y, rustDark, rustMid, rt / 0.5)
        : ditherMixRgb(x, y, rustMid, rustBright, (rt - 0.5) / 0.5);
      col = mixRgb(col, rCol, clamp01(rt * 1.15));
    }

    // Subtle forged plate seam along bottom edge
    if (y === 0) col = scaleRgb(col, 0.42);
    if (y === 1) col = mixRgb(col, ironGlint, 0.35);

    return [col[0], col[1], col[2], 255];
  });

  // Scratches & metallic scrapes
  for (let i = 0; i < 16; i++) {
    const x0 = rng.int(0, 63);
    const y0 = rng.int(0, 63);
    const dx = rng.int(-6, 6);
    const dy = rng.int(-4, 4);
    s.drawLine(x0, y0, x0 + dx, y0 + dy, [126, 132, 144], 0.45);
    s.drawLine(x0, y0 + 1, x0 + dx, y0 + dy + 1, [20, 20, 24], 0.4);
  }

  // Row of forged iron rivets near top seam
  for (let rx = 8; rx < 64; rx += 16) {
    s.set(rx, 4, [124, 130, 142]);
    s.set(rx + 1, 4, [70, 74, 82]);
    s.set(rx, 5, [52, 54, 60]);
    s.set(rx + 1, 5, [18, 20, 24]);
    s.blend(rx, 6, rustDark, 0.65);
  }

  s.applyPs1Dither(28, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 13. cursedPlate — hammered dark steel with glowing violet/teal curse cracks
// ---------------------------------------------------------------------------
function genCursedPlate(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(13007);

  const blackSteel: RGB = [22, 24, 32];
  const gunmetal: RGB = [48, 53, 66];
  const polishedSteel: RGB = [90, 99, 118];
  const glintSteel: RGB = [138, 150, 174];

  s.fill((x, y, u, v) => {
    // Hammered armor dimples via Voronoi + directional sheen
    const dimple = tileVoronoi(u, v, 8, 8, 1303, 0.72);
    const grain = tileFbm(u, v, 10, 10, 3, 1319);
    const fine = hash2D(x, y, 1327);

    const concave = clamp01(0.5 + (dimple.dx * 0.7 + dimple.dy * 0.7));
    const edgeHighlight = smoothstep((0.55 - dimple.edge) * 2.2) * 0.25;
    const sheen = clamp01(concave * 0.48 + grain * 0.36 + edgeHighlight + (fine - 0.5) * 0.12);

    let col: [number, number, number];
    if (sheen < 0.48) {
      col = ditherMixRgb(x, y, blackSteel, gunmetal, sheen / 0.48);
    } else if (sheen < 0.84) {
      col = ditherMixRgb(x, y, gunmetal, polishedSteel, (sheen - 0.48) / 0.36);
    } else {
      col = ditherMixRgb(x, y, polishedSteel, glintSteel, (sheen - 0.84) / 0.16);
    }

    // Articulated plate seam at y=31..33
    if (y === 31) col = scaleRgb(col, 0.35);
    else if (y === 32) col = mixRgb(col, glintSteel, 0.52);
    else if (y === 30) col = scaleRgb(col, 0.72);

    return [col[0], col[1], col[2], 255];
  });

  // Combat blade scratches across steel
  for (let i = 0; i < 12; i++) {
    const x0 = rng.int(0, 63);
    const y0 = rng.int(0, 63);
    const len = rng.range(4, 11);
    const ang = rng.range(-0.9, 0.9);
    s.drawLine(x0, y0, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len, [144, 156, 178], 0.45);
    s.drawLine(x0, y0 + 1, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len + 1, [14, 16, 22], 0.5);
  }

  // Armor rivets along plate articulation seam
  for (let rx = 6; rx < 64; rx += 16) {
    s.set(rx, 35, [144, 156, 178]);
    s.set(rx + 1, 35, [76, 84, 102]);
    s.set(rx, 36, [44, 48, 60]);
    s.set(rx + 1, 36, [14, 16, 22]);
  }

  // Hairline glowing violet / spectral teal curse cracks snaking across the hammered plate!
  const crackMask = new Uint8Array(64 * 64); // 1 = violet crack, 2 = teal node/branch
  const traceCurseCrack = (
    sx: number,
    sy: number,
    steps: number,
    dx: number,
    dy: number,
    tealBias: number,
    canBranch: boolean,
  ) => {
    let x = sx;
    let y = sy;
    let vx = dx;
    let vy = dy;
    for (let i = 0; i < steps; i++) {
      const px = wrapInt(Math.round(x), 64);
      const py = wrapInt(Math.round(y), 64);
      const isTeal = rng.chance(tealBias) || (i % 7 === 0);
      crackMask[py * 64 + px] = Math.max(crackMask[py * 64 + px], isTeal ? 2 : 1);

      if (canBranch && i > 3 && i < steps - 4 && rng.chance(0.14)) {
        // Branch node glows brightest teal
        crackMask[py * 64 + px] = 2;
        traceCurseCrack(
          x,
          y,
          Math.floor((steps - i) * 0.6),
          -vy + rng.range(-0.35, 0.35),
          vx + rng.range(-0.35, 0.35),
          0.62,
          false,
        );
      }

      vx += rng.range(-0.42, 0.42);
      vy += rng.range(-0.42, 0.42);
      const mag = Math.hypot(vx, vy) || 1;
      vx /= mag;
      vy /= mag;
      x += vx * 0.92;
      y += vy * 0.92;
    }
  };

  traceCurseCrack(6, 10, 38, 0.85, 0.52, 0.25, true);
  traceCurseCrack(46, 4, 34, -0.55, 0.84, 0.32, true);
  traceCurseCrack(14, 48, 26, 0.9, -0.35, 0.38, true);

  // Soft arcane glow aura around cracks
  const auraViolet: RGB = [98, 42, 168];
  const auraTeal: RGB = [32, 138, 132];
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const m = crackMask[y * 64 + x];
      if (m === 0) continue;
      const aura = m === 2 ? auraTeal : auraViolet;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const d = Math.hypot(ox, oy);
          if (d > 0 && d <= 2.3) {
            s.addLight(x + ox, y + oy, aura, (1 - d / 2.5) * 0.52);
          }
        }
      }
    }
  }

  // Crisp glowing hairline fissure cores
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const m = crackMask[y * 64 + x];
      if (m === 0) continue;
      if (m === 2) {
        const spark = hash2D(x, y, 1361) > 0.45 ? [146, 255, 240] as const : [62, 224, 206] as const;
        s.set(x, y, spark);
      } else {
        const vCol = hash2D(x, y, 1367) > 0.5 ? [204, 134, 255] as const : [156, 82, 242] as const;
        s.set(x, y, vCol);
      }
    }
  }

  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 14. bone — 32x32 PS1 aged ivory bone with grave grime, marrow grain & cracks
// ---------------------------------------------------------------------------
function genBone(): THREE.CanvasTexture {
  const s = new PixelSurface(32, 32, true);
  const rng = new LocalRng(14009);

  const grimeDark: RGB = [66, 56, 44];
  const agedBone: RGB = [148, 138, 116];
  const ivoryMid: RGB = [192, 183, 160];
  const bleachedTip: RGB = [224, 217, 198];

  s.fill((x, y, u, v) => {
    const striation = tileFbm(u, v, 8, 2, 3, 1409);
    const stain = tileFbm(u, v, 3, 3, 3, 1423);
    const fine = hash2D(x, y, 1429);

    let val = clamp01(0.32 + striation * 0.42 + (1 - stain) * 0.28 + (fine - 0.5) * 0.14);
    let col = val < 0.45
      ? ditherMixRgb(x, y, grimeDark, agedBone, val / 0.45)
      : val < 0.82
        ? ditherMixRgb(x, y, agedBone, ivoryMid, (val - 0.45) / 0.37)
        : ditherMixRgb(x, y, ivoryMid, bleachedTip, (val - 0.82) / 0.18);

    // Porous marrow pits
    if (fine < 0.055 && stain > 0.48) {
      col = mixRgb(col, grimeDark, 0.72);
    }

    return [col[0], col[1], col[2], 255];
  });

  // Fine hairline skeletal stress fractures
  for (let i = 0; i < 5; i++) {
    s.drawCrack(
      rng.int(0, 31),
      rng.int(0, 31),
      rng.int(5, 11),
      rng,
      [52, 44, 34],
      [230, 224, 208],
      rng.range(-0.4, 0.4),
      rng.range(0.6, 1.0),
      0.78,
      0.1,
    );
  }

  s.applyPs1Dither(24, 0.85);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 15. crimsonCloth — weathered blood-crimson medieval wool with twill weave
// ---------------------------------------------------------------------------
function genCrimsonCloth(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);

  const deepBlood: RGB = [42, 9, 14];
  const crimsonDark: RGB = [86, 19, 27];
  const crimsonMid: RGB = [126, 28, 38];
  const crimsonLight: RGB = [158, 44, 52];
  const ashGrime: RGB = [46, 36, 36];

  s.fill((x, y, u, v) => {
    // Diagonal woven twill fabric grain
    const twill = ((x + y) & 3) === 0 ? 0.12 : ((x - y) & 3) === 0 ? -0.08 : 0;
    const warp = (x & 1) === 0 ? 0.04 : -0.04;
    const weft = (y & 1) === 0 ? 0.04 : -0.04;

    // Soft draped cloth folds
    const fold = Math.sin(u * Math.PI * 6 + tileFbm(u, v, 3, 2, 2, 1511) * 1.4) * 0.5 + 0.5;
    const grime = tileFbm(u, v, 4, 4, 3, 1523);
    const fine = hash2D(x, y, 1531);

    const tone = clamp01(0.22 + fold * 0.52 + twill + warp + weft + (fine - 0.5) * 0.1);
    let col: [number, number, number];
    if (tone < 0.35) {
      col = ditherMixRgb(x, y, deepBlood, crimsonDark, tone / 0.35);
    } else if (tone < 0.74) {
      col = ditherMixRgb(x, y, crimsonDark, crimsonMid, (tone - 0.35) / 0.39);
    } else {
      col = ditherMixRgb(x, y, crimsonMid, crimsonLight, (tone - 0.74) / 0.26);
    }

    // Soot & ash weathering patches
    if (grime > 0.64) {
      col = mixRgb(col, ashGrime, clamp01((grime - 0.64) * 1.9));
    }

    return [col[0], col[1], col[2], 255];
  });

  s.applyPs1Dither(26, 0.8);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 16. waterTex — dark nocturnal ripples with moonlit crests & deep peat troughs
// ---------------------------------------------------------------------------
function genWaterTex(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);

  const abyssNavy: RGB = [9, 19, 27];
  const deepTeal: RGB = [18, 39, 51];
  const midRipple: RGB = [34, 69, 86];
  const moonCrest: RGB = [76, 126, 144];
  const sparkWhite: RGB = [152, 206, 220];

  const TAU = Math.PI * 2;

  s.fill((x, y, u, v) => {
    const warp = (tileFbm(u, v, 3, 3, 3, 1607) - 0.5) * 0.9;

    // Seamless periodic multi-directional wave interference
    const w1 = Math.sin((u * 3 + v * 2) * TAU + warp * 2.2);
    const w2 = Math.sin((u * -2 + v * 4) * TAU - warp * 1.8);
    const w3 = Math.cos((u * 5 + v * 1) * TAU + warp * 1.4) * 0.55;
    const w4 = Math.sin((u * 1 - v * 6) * TAU + warp * 1.2) * 0.45;
    const crest = clamp01((w1 + w2 + w3 + w4) / 4.2 + 0.5);

    const fine = hash2D(x, y, 1621);
    let col: [number, number, number];

    if (crest < 0.42) {
      col = ditherMixRgb(x, y, abyssNavy, deepTeal, crest / 0.42);
    } else if (crest < 0.72) {
      col = ditherMixRgb(x, y, deepTeal, midRipple, (crest - 0.42) / 0.3);
    } else if (crest < 0.88) {
      col = ditherMixRgb(x, y, midRipple, moonCrest, (crest - 0.72) / 0.16);
    } else {
      col = ditherMixRgb(x, y, moonCrest, sparkWhite, (crest - 0.88) / 0.12);
    }

    // Occasional shimmering nocturnal moonlight pixel glints on wave peaks
    if (crest > 0.84 && fine > 0.82) {
      col = mixRgb(col, [188, 228, 238], 0.75);
    }

    return [col[0], col[1], col[2], 255];
  });

  s.applyPs1Dither(26, 0.75);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 17. pineFoliage — dark nocturnal pine needles with alpha cutout edges
// ---------------------------------------------------------------------------
function genPineFoliage(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);
  const rng = new LocalRng(17011);

  // Initialize transparent background with matching dark pine RGB to prevent edge halos
  s.fill(() => [14, 28, 20, 0]);

  const twigCol: RGB = [34, 24, 18];
  const needleRamp: readonly RGB[] = [
    [9, 20, 14],
    [15, 33, 22],
    [22, 46, 31],
    [32, 64, 43],
    [52, 86, 62],
  ];

  // Draw dense overlapping downward-cascading pine boughs (seamless in X, ragged cutout bottom)
  const plotNeedle = (x: number, y: number, col: RGB) => {
    const wy = Math.round(y);
    if (wy < 0 || wy >= 64) return;
    const wx = wrapInt(Math.round(x), 64);
    s.set(wx, wy, col, 255);
  };

  const drawSprig = (cx: number, cy: number, length: number, spread: number, brightBias: number) => {
    // Central dark woody branchlet
    for (let t = 0; t <= length; t++) {
      const py = cy + t;
      if (py >= 0 && py < 64) {
        plotNeedle(cx + Math.sin(t * 0.3) * 0.7, py, twigCol);
      }
    }

    // Fanning pine needle rays
    for (let t = 0; t < length; t += 0.75) {
      const frac = t / Math.max(1, length);
      const yBase = cy + t;
      const needleLen = (2.6 + (1 - frac * 0.6) * spread) * rng.range(0.75, 1.2);

      for (const side of [-1, 1]) {
        const ang = (Math.PI * 0.5) - side * rng.range(0.45, 1.05);
        const steps = Math.ceil(needleLen);
        const shadeIdx = Math.min(
          needleRamp.length - 1,
          Math.max(0, Math.floor((brightBias + (1 - frac) * 0.25 + rng.range(-0.18, 0.2)) * needleRamp.length)),
        );
        const baseCol = needleRamp[shadeIdx];
        const tipCol = needleRamp[Math.min(needleRamp.length - 1, shadeIdx + 1)];

        for (let k = 1; k <= steps; k++) {
          const kf = k / steps;
          const nx = cx + Math.cos(ang) * k;
          const ny = yBase + Math.sin(ang) * k;
          const col = kf > 0.72 ? tipCol : baseCol;
          plotNeedle(nx, ny, col);
        }
      }
    }
  };

  // Guaranteed lush upper-crown coverage (seamless horizontally along cone apex)
  for (let i = 0; i < 20; i++) {
    const cx = (i / 20) * 64 + rng.range(-1.5, 1.5);
    const cy = rng.range(-4, 2);
    drawSprig(cx, cy, rng.range(18, 28), rng.range(4.0, 5.6), 0.08);
  }

  // Back shadow layer (dense upper canopy, irregular hanging boughs reaching y=43..59)
  for (let i = 0; i < 40; i++) {
    const cx = rng.range(0, 64);
    const cy = rng.range(-2, 32);
    const maxBottom = 43 + Math.sin((cx / 64) * Math.PI * 6) * 5.5 + rng.range(0, 10);
    const len = Math.max(8, Math.min(22, maxBottom - cy));
    drawSprig(cx, cy, len, rng.range(3.2, 5.6), 0.06);
  }

  // Midlayer lush pine clusters
  for (let i = 0; i < 36; i++) {
    const cx = rng.range(0, 64);
    const cy = rng.range(0, 34);
    const maxBottom = 41 + Math.cos((cx / 64) * Math.PI * 8) * 5 + rng.range(0, 10);
    const len = Math.max(7, Math.min(18, maxBottom - cy));
    drawSprig(cx, cy, len, rng.range(2.8, 4.8), 0.28);
  }

  // Moonlit frost-kissed foreground tips
  for (let i = 0; i < 22; i++) {
    const cx = rng.range(0, 64);
    const cy = rng.range(0, 32);
    const len = rng.range(6, 13);
    drawSprig(cx, cy, len, rng.range(2.2, 4.0), 0.56);
  }

  // Carve a few tiny breathable sky-gap pinholes in the outer silhouette
  for (let i = 0; i < 14; i++) {
    const hx = rng.int(0, 63);
    const hy = rng.int(26, 48);
    if (rng.chance(0.6)) {
      s.set(hx, hy, [14, 28, 20], 0);
      if (rng.chance(0.45)) s.set(hx + 1, hy, [14, 28, 20], 0);
    }
  }

  s.applyPs1Dither(24, 0.7);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 18. glowMushroom — 32x32 bioluminescent fungal cap with luminous spore spots
// ---------------------------------------------------------------------------
function genGlowMushroom(): THREE.CanvasTexture {
  const s = new PixelSurface(32, 32, true);
  const rng = new LocalRng(18013);

  const capDark: RGB = [28, 20, 58];
  const capMid: RGB = [42, 62, 98];
  const capTeal: RGB = [52, 152, 158];
  const rimGlow: RGB = [110, 240, 224];
  const violetGlow: RGB = [174, 114, 255];

  s.fill((x, y, u, v) => {
    // Vertical gill/cap-rib striations brightening toward luminous rim
    const rib = Math.sin(u * Math.PI * 16) * 0.5 + 0.5;
    const mottle = tileFbm(u, v, 4, 4, 3, 1811);
    const grad = clamp01(v * 0.85 + rib * 0.22 + (mottle - 0.5) * 0.22);

    let col: [number, number, number];
    if (grad < 0.45) {
      col = ditherMixRgb(x, y, capDark, capMid, grad / 0.45);
    } else if (grad < 0.78) {
      col = ditherMixRgb(x, y, capMid, capTeal, (grad - 0.45) / 0.33);
    } else {
      col = ditherMixRgb(x, y, capTeal, rimGlow, (grad - 0.78) / 0.22);
    }

    return [col[0], col[1], col[2], 255];
  });

  // Glowing bioluminescent spots & soft halos
  for (let i = 0; i < 14; i++) {
    const sx = rng.int(0, 31);
    const sy = rng.int(2, 27);
    const r = rng.range(1.2, 2.8);
    const isViolet = rng.chance(0.35);
    const core: RGB = isViolet ? [226, 186, 255] : [206, 255, 248];
    const halo: RGB = isViolet ? violetGlow : [64, 214, 202];

    for (let oy = -3; oy <= 3; oy++) {
      for (let ox = -3; ox <= 3; ox++) {
        const d = Math.hypot(ox, oy);
        if (d <= r + 1.5) {
          if (d <= r * 0.55) {
            s.set(sx + ox, sy + oy, core);
          } else {
            const falloff = clamp01(1 - d / (r + 1.6));
            s.blend(sx + ox, sy + oy, halo, falloff * 0.82);
          }
        }
      }
    }
  }

  s.applyPs1Dither(26, 0.7);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 19. bloodMoon — 128x128 cratered pale silver-crimson moon with soft alpha edge
// ---------------------------------------------------------------------------
function genBloodMoon(): THREE.CanvasTexture {
  const size = 128;
  const s = new PixelSurface(size, size, false);
  const rng = new LocalRng(19009);

  const cx = 64;
  const cy = 64;
  const moonR = 42;
  const haloR = 62;

  const mariaDeep: RGB = [98, 28, 36];
  const mariaMid: RGB = [148, 52, 58];
  const highlandRose: RGB = [212, 166, 160];
  const silverPeak: RGB = [248, 232, 224];
  const haloCrimson: RGB = [184, 46, 56];

  // Pre-generate deterministic lunar craters (x, y, radius, depth)
  interface Crater {
    x: number;
    y: number;
    r: number;
    depth: number;
  }
  const craters: Crater[] = [];
  for (let i = 0; i < 34; i++) {
    const ang = rng.range(0, Math.PI * 2);
    const rad = Math.sqrt(rng.next()) * (moonR - 4);
    const cr = i < 6 ? rng.range(5.5, 11.0) : i < 16 ? rng.range(2.8, 5.4) : rng.range(1.4, 2.7);
    craters.push({
      x: cx + Math.cos(ang) * rad,
      y: cy + Math.sin(ang) * rad,
      r: cr,
      depth: rng.range(0.45, 0.9),
    });
  }

  s.fill((x, y, u, v) => {
    const dx = x + 0.5 - cx;
    const dy = y + 0.5 - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > haloR) {
      return [haloCrimson[0], haloCrimson[1], haloCrimson[2], 0];
    }

    // Soft crimson atmospheric glow halo outside the lunar limb
    if (dist > moonR + 1.2) {
      const t = clamp01(1 - (dist - moonR) / (haloR - moonR));
      const glowAlpha = Math.pow(t, 2.2) * 0.52;
      const haloCol = mixRgb(haloCrimson, [232, 118, 112], Math.pow(t, 2.5) * 0.55);
      const ditheredA = clamp01(glowAlpha + bayerAt(x, y) * 0.045);
      return [haloCol[0], haloCol[1], haloCol[2], ditheredA * 255];
    }

    // Spherical lunar surface normal & limb darkening
    const rNorm = Math.min(1, dist / moonR);
    const nz = Math.sqrt(Math.max(0, 1 - rNorm * rNorm));
    const nx = dx / moonR;
    const ny = dy / moonR;
    const light = clamp01(0.58 + (-nx * 0.28 - ny * 0.22 + nz * 0.45));

    // Lunar maria (dark crimson seas) + rugged highland noise
    const mariaNoise = tileFbm(u * 1.4 + 0.13, v * 1.4 + 0.27, 3, 3, 4, 1913);
    const regolith = tileFbm(u * 2.0, v * 2.0, 6, 6, 3, 1931);
    const fine = hash2D(x, y, 1949);

    // Sculpt iconic lunar seas bias (upper-left & center-right seas) with strong silver highland contrast
    const seaBias =
      Math.exp(-((nx + 0.26) ** 2 + (ny + 0.22) ** 2) * 4.5) * 0.42 +
      Math.exp(-((nx - 0.28) ** 2 + (ny - 0.06) ** 2) * 5.2) * 0.34 +
      Math.exp(-((nx + 0.05) ** 2 + (ny - 0.34) ** 2) * 6.5) * 0.26;

    const rawSurface = mariaNoise * 0.72 + regolith * 0.28 - seaBias + (fine - 0.5) * 0.07;
    const surface = clamp01((rawSurface - 0.14) * 1.55);

    let col: [number, number, number];
    if (surface < 0.34) {
      col = ditherMixRgb(x, y, mariaDeep, mariaMid, surface / 0.34, 0.22);
    } else if (surface < 0.64) {
      col = ditherMixRgb(x, y, mariaMid, highlandRose, (surface - 0.34) / 0.3, 0.24);
    } else {
      col = ditherMixRgb(x, y, highlandRose, silverPeak, (surface - 0.64) / 0.36, 0.22);
    }

    // Apply sculpted lunar craters (shadowed inner bowl + pale lit rim)
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      const cdx = x + 0.5 - c.x;
      const cdy = y + 0.5 - c.y;
      const cd = Math.hypot(cdx, cdy);
      if (cd > c.r * 1.28) continue;

      const frac = cd / c.r;
      if (frac < 0.85) {
        // Recessed crater floor with directional inner shadow on upper-left wall
        const wallDir = (cdx + cdy) / (c.r + 0.001);
        const bowlDark = (1 - frac * 0.6) * 0.26 * c.depth;
        const innerShadow = wallDir < 0 ? Math.min(0.32, -wallDir * 0.28 * c.depth) : 0;
        const innerLit = wallDir > 0.25 ? Math.min(0.24, (wallDir - 0.25) * 0.24 * c.depth) : 0;
        col = scaleRgb(col, 1 - bowlDark - innerShadow + innerLit);
      } else {
        // Crisp crater rim highlight (brighter on upper-left facing light)
        const rimFactor = 1 - Math.abs(frac - 1.0) / 0.28;
        const rimDir = -(cdx + cdy) / (c.r + 0.001);
        if (rimDir > -0.15) {
          col = mixRgb(col, [255, 244, 238], clamp01(rimFactor * (0.34 + rimDir * 0.26) * c.depth));
        } else {
          col = scaleRgb(col, 1 - clamp01(rimFactor * 0.2 * c.depth));
        }
      }
    }

    // Limb darkening + blood-red lunar edge rim tint
    const limb = Math.pow(nz, 0.36);
    col = scaleRgb(col, 0.64 + light * 0.48);
    col = mixRgb([184, 46, 56], col, clamp01(limb * 1.18));

    // Soft alpha edge across outer 2.5px of lunar limb into crimson halo
    let alpha = 1;
    if (dist > moonR - 1.5) {
      const edgeT = clamp01((dist - (moonR - 1.5)) / 2.7);
      col = mixRgb(col, [218, 84, 86], edgeT * 0.65);
      alpha = lerp(1, 0.52, smoothstep(edgeT));
    }

    return [col[0], col[1], col[2], alpha * 255];
  });

  return s.toCanvasTexture(true); // ClampToEdgeWrapping for bloodMoon!
}

// ---------------------------------------------------------------------------
// 20. skyStars — 128x128 gothic nocturnal starfield with dithered nebula veils
// ---------------------------------------------------------------------------
function genSkyStars(): THREE.CanvasTexture {
  const size = 128;
  const s = new PixelSurface(size, size, true);
  const rng = new LocalRng(20011);

  const skyAbyss: RGB = [5, 7, 15];
  const midnightIndigo: RGB = [13, 18, 36];
  const nebulaViolet: RGB = [26, 20, 44];
  const ashCrimsonVeil: RGB = [34, 18, 28];

  s.fill((x, y, u, v) => {
    const n1 = tileFbm(u, v, 2, 2, 4, 2017);
    const n2 = tileFbm(u + 0.35, v + 0.18, 3, 3, 3, 2029);

    let col = ditherMixRgb(x, y, skyAbyss, midnightIndigo, clamp01((n1 - 0.25) * 1.5), 0.35);
    if (n2 > 0.54) {
      const nt = clamp01((n2 - 0.54) * 2.4);
      const veil = n1 > 0.55 ? ashCrimsonVeil : nebulaViolet;
      col = ditherMixRgb(x, y, col, veil, nt * 0.85, 0.36);
    }

    return [col[0], col[1], col[2], 255];
  });

  // Tier 1: faint dust stars
  for (let i = 0; i < 240; i++) {
    const sx = rng.int(0, size - 1);
    const sy = rng.int(0, size - 1);
    const b = rng.range(54, 108);
    s.blend(sx, sy, [b * 0.82, b * 0.9, b * 1.1], 0.85);
  }

  // Tier 2: crisp nocturnal stars (silver, ice-blue, faint ember gold, blood-rose)
  const starPalette: readonly RGB[] = [
    [214, 224, 242],
    [168, 206, 246],
    [238, 214, 178],
    [234, 176, 182],
  ];
  for (let i = 0; i < 72; i++) {
    const sx = rng.int(0, size - 1);
    const sy = rng.int(0, size - 1);
    const col = starPalette[rng.int(0, starPalette.length - 1)];
    s.set(sx, sy, col);
  }

  // Tier 3: bright hero stars with tiny cross-glint twinkle
  for (let i = 0; i < 14; i++) {
    const sx = rng.int(0, size - 1);
    const sy = rng.int(0, size - 1);
    const tint = starPalette[rng.int(0, starPalette.length - 1)];
    s.blend(sx - 1, sy, tint, 0.45);
    s.blend(sx + 1, sy, tint, 0.45);
    s.blend(sx, sy - 1, tint, 0.45);
    s.blend(sx, sy + 1, tint, 0.45);
    if (i < 5) {
      s.blend(sx - 2, sy, tint, 0.2);
      s.blend(sx + 2, sy, tint, 0.2);
      s.blend(sx, sy - 2, tint, 0.2);
      s.blend(sx, sy + 2, tint, 0.2);
    }
    s.set(sx, sy, [252, 250, 255]);
  }

  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 21. bannerCloth — heraldic crimson war-banner with tarnished gold trim & crest
// ---------------------------------------------------------------------------
function genBannerCloth(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);

  const sootEdge: RGB = [26, 20, 22];
  const crimsonDeep: RGB = [52, 12, 18];
  const crimsonMain: RGB = [104, 22, 30];
  const crimsonLight: RGB = [138, 34, 42];
  const goldDark: RGB = [102, 78, 36];
  const goldMid: RGB = [168, 134, 66];
  const goldBright: RGB = [216, 184, 104];

  s.fill((x, y, u, v) => {
    const weave = (((x & 1) ^ (y & 1)) ? 0.045 : -0.045);
    const fold = Math.sin(u * Math.PI * 6) * 0.16;
    const grime = tileFbm(u, v, 5, 5, 3, 2111);
    const fine = hash2D(x, y, 2129);

    // Outer soot border margins
    const inEdge = x < 4 || x > 59 || y < 3 || y > 60;
    const inGoldBorder =
      (!inEdge && (x === 5 || x === 6 || x === 57 || x === 58 || y === 4 || y === 5 || y === 56 || y === 57)) ||
      ((x === 8 || x === 55) && (y % 4 < 2) && y > 6 && y < 55);

    let col: [number, number, number];
    if (inEdge) {
      col = mixRgb(sootEdge, [42, 30, 32], fine * 0.35 + grime * 0.25);
    } else if (inGoldBorder) {
      const gt = clamp01(0.45 + fold * 1.4 + (fine - 0.5) * 0.25 - (grime > 0.65 ? 0.35 : 0));
      col = gt < 0.5
        ? ditherMixRgb(x, y, goldDark, goldMid, gt / 0.5)
        : ditherMixRgb(x, y, goldMid, goldBright, (gt - 0.5) / 0.5);
    } else {
      const ct = clamp01(0.48 + fold + weave + (fine - 0.5) * 0.08);
      col = ct < 0.5
        ? ditherMixRgb(x, y, crimsonDeep, crimsonMain, ct / 0.5)
        : ditherMixRgb(x, y, crimsonMain, crimsonLight, (ct - 0.5) / 0.5);
    }

    // Heavier battle-soot & ash staining toward bottom hem
    const bottomWear = smoothstep((v - 0.65) / 0.35) * (0.45 + grime * 0.45);
    if (bottomWear > 0.05) {
      col = mixRgb(col, [24, 18, 18], clamp01(bottomWear * 0.72));
    }
    if (grime > 0.68) {
      col = mixRgb(col, [30, 22, 22], (grime - 0.68) * 1.5);
    }

    return [col[0], col[1], col[2], 255];
  });

  // Centered Emblem of the Cursed Order: vertical greatsword piercing a waning eclipse & crown
  const plotGold = (x: number, y: number, bright = false) => {
    const tarnish = hash2D(x, y, 2141) < 0.16;
    if (tarnish) {
      s.blend(x, y, goldDark, 0.75);
      return;
    }
    s.blend(x + 1, y + 1, [26, 8, 10], 0.55); // drop shadow onto cloth
    s.set(x, y, bright ? goldBright : goldMid);
  };

  // Eclipsed ring centered at (32, 30), radius 12
  for (let a = 0; a < 96; a++) {
    const ang = (a / 96) * Math.PI * 2;
    const rx = Math.round(32 + Math.cos(ang) * 12);
    const ry = Math.round(30 + Math.sin(ang) * 12);
    plotGold(rx, ry, Math.sin(ang) < 0);
  }
  // Inner crescent arc
  for (let a = 0; a < 48; a++) {
    const ang = Math.PI * 0.2 + (a / 48) * Math.PI * 1.2;
    const rx = Math.round(32 + Math.cos(ang) * 9);
    const ry = Math.round(30 + Math.sin(ang) * 9);
    plotGold(rx, ry, false);
  }

  // Vertical greatsword blade (downward pointing)
  for (let y = 13; y <= 49; y++) {
    plotGold(32, y, y < 44);
    if (y >= 22 && y <= 43) {
      s.set(31, y, [178, 174, 166]);
      s.set(33, y, [122, 116, 110]);
    }
  }
  // Crossguard
  for (let x = 25; x <= 39; x++) {
    plotGold(x, 21, true);
    plotGold(x, 22, false);
  }
  // Pommel
  plotGold(31, 13, true);
  plotGold(32, 12, true);
  plotGold(33, 13, true);
  // Three-pointed ashen crown spikes above pommel
  plotGold(27, 15, false);
  plotGold(28, 16, true);
  plotGold(37, 15, false);
  plotGold(36, 16, true);

  // Tattered bottom hem dark notches
  for (let x = 4; x <= 59; x++) {
    const notch = Math.floor(hash2D(x, 7, 2161) * 4);
    for (let y = 63; y > 63 - notch; y--) {
      s.set(x, y, [14, 10, 11]);
    }
  }

  s.applyPs1Dither(26, 0.78);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// 22. chestWood — iron-bound dark oak coffer with rivets & antique brass lock
// ---------------------------------------------------------------------------
function genChestWood(): THREE.CanvasTexture {
  const s = new PixelSurface(64, 64, true);

  const oakDeep: RGB = [34, 22, 14];
  const oakMid: RGB = [66, 44, 28];
  const oakLight: RGB = [98, 68, 44];
  const ironDark: RGB = [26, 29, 36];
  const ironMid: RGB = [56, 62, 74];
  const ironEdge: RGB = [104, 112, 128];
  const brassDark: RGB = [106, 80, 32];
  const brassBright: RGB = [214, 174, 82];

  s.fill((x, y, u, v) => {
    const fine = hash2D(x, y, 2203);
    const grain = tileFbm(u, v, 4, 16, 3, 2213);

    // Dark oak plank background (4 boards)
    const ly = y % 16;
    let col: [number, number, number];
    if (ly === 0) {
      col = [16, 10, 7];
    } else {
      const wt = clamp01(0.25 + grain * 0.62 + (fine - 0.5) * 0.14);
      col = wt < 0.5
        ? ditherMixRgb(x, y, oakDeep, oakMid, wt / 0.5)
        : ditherMixRgb(x, y, oakMid, oakLight, (wt - 0.5) / 0.5);
      if (ly === 1) col = mixRgb(col, oakLight, 0.35);
      if (ly === 15) col = scaleRgb(col, 0.62);
    }

    // Iron frame border, horizontal lid seam band (y=26..30), and two vertical iron straps
    const isOuterFrame = x < 4 || x > 59 || y < 4 || y > 59;
    const isMidBand = y >= 26 && y <= 30;
    const isStrap = (x >= 13 && x <= 18) || (x >= 45 && x <= 50);

    if (isOuterFrame || isMidBand || isStrap) {
      const mt = clamp01(0.32 + tileFbm(u, v, 8, 8, 2, 2237) * 0.45 + (fine - 0.5) * 0.18);
      col = ditherMixRgb(x, y, ironDark, ironMid, mt);

      // Subtle rust flecks on iron bindings
      if (grain > 0.72 && fine > 0.45) {
        col = mixRgb(col, [118, 54, 24], 0.55);
      }

      // Metallic bevel edges on iron straps and bands
      const isLeftBevel = x === 0 || x === 13 || x === 45 || x === 60;
      const isTopBevel = y === 0 || y === 26 || y === 60;
      const isRightDark = x === 3 || x === 18 || x === 50 || x === 63;
      const isBottomDark = y === 3 || y === 30 || y === 63;

      if (isLeftBevel || isTopBevel) {
        col = mixRgb(col, ironEdge, 0.48);
      } else if (isRightDark || isBottomDark) {
        col = scaleRgb(col, 0.52);
      }
    } else {
      // Cast shadow from iron bands onto wood
      if (y === 31 || y === 4 || x === 19 || x === 51 || x === 4) {
        col = scaleRgb(col, 0.58);
      }
    }

    return [col[0], col[1], col[2], 255];
  });

  // Forged iron rivets along vertical straps and outer rim
  const drawRivet = (rx: number, ry: number) => {
    s.set(rx, ry, [126, 134, 150]);
    s.set(rx + 1, ry, [64, 70, 82]);
    s.set(rx, ry + 1, [44, 48, 58]);
    s.set(rx + 1, ry + 1, [14, 16, 20]);
  };
  for (const sx of [15, 47]) {
    for (const sy of [9, 19, 36, 46, 54]) {
      drawRivet(sx, sy);
    }
  }
  for (const rx of [1, 25, 37, 61]) {
    drawRivet(rx, 1);
    drawRivet(rx, 61);
  }

  // Central antique brass lock escutcheon & keyhole (x=27..36, y=24..38)
  for (let y = 24; y <= 38; y++) {
    const halfW = y > 34 ? 5 - (y - 34) : 5;
    for (let x = 32 - halfW; x <= 31 + halfW; x++) {
      const isRim = y === 24 || x === 32 - halfW || x === 31 + halfW || y === 38;
      const isBrightRim = y === 24 || x === 32 - halfW;
      const shade = clamp01(0.45 + (32 - x) * 0.04 + (30 - y) * 0.03 + (hash2D(x, y, 2267) - 0.5) * 0.14);
      let col = ditherMixRgb(x, y, brassDark, brassBright, shade);
      if (isBrightRim) col = mixRgb(col, [242, 212, 126], 0.55);
      else if (isRim) col = scaleRgb(col, 0.52);
      s.set(x, y, col);
    }
  }
  // Keyhole cutout (rounded upper bore + narrow vertical slot)
  const hole: RGB = [10, 8, 10];
  for (let x = 30; x <= 33; x++) {
    s.set(x, 29, hole);
    s.set(x, 30, hole);
  }
  s.set(31, 28, hole);
  s.set(32, 28, hole);
  for (let y = 31; y <= 35; y++) {
    s.set(31, y, hole);
    s.set(32, y, hole);
  }
  // Subtle metallic highlight inside keyhole rim
  s.blend(33, 31, [238, 206, 118], 0.55);
  s.blend(33, 33, [238, 206, 118], 0.45);
  // Escutcheon corner shadow
  s.blend(27, 25, [38, 28, 12], 0.7);
  s.blend(36, 25, [38, 28, 12], 0.7);

  s.applyPs1Dither(28, 0.78);
  return s.toCanvasTexture();
}

// ---------------------------------------------------------------------------
// Public Factory
// ---------------------------------------------------------------------------

export function createTextureLibrary(): TextureLibrary {
  return {
    pineBark: genPineBark(),
    deadBark: genDeadBark(),
    mossStone: genMossStone(),
    ruinBrick: genRuinBrick(),
    obsidianRune: genObsidianRune(),
    forestDirt: genForestDirt(),
    cobbleRoad: genCobbleRoad(),
    marshMud: genMarshMud(),
    barrowGrass: genBarrowGrass(),
    fungalSoil: genFungalSoil(),
    woodPlank: genWoodPlank(),
    rustedIron: genRustedIron(),
    cursedPlate: genCursedPlate(),
    bone: genBone(),
    crimsonCloth: genCrimsonCloth(),
    waterTex: genWaterTex(),
    pineFoliage: genPineFoliage(),
    glowMushroom: genGlowMushroom(),
    bloodMoon: genBloodMoon(),
    skyStars: genSkyStars(),
    bannerCloth: genBannerCloth(),
    chestWood: genChestWood(),
  };
}
