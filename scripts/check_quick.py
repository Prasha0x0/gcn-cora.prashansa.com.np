"""Check a freshly trained single-seed public run against its saved reference."""

import argparse
import json
from pathlib import Path

from cora_atlas.results import RESULT

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("work", type=Path)
work = parser.parse_args().work
reference = json.loads(RESULT.read_text())
for model in reference["tables"]["public"]:
    run = json.loads((work / f"public-{model}-0.json").read_text())
    expected = next(
        r
        for r in reference["runs"]["public"]
        if r["model"] == model and r["model_seed"] == 0
    )
    assert abs(run["accuracy"] - expected["accuracy"]) <= 0.015, model
    print(f"{model}: {run['accuracy']:.3f}")
