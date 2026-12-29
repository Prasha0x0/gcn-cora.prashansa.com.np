"""Execute the distributed notebook in memory from the repository root."""

from pathlib import Path

import nbformat
from nbclient import NotebookClient

path = Path("notebooks/cora.ipynb")
nb = nbformat.read(path, as_version=4)
nbformat.validate(nb)
assert all(
    not c.outputs and c.execution_count is None
    for c in nb.cells
    if c.cell_type == "code"
)
NotebookClient(nb, timeout=240, kernel_name="python3").execute()
assert any(
    "image/png" in o.get("data", {}) for c in nb.cells for o in c.get("outputs", [])
)
print("Notebook executed and produced a figure.")
