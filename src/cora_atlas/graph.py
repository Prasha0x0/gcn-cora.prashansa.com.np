"""Planetoid order is shared by every experiment and binary array."""

from pathlib import Path

import numpy as np
import torch
from torch_geometric.datasets import Planetoid
from torch_geometric.transforms import NormalizeFeatures

TOPICS = [
    "Theory",
    "Reinforcement_Learning",
    "Genetic_Algorithms",
    "Neural_Networks",
    "Probabilistic_Methods",
    "Case_Based",
    "Rule_Learning",
]
COUNTS = [351, 217, 418, 818, 426, 298, 180]
COLORS = ["#78C7F0", "#FAC879", "#B0DC91", "#F18C83", "#C6B6F7", "#57D4C4", "#F3ABCE"]
MARKS = ["dot", "ring", "cross", "triangle", "square", "diamond", "six points"]
MODELS = ["MLP", "GCN", "GraphSAGE", "GAT"]
CACHE = Path.home() / ".cache" / "cora-atlas"


class CoraPlanetoid(Planetoid):
    url = (
        "https://raw.githubusercontent.com/kimiyoung/planetoid/"
        "af6abf468a772cc055bec88c52e4d6f51b7c37e3/data"
    )


def graph(root=CACHE):
    torch.set_num_threads(1)
    data = CoraPlanetoid(str(root), "Cora", transform=NormalizeFeatures())[0]
    assert torch.bincount(data.y).tolist() == COUNTS
    return data


def masks(data, split_seed=None):
    if split_seed is None:
        return data.train_mask, data.val_mask, data.test_mask
    rng = np.random.default_rng(split_seed)
    labels = data.y.numpy()
    train = np.concatenate(
        [
            rng.choice(np.flatnonzero(labels == c), 20, replace=False)
            for c in range(len(TOPICS))
        ]
    )
    rest = rng.permutation(np.setdiff1d(np.arange(len(labels)), train))
    return tuple(
        torch.from_numpy(np.isin(np.arange(len(labels)), group))
        for group in (train, rest[:500], rest[500:1500])
    )
