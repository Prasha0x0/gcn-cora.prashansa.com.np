"""Assemble the measured runs and derived paper arrays into the source of record."""

import argparse
import csv
import json
import platform
from importlib.metadata import version
from pathlib import Path

import numpy as np

from .graph import CACHE, COLORS, MARKS, MODELS, TOPICS, graph, masks
from .layout import SETTINGS

RESULT = Path("results/experiment.json")


def spread(values):
    return {"mean": float(np.mean(values)), "sd": float(np.std(values))}


def finder_example(arrays):
    def neighbours(i):
        return set(
            arrays["neighbours"][arrays["offsets"][i] : arrays["offsets"][i + 1]]
        )

    for i, y in enumerate(arrays["topic"]):
        if (
            arrays["split"][i] != 2
            or arrays["MLP_prediction"][i] == y
            or arrays["GCN_prediction"][i] != y
        ):
            continue
        first = neighbours(i)
        second = {k for j in first for k in neighbours(j)} - first - {i}
        if first and second and 10 <= len(first) + len(second) <= 40:
            return {
                "paper": i,
                "topic": TOPICS[y],
                "first": len(first),
                "second": len(second),
                "suggested_topics": [
                    TOPICS[arrays["topic"][j]] for j in arrays["suggestions"][i]
                ],
            }
    raise ValueError("No corrected test paper matches the finder aperture")


def collect(work):
    data = graph()
    a, b = data.edge_index.numpy()
    order = np.lexsort((b, a))
    degree = np.bincount(a, minlength=data.num_nodes)
    arrays = {
        "topic": data.y.tolist(),
        "degree": degree.tolist(),
        "neighbours": b[order].tolist(),
        "offsets": np.r_[0, degree.cumsum()].tolist(),
    }
    split = np.full(data.num_nodes, 3)
    for part, mask in enumerate(masks(data)):
        split[mask.numpy()] = part
    arrays["split"] = split.tolist()
    runs = {}
    tables = {}
    for stage, count in (("public", 20), ("random", 10)):
        rows = [
            json.loads((work / f"{stage}-{m}-{s}.json").read_text())
            for m in MODELS
            for s in range(count)
        ]
        runs[stage] = rows
        tables[stage] = {
            m: spread([r["accuracy"] for r in rows if r["model"] == m]) for m in MODELS
        }
    tables["by_topic"] = {}
    for m in MODELS:
        p = np.load(work / f"public-{m}-0.npz")["probabilities"]
        pred = p.argmax(1)
        arrays[f"{m}_prediction"] = pred.tolist()
        arrays[f"{m}_probability"] = p.tolist()
        if m in ("MLP", "GCN"):
            matrix = np.array(
                next(
                    r["confusion"]
                    for r in runs["public"]
                    if r["model"] == m and r["model_seed"] == 0
                )
            )
            tables["by_topic"][m] = {
                "seed": 0,
                "confusion": matrix.tolist(),
                "accuracy": (matrix.diagonal() / matrix.sum(1)).tolist(),
            }
    for name, coords in np.load(work / "layouts.npz").items():
        arrays[f"layout_{name}"] = np.rint(coords * 32767).astype(int).tolist()
    runs["links"] = [
        json.loads((work / f"links-GCN-{s}.json").read_text()) for s in range(10)
    ]
    tables["links"] = {
        m: {k: spread([r["metrics"][m][k] for r in runs["links"]]) for k in metrics}
        for m, metrics in runs["links"][0]["metrics"].items()
    }
    link_arrays = np.load(work / "links-GCN-0.npz")
    arrays.update({k: v.tolist() for k, v in link_arrays.items()})
    hidden = link_arrays["hidden_links"]
    tables["recovery"] = {
        part: {f"top_{k}": int((rows[:, 3:].min(1) <= k).sum()) for k in (10, 50)}
        | {"links": len(rows)}
        for code, part in enumerate(("validation", "test"))
        for rows in [hidden[hidden[:, 2] == code]]
    }
    y = data.y.numpy()
    tables["example"] = finder_example(arrays)
    return {
        "schema": 1,
        "dataset": {
            "papers": len(y),
            "links": len(a) // 2,
            "entries": len(a),
            "features": data.num_features,
            "same_topic_fraction": float((y[a] == y[b]).mean()),
            "topics": TOPICS,
            "topic_counts": np.bincount(y).tolist(),
            "colors": COLORS,
            "marks": MARKS,
            "split_names": ["train", "validation", "test", "unused"],
            "split_counts": np.bincount(split).tolist(),
        },
        "settings": {
            "versions": {
                k: version(k)
                for k in (
                    "numpy",
                    "scipy",
                    "torch",
                    "torch-geometric",
                    "scikit-learn",
                    "matplotlib",
                )
            }
            | {"python": platform.python_version()},
            "device": "cpu",
            "threads_per_fit": 1,
            "export_seed": 0,
            "sd_ddof": 0,
            "node": {
                "hidden": 64,
                "gat_heads": 8,
                "gat_width": 8,
                "gat_lr": 0.005,
                "lr": 0.01,
                "dropout": 0.5,
                "gat_dropout": 0.6,
                "weight_decay": 0.0005,
                "epochs": 300,
                "patience": 50,
                "selection": "first maximum validation accuracy",
                "optimizer": "Adam",
                "normalization": "row sum",
            },
            "link": {
                "hidden": 128,
                "embedding": 64,
                "epochs": 200,
                "dropout": 0.5,
                "lr": 0.01,
                "validation_fraction": 0.05,
                "test_fraction": 0.10,
                "negative_ratio": 1,
                "selection": "first maximum validation ROC AUC",
            },
            "layouts": SETTINGS,
            "alignment": "centred similarity Procrustes, reflections allowed",
        },
        "tables": tables,
        "runs": runs,
        "arrays": arrays,
    }


def save(result):
    RESULT.parent.mkdir(exist_ok=True)
    RESULT.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n")
    with RESULT.with_name("runs.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(
            [
                "experiment",
                "model",
                "model_seed",
                "split_seed",
                "metric",
                "value",
                "device",
                "torch_version",
                "pyg_version",
                "settings_source",
            ]
        )
        for stage, rows in result["runs"].items():
            for row in rows:
                settings = result["settings"]
                section = "link" if stage == "links" else "node"
                environment = [
                    settings["device"],
                    settings["versions"]["torch"],
                    settings["versions"]["torch-geometric"],
                    f"{RESULT.name}#/settings/{section}",
                ]
                if stage == "links":
                    for m, metrics in row["metrics"].items():
                        for k, v in metrics.items():
                            writer.writerow(
                                [stage, m, row["seed"], row["seed"], k, v, *environment]
                            )
                else:
                    writer.writerow(
                        [
                            stage,
                            row["model"],
                            row["model_seed"],
                            row["split_seed"],
                            "accuracy",
                            row["accuracy"],
                            *environment,
                        ]
                    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--work", type=Path, default=CACHE / "runs")
    save(collect(parser.parse_args().work))
