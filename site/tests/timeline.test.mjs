import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { timeline, graphGuess } from "../src/scene/timeline.ts";
import { unpack, finder, shells } from "../src/scene/data.ts";
import { record } from "../src/scene/record.ts";
const read = (p) => JSON.parse(fs.readFileSync(p));
const r = read("src/data/experiment.json"),
  manifest = read("public/data/manifest.json");
const d = Object.assign(
  {},
  ...Object.keys(manifest.files).map((f) =>
    unpack(
      Uint8Array.from(fs.readFileSync("public/data/" + f)).buffer,
      manifest.arrays,
      f,
    ),
  ),
);
test("camera and prediction sweep loop independently of seek order", () => {
  const saved = timeline(12);
  timeline(3);
  assert.deepEqual(timeline(12), saved);
  assert.deepEqual(timeline(0), timeline(26));
  for (const [time, model] of [
    [0, "GCN"],
    [2, "GCN"],
    [5, "MLP"],
    [21, "GCN"],
  ]) {
    const count = d.topic.reduce(
      (n, y, i) =>
        n +
        Number(
          d.split[i] === 2 &&
            d[
              (graphGuess(i, d.topic.length, finderId, timeline(time))
                ? "GCN"
                : "MLP") + "_prediction"
            ][i] === y,
        ),
      0,
    );
    assert.equal(
      count,
      r.tables.by_topic[model].confusion.reduce((n, row, i) => n + row[i], 0),
    );
  }
});
const finderId = finder(d);
test("finder has two disjoint nonempty shells and the exported correction", () => {
  assert.equal(finderId, r.tables.example.paper);
  const { first, second } = shells(d, finderId);
  assert.equal(first.length, r.tables.example.first);
  assert.equal(second.length, r.tables.example.second);
  assert.ok(
    first.length &&
      second.length &&
      first.length + second.length >= 10 &&
      first.length + second.length <= 40,
  );
  assert.ok(second.every((i) => i !== finderId && !first.includes(i)));
});
test("paper records match model probabilities and separate unchecked suggestions", () => {
  const rec = record(d, finderId, r.dataset.topics);
  assert.equal(rec.answers[0][3], "Wrong");
  assert.equal(rec.answers[1][3], "Right");
  assert.equal(rec.suggestions.length, 5);
  assert.ok(
    rec.suggestions.every((i) => i !== finderId && !rec.neighbours.includes(i)),
  );
});

test("constellation paths form capped trees of recorded within-topic links", async () => {
  const { chart } = await import("../src/scene/constellations.ts");
  const { trees } = chart(d, r.dataset.topics.length);
  for (const [topic, edges] of trees.entries()) {
    const nodes = new Set([edges[0]]);
    const children = new Map();
    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i],
        b = edges[i + 1];
      assert.ok(nodes.has(a) && !nodes.has(b));
      assert.equal(d.topic[a], topic);
      assert.equal(d.topic[b], topic);
      assert.ok(
        d.neighbours.subarray(d.offsets[a], d.offsets[a + 1]).includes(b),
      );
      children.set(a,(children.get(a) ?? 0)+1);
      nodes.add(b);
    }
    assert.ok(nodes.size <= 12 && nodes.size > 1);
    assert.ok([...children.values()].every(count=>count<=2));
  }
});

test("citation distance covers equal endpoints, ties and separate components", async () => {
  const { shortestPath } = await import("../src/scene/route.ts");
  const graph = {
    topic: new Uint8Array(5),
    offsets: Uint16Array.of(0, 2, 4, 6, 8, 8),
    neighbours: Uint16Array.of(1, 2, 0, 3, 0, 3, 1, 2),
  };
  assert.deepEqual(shortestPath(graph, 0, 0), [0]);
  assert.deepEqual(shortestPath(graph, 0, 3), [0, 1, 3]);
  assert.deepEqual(shortestPath(graph, 0, 4), []);
  for (const next of shells(d, finderId).second)
    assert.equal(shortestPath(d, finderId, next).length, 3);
});
