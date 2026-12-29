import { neighbours, type Atlas } from "./data.ts";
export const models = ["MLP", "GCN", "GraphSAGE", "GAT"];
export function record(d: Atlas, id: number, topics: string[]) {
  const name = (label: number) => topics[label].replaceAll("_", " ");
  const answers = models.map((m) => {
    const y = d[m + "_prediction"][id];
    return [
      m,
      name(y),
      (100 * d[m + "_probability"][id * topics.length + y]).toFixed(1) + "%",
      y === d.topic[id] ? "Right" : "Wrong",
    ];
  });
  const recovered = [];
  for (let i = 0; i < d.hidden_links.length; i += 5) {
    const [a, b, part, ra, rb] = d.hidden_links.subarray(i, i + 5);
    if ((a === id || b === id) && Math.min(ra, rb) <= 50)
      recovered.push({
        paper: a === id ? b : a,
        split: part ? "test" : "validation",
        from: a === id ? ra : rb,
        back: a === id ? rb : ra,
      });
  }
  return {
    id,
    topic: name(d.topic[id]),
    answers,
    neighbours: neighbours(d, id),
    suggestions: Array.from(d.suggestions.subarray(id * 5, id * 5 + 5)),
    recovered,
  };
}
