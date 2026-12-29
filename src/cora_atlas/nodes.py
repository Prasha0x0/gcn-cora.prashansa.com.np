import copy

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from torch_geometric.nn import GATConv, GCNConv, SAGEConv

from .graph import masks


class Classifier(nn.Module):
    def __init__(self, name, features, classes):
        super().__init__()
        self.name = name
        self.dropout = 0.6 if name == "GAT" else 0.5
        if name == "GAT":
            self.first = GATConv(features, 8, heads=8, dropout=self.dropout)
            self.second = GATConv(64, classes, heads=1, dropout=self.dropout)
        else:
            layer = {"MLP": nn.Linear, "GCN": GCNConv, "GraphSAGE": SAGEConv}[name]
            self.first = layer(features, 64)
            self.second = layer(64, classes)

    def hidden(self, x, edges):
        x = F.dropout(x, self.dropout, self.training)
        x = self.first(x) if self.name == "MLP" else self.first(x, edges)
        return F.elu(x) if self.name == "GAT" else F.relu(x)

    def forward(self, x, edges):
        x = F.dropout(self.hidden(x, edges), self.dropout, self.training)
        return self.second(x) if self.name == "MLP" else self.second(x, edges)


def fit(data, name, seed, split_seed=None):
    torch.manual_seed(seed)
    train, valid, test = masks(data, split_seed)
    model = Classifier(name, data.num_features, int(data.y.max()) + 1)
    opt = torch.optim.Adam(
        model.parameters(), lr=0.005 if name == "GAT" else 0.01, weight_decay=0.0005
    )
    best = -1
    for epoch in range(300):
        model.train()
        opt.zero_grad()
        logits = model(data.x, data.edge_index)
        F.cross_entropy(logits[train], data.y[train]).backward()
        opt.step()
        model.eval()
        with torch.no_grad():
            logits = model(data.x, data.edge_index)
            correct = int((logits[valid].argmax(1) == data.y[valid]).sum())
        if correct > best:
            best, kept_epoch, state = correct, epoch, copy.deepcopy(model.state_dict())
        elif epoch - kept_epoch >= 50:
            break
    model.load_state_dict(state)
    with torch.no_grad():
        probs = model(data.x, data.edge_index).softmax(1)
        pred = probs.argmax(1)
        hidden = model.hidden(data.x, data.edge_index).numpy()
    matrix = np.bincount(
        (data.y[test] * probs.shape[1] + pred[test]).numpy(),
        minlength=probs.shape[1] ** 2,
    ).reshape(probs.shape[1], -1)
    record = {
        "model": name,
        "model_seed": seed,
        "split_seed": split_seed,
        "epochs": epoch + 1,
        "best_epoch": kept_epoch + 1,
        "accuracy": matrix.trace() / matrix.sum(),
        "validation_accuracy": best / int(valid.sum()),
        "confusion": matrix.tolist(),
    }
    return record, probs.numpy(), hidden
