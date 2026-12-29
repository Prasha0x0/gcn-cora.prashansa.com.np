import { neighbours, type Atlas } from "./data.ts";

/** Breadth-first traversal visits each reachable paper once. */
export function shortestPath(d: Atlas, from: number, to: number): number[] {
  const parent = new Int32Array(d.topic.length).fill(-1);
  const queue = [from];
  parent[from] = from;
  for (let head = 0; head < queue.length && parent[to] < 0; head++) {
    for (const next of neighbours(d, queue[head])) {
      if (parent[next] >= 0) continue;
      parent[next] = queue[head];
      queue.push(next);
    }
  }
  if (parent[to] < 0) return [];
  const path = [to];
  while (path.at(-1) !== from) path.push(parent[path.at(-1)!]);
  return path.reverse();
}
