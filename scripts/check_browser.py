"""Read every exported element in Chromium and compare it with the Python result."""

import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from cora_atlas.results import RESULT

root = Path("site/public/data")
result = json.loads(RESULT.read_text())
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get("CHROME_BIN"), args=["--disable-gpu"]
    )
    page = browser.new_page()

    def serve(route):
        name = route.request.url.rsplit("/", 1)[-1]
        if not name:
            route.fulfill(
                body="<title>Cora export check</title>", content_type="text/html"
            )
        elif name in ("manifest.json", "opening.bin", "lab.bin"):
            route.fulfill(path=root / name)
        else:
            route.abort()

    page.route("**/*", serve)
    page.goto("http://localhost/")
    checked = page.evaluate(
        """async (arrays) => {
        const manifest = await (await fetch('manifest.json')).json();
        const buffers = {};
        for (const file of Object.keys(manifest.files)) {
            buffers[file] = new DataView(await (await fetch(file)).arrayBuffer());
        }
        const reader = {'|u1':'getUint8', '<u2':'getUint16', '<i2':'getInt16','<f4':'getFloat32'};
        let checked = 0;
        for (const [name, a] of Object.entries(manifest.arrays)) {
            const expected = arrays[name].flat(Infinity);
            const width = Number(a.type.slice(-1));
            const count = a.shape.reduce((x,y) => x*y, 1);
            if (count !== expected.length) throw Error(name + ' length');
            const data = buffers[a.file];
            for (let i = 0; i < count; i++) {
                const value = data[reader[a.type]](a.offset + i*width, true);
                if (value !== expected[i]) throw Error(name + ' element ' + i);
            }
            checked += count;
        }
        return checked;
    }""",
        result["arrays"],
    )
    print(f"Chromium {browser.version}: {checked} values matched the result.")
    browser.close()
