import * as THREE from "three";
import result from "../data/experiment.json";
import { finder, neighbours, type Atlas } from "./data";
import { graphGuess, timeline } from "./timeline";
import { chart } from "./constellations";
import { instrument, svg } from "./finder";
export { loadData } from "./data";

const night = result.dataset.colors;
const lerp = THREE.MathUtils.lerp;
const vertex = `
attribute float mark, weight, mistake;
uniform float size, errorAmount, lensRadius, finderFocus, pixelRatio;
uniform vec2 lensCentre, viewport;
varying vec3 ink;
varying float glyph, error, pointSize;
void main(){
  vec4 eye=modelViewMatrix*vec4(position,1.);
  ink=color; glyph=mark; error=mistake*errorAmount;
  gl_Position=projectionMatrix*eye;
  vec2 offset=(gl_Position.xy/gl_Position.w-lensCentre)*viewport*.5;
  float radial=length(offset)/max(1.,lensRadius);
  float magnify=1.+.42*pow(max(0.,1.-radial*radial),2.)*step(1.,lensRadius);
  gl_Position.xy+=(magnify-1.)*offset*2./viewport*gl_Position.w;
  pointSize=clamp(size*weight*magnify/pow(max(.16,-eye.z),1.35),2.,72.);
  // Cap even the closest stars while the finder is in view.
  pointSize=mix(pointSize,min(pointSize*.32,4.*pixelRatio),finderFocus);
  gl_PointSize=pointSize;
}`;
const fragment = `
uniform float finderFocus;
varying vec3 ink;
varying float glyph,error,pointSize;
void main(){
 vec2 p=gl_PointCoord*2.-1.;float r=length(p),a=atan(p.y,p.x);
 float d=r-.40;
 if(glyph>.5)d=abs(r-.4)-.10;
 if(glyph>1.5)d=max(max(abs(p.x),abs(p.y))-.53,min(abs(p.x),abs(p.y))-.12);
 if(glyph>2.5)d=max(p.y-.38,abs(p.x)*1.65-.54-p.y);
 if(glyph>3.5)d=max(abs(p.x),abs(p.y))-.40;
 if(glyph>4.5)d=abs(p.x)+abs(p.y)-.58;
 if(glyph>5.5)d=r-(.37+.14*cos(6.*a));
 if(error>.01 && cos(3.*a)>-.57)d=min(d,abs(r-.78)-.084*error);
 float edge=1.-smoothstep(-1./pointSize,1./pointSize,d);
 float halo=.52*exp(-4.2*r*r)*(1.-smoothstep(.72,1.,r));
 float softStar=.20*exp(-4.2*r*r)*(1.-smoothstep(.65,1.,r));
 float alpha=mix(max(edge,halo),softStar,finderFocus);
 edge*=1.-finderFocus;
 if(alpha<.01)discard;
 gl_FragColor=vec4(mix(ink,vec3(1.,.96,.85),.28*edge),alpha);
 #include <colorspace_fragment>
}`;

function globe() {
  const points: number[] = [];
  const pos = (lat: number, lon: number, r = 2.45) => [
    r * Math.cos(lat) * Math.sin(lon),
    r * Math.sin(lat),
    r * Math.cos(lat) * Math.cos(lon),
  ];
  const rad = Math.PI / 180;
  for (let lat = -75; lat <= 75; lat += 15)
    for (let j = 0; j < 360; j += 2)
      points.push(...pos(lat * rad, j * rad), ...pos(lat * rad, (j + 2) * rad));
  for (let lon = 0; lon < 360; lon += 20)
    for (let j = -90; j < 90; j += 2)
      points.push(...pos(j * rad, lon * rad), ...pos((j + 2) * rad, lon * rad));
  for (let i = 0; i < 360; i++) {
    points.push(...pos(0.013, i * rad), ...pos(0.013, (i + 1) * rad));
    points.push(
      ...pos(0.013, i * rad),
      ...pos(i % 10 === 0 ? 0.046 : 0.025, i * rad),
    );
  }
  // An oblique inner limb crosses the field between the camera and the chart.
  const tilt = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(0.5, 0.23, -0.42),
  );
  for (let i = 0; i < 360; i++) {
    for (const angle of [i, i + 1]) {
      const p = new THREE.Vector3(
        ...pos(angle * rad, 0.35, 1.36),
      ).applyQuaternion(tilt);
      points.push(p.x, p.y, p.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points, 3),
  );
  return new THREE.LineSegments(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { opacity: { value: 0.25 } },
      vertexShader: `
      varying float distanceToEye;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.);
        distanceToEye = -eye.z;
        gl_Position = projectionMatrix * eye;
      }`,
      fragmentShader: `
      uniform float opacity;
      varying float distanceToEye;
      void main() {
        float nearSide = 1.-smoothstep(.2,4.4,distanceToEye);
        gl_FragColor=vec4(mix(vec3(.25,.42,.55),vec3(.81,.67,.44),nearSide),
          opacity*(.38+nearSide));
        #include <colorspace_fragment>
      }`,
    }),
  );
}

export function createScene(canvas: HTMLCanvasElement, d: Atlas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const world = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(55, 1, 0.025, 12);
  const n = d.topic.length,
    f = finder(d),
    topics = result.dataset.topics;
  const { words, graph, trees, centres } = chart(d, topics.length);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(new Float32Array(3 * n), 3);
  const color = new THREE.Float32BufferAttribute(new Float32Array(3 * n), 3);
  const mark = new THREE.Float32BufferAttribute(new Float32Array(n), 1);
  const mistake = new THREE.Float32BufferAttribute(new Float32Array(n), 1);
  const weight = Float32Array.from(d.degree, (k) => 0.57 + 0.32 * Math.sqrt(k));
  for (const [key, attr] of Object.entries({
    position,
    color,
    mark,
    mistake,
    weight: new THREE.BufferAttribute(weight, 1),
  }))
    geometry.setAttribute(key, attr);
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    vertexColors: true,
    depthWrite: false,
    transparent: true,
    uniforms: {
      size: { value: 8 },
      errorAmount: { value: 0 },
      finderFocus: { value: 0 },
      pixelRatio: { value: 1 },
      lensCentre: { value: new THREE.Vector2() },
      viewport: { value: new THREE.Vector2() },
      lensRadius: { value: 0 },
    },
  });
  const stars = new THREE.Points(geometry, material);
  stars.frustumCulled = false;
  stars.renderOrder = 3;
  world.add(stars);
  function links(indices: number[]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", position);
    g.setIndex(indices);
    const line = new THREE.LineSegments(
      g,
      new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }),
    );
    line.frustumCulled = false;
    world.add(line);
    return line;
  }
  const all: number[] = [];
  for (let i = 0; i < n; i++)
    for (const j of neighbours(d, i)) if (i < j) all.push(i, j);
  const backbone = new Set(trees.flat());
  const net = links(all),
    bones = trees.map(links),
    grid = globe();
  grid.renderOrder = -2;
  world.add(grid);

  // Revolve the cross section of the turned brass bezel. The shoulder, groove
  // and inner lip have distinct surface normals under the same raking light.
  const bezelWorld = new THREE.Scene();
  const bezelCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  bezelCamera.position.z = 1000;
  const section = [
    [144, -6],
    [144, 1],
    [146, 5],
    [149, 4],
    [150, 2],
    [162, 2],
    [163, 0],
    [164, 2],
    [167, 4],
    [170, 1],
    [170, -4],
    [168, -8],
    [144, -8],
    [144, -6],
  ];
  const rim = new THREE.Mesh(
    new THREE.LatheGeometry(
      section.map(([r, z]) => new THREE.Vector2(r, z)),
      192,
    ),
    new THREE.MeshPhongMaterial({
      color: 0xb78b4e,
      specular: 0xffe3a2,
      shininess: 43,
      side: THREE.DoubleSide,
    }),
  );
  rim.rotation.x = Math.PI / 2;
  const key = new THREE.DirectionalLight(0xffe7b3, 2.4);
  bezelWorld.add(rim, key, new THREE.HemisphereLight(0xffecc3, 0x594531, 1.3));
  const overlay = svg("svg", { class: "engraving", "aria-hidden": "true" });
  const inscription = svg(
    "text",
    {
      "font-family": "monospace",
      "font-size": 10,
      "letter-spacing": 2,
      fill: "var(--gold)",
    },
    overlay,
  );
  const gold = topics.map((_, i) => "var(--star-" + i + ")");
  const sight = instrument(overlay, d, f, topics, gold);
  const names = topics.map((name, i) => {
    const el = svg(
      "text",
      {
        fill: gold[i],
        stroke: "var(--shade)",
        "stroke-width": 7,
        "stroke-linejoin": "round",
        "paint-order": "stroke",
        "text-anchor": "middle",
        "font-family": "Newsreader,Georgia,serif",
        "letter-spacing": 1.6,
      },
      overlay,
    );
    const parts = name.replaceAll("_", " ").toUpperCase().split(" ");
    for (const [j, word] of parts.entries()) {
      const t = svg("tspan", { x: 0, dy: j ? "1em" : 0 }, el);
      t.textContent = word;
    }
    return el;
  });
  const count = document.querySelector<HTMLElement>("[data-correct]");
  let w = 1,
    h = 1,
    pixel = 1;
  const palette = night.map((c) => new THREE.Color(c));
  const ground = new THREE.Color("#0d2034"),
    temp = new THREE.Vector3();
  renderer.setClearColor(ground);
  night.forEach((c, i) => {
    overlay.style.setProperty("--star-" + i, c);
    bones[i].material.color.set(c);
  });
  net.material.color.set("#aecdd3");

  // One real incoming citation per switching paper. Only the short section of
  // the index sweep currently in flight needs space in the pulse buffer.
  const flight = 0.045;
  const pulses = new THREE.BufferGeometry();
  const tips = new THREE.Float32BufferAttribute(
    new Float32Array(3 * (Math.ceil(n * flight) + 2)),
    3,
  );
  pulses.setAttribute("position", tips);
  const light = new THREE.Points(
    pulses,
    new THREE.PointsMaterial({
      color: "#ffdf9e",
      size: 0.012,
      transparent: true,
      depthWrite: false,
    }),
  );
  light.frustumCulled = false;
  light.renderOrder = 4;
  world.add(light);
  return {
    resize(width: number, height: number) {
      w = width;
      h = height;
      renderer.setSize(w, h, false);
      bezelCamera.left = -w / 2;
      bezelCamera.right = w / 2;
      bezelCamera.top = h / 2;
      bezelCamera.bottom = -h / 2;
      bezelCamera.updateProjectionMatrix();
      overlay.setAttribute("viewBox", `0 0 ${w} ${h}`);
      if (canvas.parentElement && !overlay.isConnected) canvas.after(overlay);
    },
    setQuality(q: { pixelRatio: number; detail: number }) {
      pixel = q.pixelRatio;
      net.geometry.setDrawRange(0, 2 * Math.floor((all.length * q.detail) / 2));
      renderer.setPixelRatio(pixel);
    },
    seek(seconds: number) {
      const s = timeline(seconds),
        phone = w <= 650 && h > w;
      const card = document.documentElement.hasAttribute("data-card");
      const cx =
        w *
        (card ? 0.5 : phone ? 0.5 : lerp(0.56, 0.7, Math.max(s.focus, s.mix)));
      const cy =
        h * (phone ? lerp(0.54, 0.59, Math.max(s.focus, s.mix)) : 0.49);
      const field = phone
        ? Math.min(w * 0.94, h * 0.48)
        : Math.min(w * 0.6, h * 0.8);
      // Focal length in screen pixels. The return uses exactly the opening camera.
      const focal = lerp(
        phone ? w * 1.14 : w * 0.77,
        field * (phone ? 2.02 : 2.28),
        s.mix,
      );
      const z = lerp(lerp(1.05, 1.8, s.mix), words[3 * f + 2] + 0.23, s.focus);
      camera.position.set(
        words[3 * f] * s.focus,
        words[3 * f + 1] * s.focus,
        z,
      );
      camera.rotation.y = s.turn * (1 - s.focus);
      camera.aspect = w / h;
      camera.fov = (2 * Math.atan(h / (2 * focal)) * 180) / Math.PI;
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[8] = 1 - (2 * cx) / w;
      camera.projectionMatrix.elements[9] = (2 * cy) / h - 1;
      camera.updateMatrixWorld();

      let hits = 0;
      for (let i = 0; i < n; i++) {
        const j = 3 * i;
        position.setXYZ(
          i,
          lerp(words[j], graph[j], s.mix),
          lerp(words[j + 1], graph[j + 1], s.mix),
          lerp(words[j + 2], graph[j + 2], s.mix),
        );
        const guess = (
          graphGuess(i, n, f, s) ? d.GCN_prediction : d.MLP_prediction
        )[i];
        const wrong = d.split[i] === 2 && guess !== d.topic[i];
        if (d.split[i] === 2 && !wrong) hits++;
        mark.setX(i, guess);
        mistake.setX(i, wrong ? 1 : 0);
        const depth = position.getZ(i);
        const light =
          backbone.has(i) && s.mix > 0.98
            ? 1
            : THREE.MathUtils.clamp(
                (0.51 + depth * 0.6 + 0.09 * Math.log1p(d.degree[i])) *
                  (1 - 0.88 * s.focus) *
                  (1 + 0.24 * s.mix),
                0.06,
                1,
              );
        const c = palette[guess];
        color.setXYZ(
          i,
          lerp(ground.r, c.r, light),
          lerp(ground.g, c.g, light),
          lerp(ground.b, c.b, light),
        );
      }
      for (const attr of [position, color, mark, mistake])
        attr.needsUpdate = true;
      let moving = 0;
      if (s.correctFocus && s.mix > 0 && s.mix < 1) {
        for (let i = Math.max(0, Math.ceil(n * s.mix - 0.5)); i < n; i++) {
          const remaining = ((i + 0.5) / n - s.mix) / flight;
          if (remaining >= 1) break;
          if (d.offsets[i] === d.offsets[i + 1]) continue;
          const j = d.neighbours[d.offsets[i]];
          tips.setXYZ(
            moving++,
            lerp(position.getX(i), position.getX(j), remaining),
            lerp(position.getY(i), position.getY(j), remaining),
            lerp(position.getZ(i), position.getZ(j), remaining),
          );
        }
      }
      pulses.setDrawRange(0, moving);
      tips.needsUpdate = moving > 0;
      temp.fromArray(position.array, 3 * f).project(camera);
      const radius =
        (phone
          ? Math.min(w * 0.37, h * 0.164)
          : Math.min(w * 0.216, h * (h < 500 ? 0.23 : 0.29))) *
        (0.3 + 0.7 * s.focus);
      material.uniforms.lensCentre.value.set(temp.x, temp.y);
      material.uniforms.viewport.value.set(w, h);
      material.uniforms.lensRadius.value = ((radius * 145) / 170) * s.focus;
      material.uniforms.size.value =
        pixel * (phone ? 7.4 : 11.4) * (1 + 0.55 * s.mix);
      material.uniforms.errorAmount.value = s.errors;
      material.uniforms.finderFocus.value = s.focus;
      material.uniforms.pixelRatio.value = pixel;
      if (count) count.textContent = String(hits);
      grid.rotation.set(0.23, -0.13 + s.turn, 0.3);
      grid.material.uniforms.opacity.value = 0.24 * lerp(1, 0.09, s.focus);
      net.material.opacity = s.edges * 0.034 * (1 - s.focus);
      bones.forEach((line) => (line.material.opacity = s.edges * 0.65));

      renderer.render(world, camera);

      temp.fromArray(position.array, 3 * f).project(camera);
      const x = ((temp.x + 1) * w) / 2,
        y = ((1 - temp.y) * h) / 2;
      if (s.focus > 0.015) {
        rim.position.set(x - w / 2, h / 2 - y, 0);
        rim.scale.setScalar(radius / 170);
        rim.material.transparent = s.focus < 1;
        rim.material.opacity = s.focus;
        key.position.set(
          Math.cos(seconds * 0.48),
          Math.sin(seconds * 0.48),
          0.85,
        );
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(bezelWorld, bezelCamera);
        renderer.autoClear = true;
      }
      sight(x, y, radius, s.focus, s.first, s.second, s.correctFocus, seconds);
      inscription.setAttribute("x", String(phone ? w * 0.05 : w * 0.052));
      inscription.setAttribute(
        "y",
        String(phone ? h * (h < 660 ? 0.79 : 0.84) : h * 0.86),
      );
      inscription.setAttribute("font-size", phone ? "8" : "10");
      inscription.textContent =
        s.focus > 0.65
          ? "FIG. II   /   CITATION FINDER"
          : s.mix > 0.85
            ? "FIG. III   /   GRAPH COORDINATES"
            : "FIG. I   /   WORD COORDINATES";
      // Keep the engraved names close to their projected centres, leaving room
      // between inscriptions and inside the reading area on both viewports.
      const font = phone
        ? Math.max(12, w * 0.034)
        : Math.max(15, Math.min(23, w * 0.015));
      const placed: { x: number; y: number; half: number }[] = [];
      names.forEach((el, i) => {
        el.setAttribute("visibility", s.mix > 0.91 ? "visible" : "hidden");
        if (s.mix <= 0.91) return;
        temp.copy(centres[i]).project(camera);
        const half =
          Math.max(...topics[i].split("_").map((v) => v.length)) *
          (font * 0.32 + 0.8);
        const x = THREE.MathUtils.clamp(
          ((1 + temp.x) * w) / 2,
          (phone || card ? 4 : w * (w < 900 ? 0.48 : 0.415)) + half,
          w - half - 5,
        );
        const top = phone ? h * (h < 660 ? 0.405 : 0.385) : h * 0.16,
          bottom = phone ? h * (h < 660 ? 0.74 : 0.79) : h * 0.79;
        const target = THREE.MathUtils.clamp(
          ((1 - temp.y) * h) / 2 - font,
          top,
          bottom,
        );
        let best = target,
          score = Infinity;
        for (let y = top; y < bottom; y += 3) {
          const overlap = placed.reduce(
            (sum, p) =>
              sum +
              Math.max(0, p.half + half + 5 - Math.abs(x - p.x)) *
                Math.max(0, font * 2.45 - Math.abs(y - p.y)),
            0,
          );
          const cost = overlap * 30 + Math.abs(y - target);
          if (cost < score) {
            score = cost;
            best = y;
          }
        }
        placed.push({ x, y: best, half });
        el.setAttribute("font-size", String(font));
        el.setAttribute("transform", `translate(${x} ${best})`);
        el.setAttribute("opacity", String(Math.min(1, (s.mix - 0.91) / 0.09)));
      });
    },
    dispose() {
      overlay.remove();
      for (const obj of [stars, light, net, ...bones, grid]) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
      rim.geometry.dispose();
      rim.material.dispose();
      renderer.dispose();
    },
  };
}
