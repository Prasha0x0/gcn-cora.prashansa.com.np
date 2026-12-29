export type Values = Uint8Array | Uint16Array | Int16Array | Float32Array;
export type Atlas = Record<string, Values>;
interface Descriptor {
  file: string;
  type: string;
  offset: number;
  shape: number[];
  scale: number;
}
export function unpack(
  buffer: ArrayBuffer,
  arrays: Record<string, Descriptor>,
  file: string,
): Atlas {
  const out: Atlas = {};
  for (const [key, a] of Object.entries(arrays)) {
    if (a.file !== file) continue;
    const View = {
      "|u1": Uint8Array,
      "<u2": Uint16Array,
      "<i2": Int16Array,
      "<f4": Float32Array,
    }[a.type];
    if (!View) throw Error("Unsupported array " + key);
    const raw = new View(
      buffer,
      a.offset,
      a.shape.reduce((x, y) => x * y, 1),
    );
    out[key] = a.scale === 1 ? raw : Float32Array.from(raw, (v) => v * a.scale);
  }
  return out;
}
export async function loadData(lab = false): Promise<Atlas> {
  const files = lab ? ["opening.bin", "lab.bin"] : ["opening.bin"];
  const [manifest, ...buffers] = await Promise.all([
    fetch("/data/manifest.json").then((r) => r.json()),
    ...files.map((f) => fetch("/data/" + f).then((r) => r.arrayBuffer())),
  ]);
  return Object.assign(
    {},
    ...files.map((f, i) => unpack(buffers[i], manifest.arrays, f)),
  );
}
export function neighbours(d: Atlas, i: number) {
  return Array.from(d.neighbours.subarray(d.offsets[i], d.offsets[i + 1]));
}
export function shells(d: Atlas, i: number) {
  const first = neighbours(d, i),
    seen = new Set([i, ...first]);
  return {
    first,
    second: [
      ...new Set(
        first.flatMap((j) => neighbours(d, j)).filter((j) => !seen.has(j)),
      ),
    ],
  };
}
export function finder(d: Atlas) {
  return d.topic.findIndex((y, i) => {
    const qualifies =
      d.split[i] === 2 &&
      d.MLP_prediction[i] !== y &&
      d.GCN_prediction[i] === y;
    if (!qualifies) return false;
    const { first, second } = shells(d, i);
    const total = first.length + second.length;
    return first.length > 0 && second.length > 0 && total >= 10 && total <= 40;
  });
}
