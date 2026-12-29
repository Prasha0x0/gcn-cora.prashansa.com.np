import csv
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
import pytest

from cora_atlas.export_site import export
from cora_atlas.graph import COUNTS, MODELS, TOPICS, graph, masks
from cora_atlas.links import negative_ids, split_edges
from cora_atlas.results import RESULT


@pytest.fixture(scope="module")
def result():
    return json.loads(RESULT.read_text())


@pytest.fixture(scope="module")
def data():
    return graph()


def test_graph_and_masks(data):
    assert (data.num_nodes, data.num_edges, data.num_features) == (2708, 10556, 1433)
    assert list(zip(TOPICS, np.bincount(data.y), strict=False)) == [
        ("Theory", 351),
        ("Reinforcement_Learning", 217),
        ("Genetic_Algorithms", 418),
        ("Neural_Networks", 818),
        ("Probabilistic_Methods", 426),
        ("Case_Based", 298),
        ("Rule_Learning", 180),
    ]
    selections = set()
    for seed in [None, *range(10)]:
        train, val, test = masks(data, seed)
        assert [int(x.sum()) for x in (train, val, test)] == [140, 500, 1000]
        assert not ((train & val) | (val & test) | (train & test)).any()
        assert np.all(np.bincount(data.y[train]) == 20)
        selections.add(train.numpy().tobytes())
    assert len(selections) == 11


def test_classifiers(result):
    a, tables = result["arrays"], result["tables"]
    truth = np.array(a["topic"])
    test = np.array(a["split"]) == 2
    assert np.bincount(truth).tolist() == COUNTS
    for name, historical in zip(MODELS, [0.5818, 0.8266, 0.8064, 0.8218], strict=False):
        for stage, n in [("public", 20), ("random", 10)]:
            rows = [r for r in result["runs"][stage] if r["model"] == name]
            assert len(rows) == n
            acc = np.array([r["accuracy"] for r in rows])
            assert tables[stage][name] == {"mean": acc.mean(), "sd": acc.std()}
            if stage == "public":
                assert abs(acc[:5].mean() - historical) < 0.015
                assert abs(acc.mean() - historical) < 0.015
        prob = np.array(a[name + "_probability"])
        assert np.allclose(prob.sum(1), 1) and np.all(prob >= 0)
        pred = np.argmax(prob, axis=1)
        assert pred.tolist() == a[name + "_prediction"]
        row = next(
            r
            for r in result["runs"]["public"]
            if r["model"] == name and r["model_seed"] == 0
        )
        assert (pred[test] == truth[test]).mean() == row["accuracy"]
        cm = np.bincount(truth[test] * 7 + pred[test], minlength=49).reshape(7, 7)
        assert cm.tolist() == row["confusion"]
        if name in ("MLP", "GCN"):
            topic_table = tables["by_topic"][name]
            assert topic_table["confusion"] == cm.tolist()
            np.testing.assert_allclose(
                topic_table["accuracy"], cm.diagonal() / cm.sum(1)
            )


def test_link_splits(data, result):
    for seed in range(10):
        tr, v, t, vn, tn, known = split_edges(data, seed)
        assert (
            len(set(np.r_[tr, v, t])) == len(tr) + len(v) + len(t) == len(known) == 5278
        )
        assert len(v) == len(vn) == 263 and len(t) == len(tn) == 527
        assert len(set(np.r_[vn, tn])) == 790 and set(np.r_[vn, tn]).isdisjoint(known)
        excluded = known | set(vn) | set(tn)
        neg = negative_ids(
            np.random.default_rng([seed, 1]), data.num_nodes, excluded, len(tr)
        )
        assert len(set(neg)) == len(tr) and set(neg).isdisjoint(excluded)
    rows = result["runs"]["links"]
    assert [row["seed"] for row in rows] == list(range(10))
    for model, metrics in result["tables"]["links"].items():
        for metric, stats in metrics.items():
            values = [r["metrics"][model][metric] for r in rows]
            assert stats == {"mean": np.mean(values), "sd": np.std(values)}


def test_graph_export(data, result):
    arr = result["arrays"]
    n = data.num_nodes
    _tr, v, t, _, _, known = split_edges(data, 0)
    assert arr["topic"] == data.y.tolist()
    split = np.full(n, 3)
    for code, mask in enumerate(masks(data)):
        split[mask.numpy()] = code
    assert split.tolist() == arr["split"]
    edges = set(map(tuple, data.edge_index.T.tolist()))
    assert len(edges) == 2 * len(known)
    for i, (lo, hi) in enumerate(zip(arr["offsets"], arr["offsets"][1:], strict=False)):
        neighbours = arr["neighbours"][lo:hi]
        assert len(neighbours) == len(set(neighbours)) == arr["degree"][i]
        assert all((i, j) in edges and (j, i) in edges for j in neighbours)
        sug = arr["suggestions"][i]
        assert len(set(sug)) == 5 and i not in sug and set(sug).isdisjoint(neighbours)
    assert arr["offsets"][0] == 0 and arr["offsets"][-1] == len(edges)
    h = np.array(arr["hidden_links"])
    for code, ids in enumerate((v, t)):
        rows = h[h[:, 2] == code]
        assert set(rows[:, 0] * n + rows[:, 1]) == set(ids)
        assert np.all((rows[:, 3:] >= 1) & (rows[:, 3:] < n))
        for k in (10, 50):
            assert (
                result["tables"]["recovery"][["validation", "test"][code]][f"top_{k}"]
                == (rows[:, 3:].min(1) <= k).sum()
            )
    w, g = (np.asarray(arr["layout_" + key]) / 32767 for key in ("words", "graph"))
    assert w.shape == g.shape == (n, 3) and np.ptp(w, axis=0).min() > 0.1
    # Centring, fitted scale and orthogonal alignment imply these normal equations.
    np.testing.assert_allclose(g.mean(0), 0, atol=2e-6)
    np.testing.assert_allclose(w.T @ g, g.T @ w, atol=0.001)
    assert abs((g * (w - g)).sum()) < 0.003


def test_derived_files(result, tmp_path):
    export(result, tmp_path)
    for p in tmp_path.rglob("*"):
        if p.is_file():
            assert (
                p.read_bytes() == (Path("site") / p.relative_to(tmp_path)).read_bytes()
            )
    public = Path("site/public/data")
    manifest = json.loads((public / "manifest.json").read_text())
    for k, entry in manifest["arrays"].items():
        dt = np.dtype(entry["type"])
        buf = (public / entry["file"]).read_bytes()
        a = np.frombuffer(
            buf, dtype=dt, offset=entry["offset"], count=np.prod(entry["shape"])
        ).reshape(entry["shape"])
        assert hashlib.sha256(a.tobytes()).hexdigest() == entry["sha256"]
        np.testing.assert_array_equal(a, result["arrays"][k])
    size = sum(
        len(gzip.compress(p.read_bytes()))
        for p in [
            public / "opening.bin",
            public / "manifest.json",
            Path("site/src/data/experiment.json"),
        ]
    )
    assert size < 400_000
    with RESULT.with_name("runs.csv").open() as f:
        rows = list(csv.DictReader(f))
    expected = []
    for stage, records in result["runs"].items():
        for r in records:
            if stage == "links":
                expected.extend(
                    (stage, m, r["seed"], r["seed"], k, v)
                    for m, met in r["metrics"].items()
                    for k, v in met.items()
                )
            else:
                expected.append(
                    (
                        stage,
                        r["model"],
                        r["model_seed"],
                        r["split_seed"],
                        "accuracy",
                        r["accuracy"],
                    )
                )
    for row in rows:
        section = "link" if row["experiment"] == "links" else "node"
        assert row["settings_source"] == f"{RESULT.name}#/settings/{section}"
        assert row["torch_version"] == result["settings"]["versions"]["torch"]
        assert row["pyg_version"] == result["settings"]["versions"]["torch-geometric"]
        assert row["device"] == result["settings"]["device"]
    score_keys = ("experiment", "model", "model_seed", "split_seed", "metric", "value")
    assert [tuple(r[key] for key in score_keys) for r in rows] == [
        tuple("" if x is None else str(x) for x in rec) for rec in expected
    ]


def test_readme(result):
    from cora_atlas.readme import render

    assert Path("README.md").read_text() == render(result)


def test_rankings_use_different_candidate_sets():
    import torch

    from cora_atlas.links import rankings

    # Collinear vectors give a known descending order; equal scores use paper index.
    z = torch.tensor([[1.0], [7.0], [7.0], [5.0], [4.0], [3.0], [2.0], [1.0], [0.5]])
    n = len(z)
    train, val, test = (np.array([k]) for k in (1, 2, 3))
    output = rankings(z, n, train, val, test, {1, 2, 3})
    assert output["suggestions"][0].tolist() == [4, 5, 6, 7, 8]
    h = output["hidden_links"]
    assert h[:, 3].tolist() == [1, 2]
    assert h[:, 2].tolist() == [0, 1]


def test_figures_have_measured_content(result, tmp_path):
    from PIL import Image

    from cora_atlas.figures import figures

    figures(result, tmp_path)
    for path in tmp_path.glob("*.png"):
        with (
            Image.open(path) as fresh,
            Image.open(Path("figures") / path.name) as saved,
        ):
            assert fresh.size == saved.size
            assert saved.width > 1000 and saved.height >= 580
            pixels = np.asarray(saved.convert("RGB"))
            ink = np.array([13, 32, 52])
            assert (pixels != ink).any(axis=-1).mean() > 0.02
            if path.stem != "node_classification_comparison":
                # Every topic ink occurs, independent of the text rendered by the host.
                for color in result["dataset"]["colors"]:
                    rgb = bytes.fromhex(color[1:])
                    delta = np.abs(pixels.astype(int) - np.frombuffer(rgb, dtype="u1"))
                    assert (delta.max(axis=-1) < 40).sum() > 8
