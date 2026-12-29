import config from '../../site.config.mjs';

interface Scene {
  seek(seconds: number): void;
  resize(w: number, h: number): void;
  dispose(): void;
  setQuality?(q: { pixelRatio: number; detail: number }): void;
}
declare global {
  interface Window {
    __film?: { seek(seconds: number): Promise<void> };
  }
}
const root = document.querySelector<HTMLElement>('#film')!;
const art = root.querySelector<HTMLElement>('.film-art')!;
const stills = art.querySelector<HTMLElement>('.film-stills')!;
const button = root.querySelector<HTMLButtonElement>('[data-play]')!;
const range = root.querySelector<HTMLInputElement>('input')!;
const label = root.querySelector('output')!;
const cues = [...root.querySelectorAll<HTMLElement>('.film-cue')];
const { duration, chapters } = config.film;
const parameter = new URLSearchParams(location.search).get('film');
const capture = parameter !== null && parameter.trim() !== '' && Number.isFinite(Number(parameter));
const wrap = (t: number) => ((t % duration) + duration) % duration;
const key = config.slug + '-film';
function saved(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
let held = capture,
  paused = saved(key) === 'paused',
  globalPause = saved(config.slug + '-still') === '1';
let time = capture ? wrap(Number(parameter)) : 0,
  visible = false,
  ready = false,
  left = false;
let fallback = parameter === 'stills',
  building = false,
  generation = 0;
let canvas: HTMLCanvasElement | undefined, scene: Scene | undefined;
let raf = 0,
  previous = 0,
  lastDraw = 0,
  releaseTimer = 0,
  samples = 0,
  sampleTotal = 0,
  tier = 0;
const phone = matchMedia('(max-width: 650px) and (orientation:portrait)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const active = () => ready && visible && !left && !document.hidden;
const playing = () => !paused && !held && !globalPause;
let current = -1;
let dataPromise: Promise<unknown> | undefined;
const stillImages = new Map<number, HTMLImageElement>();
const stillLoads = new Map<number, Promise<void>>();
const portraits = stills.dataset.portraits?.split(' ');
let lastStill = -1;
const posterImage = art.querySelector<HTMLImageElement>('.film-poster img')!;
function loadStill(i: number) {
  const pending = stillLoads.get(i);
  if (pending) return pending;
  if (i === 0 && config.film.poster.wide === 0 && config.film.poster.tall === 0) {
    stillImages.set(i, posterImage);
    return Promise.resolve();
  }
  const { id } = chapters[i];
  const picture = document.createElement('picture');
  if (portraits?.includes(id)) {
    const source = document.createElement('source');
    source.media = phone.media;
    source.srcset = '/film/' + id + '-portrait.webp';
    picture.append(source);
  }
  const img = new Image();
  img.alt = '';
  picture.append(img);
  stills.append(picture);
  img.src = '/film/' + id + '.webp';
  const loaded = img.decode().then(() => {
    stillImages.set(i, img);
    updateCopy();
  }, () => picture.remove());
  stillLoads.set(i, loaded);
  return loaded;
}
function updateCopy() {
  const i = chapters.findLastIndex((c) => time >= c.start);
  if (current !== i) {
    current = i;
    root.dataset.chapter = chapters[i].id;
    cues.forEach((cue, j) => (cue.hidden = j !== i));
    label.textContent = chapters[i].label;
  }
  if (fallback) {
    void loadStill(i);
    const next = (i + 1) % chapters.length;
    const end = next === 0 ? duration : chapters[next].start;
    const fade = Math.min(0.35, (end - chapters[i].start) / 2);
    const loaded = stillImages.has(i);
    const counter = root.querySelector<HTMLElement>("[data-correct]");
    const hits = cues[i].dataset.stillHits ?? "";
    if (loaded && counter && counter.textContent !== hits) counter.textContent = hits;
    if (loaded) {
      lastStill = i;
      if (end - time <= 1) void loadStill(next);
    }
    const blend = loaded && stillImages.has(next) && !reduced.matches
      ? Math.max(0, 1 - (end - time) / fade)
      : 0;
    const posterTime = phone.matches ? config.film.poster.tall : config.film.poster.wide;
    for (const [j, img] of stillImages) {
      if (img === posterImage) continue;
      const poster = j === 0 && posterTime === chapters[0].start;
      let opacity = 0;
      if (!poster) {
        if (j === lastStill) opacity = next === 0 && posterTime === 0 ? 1 - blend : 1;
        else if (j === next) opacity = blend;
      }
      const level = String(Math.round(opacity * 1000) / 1000);
      if (img.style.opacity !== level) img.style.opacity = level;
      const layer = j === next && j !== lastStill ? '2' : '1';
      if (img.style.zIndex !== layer) img.style.zIndex = layer;
    }
  }
  range.value = String(time);
  range.setAttribute('aria-valuetext', time.toFixed(1) + ' seconds, ' + chapters[i].label);
}
function release() {
  generation++;
  const old = scene;
  scene = undefined;
  const oldCanvas = canvas;
  canvas = undefined;
  oldCanvas?.remove();
  try {
    old?.dispose();
  } catch {
    /* The context may already be lost. */
  }
  const gl = oldCanvas?.getContext('webgl2');
  if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
  delete root.dataset.tier;
  if (!fallback) delete window.__film;
}
function useStills() {
  fallback = true;
  release();
  root.dataset.tier = 'stills';
  updateCopy();
}
function draw() {
  try {
    scene?.seek(time);
  } catch {
    useStills();
  }
  updateCopy();
}
function configure() {
  if (!scene) return;
  try {
    scene.setQuality?.({
      pixelRatio: tier === 0 ? Math.min(1.5, devicePixelRatio) : tier === 1 ? 0.8 : tier === 2 ? 0.6 : 0.45,
      detail: tier < 2 ? 1 : tier === 2 ? 0.65 : 0.35,
    });
    scene.resize(art.clientWidth || 1, art.clientHeight || 1);

    draw();
  } catch {
    useStills();
  }
}
async function build() {
  const ticket = generation;
  building = true;
  const fresh = document.createElement('canvas');
  let replacement: Scene | undefined;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) throw Error('WebGL unavailable');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (!capture && /swiftshader|llvmpipe|software|softpipe|basic render/i.test(renderer))
      tier = 2;
    const api: {
      loadData?: () => Promise<unknown>;
      createScene: (c: HTMLCanvasElement, d: any) => Scene | Promise<Scene>;
    } = await import('../scene/scene');
    const data = await (dataPromise ??= api.loadData?.() ?? Promise.resolve(undefined));
    if (ticket !== generation || !active()) return;
    replacement = await api.createScene(fresh, data);
    if (ticket !== generation || !active()) return;
    scene = replacement;
    replacement = undefined;
    canvas = fresh;
    art.append(fresh);
    fresh.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if (canvas === fresh) {
        useStills();
        sync();
      }
    });
    root.dataset.tier = 'scene';
    configure();
  } catch {
    if (ticket === generation) useStills();
  } finally {
    if (replacement) replacement.dispose();
    building = false;
    sync();
  }
}
function animate(now: number) {
  raf = 0;
  if (!active() || !playing()) return;
  const dt = previous ? now - previous : 0;
  time = wrap(time + dt / 1000);
  previous = now;
  if (scene && dt > 0 && !capture) {
    samples++;
    sampleTotal += dt;
    if (sampleTotal >= 1200 && samples >= 3) {
      if (sampleTotal / samples > (tier < 3 ? 34 : 160)) {
        tier++;
        if (tier >= 4) useStills();
        else configure();
      }
      samples = 0;
      sampleTotal = 0;
    }
  }
  const drawInterval = fallback ? 80 : tier >= 3 ? 48 : 0;
  if (now - lastDraw >= drawInterval) {
    draw();
    lastDraw = now;
  }
  raf = requestAnimationFrame(animate);
}
function sync() {
  const action = playing() ? 'Pause' : 'Play';
  button.textContent = action;
  button.setAttribute('aria-label', action + ' film');
  if (!active() || !playing()) {
    cancelAnimationFrame(raf);
    raf = 0;
    previous = 0;
  }
  if (!active()) return;
  if (fallback) {
    if (root.dataset.tier !== 'stills') useStills();
    root.dataset.tier = 'stills';
  }
  if (!fallback && !scene && !building) {
    void build();
    return;
  }
  if ((scene || fallback) && playing() && !raf) raf = requestAnimationFrame(animate);
  if (parameter !== null && (scene || fallback))
    window.__film = {
      async seek(seconds) {
        if (!Number.isFinite(seconds)) throw Error('Expected finite seconds');
        held = true;
        time = wrap(seconds);
        sync();
        draw();
        if (fallback) await loadStill(current);
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      },
    };
}
function toggle() {
  const play = !playing();
  paused = !play;
  held = false;
  if (play && globalPause) document.querySelector<HTMLButtonElement>('#still-toggle')?.click();
  try {
    if (paused) localStorage.setItem(key, 'paused');
    else localStorage.removeItem(key);
  } catch {}
  sync();
  document.dispatchEvent(new CustomEvent('site:film-pause', { detail: paused }));
}
const transcript = root.querySelector<HTMLDetailsElement>('.transcript')!;
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && transcript.open) {
    transcript.open = false;
    transcript.querySelector('summary')?.focus();
  }
});
const mast = document.querySelector<HTMLElement>('[data-film-header]');
if (mast) {
  let edge: IntersectionObserver;
  new ResizeObserver(() => {
    edge?.disconnect();
    const height = mast.offsetHeight;
    edge = new IntersectionObserver(
      ([entry]) => {
        mast.toggleAttribute('data-past', entry.boundingClientRect.bottom <= height);
      },
      { rootMargin: '-' + height + 'px 0px 0px' },
    );
    edge.observe(root);
  }).observe(mast);
}
button.addEventListener('click', toggle);
button.hidden = false;
root.querySelector<HTMLElement>('.scrub')!.hidden = false;
document.addEventListener('keydown', (e) => {
  if (!visible || e.ctrlKey || e.metaKey || e.altKey) return;
  const pageFocus = e.target === document.body || e.target === document.documentElement;
  if (!pageFocus && (!(e.target instanceof Element) || !root.contains(e.target))) return;
  if (
    e.repeat ||
    e.target instanceof HTMLInputElement ||
    (!pageFocus && e.target !== root && e.key === ' ')
  )
    return;
  if (e.key === ' ' || e.key.toLowerCase() === 'k') {
    e.preventDefault();
    toggle();
  }
});
range.addEventListener('input', () => {
  time = Math.min(duration - 0.001, range.valueAsNumber);
  previous = 0;
  draw();
});
for (const mark of root.querySelectorAll<HTMLElement>('.marks span'))
  mark.style.left = (Number(mark.dataset.time) / duration) * 100 + '%';
new ResizeObserver(configure).observe(art);
document.addEventListener('site:still', (event) => {
  globalPause = (event as CustomEvent<{ paused: boolean }>).detail.paused;
  sync();
});
document.addEventListener('visibilitychange', sync);
new IntersectionObserver(
  (entries) => {
    visible = entries.at(-1)!.intersectionRatio > 0;
    clearTimeout(releaseTimer);
    if (!visible) releaseTimer = window.setTimeout(release, 10000);
    sync();
  },
  { threshold: [0, 0.001] },
).observe(art);
window.addEventListener('pagehide', () => {
  left = true;
  release();
  sync();
});
window.addEventListener('pageshow', () => {
  left = false;
  sync();
});
function afterLoad() {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const start = () => {
        ready = true;
        sync();
      };
      if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 1200 });
      else setTimeout(start, 40);
    }),
  );
}
if (document.readyState === 'complete') afterLoad();
else window.addEventListener('load', afterLoad, { once: true });
sync();
