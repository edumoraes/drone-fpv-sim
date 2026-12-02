import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

/** Gerador pseudo-aleatório determinístico (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Painter = (ctx: CanvasRenderingContext2D, size: number, rnd: () => number) => void;

function canvasTexture(size: number, seed: number, paint: Painter, anisotropy: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  paint(ctx, size, seededRandom(seed));
  const tex = new CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function speckle(ctx: CanvasRenderingContext2D, size: number, rnd: () => number, count: number, colors: string[], maxR: number) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.globalAlpha = 0.15 + rnd() * 0.35;
    const r = 0.5 + rnd() * maxR;
    ctx.beginPath();
    ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

const grass: Painter = (ctx, size, rnd) => {
  ctx.fillStyle = '#56702f';
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, rnd, 60, ['#3f5a22', '#6b8238', '#4a6328'], size / 8);
  speckle(ctx, size, rnd, 5000, ['#7d9444', '#3b5520', '#8a8f45', '#5e7a32'], 1.6);
};

const concrete: Painter = (ctx, size, rnd) => {
  ctx.fillStyle = '#a9a59c';
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, rnd, 80, ['#94908a', '#b8b4aa', '#8b877e'], size / 6);
  speckle(ctx, size, rnd, 6000, ['#7d7a73', '#c4c0b6', '#9a968d'], 1.2);
  // Escorridos verticais de umidade.
  for (let i = 0; i < 40; i++) {
    ctx.globalAlpha = 0.05 + rnd() * 0.12;
    ctx.fillStyle = rnd() < 0.7 ? '#5d5a52' : '#6b5a44';
    ctx.fillRect(rnd() * size, rnd() * size * 0.5, 1 + rnd() * 5, size * (0.2 + rnd() * 0.8));
  }
  ctx.globalAlpha = 1;
  // Juntas de forma.
  ctx.strokeStyle = 'rgba(60,58,52,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);
};

const brick: Painter = (ctx, size, rnd) => {
  ctx.fillStyle = '#6e5a4e';
  ctx.fillRect(0, 0, size, size);
  const rows = 16;
  const h = size / rows;
  const w = h * 2.2;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 ? w / 2 : 0;
    for (let x = -offset; x < size; x += w) {
      const shade = 0.75 + rnd() * 0.35;
      ctx.fillStyle = `rgb(${Math.round(140 * shade)},${Math.round(70 * shade)},${Math.round(55 * shade)})`;
      ctx.fillRect(x + 1.5, r * h + 1.5, w - 3, h - 3);
    }
  }
  speckle(ctx, size, rnd, 3000, ['#3a2a22', '#a08070'], 1.2);
};

const dirt: Painter = (ctx, size, rnd) => {
  ctx.fillStyle = '#7a6a50';
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, rnd, 60, ['#6a5a42', '#8a7a5e', '#5e6a3a'], size / 7);
  speckle(ctx, size, rnd, 6000, ['#5a4c38', '#9a8a6a', '#6b6a48'], 1.4);
};

const corrugated: Painter = (ctx, size, rnd) => {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 8) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, 0, 3, size);
  }
  speckle(ctx, size, rnd, 500, ['#5a3a20', '#3a2a1a'], 3);
};

export interface WorldTextures {
  grass: Texture;
  concrete: Texture;
  brick: Texture;
  dirt: Texture;
  corrugated: Texture;
}

export function createTextures(anisotropy: number): WorldTextures {
  return {
    grass: canvasTexture(512, 1, grass, anisotropy),
    concrete: canvasTexture(512, 2, concrete, anisotropy),
    brick: canvasTexture(256, 3, brick, anisotropy),
    dirt: canvasTexture(512, 4, dirt, anisotropy),
    corrugated: canvasTexture(128, 5, corrugated, anisotropy),
  };
}
