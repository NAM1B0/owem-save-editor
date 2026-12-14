"""Build the standalone editor. Pass --toy to also create the Toy upload ZIP."""
import argparse
import base64
import hashlib
import json
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
TARGET = HERE.parent / "守望电竞经理_存档编辑器.html"
TOY_ZIP = HERE.parent / "outputs" / "守望电竞经理_存档编辑器_Toy.zip"


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def fill(page, marker, contents):
    if page.count(marker) != 1:
        raise ValueError("Missing or duplicate template marker: " + marker)
    return page.replace(marker, contents)


def add_asset(files, name, data):
    stem, extension = name.rsplit(".", 1)
    digest = hashlib.sha256(data).hexdigest()[:12]
    path = f"assets/{stem}.{digest}.{extension}"
    files[path] = data
    return "./" + path


def render_page(files=None):
    page = read("layout.html")
    for fragment in ("save-notices", "career-form", "career-replace"):
        marker = fragment.upper().replace("-", "_")
        page = fill(page, f"<!--__{marker}__-->", read(fragment + ".html").strip())
    page = fill(page, "__TOY_PACKAGE__", " data-toy-package" if files is not None else "")
    heroes = json.loads(read("assets/heroes.json"))
    if files is not None:
        for hero_id, hero in heroes.items():
            for kind in ("image", "cover"):
                if kind not in hero:
                    continue
                header, encoded = hero[kind].split(",", 1)
                if header != "data:image/webp;base64":
                    raise ValueError(f"Unexpected {kind} format for {hero_id}")
                image = base64.b64decode(encoded, validate=True)
                hero[kind] = add_asset(files, f"{hero_id}-{kind}.webp", image)

    for hero_id in ("winston", "tracer", "kiriko"):
        page = fill(page, f"__COVER_{hero_id.upper()}__", heroes[hero_id].pop("cover"))
    catalog = json.dumps(heroes, ensure_ascii=False, separators=(",", ":"))
    catalog_script = "const HERO_CATALOG=" + catalog.replace("<", "\\u003c") + ";"
    names = read("assets/player-handles.json").replace("<", "\\u003c")
    encoded = base64.b64encode((HERE / "assets/career-opening.json.gz").read_bytes()).decode("ascii")
    sponsors = json.dumps(json.loads(read("assets/sponsors.json")), ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    career_data = f'const SPONSOR_BRANDS={sponsors};\nconst PLAYER_HANDLES={names};\nconst CAREER_OPENING="{encoded}";'

    stylesheet = fill(read("style.css"), "/*__CAREER_CSS__*/", read("career.css").rstrip() + "\n" + read("mode.css"))
    library = "/*\n" + read("assets/pako.LICENSE") + "\n*/\n" + read("assets/pako.min.js")
    modules = [read(name) for name in ("codec.js", "cloud.js", "model.js", "career.js", "contracts.js", "contract-controls.js", "mode-rules.js", "squad.js", "squad-ui.js", "mode-ui.js", "ui.js", "toy-container.js")]
    if files is None:
        scripts = [library, catalog_script, career_data, *modules]
        if any("</script" in code.lower() for code in scripts):
            raise ValueError("Embedded JavaScript contains a closing script tag")
        styles_tag = f"<style>{stylesheet}</style>"
        script_tags = [f"<script>{code}</script>" for code in scripts]
    else:
        css_url = add_asset(files, "editor.css", stylesheet.encode("utf-8"))
        library_url = add_asset(files, "pako.js", library.encode("utf-8"))
        catalog_url = add_asset(files, "heroes.js", catalog_script.encode("utf-8"))
        career_url = add_asset(files, "career-data.js", career_data.encode("utf-8"))
        app_url = add_asset(files, "editor.js", "\n".join(modules).encode("utf-8"))
        styles_tag = f'<link rel="stylesheet" href="{css_url}">'
        script_tags = [f'<script defer src="{url}"></script>' for url in (library_url, catalog_url, career_url, app_url)]
    page = fill(page, "<!--__STYLES__-->", styles_tag)
    return fill(page, "<!--__SCRIPTS__-->", "\n".join(script_tags))


def write_output(target, data):
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=target.parent, delete=False) as temp:
        temp_path = Path(temp.name)
    try:
        temp_path.write_bytes(data)
        temp_path.replace(target)
    finally:
        temp_path.unlink(missing_ok=True)
    print(target, len(data))


def build(include_toy=False):
    write_output(TARGET, render_page().encode("utf-8"))
    if include_toy:
        files = {}
        index = render_page(files).encode("utf-8")
        archive = BytesIO()
        with ZipFile(archive, "w") as package:
            package.writestr(ZipInfo("index.html"), index, compress_type=ZIP_DEFLATED)
            for name, data in sorted(files.items()):
                compression = ZIP_STORED if name.endswith(".webp") else ZIP_DEFLATED
                package.writestr(ZipInfo(name), data, compress_type=compression)
        write_output(TOY_ZIP, archive.getvalue())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--toy", action="store_true", help="also build the Toy upload ZIP")
    build(parser.parse_args().toy)
