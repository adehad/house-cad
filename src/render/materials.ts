import * as THREE from "three";

type Paint = (c: CanvasRenderingContext2D, size: number) => void;

function texture(size: number, metres: number, paint: Paint, colour = true): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(canvas);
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

/** Soft blotches that wrap at the edges, for hand-finished walls. */
const mottled =
  (base: string, tones: string[], count: number, seed: number, strokes = 0): Paint =>
  (c, size) => {
    const r = random(seed);
    c.fillStyle = base;
    c.fillRect(0, 0, size, size);
    for (let i = 0; i < count; i++) {
      const x = r() * size;
      const y = r() * size;
      const radius = (0.02 + r() * 0.13) * size;
      c.fillStyle = tones[Math.floor(r() * tones.length)]!;
      for (const ox of [-size, 0, size])
        for (const oy of [-size, 0, size]) {
          c.beginPath();
          c.ellipse(x + ox, y + oy, radius, radius * 0.5, i, 0, Math.PI * 2);
          c.fill();
        }
    }
    c.lineWidth = 1.2;
    for (let i = 0; i < strokes; i++) {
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

const wood =
  (base: string, dark: string, planks: number): Paint =>
  (c, size) => {
    const r = random(31);
    for (let p = 0; p < planks; p++) {
      const x = (p / planks) * size;
      c.fillStyle = base;
      c.fillRect(x, 0, size / planks, size);
      c.fillStyle = `rgba(0,0,0,${r() * 0.14})`;
      c.fillRect(x, 0, size / planks, size);
      c.strokeStyle = dark;
      c.globalAlpha = 0.22;
      for (let i = 0; i < 9; i++) {
        const gx = x + (r() * size) / planks;
        c.beginPath();
        c.moveTo(gx, 0);
        c.bezierCurveTo(gx + 5, size / 3, gx - 5, (size * 2) / 3, gx, size);
        c.stroke();
      }
      c.globalAlpha = 1;
      c.fillStyle = dark;
      c.fillRect(x, 0, 2, size);
    }
  };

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
  const tile = texture(512, 0.9, starTile("#e9dfc8", "#1e6f78", "#f7f0df", "#c98a3a"));
  const wetTile = texture(256, 0.5, starTile("#e4ece6", "#7fb0a8", "#ffffff", "#d5e3dc"));
  return {
    earth: std({
      map: texture(
        512,
        2.4,
        mottled("#c4976a", ["rgba(160,112,70,.12)", "rgba(226,185,138,.13)"], 170, 5, 420),
      ),
    }),
    plaster: std({
      map: texture(512, 3, mottled("#f1e9da", ["rgba(210,196,170,.1)", "rgba(255,252,244,.14)"], 120, 11)),
    }),
    room: std({
      map: texture(512, 3, mottled("#eee3cf", ["rgba(214,196,164,.1)", "rgba(255,250,238,.12)"], 120, 17)),
    }),
    tile: std({ map: tile, roughness: 0.42 }),
    wetTile: std({ map: wetTile, roughness: 0.35 }),
    floor: std({ map: texture(512, 1.6, wood("#b98d5c", "#6d4826", 8)), roughness: 0.6 }),
    stone: std({
      map: texture(512, 2, mottled("#bfae93", ["rgba(130,112,88,.13)", "rgba(228,214,190,.14)"], 220, 23)),
    }),
    timber: std({ map: texture(256, 0.8, wood("#80522d", "#3c2210", 4)), roughness: 0.65 }),
    blind: std({ color: "#f4efe4", side: THREE.DoubleSide, roughness: 0.8 }),
    slat: std({ color: "#9a6a3c", side: THREE.DoubleSide, roughness: 0.75 }),
    lattice: std({
      color: "#7a4c28",
      alphaMap: texture(256, 0.32, lattice, false),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    }),
    cushion: std({ map: texture(512, 0.9, woven), roughness: 1 }),
    linen: std({ color: "#f3eee2", roughness: 1 }),
    pillow: std({ color: "#2b6f74", roughness: 1 }),
    counter: std({ color: "#e8e3d8", roughness: 0.3 }),
    cabinet: std({ color: "#2f5f5a", roughness: 0.6 }),
    ceramic: std({ color: "#fbfaf6", roughness: 0.18 }),
    metal: std({ color: "#b9bcbd", roughness: 0.35, metalness: 0.8 }),
    dark: std({ color: "#23262a", roughness: 0.4 }),
    brass: std({ color: "#c08f3e", roughness: 0.3, metalness: 0.85 }),
    glass: std({ color: "#bfe0df", roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false }),
    glow: std({ color: "#ffd89a", emissive: "#ffb44d", emissiveIntensity: 0.4 }),
    passageGlow: std({ color: "#ffd89a", emissive: "#ffb44d", emissiveIntensity: 0.4 }),
    soil: std({ color: "#6d4c33" }),
    leaf: std({ color: "#4f7a3a", side: THREE.DoubleSide }),
    frond: std({ color: "#6f8a45", side: THREE.DoubleSide }),
    bark: std({ color: "#7b5c3e" }),
    water: std({ color: "#3c8b91", roughness: 0.08, metalness: 0.1 }),
    tank: std({ color: "#dfe7e6", roughness: 0.5 }),
    paint: std({ color: "#a8322a", roughness: 0.35, metalness: 0.2 }),
    sand: std({
      map: texture(1024, 14, mottled("#d9b98a", ["rgba(190,150,104,.1)", "rgba(240,214,170,.12)"], 260, 41)),
      roughness: 1,
    }),
    road: std({
      map: texture(512, 6, mottled("#a08d73", ["rgba(120,104,84,.14)", "rgba(180,162,136,.12)"], 220, 43)),
    }),
    rock: std({
      map: texture(512, 60, mottled("#b98a5e", ["rgba(140,98,62,.18)", "rgba(214,170,124,.16)"], 160, 47)),
      flatShading: true,
    }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;
export type MaterialName = keyof Materials;
