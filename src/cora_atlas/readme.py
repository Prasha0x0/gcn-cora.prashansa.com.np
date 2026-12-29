"""Render the result tables and their interpretation from the experiment file."""

import json
from pathlib import Path

from .results import RESULT


def table(headings, rows):
    return "\n".join(
        "| " + " | ".join(map(str, row)) + " |"
        for row in [headings, ["---"] * len(headings), *rows]
    )


def render(r):
    d, t, s = r["dataset"], r["tables"], r["settings"]
    public, random = t["public"], t["random"]
    train, val, test, _ = d["split_counts"]
    seeds = len(r["runs"]["public"]) // len(public)
    splits = len(r["runs"]["random"]) // len(random)

    def acc_table(values):
        return table(
            ["Model", "Mean accuracy", "SD (percentage points)"],
            [
                (m, f"{v['mean']:.2%}", f"{100 * v['sd']:.2f}")
                for m, v in values.items()
            ],
        )

    def stat(v):
        return f"{v['mean']:.4f} ± {v['sd']:.4f}"

    topic_rows = [
        (
            i,
            n.replace("_", " "),
            count,
            f"{t['by_topic']['MLP']['accuracy'][i]:.1%}",
            f"{t['by_topic']['GCN']['accuracy'][i]:.1%}",
        )
        for i, (n, count) in enumerate(
            zip(d["topics"], d["topic_counts"], strict=False)
        )
    ]
    cm = "\n\n".join(
        f"**{name}**\n\n"
        + table(
            ["True ↓ / predicted →", *range(len(topic_rows))],
            [[i, *row] for i, row in enumerate(met["confusion"])],
        )
        for name, met in t["by_topic"].items()
    )
    example = t["example"]
    rec = t["recovery"]["test"]
    return f"""# What the citations know

![Test accuracy with and without citation neighbours, on public and random splits](figures/node_classification_comparison.png)

With {train} labelled papers, my word-only MLP gets **{
        public["MLP"][
            "mean"
        ]:.1%}** of the public test topics right. The GCN reads the same words and also uses citation neighbours. It gets **{
        public["GCN"]["mean"]:.1%}** right, a gain of **{
        100
        * (
            public["GCN"]["mean"] - public["MLP"]["mean"]
        ):.1f} percentage points**. These are averages over {
        seeds
    } model seeds on one split of a small, old citation graph.

## Run on a CPU

From the repository root, install the locked environment and run the checks.

```bash
uv sync --locked
uv run pytest -q
```

To repeat the fits and rebuild the results, maps, figures and site files, run the following commands in order. PyTorch Geometric downloads Cora into a user cache. Each fit uses one CPU thread. The jobs option controls how many fits run at once.

```bash
uv run python -m cora_atlas.run --jobs 3
uv run python -m cora_atlas.layout
uv run python -m cora_atlas.results
uv run python -m cora_atlas.figures
uv run python -m cora_atlas.export_site
uv run python -m cora_atlas.readme
```

For a shorter experiment, [open the CPU notebook in Colab](https://colab.research.google.com/github/Prasha0x0/gcn-cora.prashansa.com.np/blob/main/notebooks/cora.ipynb). It fits the MLP and GCN and plots a projection of the GCN hidden layer.

## Preview the site locally

Use Node.js 26, as specified in [site/.node-version](site/.node-version). From the repository root, install the locked npm packages and the matching Playwright Chromium. The build uses Chromium to render the paper PDF. On Linux, if Chromium’s system libraries are missing, use `npx playwright install --with-deps chromium`.

```bash
cd site
npm ci
npx playwright install chromium
npm run build
npm run preview -- --ip 127.0.0.1 --port 8787
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787) to preview the built site. The PDF is generated in `site/dist/paper/`.

## How much does the split matter?

I row-normalise the {
        d[
            "features"
        ]:,} word features. The graph models also see the undirected links of all {
        d[
            "papers"
        ]:,} papers, including the test papers. Only training labels enter the loss. I select the epoch with the highest accuracy on {
        val
    } validation papers and evaluate on {
        test:,} held-out labels. This measures transductive classification within a known graph.

**Public split.** I keep the papers fixed and change the model seed from 0 through {
        seeds - 1
    }. SD is the population standard deviation of the run scores.

{acc_table(public)}

**Random splits.** I draw {
        train // len(topic_rows)
    } training papers per topic, then sample validation and test papers without replacement. I change the split seed from 0 through {
        splits - 1
    } and keep the model seed at 0. The public-split spread alone understates uncertainty because it misses the effect of which papers receive labels. Repeated use of this benchmark also limits what small differences between models can tell us.

{acc_table(random)}

## Which topics are hardest?

I matched label counts in the graph to the named counts in the [mirror of LINQS Cora’s cora.content](https://github.com/tkipf/pygcn/tree/master/data/cora). Each count occurs once. Cora is part of the [LINQS dataset listing](https://linqs.org/datasets/). The accuracies below use public test papers and model seed {
        s["export_seed"]
    }.

{table(["Label", "Topic", "All papers", "MLP accuracy", "GCN accuracy"], topic_rows)}

<details>
<summary>Test confusion matrices in topic label order</summary>

Rows give the true topic. Columns give the predicted topic. Entries count test papers.

{cm}

</details>

![Distribution of neighbours and labelled topic counts](figures/graph_stats.png)

The graph has {d["links"]:,} distinct links, stored as {
        d["entries"]:,} neighbour entries. {
        d[
            "same_topic_fraction"
        ]:.1%} of links connect papers with the same topic. The graph records that two papers are linked by a citation. Its edges carry no direction.

![Word and graph hidden-layer maps with a separate mark for each topic](figures/gcn_embeddings_tsne.png)

I fitted three-dimensional t-SNE separately to the MLP and GCN hidden layers with identical settings and seed {
        s["layouts"]["random_state"]
    }. A Procrustes fit aligns matching papers by centring, turning and scaling the GCN map, allowing reflection. The figure shows the first two coordinates. Travel between the maps is an interpolation. Distances between far groups have no exact meaning.

## Can the model recover a hidden link?

Each of {len(r["runs"]["links"])} seeds hides {
        s["link"][
            "validation_fraction"
        ]:.0%} of the undirected links for validation and {
        s["link"][
            "test_fraction"
        ]:.0%} for testing. I fit a fresh GCN encoder and score pairs by the dot product of their embeddings. I select the epoch by validation ROC AUC. Only training links enter message passing and the neighbour baselines. Word cosine uses only word features. All methods score exactly the same test pairs within a seed. Fresh training non-links exclude every observed link and the reserved validation and test non-links.

{
        table(
            ["Method", "ROC AUC (mean ± SD)", "Average precision (mean ± SD)"],
            [
                (m, stat(v["roc_auc"]), stat(v["average_precision"]))
                for m, v in t["links"].items()
            ],
        )
    }

Each test set has as many random non-links as links. Real non-links far outnumber links. In particular, average precision on this balanced test makes real discovery look easier than it is.

I also ranked all candidates for each paper with the seed {
        s["export_seed"]
    } encoder, excluding itself and its training neighbours. Of {
        rec["links"]
    } hidden test links, **{
        rec["top_10"]
    }** appeared in the first ten candidates from at least one end and **{
        rec["top_50"]
    }** in the first fifty. Equal scores use ascending paper index. The export records both endpoint ranks.

For suggestions I remove every existing link, including the hidden ones. Paper {
        example["paper"]
    } ({
        example["topic"].replace("_", " ")
    }) is the first public test paper the MLP misses and the GCN gets right, with both shells occupied and 10 to 40 distinct other papers within two steps. In rank order, the topics of its five suggested papers are {
        ", ".join(x.replace("_", " ") for x in example["suggested_topics"])
    }. These are unverified suggestions. Paper numbers are graph indices. This representation has no titles or original paper IDs.

## Files and sources

[results/experiment.json](results/experiment.json) is the source for the tables, charts and site export. It includes seeds, settings, package versions, confusion matrices and paper-indexed arrays. [results/runs.csv](results/runs.csv) gives individual run scores. [site/src/data/experiment.json](site/src/data/experiment.json) contains the compact tables and text. [The binary manifest](site/public/data/manifest.json) describes the little-endian arrays, byte offsets, scales and digests. Multiply each stored layout coordinate by its scale. The opening file contains graph, predictions and maps. Load the lab file on demand for probabilities, suggestions and hidden-link ranks.

The [LINQS dataset listing](https://linqs.org/datasets/) and the accompanying Cora data description give no explicit data licence. PyG reads the [Planetoid graph](https://github.com/kimiyoung/planetoid/tree/af6abf468a772cc055bec88c52e4d6f51b7c37e3/data). The [MIT licence](LICENSE) covers this project's code. To cite the software, use [CITATION.cff](CITATION.cff).

- McCallum, Nigam, Rennie and Seymore (2000). [Automating the Construction of Internet Portals with Machine Learning](https://api.crossref.org/works/10.1023/A:1009953814988).
- Sen, Namata, Bilgic, Getoor, Gallagher and Eliassi-Rad (2008). [Collective Classification in Network Data](https://api.crossref.org/works/10.1609/aimag.v29i3.2157).
- Yang, Cohen and Salakhutdinov (2016). [Revisiting Semi-Supervised Learning with Graph Embeddings](https://proceedings.mlr.press/v48/yanga16.html).
- Kipf and Welling (2017). [Semi-Supervised Classification with Graph Convolutional Networks](https://arxiv.org/abs/1609.02907).
- Hamilton, Ying and Leskovec (2017). [Inductive Representation Learning on Large Graphs](https://arxiv.org/abs/1706.02216).
- Veličković et al. (2018). [Graph Attention Networks](https://arxiv.org/abs/1710.10903).

[Project site](https://gcn-cora.prashansa.com.np) · [Portfolio](https://prashansa.com.np) · [Project hub](https://wia.prashansa.com.np) · [WIA Nepal](https://www.wianepal.org/)
"""


if __name__ == "__main__":
    Path("README.md").write_text(render(json.loads(RESULT.read_text())))
