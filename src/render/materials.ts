import * as THREE from "three";

type Paint = (c: CanvasRenderingContext2D, size: number) => void;
/** A value for every pixel of a texture. */
type Field = (x: number, y: number) => number;

const SIZE = 512;

function canvas(size: number, paint: Paint) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  paint(c.getContext("2d", { willReadFrequently: true })!, size);
  return c;
}

function repeating(image: HTMLCanvasElement, metres: number, colour = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(image);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(1 / metres);
  t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function random(seed: number) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/** Noise around 0 that repeats at the edges, so whole-number multiples of x and y repeat too. */
function noiseField(finest: number): Field {
  const field = new Float32Array(SIZE * SIZE);
  const r = random(7);
  for (let cells = 4, strength = 0.6; cells <= finest; cells *= 2, strength *= 0.55) {
    const knots = Float32Array.from({ length: cells * cells }, () => (r() * 2 - 1) * strength);
    const step = SIZE / cells;
    const ease = Float32Array.from({ length: step }, (_, i) => (i / step) ** 2 * (3 - (2 * i) / step));
    for (let y = 0; y < SIZE; y++) {
      const top = Math.floor(y / step) * cells;
      const bottom = (top + cells) % knots.length;
      const v = ease[y % step]!;
      for (let x = 0; x < SIZE; x++) {
        const left = Math.floor(x / step);
        const right = (left + 1) % cells;
        const u = ease[x % step]!;
        const above = knots[top + left]! * (1 - u) + knots[top + right]! * u;
        const below = knots[bottom + left]! * (1 - u) + knots[bottom + right]! * u;
        field[y * SIZE + x]! += above * (1 - v) + below * v;
      }
    }
  }
  return (x, y) => field[(y & (SIZE - 1)) * SIZE + (x & (SIZE - 1))]!;
}
const noise = noiseField(128);
const swell = noiseField(8);

/** Colour varied by shade, where 0 leaves it alone. Darker patches turn slightly warmer. */
function coloured(metres: number, paint: Paint, shade: Field) {
  const image = canvas(SIZE, paint);
  const c = image.getContext("2d", { willReadFrequently: true })!;
  const pixels = c.getImageData(0, 0, SIZE, SIZE);
  const { data } = pixels;
  for (let y = 0, i = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++, i += 4) {
      const s = shade(x, y);
      data[i]! *= 1 + s * 0.85;
      data[i + 1]! *= 1 + s;
      data[i + 2]! *= 1 + s * 1.25;
    }
  c.putImageData(pixels, 0, 0);
  return repeating(image, metres);
}

/** The slopes of a surface whose height is given in millimetres. */
function relief(metres: number, height: Field) {
  const heights = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) heights[y * SIZE + x] = height(x, y);
  const slope = SIZE / metres / 2000;
  const last = SIZE - 1;
  const image = canvas(SIZE, (c) => {
    const pixels = c.createImageData(SIZE, SIZE);
    const { data } = pixels;
    for (let y = 0, i = 0; y < SIZE; y++) {
      const row = y * SIZE;
      const above = ((y - 1) & last) * SIZE;
      const below = ((y + 1) & last) * SIZE;
      for (let x = 0; x < SIZE; x++, i += 4) {
        const right = (heights[row + ((x - 1) & last)]! - heights[row + ((x + 1) & last)]!) * slope;
        const up = (heights[below + x]! - heights[above + x]!) * slope;
        const scale = 127.5 / Math.sqrt(right * right + up * up + 1);
        data[i] = 127.5 + right * scale;
        data[i + 1] = 127.5 + up * scale;
        data[i + 2] = 127.5 + scale;
        data[i + 3] = 255;
      }
    }
    c.putImageData(pixels, 0, 0);
  });
  return repeating(image, metres, false);
}

const plain =
  (colour: string): Paint =>
  (c, size) => {
    c.fillStyle = colour;
    c.fillRect(0, 0, size, size);
  };

/** Mud plaster with chopped straw in it. */
const straw: Paint = (c, size) => {
  plain("#c4976a")(c, size);
  const r = random(5);
  c.lineWidth = 1.2;
  for (let i = 0; i < 420; i++) {
    const x = r() * size;
    const y = r() * size;
    const angle = r() * Math.PI;
    c.strokeStyle = i % 2 ? "rgba(90,55,25,.28)" : "rgba(255,225,170,.3)";
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(angle) * 14, y + Math.sin(angle) * 14);
    c.stroke();
  }
};

function starPath(c: CanvasRenderingContext2D, x: number, y: number, outer: number, turn = 0) {
  const innerRadius = outer * 0.765;
  c.beginPath();
  for (let i = 0; i < 16; i++) {
    const radius = i % 2 ? innerRadius : outer;
    const angle = (i * Math.PI) / 8 + turn;
    c.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  c.closePath();
}

/** The eight-point star and cross pattern. */
const starTile =
  (field: string, star: string, line: string, heart: string): Paint =>
  (c, size) => {
    c.fillStyle = field;
    c.fillRect(0, 0, size, size);
    const spots: [number, number][] = [
      [0.5, 0.5],
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    for (const [i, [u, v]] of spots.entries()) {
      starPath(c, u * size, v * size, size * 0.36);
      c.fillStyle = i ? heart : star;
      c.fill();
      c.lineWidth = size * 0.022;
      c.strokeStyle = line;
      c.stroke();
      starPath(c, u * size, v * size, size * 0.17);
      c.fillStyle = i ? star : heart;
      c.fill();
      c.stroke();
    }
  };

const lattice: Paint = (c, size) => {
  c.clearRect(0, 0, size, size);
  c.strokeStyle = "#fff";
  c.lineWidth = size * 0.075;
  for (const [u, v] of [
    [0.5, 0.5],
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    starPath(c, u * size, v * size, size * 0.33);
    c.stroke();
  }
  c.beginPath();
  c.moveTo(0, size / 2);
  c.lineTo(size, size / 2);
  c.moveTo(size / 2, 0);
  c.lineTo(size / 2, size);
  c.stroke();
};

/** The star pattern cut into lime plaster, 1 where the face is left standing. */
const carving = (() => {
  const c = canvas(SIZE, (c, size) => {
    lattice(c, size);
    c.globalCompositeOperation = "destination-over";
    plain("#000")(c, size);
  });
  const { data } = c.getContext("2d")!.getImageData(0, 0, SIZE, SIZE);
  return ((x, y) => data[((y & (SIZE - 1)) * SIZE + (x & (SIZE - 1))) * 4]! / 255) as Field;
})();

/** Boards with their grain along y. A joint across each board is optional. */
function boards(count: number, joints: boolean): { shade: Field; height: Field } {
  const wide = SIZE / count;
  const gap: Field = (x, y) => {
    const board = Math.floor(x / wide);
    const side = Math.min(x % wide, wide - 1 - (x % wide));
    const end = joints ? Math.abs(((y + board * 197) & (SIZE - 1)) - SIZE / 2) : SIZE;
    return Math.min(side, end) < 1 ? 1 : 0;
  };
  const grain: Field = (x, y) => {
    const board = Math.floor(x / wide) * 131;
    const bend = Math.round(swell(x + board, y + board) * 12);
    return swell((x + bend) * 9 + board, y + board) * 0.6 + swell((x + bend) * 47 + board, y * 3) * 0.6;
  };
  return {
    shade: (x, y) => grain(x, y) * 0.3 + noise(Math.floor(x / wide) * 97, 11) * 0.22 - gap(x, y) * 0.45,
    height: (x, y) => grain(x, y) * 0.25 - gap(x, y) * 1.2,
  };
}

/** Square tiles set by hand: each a little off in tone and level, with joints between them. */
function tiles(count: number): { shade: Field; height: Field } {
  const wide = SIZE / count;
  const joint: Field = (x, y) =>
    Math.min(x % wide, wide - 1 - (x % wide), y % wide, wide - 1 - (y % wide)) < 1 ? 1 : 0;
  const tone = (x: number, y: number, k: number) =>
    noise(Math.floor(x / wide) * 143 + k, Math.floor(y / wide) * 89 + k * 3);
  return {
    shade: (x, y) => tone(x, y, 0) * 0.1 + noise(x * 3, y * 3) * 0.07 - joint(x, y) * 0.3,
    height: (x, y) =>
      ((x % wide) * tone(x, y, 40) + (y % wide) * tone(x, y, 90)) * (3 / SIZE) +
      noise(x * 2, y * 2) * 0.25 -
      joint(x, y) * 0.8,
  };
}

const woven: Paint = (c, size) => {
  c.fillStyle = "#8e2a22";
  c.fillRect(0, 0, size, size);
  const bands = ["#1f2f4a", "#d7a441", "#efe1c2", "#d7a441", "#1f2f4a"];
  bands.forEach((colour, i) => {
    c.fillStyle = colour;
    c.fillRect(0, size * (0.12 + i * 0.045), size, size * 0.03);
    c.fillRect(0, size * (0.66 + i * 0.045), size, size * 0.03);
  });
  for (let i = 0; i < 4; i++) {
    const x = ((i + 0.5) / 4) * size;
    for (const [k, colour] of ["#efe1c2", "#1f2f4a", "#d7a441"].entries()) {
      const s = size * (0.1 - k * 0.03);
      c.fillStyle = colour;
      c.beginPath();
      c.moveTo(x, size * 0.5 - s);
      c.lineTo(x + s, size * 0.5);
      c.lineTo(x, size * 0.5 + s);
      c.lineTo(x - s, size * 0.5);
      c.fill();
    }
  }
};

export function createMaterials() {
  const std = (o: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  const limewash = relief(3, (x, y) => noise(x * 2, y * 2) * 2.5 + noise(x * 9, y * 9) * 0.6);
  const limeTone: Field = (x, y) => noise(x, y) * 0.05 + noise(x * 3, y * 4) * 0.025;
  const paving = tiles(4);
  const wetPaving = tiles(2);
  const plank = boards(4, false);
  const decking = boards(8, true);
  const cloth = relief(0.6, (x, y) => noise(x * 2, y * 2) * 1.6 + (((x >> 1) + (y >> 1)) & 1) * 0.12);
  return {
    earth: std({
      map: coloured(2.4, straw, (x, y) => noise(x, y) * 0.08 + noise(x * 5, y * 5) * 0.08),
      normalMap: relief(2.4, (x, y) => noise(x * 2, y * 2) * 6 + noise(x * 7, y * 7) * 1.5),
    }),
    plaster: std({ map: coloured(3, plain("#f1e9da"), limeTone), normalMap: limewash }),
    room: std({ map: coloured(3, plain("#eee3cf"), limeTone), normalMap: limewash }),
    carved: std({
      map: coloured(0.5, plain("#efe6d4"), (x, y) => (carving(x, y) - 1) * 0.16 + noise(x * 3, y * 3) * 0.03),
      normalMap: relief(0.5, (x, y) => carving(x, y) * 5 + noise(x * 4, y * 4) * 0.3),
    }),
    stucco: std({
      color: "#e9dfcb",
      alphaMap: repeating(canvas(256, lattice), 0.28, false),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    }),
    clay: std({ color: "#b97a52", roughness: 0.8 }),
    tile: std({
      map: coloured(0.9, starTile("#e9dfc8", "#1e6f78", "#f7f0df", "#c98a3a"), paving.shade),
      normalMap: relief(0.9, paving.height),
      roughness: 0.42,
    }),
    wetTile: std({
      map: coloured(0.5, starTile("#e4ece6", "#7fb0a8", "#ffffff", "#d5e3dc"), wetPaving.shade),
      normalMap: relief(0.5, wetPaving.height),
      roughness: 0.35,
    }),
    floor: std({
      map: coloured(1.6, plain("#a8845c"), decking.shade),
      normalMap: relief(1.6, decking.height),
      roughness: 0.6,
    }),
    stone: std({
      map: coloured(2, plain("#bfae93"), (x, y) => noise(x, y) * 0.16 + noise(x * 6, y * 6) * 0.1),
      normalMap: relief(2, (x, y) => noise(x * 2, y * 2) * 2 + noise(x * 9, y * 9) * 1.2),
    }),
    timber: std({
      map: coloured(0.96, plain("#876141"), plank.shade),
      normalMap: relief(0.96, plank.height),
      roughness: 0.6,
    }),
    blind: std({ color: "#f4efe4", side: THREE.DoubleSide, roughness: 0.8 }),
    slat: std({ color: "#a07a52", side: THREE.DoubleSide, roughness: 0.75 }),
    lattice: std({
      color: "#7a4c28",
      alphaMap: repeating(canvas(256, lattice), 0.32, false),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    }),
    cushion: std({
      map: coloured(0.9, woven, (x, y) => noise(x * 3, y * 21) * 0.16 + noise(x * 2, y * 2) * 0.08),
      normalMap: relief(0.9, (x, y) => noise(x * 2, y * 2) * 2 + (y & 2 ? 0.35 : 0)),
      roughness: 1,
    }),
    linen: std({ color: "#f3eee2", normalMap: cloth, roughness: 1 }),
    pillow: std({ color: "#2b6f74", normalMap: cloth, roughness: 1 }),
    cloth: std({
      color: "#ebe3cd",
      normalMap: cloth,
      emissive: "#fff",
      side: THREE.DoubleSide,
      roughness: 1,
    }),
    curtain: std({ color: "#e6dcc0", normalMap: cloth, side: THREE.DoubleSide, roughness: 1 }),
    counter: std({ color: "#e8e3d8", roughness: 0.3 }),
    cabinet: std({ color: "#2f5f5a", roughness: 0.6 }),
    ceramic: std({ color: "#fbfaf6", roughness: 0.18 }),
    metal: std({ color: "#b9bcbd", roughness: 0.35, metalness: 0.8 }),
    dark: std({ color: "#23262a", roughness: 0.4 }),
    brass: std({ color: "#c08f3e", roughness: 0.3, metalness: 0.85 }),
    glass: std({ color: "#bfe0df", roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false }),
    glow: std({ color: "#ffd89a", emissive: "#ffb44d", emissiveIntensity: 0.4 }),
    passageGlow: std({ color: "#ffd89a", emissive: "#ffb44d", emissiveIntensity: 0.4 }),
    gardenGlow: std({ color: "#ffd89a", emissive: "#ffb44d", emissiveIntensity: 0.4 }),
    panel: std({ color: "#1b2338", roughness: 0.12, metalness: 0.3 }),
    soil: std({ color: "#6d4c33" }),
    water: std({ color: "#3c8b91", roughness: 0.08, metalness: 0.1 }),
    tank: std({ color: "#dfe7e6", roughness: 0.5 }),
    sand: std({
      map: coloured(14, plain("#d9b98a"), (x, y) => noise(x, y) * 0.14 + noise(x * 7, y * 7) * 0.08),
      normalMap: relief(14, (x, y) => noise(x * 3, y * 3) * 30 + noise(x * 11, y * 11) * 12),
      roughness: 1,
    }),
    road: std({
      map: coloured(6, plain("#a08d73"), (x, y) => noise(x, y) * 0.14 + noise(x * 9, y * 9) * 0.1),
      normalMap: relief(6, (x, y) => noise(x * 7, y * 7) * 8),
    }),
    rock: std({
      map: coloured(60, plain("#b98a5e"), (x, y) => noise(x, y * 3) * 0.3),
      flatShading: true,
    }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;
export type MaterialName = keyof Materials;
