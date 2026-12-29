"""Two independently fitted t-SNE maps aligned using matched paper indices."""

import argparse
from pathlib import Path

import numpy as np
from scipy.linalg import orthogonal_procrustes
from sklearn.manifold import TSNE
from threadpoolctl import threadpool_limits

from .graph import CACHE

SETTINGS = {
    "n_components": 3,
    "perplexity": 30,
    "init": "pca",
    "random_state": 0,
    "learning_rate": "auto",
    "max_iter": 1000,
    "method": "barnes_hut",
    "angle": 0.5,
    "n_jobs": 1,
}


def layouts(work):
    with threadpool_limits(limits=1):
        maps = []
        for model in ("MLP", "GCN"):
            h = np.load(work / f"public-{model}-0.npz")["hidden"]
            coords = TSNE(**SETTINGS).fit_transform(h).astype(float)
            maps.append(coords - coords.mean(axis=0))
        words, graph = maps
        rotation, scale = orthogonal_procrustes(graph, words)
        aligned = graph @ rotation * (scale / np.square(graph).sum())
        extent = max(np.abs(words).max(), np.abs(aligned).max())
        np.savez(work / "layouts.npz", words=words / extent, graph=aligned / extent)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--work", type=Path, default=CACHE / "runs")
    layouts(parser.parse_args().work)
