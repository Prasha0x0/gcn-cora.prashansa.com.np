"""Undirected link reconstruction with training-only message passing."""

import copy

import numpy as np
import torch
from scipy.sparse import csr_matrix
from sklearn.metrics import average_precision_score, roc_auc_score
from torch import nn
from torch.nn import functional as F
from torch_geometric.nn import GCNConv


def negative_ids(rng, n, forbidden, count):
    """Sample unique unordered pairs uniformly, excluding the supplied pair IDs."""
    chosen = set()
    while len(chosen) < count:
        a, b = rng.integers(n, size=(2, 2 * (count - len(chosen)) + 32))
        codes = np.minimum(a, b) * n + np.maximum(a, b)
        for code in codes[a != b].tolist():
            if code not in forbidden:
                chosen.add(code)
                if len(chosen) == count:
                    break
    return np.array(sorted(chosen))


def split_edges(data, seed):
    n = data.num_nodes
    a, b = data.edge_index.numpy()
    rng = np.random.default_rng(seed)
    ids = rng.permutation(a[a < b] * n + b[a < b])
    known = set(ids.tolist())
    nv, nt = int(0.05 * len(ids)), int(0.1 * len(ids))
    val, test, train = np.split(ids, [nv, nv + nt])
    negatives = rng.permutation(negative_ids(rng, n, known, nv + nt))
    return train, val, test, negatives[:nv], negatives[nv:], known


def pairs(ids, n):
    return torch.from_numpy(np.stack(np.divmod(ids, n)))


class Encoder(nn.Module):
    def __init__(self, features):
        super().__init__()
        self.first = GCNConv(features, 128, cached=True)
        self.second = GCNConv(128, 64, cached=True)

    def forward(self, x, edges):
        h = F.relu(self.first(x, edges))
        return self.second(F.dropout(h, 0.5, self.training), edges)


def scores(z, p):
    return (z[p[0]] * z[p[1]]).sum(1)


def rankings(z, n, train, val, test, known):
    # Rank all other papers after removing only links visible to the encoder.
    similarity = (z @ z.T).numpy()
    np.fill_diagonal(similarity, -np.inf)
    a, b = np.divmod(train, n)
    similarity[a, b] = similarity[b, a] = -np.inf
    order = np.argsort(-similarity, axis=1, kind="stable")
    inverse = np.argsort(order, axis=1) + 1
    hidden = np.concatenate([val, test])
    a, b = np.divmod(hidden, n)
    recovered = np.column_stack(
        [a, b, np.arange(len(a)) >= len(val), inverse[a, b], inverse[b, a]]
    )
    # Suggestions have a stricter filter: remove every known citation.
    a, b = np.divmod(np.array(sorted(known)), n)
    similarity[a, b] = similarity[b, a] = -np.inf
    return {
        "suggestions": np.argsort(-similarity, axis=1, kind="stable")[:, :5],
        "hidden_links": recovered,
    }


def fit_links(data, seed):
    torch.manual_seed(seed)
    rng = np.random.default_rng([seed, 1])
    n = data.num_nodes
    train, val, test, vn, tn, known = split_edges(data, seed)
    assert not set(train) & set(np.r_[val, test])
    forbidden = known | set(vn) | set(tn)
    positive = pairs(train, n)
    edges = torch.cat([positive, positive.flip(0)], dim=1)
    validation = pairs(np.r_[val, vn], n)
    test_pairs = pairs(np.r_[test, tn], n)
    truth = np.repeat([1, 0], len(test))
    val_truth = np.repeat([1, 0], len(val))
    train_truth = torch.repeat_interleave(torch.tensor([1.0, 0.0]), len(train))
    model = Encoder(data.num_features)
    opt = torch.optim.Adam(model.parameters(), lr=0.01)
    best = -1
    for epoch in range(200):
        model.train()
        opt.zero_grad()
        z = model(data.x, edges)
        neg = pairs(negative_ids(rng, n, forbidden, len(train)), n)
        F.binary_cross_entropy_with_logits(
            scores(z, torch.cat([positive, neg], 1)), train_truth
        ).backward()
        opt.step()
        model.eval()
        with torch.no_grad():
            auc = roc_auc_score(
                val_truth, scores(model(data.x, edges), validation).numpy()
            )
        if auc > best:
            best, best_epoch, state = auc, epoch + 1, copy.deepcopy(model.state_dict())
    model.load_state_dict(state)
    with torch.no_grad():
        z = model(data.x, edges)
    a, b = test_pairs.numpy()
    adjacency = csr_matrix((np.ones(edges.shape[1]), edges.numpy()), shape=(n, n))
    deg = np.asarray(adjacency.sum(1)).ravel()
    shared = adjacency[a].multiply(adjacency[b])
    weights = np.zeros(n)
    weights[deg > 1] = 1 / np.log(deg[deg > 1])
    x = F.normalize(data.x)
    methods = {
        "GCN": scores(z, test_pairs).numpy(),
        "Common neighbours": np.asarray(shared.sum(1)).ravel(),
        "Adamic-Adar": shared @ weights,
        "Preferential attachment": deg[a] * deg[b],
        "Word cosine": scores(x, test_pairs).numpy(),
    }
    metrics = {
        k: {
            "roc_auc": roc_auc_score(truth, s),
            "average_precision": average_precision_score(truth, s),
        }
        for k, s in methods.items()
    }
    record = {
        "seed": seed,
        "best_epoch": best_epoch,
        "validation_auc": best,
        "train_links": len(train),
        "validation_links": len(val),
        "test_links": len(test),
        "test_nonlinks": len(tn),
        "metrics": metrics,
    }
    arrays = rankings(z, n, train, val, test, known) if seed == 0 else {}
    return record, arrays
