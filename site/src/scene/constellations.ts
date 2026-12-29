import { Vector3 } from "three";
import { neighbours, type Atlas } from "./data.ts";

export function chart(d: Atlas, topicCount: number) {
  const centres = Array.from({ length: topicCount }, () => new Vector3());
  const counts = centres.map(() => 0);
  const adjacency = Array.from(d.topic, (_, i) =>
    neighbours(d, i)
      .filter((j) => d.topic[j] === d.topic[i])
      .sort((a, b) => a - b),
  );
  const roots = centres.map(() => -1);
  d.topic.forEach((topic, i) => {
    counts[topic]++;
    centres[topic].add(new Vector3().fromArray(d.layout_graph, 3 * i));
    if (
      roots[topic] < 0 ||
      adjacency[i].length > adjacency[roots[topic]].length
    )
      roots[topic] = i;
  });
  centres.forEach((p, i) => p.divideScalar(counts[i]));
  const trees = roots.map((root) => {
    const queue = [root],
      seen = new Set(queue),
      edges: number[] = [];
    for (let k = 0; k < queue.length && queue.length < 12; k++) {
      let children = 0;
      for (const j of adjacency[queue[k]]) {
        if (seen.has(j)) continue;
        seen.add(j);
        queue.push(j);
        edges.push(queue[k], j);
        if (++children === 2 || queue.length === 12) break;
      }
    }
    return edges;
  });

  // Sample view normals uniformly. Maximise the closest pair of topic centres
  // in the final perspective projection. Both layouts use this same basis.
  let best = -1,
    basis: Vector3[] = [];
  for (let i = 0; i < 768; i++) {
    const y = 1 - (2 * (i + 0.5)) / 768,
      a = i * Math.PI * (3 - Math.sqrt(5)),
      r = Math.sqrt(1 - y * y);
    const z = new Vector3(r * Math.cos(a), y, r * Math.sin(a));
    const x = new Vector3(0, 1, 0).cross(z).normalize(),
      up = z.clone().cross(x);
    const projected = centres.map((p) => [
      p.dot(x) / (1.8 - p.dot(z)),
      p.dot(up) / (1.8 - p.dot(z)),
    ]);
    let min = Infinity;
    projected.forEach(([u, v], i) => {
      for (let j = 0; j < i; j++)
        min = Math.min(
          min,
          Math.hypot(u - projected[j][0], v - projected[j][1]),
        );
    });
    if (min > best) {
      best = min;
      basis = [x, up, z];
    }
  }
  function orient(layout: ArrayLike<number>) {
    const p = new Vector3();
    return Float32Array.from({ length: layout.length }, (_, j) => {
      if (j % 3 === 0) p.fromArray(layout, j);
      return p.dot(basis[j % 3]);
    });
  }
  return {
    words: orient(d.layout_words),
    graph: orient(d.layout_graph),
    trees,
    centres: centres.map(
      (p) => new Vector3(...basis.map((axis) => axis.dot(p))),
    ),
  };
}
