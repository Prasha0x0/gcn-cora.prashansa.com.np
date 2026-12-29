import { readFileSync } from "node:fs";
import type { APIRoute } from "astro";
import r from "../../data/experiment.json";
import { unpack } from "../../scene/data";
import { chart } from "../../scene/constellations";

const manifest = JSON.parse(readFileSync("public/data/manifest.json", "utf8"));
const d = Object.assign(
  {},
  ...Object.keys(manifest.files).map((file) =>
    unpack(
      Uint8Array.from(readFileSync("public/data/" + file)).buffer,
      manifest.arrays,
      file,
    ),
  ),
);
const atlas = chart(d, r.dataset.topics.length);
const names = [
  "words",
  "graph",
  "recoveries",
  "margin",
  ...r.dataset.topics.map((_, i) => "topic-" + i),
];
export function getStaticPaths() {
  return names.map((plate) => ({ params: { plate } }));
}

const shapes = [
  "M0 -2a2 2 0 1 1 0 4a2 2 0 1 1 0 -4",
  "M0 -2.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0 -5",
  "M-3 0H3M0 -3V3",
  "M0 -3.2l3 5.5h-6Z",
  "M-2 -2h4v4h-4Z",
  "M0 -3l3 3 -3 3 -3 -3Z",
  "M0 -3l.9 1.5 1.9 .1-.9 1.5.9 1.7-1.8-.2L0 3l-.9-1.5-1.9.1.8-1.6-.8-1.5 1.9-.1Z",
];
const round = (v: number) => +v.toFixed(2);
const ids = Array.from({ length: r.dataset.papers }, (_, i) => i);
export const GET: APIRoute = ({ params }) => {
  const plate = params.plate!,
    topic = plate.startsWith("topic-") ? Number(plate.slice(6)) : -1;
  const words = plate === "words",
    recover = plate === "recoveries",
    margin = plate === "margin";
  const layout = words ? atlas.words : atlas.graph;
  const subset = topic < 0 ? ids : ids.filter((i) => d.topic[i] === topic);
  const centre = topic < 0 ? { x: 0, y: 0 } : atlas.centres[topic];
  const scale = topic >= 0 ? 570 : recover ? 445 : margin ? 660 : 233;
  const xy = (i: number) => [
    round((margin ? 610 : 320) + scale * (layout[3 * i] - centre.x)),
    round((margin ? 345 : 165) - scale * (layout[3 * i + 1] - centre.y)),
  ];
  let art =
    "<defs>" +
    shapes
      .map(
        (shape, i) =>
          `<path id="m${i}" d="${shape}" fill="${i === 1 || i === 2 ? "none" : "currentColor"}" stroke="currentColor" stroke-width=".9"/>`,
      )
      .join("") +
    '</defs><rect width="640" height="340" fill="#102638"/>';
  art +=
    '<g fill="none" stroke="#49606b" stroke-width=".65"><ellipse cx="320" cy="165" rx="302" ry="280"/><ellipse cx="320" cy="165" rx="156" ry="280"/><ellipse cx="320" cy="165" rx="306" ry="106"/><path d="M0 165h640M320 0v340"/></g>';
  for (let x = 0; x <= 640; x += 10)
    art += `<path d="M${x} 0v${x % 50 === 0 ? 10 : 4}M${640 - x} 340v-${x % 50 === 0 ? 10 : 4}" stroke="#7f8a85"/>`;
  if (topic >= 0) {
    const tree = atlas.trees[topic];
    for (let k = 0; k < tree.length; k += 2)
      art += `<path d="M${xy(tree[k])}L${xy(tree[k + 1])}" fill="none" stroke="${r.dataset.colors[topic]}" opacity=".7"/>`;
  }
  art += '<g opacity="' + (recover ? 0.33 : 0.86) + '">';
  for (const i of subset) {
    const m =
        topic >= 0 ? topic : words ? d.MLP_prediction[i] : d.GCN_prediction[i],
      [x, y] = xy(i);
    art += `<use href="#m${m}" transform="translate(${x} ${y}) scale(${topic >= 0 ? 0.93 : 0.55})" color="${r.dataset.colors[m]}"/>`;
  }
  art += "</g>";
  if (recover) {
    for (let k = 0; k < d.hidden_links.length; k += 5) {
      const [a, b, part, ra, rb] = d.hidden_links.subarray(k, k + 5);
      if (part !== 1 || Math.min(ra, rb) > 10) continue;
      const [x, y] = xy(a),
        [u, v] = xy(b);
      art += `<path d="M${x} ${y}Q${round((x + u) / 2 + 0.27 * (y - v))} ${round((y + v) / 2 + 0.27 * (u - x))} ${u} ${v}" fill="none" stroke="#eaba68" stroke-width=".9" opacity=".67"/>`;
    }
  }
  if (topic >= 0) {
    const root = atlas.trees[topic][0],
      [x, y] = xy(root);
    art += `<circle cx="${x}" cy="${y}" r="8" fill="none" stroke="#faf3df"/>`;
  }
  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="340" viewBox="0 0 640 340">${art}</svg>`,
    { headers: { "Content-Type": "image/svg+xml" } },
  );
};
