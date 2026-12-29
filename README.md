# What the citations know

![Test accuracy with and without citation neighbours, on public and random splits](figures/node_classification_comparison.png)

With 140 labelled papers, my word-only MLP gets **58.5%** of the public test topics right. The GCN reads the same words and also uses citation neighbours. It gets **82.5%** right, a gain of **24.0 percentage points**. These are averages over 20 model seeds on one split of a small, old citation graph.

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

I row-normalise the 1,433 word features. The graph models also see the undirected links of all 2,708 papers, including the test papers. Only training labels enter the loss. I select the epoch with the highest accuracy on 500 validation papers and evaluate on 1,000 held-out labels. This measures transductive classification within a known graph.

**Public split.** I keep the papers fixed and change the model seed from 0 through 19. SD is the population standard deviation of the run scores.

| Model | Mean accuracy | SD (percentage points) |
| --- | --- | --- |
| MLP | 58.53% | 0.76 |
| GCN | 82.49% | 0.60 |
| GraphSAGE | 80.59% | 0.88 |
| GAT | 82.01% | 0.96 |

**Random splits.** I draw 20 training papers per topic, then sample validation and test papers without replacement. I change the split seed from 0 through 9 and keep the model seed at 0. The public-split spread alone understates uncertainty because it misses the effect of which papers receive labels. Repeated use of this benchmark also limits what small differences between models can tell us.

| Model | Mean accuracy | SD (percentage points) |
| --- | --- | --- |
| MLP | 58.00% | 1.77 |
| GCN | 80.38% | 0.83 |
| GraphSAGE | 78.59% | 1.53 |
| GAT | 80.51% | 2.06 |

## Which topics are hardest?

I matched label counts in the graph to the named counts in the [mirror of LINQS Cora’s cora.content](https://github.com/tkipf/pygcn/tree/master/data/cora). Each count occurs once. Cora is part of the [LINQS dataset listing](https://linqs.org/datasets/). The accuracies below use public test papers and model seed 0.

| Label | Topic | All papers | MLP accuracy | GCN accuracy |
| --- | --- | --- | --- | --- |
| 0 | Theory | 351 | 53.1% | 80.8% |
| 1 | Reinforcement Learning | 217 | 72.5% | 85.7% |
| 2 | Genetic Algorithms | 418 | 62.5% | 89.6% |
| 3 | Neural Networks | 818 | 55.5% | 85.6% |
| 4 | Probabilistic Methods | 426 | 60.4% | 80.5% |
| 5 | Case Based | 298 | 54.4% | 77.7% |
| 6 | Rule Learning | 180 | 60.9% | 76.6% |

<details>
<summary>Test confusion matrices in topic label order</summary>

Rows give the true topic. Columns give the predicted topic. Entries count test papers.

**MLP**

| True ↓ / predicted → | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 69 | 11 | 6 | 15 | 15 | 7 | 7 |
| 1 | 2 | 66 | 5 | 9 | 1 | 7 | 1 |
| 2 | 13 | 13 | 90 | 13 | 1 | 3 | 11 |
| 3 | 28 | 21 | 21 | 177 | 35 | 18 | 19 |
| 4 | 14 | 4 | 7 | 17 | 90 | 13 | 4 |
| 5 | 12 | 9 | 4 | 10 | 2 | 56 | 10 |
| 6 | 6 | 4 | 0 | 2 | 4 | 9 | 39 |

**GCN**

| True ↓ / predicted → | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 105 | 5 | 2 | 8 | 3 | 2 | 5 |
| 1 | 2 | 78 | 5 | 4 | 0 | 1 | 1 |
| 2 | 4 | 4 | 129 | 6 | 0 | 1 | 0 |
| 3 | 18 | 3 | 5 | 273 | 12 | 4 | 4 |
| 4 | 9 | 1 | 0 | 12 | 120 | 6 | 1 |
| 5 | 9 | 2 | 4 | 0 | 0 | 80 | 8 |
| 6 | 10 | 2 | 0 | 1 | 0 | 2 | 49 |

</details>

![Distribution of neighbours and labelled topic counts](figures/graph_stats.png)

The graph has 5,278 distinct links, stored as 10,556 neighbour entries. 81.0% of links connect papers with the same topic. The graph records that two papers are linked by a citation. Its edges carry no direction.

![Word and graph hidden-layer maps with a separate mark for each topic](figures/gcn_embeddings_tsne.png)

I fitted three-dimensional t-SNE separately to the MLP and GCN hidden layers with identical settings and seed 0. A Procrustes fit aligns matching papers by centring, turning and scaling the GCN map, allowing reflection. The figure shows the first two coordinates. Travel between the maps is an interpolation. Distances between far groups have no exact meaning.

## Can the model recover a hidden link?

Each of 10 seeds hides 5% of the undirected links for validation and 10% for testing. I fit a fresh GCN encoder and score pairs by the dot product of their embeddings. I select the epoch by validation ROC AUC. Only training links enter message passing and the neighbour baselines. Word cosine uses only word features. All methods score exactly the same test pairs within a seed. Fresh training non-links exclude every observed link and the reserved validation and test non-links.

| Method | ROC AUC (mean ± SD) | Average precision (mean ± SD) |
| --- | --- | --- |
| GCN | 0.9247 ± 0.0053 | 0.9279 ± 0.0062 |
| Common neighbours | 0.7176 ± 0.0078 | 0.7153 ± 0.0077 |
| Adamic-Adar | 0.7183 ± 0.0078 | 0.7190 ± 0.0078 |
| Preferential attachment | 0.6371 ± 0.0230 | 0.6807 ± 0.0224 |
| Word cosine | 0.8045 ± 0.0190 | 0.8248 ± 0.0167 |

Each test set has as many random non-links as links. Real non-links far outnumber links. In particular, average precision on this balanced test makes real discovery look easier than it is.

I also ranked all candidates for each paper with the seed 0 encoder, excluding itself and its training neighbours. Of 527 hidden test links, **189** appeared in the first ten candidates from at least one end and **332** in the first fifty. Equal scores use ascending paper index. The export records both endpoint ranks.

For suggestions I remove every existing link, including the hidden ones. Paper 1790 (Reinforcement Learning) is the first public test paper the MLP misses and the GCN gets right, with both shells occupied and 10 to 40 distinct other papers within two steps. In rank order, the topics of its five suggested papers are Reinforcement Learning, Reinforcement Learning, Reinforcement Learning, Reinforcement Learning, Neural Networks. These are unverified suggestions. Paper numbers are graph indices. This representation has no titles or original paper IDs.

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
