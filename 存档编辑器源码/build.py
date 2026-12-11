"""Build the portable editor. All fonts are local fallbacks; no network is required."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
TARGET = HERE.parent / "守望电竞经理_存档编辑器.html"


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def build():
    page = read("layout.html")
    library = "/*\n" + read("assets/pako.LICENSE") + "\n*/\n" + read("assets/pako.min.js")
    heroes = json.loads(read("assets/heroes.json"))
    # Move the desktop cover images into the markup so they are available before JavaScript runs.
    covers = {
        "COVER_" + hero.upper(): heroes[hero].pop("cover")
        for hero in ("winston", "tracer", "kiriko")
    }
    sections = {
        **covers,
        "STYLE": read("style.css"),
        "PAKO": library,
        "HEROES": json.dumps(heroes, ensure_ascii=False, separators=(",", ":")),
        "CODEC": read("codec.js"),
        "MODEL": read("model.js"),
        "UI": read("ui.js"),
        "TOY_CONTAINER": read("toy-container.js"),
    }
    for key, contents in sections.items():
        marker = "/*__" + key + "__*/"
        if page.count(marker) != 1:
            raise ValueError("Missing or duplicate marker: " + key)
        if key != "STYLE" and "</script" in contents.lower():
            raise ValueError("Unexpected closing script tag in " + key)
        page = page.replace(marker, contents)
    TARGET.write_bytes(page.encode("utf-8"))
    print(TARGET, TARGET.stat().st_size)


if __name__ == "__main__":
    build()
