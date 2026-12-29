"""Train independent runs on the CPU and keep intermediates outside the repository."""

import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from .graph import CACHE, MODELS, graph


def run_job(job):
    kind, name, seed, folder = job
    data = graph()
    if kind == "links":
        from .links import fit_links

        record, arrays = fit_links(data, seed)
    else:
        from .nodes import fit

        record, probs, hidden = fit(
            data,
            name,
            seed if kind == "public" else 0,
            seed if kind == "random" else None,
        )
        arrays = (
            {"probabilities": probs, "hidden": hidden}
            if kind == "public" and seed == 0
            else {}
        )
    stem = folder / f"{kind}-{name}-{seed}"
    if arrays:
        np.savez(stem.with_suffix(".npz"), **arrays)
    stem.with_suffix(".json").write_text(json.dumps(record, indent=2) + "\n")
    print(stem.name, "complete", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--stage", choices=["all", "public", "random", "links"], default="all"
    )
    parser.add_argument("--models", nargs="+", choices=MODELS, default=MODELS)
    parser.add_argument(
        "--seeds", type=int, help="use the first N seeds for each stage"
    )
    parser.add_argument("--jobs", type=int, default=1)
    parser.add_argument("--work", type=Path, default=CACHE / "runs")
    args = parser.parse_args()
    graph()  # Download and process once before starting workers.
    args.work.mkdir(parents=True, exist_ok=True)
    jobs = []
    for stage, count in (("public", 20), ("random", 10), ("links", 10)):
        if args.stage in ("all", stage):
            jobs.extend(
                (stage, model, seed, args.work)
                for seed in range(args.seeds or count)
                for model in (["GCN"] if stage == "links" else args.models)
            )
    with ProcessPoolExecutor(args.jobs) as pool:
        list(pool.map(run_job, jobs))


if __name__ == "__main__":
    main()
