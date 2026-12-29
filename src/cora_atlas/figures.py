"""Plot the saved measurements with redundant topic labels and marks."""

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.lines import Line2D

from .results import RESULT

INK, PAPER, BRASS = "#0D2034", "#FAF3DF", "#EABA68"
MARKERS = ["o", "o", "+", "^", "s", "D", (6, 1, 0)]


def theme():
    plt.rcParams.update(
        {
            "figure.facecolor": INK,
            "axes.facecolor": INK,
            "axes.edgecolor": PAPER,
            "text.color": PAPER,
            "axes.labelcolor": PAPER,
            "xtick.color": PAPER,
            "ytick.color": PAPER,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "font.size": 10,
            "figure.dpi": 140,
            "axes.titlelocation": "left",
            "axes.titlepad": 14,
        }
    )


def draw_map(ax, coords, y, dataset):
    for i, (name, color, mark) in enumerate(
        zip(dataset["topics"], dataset["colors"], MARKERS, strict=False)
    ):
        selected = coords[y == i]
        style = (
            {"facecolors": "none", "edgecolors": color} if i == 1 else {"color": color}
        )
        ax.scatter(
            selected[:, 0],
            selected[:, 1],
            s=13,
            marker=mark,
            linewidths=0.7,
            label=name.replace("_", " "),
            alpha=0.85,
            **style,
        )
    ax.set_aspect("equal")
    ax.set_axis_off()


def figures(result, out=Path("figures")):
    theme()
    out.mkdir(exist_ok=True)
    dataset, tables, arr = (result[k] for k in ("dataset", "tables", "arrays"))
    names = list(tables["public"])
    fig, ax = plt.subplots(figsize=(10, 5), layout="constrained")
    for stage, shift, color, marker in (
        ("public", -0.12, BRASS, "o"),
        ("random", 0.12, "#78C7F0", "D"),
    ):
        means = [100 * tables[stage][n]["mean"] for n in names]
        devs = [100 * tables[stage][n]["sd"] for n in names]
        ax.errorbar(
            means,
            np.arange(len(names)) + shift,
            xerr=devs,
            fmt=marker,
            color=color,
            capsize=4,
            label={"public": "Public split", "random": "Random splits"}[stage],
        )
    ax.set(
        yticks=range(len(names)),
        yticklabels=names,
        xlabel="Test accuracy (%)   ·   mean ± one standard deviation",
        title="What changes when papers can use their neighbours?",
    )
    ax.invert_yaxis()
    ax.legend(loc="lower left", frameon=False)
    fig.savefig(out / "node_classification_comparison.png", dpi=128)
    plt.close(fig)
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(11, 4.2), layout="constrained")
    degrees, freq = np.unique(arr["degree"], return_counts=True)
    ax.scatter(degrees, freq, s=18, color=BRASS)
    ax.set(
        yscale="log",
        xscale="log",
        xlabel="Distinct neighbours (log scale)",
        ylabel="Papers (log scale)",
        title="Citation neighbourhoods",
    )
    labels = [s.replace("_", " ") for s in dataset["topics"]]
    bx.barh(labels, dataset["topic_counts"], color=dataset["colors"])
    bx.invert_yaxis()
    bx.set(xlabel="Papers", title="Topics in graph label order")
    fig.savefig(out / "graph_stats.png")
    plt.close(fig)
    fig, axes = plt.subplots(1, 2, figsize=(11, 5.2), layout="constrained")
    for ax, name, title in zip(
        axes, ("words", "graph"), ("Words alone", "Words and links"), strict=False
    ):
        draw_map(
            ax, np.array(arr["layout_" + name]) / 32767, np.array(arr["topic"]), dataset
        )
        ax.set_title(title, color=BRASS)
        ax.set_xlim(-1.05, 1.05)
        ax.set_ylim(-1.05, 1.05)
    handles = [
        Line2D(
            [],
            [],
            marker=m,
            ls="",
            color=c,
            markerfacecolor="none" if i == 1 else c,
            label=label,
        )
        for i, (m, c, label) in enumerate(
            zip(MARKERS, dataset["colors"], labels, strict=False)
        )
    ]
    fig.legend(handles=handles, loc="outside lower center", ncols=4, frameon=False)
    fig.savefig(out / "gcn_embeddings_tsne.png")
    plt.close(fig)


if __name__ == "__main__":
    figures(json.loads(RESULT.read_text()))
