import r from "../data/experiment.json";
import { loadData, type Atlas } from "../scene/data";
import type { chart } from "../scene/constellations";
import { shortestPath } from "../scene/route";
import { models, record } from "../scene/record";
const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const open = el("open-chart") as HTMLButtonElement;
open.onclick = async () => {
  open.disabled = true;
  el("load-status").textContent = "Loading saved papers…";
  try {
    const [d, { chart }] = await Promise.all([
      loadData(true),
      import("../scene/constellations"),
    ]);
    el("instrument").hidden = false;
    start(d, chart(d, r.dataset.topics.length));
    open.hidden = true;
    el("closed-plate").hidden = true;
    el("load-status").textContent = "Atlas ready.";
    input("paper-id").focus();
  } catch {
    el("instrument").hidden = true;
    open.disabled = false;
    el("load-status").textContent = "Could not load the atlas. Try again.";
  }
};
open.hidden = false;
function start(d: Atlas, atlas: ReturnType<typeof chart>) {
  const topics = r.dataset.topics,
    name = (i: number) => topics[d.topic[i]].replaceAll("_", " ");
  const filter = el("filter") as HTMLSelectElement,
    canvas = el("map") as HTMLCanvasElement;
  let selected = r.tables.example.paper,
    offset = 0,
    ids: number[] = [],
    points: number[][] = [];
  let walk = [selected];
  let shortest: number[] = [];
  const context = canvas.getContext("2d");
  function buttons(container: string, indices: number[], labels?: string[]) {
    const nodes = indices.map((i, j) => {
      const b = document.createElement("button");
      b.textContent = labels?.[j] ?? "Paper " + i + " · " + name(i);
      b.onclick = () => choose(i, true, container === "neighbours");
      return b;
    });
    el(container).replaceChildren(...nodes);
    if (!nodes.length) el(container).textContent = "None for this paper.";
  }
  function choose(id: number, focus = false, walkEdge = false) {
    walk = walkEdge ? [...walk, id] : [id];
    shortest = [];
    el("path-result").textContent = "";
    el("origin").textContent = String(id);
    el("walk").textContent = "Your walk · " + walk.join(" → ");
    (el("clear-walk") as HTMLButtonElement).disabled = walk.length === 1;
    selected = id;
    input("paper-id").value = String(id);
    const rec = record(d, id, topics);
    el("paper-heading").textContent = "Paper " + id;
    el("truth").textContent =
      "True topic: " +
      rec.topic +
      " · " +
      r.dataset.split_names[d.split[id]] +
      " split";
    const body =
      document.querySelector<HTMLTableSectionElement>("#record tbody")!;
    body.replaceChildren();
    rec.answers.forEach((row) => {
      const tr = body.insertRow();
      row.forEach((v) => (tr.insertCell().textContent = v));
    });
    buttons("neighbours", rec.neighbours);
    buttons("suggestions", rec.suggestions);
    buttons(
      "recovered",
      rec.recovered.map((x) => x.paper),
      rec.recovered.map(
        (x) => `Paper ${x.paper} · ${x.split} · ranks ${x.from} and ${x.back}`,
      ),
    );
    draw();
    if (focus) el("paper-heading").focus();
  }
  function list() {
    const table = document.createElement("table"),
      cap = table.createCaption();
    cap.textContent =
      "Papers " +
      (offset + 1) +
      "–" +
      Math.min(offset + 20, ids.length) +
      " of " +
      ids.length;
    const row = table.createTHead().insertRow();
    for (const h of ["Paper", "True topic", "Split"]) {
      const th = document.createElement("th");
      th.textContent = h;
      row.append(th);
    }
    const body = table.createTBody();
    ids.slice(offset, offset + 20).forEach((i) => {
      const tr = body.insertRow(),
        b = document.createElement("button");
      b.textContent = "Paper " + i;
      b.onclick = () => choose(i, true);
      tr.insertCell().append(b);
      tr.insertCell().textContent = name(i);
      tr.insertCell().textContent = r.dataset.split_names[d.split[i]];
    });
    el("catalog").replaceChildren(table);
    (el("prev") as HTMLButtonElement).disabled = !offset;
    (el("next") as HTMLButtonElement).disabled = offset + 20 >= ids.length;
  }
  function updateFilter() {
    ids = Array.from({ length: d.topic.length }, (_, i) => i).filter(
      (i) =>
        !filter.value ||
        (d.split[i] === 2 && d[filter.value + "_prediction"][i] !== d.topic[i]),
    );
    offset = 0;
    list();
    draw();
  }
  function draw() {
    if (!context) return;
    const g = context;
    const w = canvas.width,
      h = canvas.height,
      angle = (input("rotation").valueAsNumber * Math.PI) / 180,
      tilt = (input("tilt").valueAsNumber * Math.PI) / 180,
      scale = input("zoom").valueAsNumber * Math.min(w, h) * 1.72;
    const cos = Math.cos(angle),
      sin = Math.sin(angle),
      up = Math.cos(tilt),
      pitch = Math.sin(tilt);
    g.globalAlpha = 1;
    g.fillStyle = "#0d2034";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#405765";
    for (const radius of [0.13, 0.29, 0.46]) {
      g.beginPath();
      g.arc(w / 2, h / 2, radius * h, 0, Math.PI * 2);
      g.stroke();
    }
    points = Array.from({ length: d.topic.length }, (_, i) => {
      const x = atlas.graph[3 * i],
        y = atlas.graph[3 * i + 1],
        z = atlas.graph[3 * i + 2];
      const depth = z * cos - x * sin;
      const lens = scale / (1.8 - depth * up - y * pitch);
      return [
        w / 2 + lens * (x * cos + z * sin),
        h / 2 - lens * (y * up - depth * pitch),
      ];
    });
    if (!filter.value)
      atlas.trees.forEach((tree, topic) => {
        g.strokeStyle = r.dataset.colors[topic];
        g.globalAlpha = 0.28;
        g.beginPath();
        for (let k = 0; k < tree.length; k += 2) {
          const a = points[tree[k]],
            b = points[tree[k + 1]];
          g.moveTo(a[0], a[1]);
          g.lineTo(b[0], b[1]);
        }
        g.stroke();
      });
    g.globalAlpha = 1;
    const [x, y] = points[selected],
      rec = record(d, selected, topics);
    for (const [kind, arr] of [
      ["neighbour", rec.neighbours],
      ["suggestion", rec.suggestions],
      ["recovered", rec.recovered.map((e) => e.paper)],
    ] as const) {
      g.strokeStyle =
        kind === "suggestion"
          ? "#eaba68"
          : kind === "recovered"
            ? "#57d4c4"
            : "#a9c3d1";
      g.setLineDash(
        kind === "suggestion" ? [5, 4] : kind === "recovered" ? [2, 3] : [],
      );
      for (const i of arr) {
        const [a, b] = points[i];
        g.beginPath();
        g.moveTo(x, y);
        if (kind !== "neighbour")
          g.quadraticCurveTo((x + a + y - b) / 2, (y + b + a - x) / 2, a, b);
        else g.lineTo(a, b);
        g.stroke();
      }
    }
    g.setLineDash([]);
    g.font = (w < 500 ? "8px" : "10px") + " sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const i of ids) {
      const mark = d.GCN_prediction[i];
      g.fillStyle = r.dataset.colors[mark];
      g.fillText(
        ["●", "○", "+", "▲", "■", "◆", "✶"][mark],
        points[i][0],
        points[i][1],
      );
    }
    for (const [path, colour, dash] of [
      [walk, "#eaba68", []],
      [shortest, "#fff8dd", [8, 4]],
    ] as const) {
      if (path.length < 2) continue;
      g.lineWidth = 3;
      g.strokeStyle = colour;
      g.setLineDash([...dash]);
      g.beginPath();
      path.forEach((id, index) => {
        const [a, b] = points[id];
        if (index === 0) g.moveTo(a, b);
        else g.lineTo(a, b);
      });
      g.stroke();
      for (const id of path) {
        const [a, b] = points[id];
        g.beginPath();
        g.arc(a, b, 4, 0, Math.PI * 2);
        g.fillStyle = colour;
        g.fill();
      }
    }
    g.setLineDash([]);
    g.lineWidth = 1;
    g.strokeStyle = "#fff";
    g.beginPath();
    g.arc(x, y, 9, 0, Math.PI * 2);
    g.stroke();
  }
  el("clear-walk").onclick = () => choose(selected);
  el("distance").onsubmit = (e) => {
    e.preventDefault();
    const to = input("destination").valueAsNumber;
    shortest = shortestPath(d, selected, to);
    const steps = shortest.length - 1;
    el("path-result").textContent = shortest.length
      ? steps +
        " citation " +
        (steps === 1 ? "step" : "steps") +
        " · " +
        shortest.join(" → ")
      : "Papers " +
        selected +
        " and " +
        to +
        " belong to disconnected components.";
    draw();
  };
  el("lookup").onsubmit = (e) => {
    e.preventDefault();
    choose(input("paper-id").valueAsNumber, true);
  };
  filter.onchange = updateFilter;
  el("prev").onclick = () => {
    offset -= 20;
    list();
  };
  el("next").onclick = () => {
    offset += 20;
    list();
  };
  for (const control of ["rotation", "tilt", "zoom"])
    input(control).oninput = draw;
  document.querySelectorAll<HTMLButtonElement>("[data-case]").forEach(
    (b) =>
      (b.onclick = () => {
        const id =
          b.dataset.case === "degree"
            ? d.degree.indexOf(Math.max(...d.degree))
            : b.dataset.case === "miss"
              ? d.topic.findIndex(
                  (y, i) =>
                    d.split[i] === 2 &&
                    models.every((m) => d[m + "_prediction"][i] !== y),
                )
              : r.tables.example.paper;
        filter.value = "";
        updateFilter();
        choose(id, true);
      }),
  );
  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect(),
      x = ((e.clientX - rect.left) * canvas.width) / rect.width,
      y = ((e.clientY - rect.top) * canvas.height) / rect.height;
    let best = -1,
      min = 18;
    for (const i of ids) {
      const dist = Math.hypot(points[i][0] - x, points[i][1] - y);
      if (dist < min) {
        best = i;
        min = dist;
      }
    }
    if (best >= 0) choose(best, true);
  };
  new ResizeObserver(() => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width && rect.height) {
      canvas.width = Math.round(rect.width);
      canvas.height = Math.round(rect.height);
      draw();
    }
  }).observe(canvas);
  updateFilter();
  choose(selected);
}
