import { DataUtils } from "three";

/** Coefficients of the light at a probe: nine for each of red, green and blue. */
const BANDS = 9;
const COLOURS = 3;
/** Texels a probe takes up, with four coefficients in each. */
export const TEXELS = 7;
/** Green comes first because the other colours are stored as their difference from it. */
const ORDER = [1, 0, 2] as const;
/** Steps in which brightness is stored for each doubling of light. */
const PER_STOP = 16;
/** Steps in which the direction of light is stored, as a share of its brightness. Broad directions get more. */
const BROAD = 15.5;
const FINE = 7.5;
const DARKEST = 2 ** -14;
export const STAMP_LENGTH = 16;

export type Size = { x: number; y: number; z: number };

const step = (band: number) => (band < 4 ? BROAD : FINE);
/** Folds signed numbers into small positive ones, so that they fit a byte and compress well. */
const fold = (v: number) => Math.min(255, v < 0 ? -2 * v - 1 : 2 * v);
const unfold = (v: number) => (v & 1 ? -(v + 1) / 2 : v / 2);

/** What the probes already stored on three sides suggest for the next one. */
function guess(q: Int16Array, i: number, x: number, z: number, y: number, n: Size): number {
  if (x && z && y) {
    const a = q[i - 1]!;
    const b = q[i - n.x]!;
    const c = q[i - n.x * n.z]!;
    return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
  }
  if (z) return q[i - n.x]!;
  if (y) return q[i - n.x * n.z]!;
  return x ? q[i - 1]! : 0;
}

function* probes(n: Size) {
  let i = 0;
  for (let y = 0; y < n.y; y++)
    for (let z = 0; z < n.z; z++) for (let x = 0; x < n.x; x++) yield [i++, x, y, z] as const;
}

/** Packs light into a small file. `read` gives a coefficient of the probe at x, y, z. */
export async function packLight(
  n: Size,
  stamp: string,
  read: (k: number, x: number, y: number, z: number) => number,
): Promise<Uint8Array> {
  const count = n.x * n.y * n.z;
  const out = new Uint8Array(count * BANDS * COLOURS);
  let plane = 0;
  const green: Int16Array[] = [];
  for (const colour of ORDER)
    for (let band = 0; band < BANDS; band++, plane++) {
      const q = new Int16Array(count);
      for (const [i, x, y, z] of probes(n)) {
        const mean = Math.max(DARKEST, read(colour, x, y, z));
        const value = band
          ? Math.round((read(band * COLOURS + colour, x, y, z) / mean) * step(band))
          : Math.round(Math.log2(mean) * PER_STOP);
        const rest = value - (green[band]?.[i] ?? 0);
        // Written from what a reader will have, so a clipped value cannot throw off the ones after it.
        const from = guess(q, i, x, z, y, n);
        const byte = fold(rest - from);
        q[i] = from + unfold(byte);
        out[plane * count + i] = byte;
      }
      if (colour === ORDER[0]) green.push(q);
    }
  const squeezed = await through(out, new CompressionStream("gzip"));
  const file = new Uint8Array(STAMP_LENGTH + squeezed.length);
  file.set(new TextEncoder().encode(stamp));
  file.set(squeezed, STAMP_LENGTH);
  return file;
}

/** Which house a file of light was made for. */
export const stampOf = (file: Uint8Array) => new TextDecoder().decode(file.subarray(0, STAMP_LENGTH));

/**
 * Unpacks light into half floats, laid out as three's probe grid keeps them, with `padding` slices
 * round each part. `upsideDown` puts the top row first, as WebGL has it in anything it draws into.
 */
export async function unpackLight(
  file: Uint8Array,
  n: Size,
  padding: number,
  upsideDown = false,
): Promise<Uint16Array> {
  const bytes = await through(file.subarray(STAMP_LENGTH), new DecompressionStream("gzip"));
  const count = n.x * n.y * n.z;
  if (bytes.length !== count * BANDS * COLOURS)
    throw new Error("The light file does not fit the probe grid.");
  const slices = n.z + 2 * padding;
  const slice = n.x * n.y * 4;
  const atlas = new Uint16Array(slice * slices * TEXELS);
  let plane = 0;
  const green: Int16Array[] = [];
  for (const colour of ORDER) {
    const mean = new Float32Array(count);
    for (let band = 0; band < BANDS; band++, plane++) {
      const q = new Int16Array(count);
      const k = band * COLOURS + colour;
      const part = (k >> 2) * slices + padding;
      const base = green[band];
      // Two million values pass through here before the first picture, so this loop stays plain.
      let i = 0;
      for (let y = 0; y < n.y; y++) {
        const row = (upsideDown ? n.y - 1 - y : y) * n.x;
        for (let z = 0; z < n.z; z++) {
          const start = (part + z) * slice + row * 4 + (k & 3);
          for (let x = 0; x < n.x; x++, i++) {
            const own = guess(q, i, x, z, y, n) + unfold(bytes[plane * count + i]!);
            q[i] = own;
            const value = base ? own + base[i]! : own;
            if (!band) mean[i] = 2 ** (value / PER_STOP);
            const light = band ? (value / step(band)) * mean[i]! : mean[i]!;
            atlas[start + x * 4] = DataUtils.toHalfFloat(light);
          }
        }
      }
      if (colour === ORDER[0]) green.push(q);
    }
  }
  for (let t = 0; t < TEXELS; t++)
    for (let p = 0; p < padding; p++) {
      const first = t * slices + padding;
      const last = first + n.z - 1;
      atlas.copyWithin((first - 1 - p) * slice, first * slice, (first + 1) * slice);
      atlas.copyWithin((last + 1 + p) * slice, last * slice, (last + 1) * slice);
    }
  return atlas;
}

async function through(bytes: Uint8Array, pipe: CompressionStream | DecompressionStream) {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(pipe as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream as ReadableStream<Uint8Array<ArrayBuffer>>).arrayBuffer());
}
