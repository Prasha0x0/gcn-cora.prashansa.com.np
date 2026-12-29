"""Pack little-endian arrays. The opening and the on-demand lab load independently."""

import hashlib
import json
from pathlib import Path

import numpy as np

from .results import RESULT

TEXT = {
    "layout": "Both maps use the same 3D t-SNE settings. The graph map is turned and scaled to match the word map. Positions between the endpoints are an interpolation. Distances between far groups have no exact meaning.",
    "graph": "Two papers are linked by a citation. The graph records no direction.",
    "suggestions": "Suggested, not checked. Existing links and the paper itself are excluded.",
    "hidden_links": "Each row gives the two paper indices, split (0 validation, 1 test), and the one-based rank from each end. Ranks exclude the paper itself and its training neighbours. Count a link once when either end finds it.",
    "probability": "Softmax over the seven topics in label order. The probability beside an answer is the entry for the predicted topic.",
    "example": "The first test paper in index order that the MLP misses and the GCN gets right, with both shells occupied and 10 to 40 distinct other papers within two steps.",
    "limits": "Cora is small and old. Changing the labelled papers changes the measured accuracy. Balanced link tests make discovery look easier than searching all missing pairs.",
}


def write_json(path, obj):
    path.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")


def export(result, site=Path("site")):
    public = site / "public/data"
    info = site / "src/data"
    public.mkdir(parents=True, exist_ok=True)
    info.mkdir(parents=True, exist_ok=True)
    manifest = {"schema": 1, "byte_order": "little", "files": {}, "arrays": {}}
    buffers = {"opening.bin": bytearray(), "lab.bin": bytearray()}
    for name, values in result["arrays"].items():
        dtype, filename, scale = "<u2", "opening.bin", 1
        if name.endswith("_probability"):
            dtype, filename = "<f4", "lab.bin"
        elif name in ("hidden_links", "suggestions"):
            filename = "lab.bin"
        elif name.startswith("layout_"):
            dtype, scale = "<i2", 1 / 32767
        elif name.endswith("_prediction") or name in ("topic", "split"):
            dtype = "u1"
        arr = np.asarray(values, dtype=dtype)
        payload = arr.tobytes()
        buf = buffers[filename]
        buf.extend(bytes((-len(buf)) % arr.itemsize))
        manifest["arrays"][name] = {
            "name": name,
            "file": filename,
            "type": arr.dtype.str,
            "shape": list(arr.shape),
            "offset": len(buf),
            "scale": scale,
            "source": f"{RESULT.as_posix()}#/arrays/{name}",
            "sha256": hashlib.sha256(payload).hexdigest(),
        }
        buf.extend(payload)
    for filename, buf in buffers.items():
        (public / filename).write_bytes(buf)
        manifest["files"][filename] = {
            "bytes": len(buf),
            "sha256": hashlib.sha256(buf).hexdigest(),
        }
    write_json(public / "manifest.json", manifest)
    write_json(
        info / "experiment.json",
        {k: result[k] for k in ("schema", "dataset", "settings", "tables")}
        | {
            "seeds": {
                k: sorted(
                    {
                        r.get("split_seed")
                        if k == "random"
                        else r.get("model_seed", r.get("seed"))
                        for r in rows
                    }
                )
                for k, rows in result["runs"].items()
            },
            "text": TEXT,
        },
    )


if __name__ == "__main__":
    export(json.loads(RESULT.read_text()))
