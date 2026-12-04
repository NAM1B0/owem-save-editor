"""Build the portable editor. All fonts are local fallbacks; no network is required."""
from pathlib import Path

HERE = Path(__file__).resolve().parent
TARGET = HERE.parent / "守望电竞经理_存档编辑器.html"


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def build():
    page = read("layout.html")
    library = "/*\n" + read("assets/pako.LICENSE") + "\n*/\n" + read("assets/pako.min.js")
    sections = {
        "STYLE": read("style.css"),
        "PAKO": library,
        "HEROES": read("assets/heroes.json"),
        "CODEC": read("codec.js"),
        "MODEL": read("model.js"),
        "UI": read("ui.js"),
    }
    for key, contents in sections.items():
        marker = "/*__" + key + "__*/"
        if page.count(marker) != 1:
            raise ValueError("Missing or duplicate marker: " + key)
        if key != "STYLE" and "</script" in contents.lower():
            raise ValueError("Unexpected closing script tag in " + key)
        page = page.replace(marker, contents)
    TARGET.write_text(page, encoding="utf-8")
    print(TARGET, TARGET.stat().st_size)


if __name__ == "__main__":
    build()
