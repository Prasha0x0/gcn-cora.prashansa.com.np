import result from "./src/data/experiment.json" with { type: "json" };
const domain = "gcn-cora.prashansa.com.np";
const repo = "https://github.com/Prasha0x0/" + domain;
const { dataset: d, tables: t, settings: s } = result;
export const means = {
  words: (100 * t.public.MLP.mean).toFixed(1) + "%",
  graph: (100 * t.public.GCN.mean).toFixed(1) + "%",
  runs: result.seeds.public.length,
};
const chapters = [
  ["answer", 0, "Constellations", "Seven topics in the sky",
    "Each star is a paper. The bright lines join papers on the same topic.",
    "This is the finished citation map. Watch the groups scatter as I take the links away."],
  [
    "words",
    2,
    "Words",
    "A paper, read alone",
    `Now take away the links. A mark gives the topic the word model chose.`,
    `Each mark is a paper, shaped and coloured by its predicted topic. I use the saved predictions from seed ${s.export_seed}.`,
  ],
  [
    "finder",
    6,
    "Finder",
    "Find a missed paper",
    `Follow paper ${t.example.paper} into the finder.`,
    "Broken outer circles mark test errors. I choose the lowest numbered test paper the MLP misses and the GCN gets right with neighbours in both shells and 10 to 40 distinct other papers within two steps.",
  ],
  [
    "shells",
    9,
    "Neighbours",
    "Two steps from here",
    `I trace ${t.example.first} direct neighbours, then ${t.example.second} more papers one link further out.`,
    `A two-layer GCN can receive information along these paths. The finder unfolds the shells onto two rings. I draw one path per paper, taking the lowest indexed parent when paths meet. They show reach, not the cause of this decision. The centre changes to ${t.example.topic.replaceAll("_", " ")}.`,
  ],
  [
    "graph",
    15,
    "Graph",
    "Bring the citations in",
    `I draw the ${d.links.toLocaleString("en-US")} distinct links and move each paper to its graph position.`,
    "The layouts come from the hidden layers of two different models. The graph map is aligned to the word map. The travel is interpolation. The counter recounts correct test predictions as papers switch in index order. This mixed display illustrates the change.",
  ],
  [
    "rest",
    21,
    "Topics",
    "Read the constellations",
    `The graph model averages ${means.graph} on the public split across ${means.runs} seeds. Broken circles show this run’s remaining mistakes.`,
    "Each constellation traces real links within one recorded topic. I start at the paper with the most links within its topic and follow them breadth first, in paper index order, up to twelve papers with at most two new branches per paper. The fine underprint keeps every link. Long distances between groups in t-SNE have no exact meaning. The sky turns back to the opening view.",
  ],
].map(([id, start, label, title, detail, reading]) => ({
  id: String(id),
  start: Number(start),
  still: { words: 4.8, finder: 8.8, shells: 14, graph: 18.5 }[String(id)] ?? Number(start),
  label: String(label),
  title: String(title),
  detail: String(detail),
  reading: String(reading),
}));
export const routes = ["/", "/lab/", "/evidence/", "/paper/", "/about/"];
export default {
  name: "What the citations know",
  slug: "gcn-cora",
  domain,
  worker: domain.replaceAll(".", "-"),
  description:
    "An atlas of Cora papers. Follow one missed topic to see what a citation graph adds to words alone.",
  author: "Prashansa Tuladhar",
  repo,
  licence: "MIT",
  links: {
    portfolio: "https://prashansa.com.np",
    hub: "https://wia.prashansa.com.np",
    repo,
    colab:
      "https://colab.research.google.com/github/Prasha0x0/" +
      domain +
      "/blob/main/notebooks/cora.ipynb",
    data: "https://linqs.org/datasets/",
  },
  palette: {
    light: {
      paper: "#FAF3DF",
      ink: "#0D2034",
      muted: "#495759",
      line: "#8c8370",
    },
    dark: {
      paper: "#0D2034",
      ink: "#FAF3DF",
      muted: "#bdcbd0",
      line: "#678190",
    },
  },
  accent: { light: "#734710", dark: "#EABA68" },
  classes: d.colors,
  fonts: {
    display: "Newsreader, Georgia, serif",
    body: "Manrope, system-ui, sans-serif",
  },
  pages: { story: true, lab: true, evidence: true, paper: true, about: true },
  film: {
    duration: 26,
    chapters,
    poster: { wide: 0, tall: 0, og: 0, card: 0 },
    loop: { start: 0, length: 7 },
  },
};
