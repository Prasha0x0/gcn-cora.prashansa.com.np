import { neighbours, shells, type Atlas } from "./data";

const svgNS = "http://www.w3.org/2000/svg";
export function svg(
  tag: string,
  attrs: Record<string, string | number> = {},
  parent?: Element,
) {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  parent?.append(el);
  return el;
}
function polar(radius: number, angle: number) {
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

export function instrument(
  layer: Element,
  d: Atlas,
  f: number,
  names: string[],
  palette: string[],
) {
  const group = svg(
    "g",
    {
      "font-family": "monospace",
      "text-anchor": "middle",
      fill: "var(--gold)",
    },
    layer,
  );
  const ring = (r: number, attrs: Record<string, string | number>) =>
    svg(
      "circle",
      { cx: 0, cy: 0, r, fill: "none", stroke: "currentColor", ...attrs },
      group,
    );
  function textAt(
    x: number,
    y: number,
    size: number,
    text: string,
    spacing = 1.6,
  ) {
    const el = svg(
      "text",
      {
        x,
        y,
        "font-size": size,
        "letter-spacing": spacing,
        stroke: "var(--shade)",
        "stroke-width": 4,
        "stroke-linejoin": "round",
        "paint-order": "stroke",
      },
      group,
    );
    el.textContent = text;
    return el;
  }
  // The brass rim has a bevel, a divided limb, and a fixed inner crosshair.
  const defs = svg("defs", {}, group);
  const glass = svg(
    "radialGradient",
    { id: "finder-glass", cx: ".43", cy: ".35", r: ".68" },
    defs,
  );
  for (const [offset, opacity] of [
    [0, 0.02],
    [0.72, 0.06],
    [0.9, 0.2],
    [1, 0.48],
  ])
    svg(
      "stop",
      { offset, "stop-color": "#8db8be", "stop-opacity": opacity },
      glass,
    );
  ring(144, {
    fill: "url(#finder-glass)",
    stroke: "#594632",
    "stroke-width": 3,
  });
  let ticks = "";
  for (let i = 0; i < 180; i++) {
    const a = (Math.PI * i) / 90;
    ticks +=
      "M" +
      polar(i % 15 === 0 ? 149 : i % 5 === 0 ? 154 : 158, a) +
      "L" +
      polar(162, a);
  }
  svg("path", { d: ticks, stroke: "#38291e", "stroke-width": 1.5 }, group);
  for (let i = 0; i < 12; i++) {
    const [x, y] = polar(136, (i * Math.PI) / 6);
    textAt(x, y + 2, 6.8, String(i * 30), 0.6);
  }
  svg(
    "path",
    {
      d: "M-124 0H-26 M26 0H124 M0 -124V-26 M0 26V124",
      fill: "none",
      stroke: "var(--gold)",
      "stroke-opacity": 0.32,
    },
    group,
  );
  ring(23, { stroke: "var(--gold)", "stroke-width": 0.7 });
  const shellsGuide = [57, 112].map((r) =>
    ring(r, {
      stroke: "var(--gold)",
      "stroke-opacity": 0.3,
      "stroke-dasharray": "1 4",
    }),
  );
  const error = ring(19, {
    stroke: "var(--gold)",
    "stroke-dasharray": "27 12.8",
    "stroke-width": 2,
  });
  const mark = svg(
    "text",
    {
      "font-family": "Georgia,serif",
      "font-size": 38,
      y: 12,
      "text-anchor": "middle",
    },
    group,
  );
  const glyphs = ["●", "○", "+", "▲", "■", "◆", "✶"];
  const { first, second } = shells(d, f);
  const parents = first.slice().sort((a, b) => a - b);
  const children = parents.map((p) =>
    second
      .filter((j) => parents.find((q) => neighbours(d, j).includes(q)) === p)
      .sort((a, b) => a - b),
  );
  const reveal: {
    line: Element;
    tip: Element;
    node: Element;
    id: number;
    from: number[];
    to: number[];
    step: number;
    fraction: number;
  }[] = [];
  function branch(
    id: number,
    from: number[],
    to: number[],
    step: number,
    fraction: number,
  ) {
    const g = svg("g", {}, group);
    const line = svg(
      "line",
      {
        x1: from[0],
        y1: from[1],
        x2: to[0],
        y2: to[1],
        stroke: step === 1 ? "var(--gold)" : "#b6c6d2",
        "stroke-opacity": step === 1 ? 0.9 : 0.72,
        "stroke-width": step === 1 ? 1.7 : 0.8,
      },
      g,
    );
    const node = svg(
      "text",
      {
        x: to[0],
        y: to[1] + 3.7,
        "font-size": step === 1 ? 15 : 10,
        fill: palette[d.MLP_prediction[id]],
        stroke: "var(--shade)",
        "stroke-width": 2,
        "paint-order": "stroke",
        "font-family": "Georgia,serif",
      },
      g,
    );
    node.textContent = glyphs[d.MLP_prediction[id]];
    if (step === 1) {
      const tag = svg(
        "text",
        {
          x: to[0],
          y: to[1] + 14,
          "font-size": 7.3,
          fill: "var(--gold)",
          stroke: "var(--shade)",
          "stroke-width": 2,
          "paint-order": "stroke",
        },
        g,
      );
      tag.textContent = String(id);
    }
    const tip = svg("circle", { r: 2.8, fill: "#fff3c2" }, g);
    reveal.push({ line, tip, node, id, from, to, step, fraction });
  }
  let cursor = 0,
    seen = 0;
  const slots = children.reduce((sum, c) => sum + Math.max(1, c.length) + 1, 0);
  parents.forEach((p, i) => {
    const groupSize = Math.max(1, children[i].length);
    const angle = (slot: number) => -Math.PI / 2 + (2 * Math.PI * slot) / slots;
    const centre = angle(cursor + (groupSize - 1) / 2);
    const parent = polar(57, centre);
    branch(p, polar(24, centre), parent, 1, i / parents.length);
    children[i].forEach((j, k) =>
      branch(
        j,
        parent,
        polar(112, angle(cursor + k)),
        2,
        seen++ / second.length,
      ),
    );
    cursor += groupSize + 1;
  });
  textAt(0, -193, 12, "PAPER  /  " + f, 3);
  const verdict = textAt(0, 198, 12, "", 2);
  const detail = textAt(0, 216, 9, "", 1.5);
  return (
    x: number,
    y: number,
    r: number,
    focus: number,
    first: number,
    second: number,
    correct: boolean,
    seconds: number,
  ) => {
    group.setAttribute("display", focus > 0.015 ? "inline" : "none");
    if (focus <= 0.015) return;
    group.setAttribute("transform", `translate(${x} ${y}) scale(${r / 170})`);
    group.setAttribute("opacity", String(focus));
    error.setAttribute("visibility", correct ? "hidden" : "visible");
    const topic = (correct ? d.GCN_prediction : d.MLP_prediction)[f];
    shellsGuide.forEach((circle, i) =>
      circle.setAttribute("opacity", String(i === 0 ? first : second)),
    );
    mark.setAttribute("transform", `scale(${1.7 - 0.7 * first})`);
    error.setAttribute("transform", `scale(${1.7 - 0.7 * first})`);
    mark.setAttribute("fill", palette[topic]);
    mark.textContent = glyphs[topic];
    verdict.textContent = names[topic].replaceAll("_", " ").toUpperCase();
    detail.textContent = correct
      ? "GCN   /   CORRECTED"
      : "MLP   /   TEST ERROR";
    reveal.forEach(({ line, tip, node, id, from, to, step, fraction }) => {
      const sweep = step === 1 ? first : second;
      const u = Math.max(0, Math.min(1, (sweep - 0.72 * fraction) / 0.28));
      const px = from[0] + (to[0] - from[0]) * u,
        py = from[1] + (to[1] - from[1]) * u;
      line.setAttribute("x2", String(px));
      line.setAttribute("y2", String(py));
      line.setAttribute("opacity", u > 0 ? "1" : "0");
      // The returning first-hop light meets the central paper at its correction.
      const inward = step === 1 && seconds >= 12.4 && seconds < 13;
      const back = Math.min(1, (seconds - 12.4) / 0.6);
      tip.setAttribute("cx", String(inward ? to[0] * (1 - back) : px));
      tip.setAttribute("cy", String(inward ? to[1] * (1 - back) : py));
      tip.setAttribute("opacity", inward || (u > 0 && u < 1) ? "1" : "0");
      node.setAttribute("opacity", u === 1 ? "1" : ".32");
      node.setAttribute(
        "fill",
        u === 1 ? palette[d.MLP_prediction[id]] : "#c1c9c9",
      );
    });
  };
}
