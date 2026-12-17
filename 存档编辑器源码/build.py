"""Build the standalone editor. Pass --toy to also create the Toy upload ZIP."""
import argparse
import base64
import hashlib
import json
import re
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


def toy_page(page, modules):
    """Apply Toy's review requirements without changing standalone HTML or the IPA."""
    # Keep credits readable without sending the player to external sites.
    page = re.sub(r'<a href="https://[^"]+"[^>]*>([^<]+)</a>', r'\1', page)
    modules["ui.js"] = fill(modules["ui.js"],
        """source = el('a', '', '英雄头像来自《守望先锋》官网');
    source.href = 'https://ow.blizzard.cn/heroes/';
    source.target = '_blank';
    source.rel = 'noopener noreferrer';""",
        """source = el('span', '', '英雄头像来自《守望先锋》官网');""")
    page = fill(page, "自定义队名和简称须通过游戏的名称检测。检测暂不可用时，可以选择游戏预设。",
                "生成存档时，仅将自定义队名和简称提交给 B 站检测。请先登录 B 站，也可以直接选择预设队名。")
    page = fill(page, "在导入云存档码时需要联网，编辑器会向游戏云服务器取回存档。长存档码的导入、修改和导出不需要联网，均在本地完成。",
                "导入云码时，仅向原游戏云服务发送你填写的 10 位云码。长码导入、编辑和导出均在本地完成。自定义队名和简称由 B 站检测。")
    # Run after replacement confirmation with the exact, normalized values used
    # to create the save. Neither file import nor cloud import uses this path.
    generate = "loadCareer(create(settings, roster, seed));"
    modules["career.js"] = fill(modules["career.js"], generate,
        """if (!$('career-preset').value || !Object.hasOwn(presets, settings.name) ||
            presets[settings.name] !== settings.short) {
          await ToyInputSafety.checkTeam(settings.name, settings.short);
        }
        """ + generate)
    modules["toy-input.js"] = read("toy-input.js")
    return page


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
    retirement = read("assets/retirement.json").replace("<", "\\u003c")
    sponsors = json.dumps(json.loads(read("assets/sponsors.json")), ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    career_data = f'const RETIREMENT_DATA={retirement};\nconst SPONSOR_BRANDS={sponsors};\nconst PLAYER_HANDLES={names};\nconst CAREER_OPENING="{encoded}";'

    stylesheet = fill(read("style.css"), "/*__CAREER_CSS__*/", "\n".join(read(name) for name in ("career.css", "mode.css", "hero.css", "extension.css")))
    library = "/*\n" + read("assets/pako.LICENSE") + "\n*/\n" + read("assets/pako.min.js")
    modules = {name: read(name) for name in ("codec.js", "cloud.js", "model.js", "hero-rules.js", "career.js", "contracts.js", "contract-controls.js", "mode-rules.js", "squad.js", "squad-ui.js", "mode-ui.js", "hero-ui.js", "season.js", "signing.js", "recruitment.js", "sponsor.js", "retirement.js", "extension.js", "market.js", "ui.js", "toy-container.js")}
    if files is None:
        scripts = [library, catalog_script, career_data, *modules.values()]
        if any("</script" in code.lower() for code in scripts):
            raise ValueError("Embedded JavaScript contains a closing script tag")
        styles_tag = f"<style>{stylesheet}</style>"
        script_tags = [f"<script>{code}</script>" for code in scripts]
    else:
        page = toy_page(page, modules)
        css_url = add_asset(files, "editor.css", stylesheet.encode("utf-8"))
        library_url = add_asset(files, "pako.js", library.encode("utf-8"))
        catalog_url = add_asset(files, "heroes.js", catalog_script.encode("utf-8"))
        career_url = add_asset(files, "career-data.js", career_data.encode("utf-8"))
        app_url = add_asset(files, "editor.js", "\n".join(modules.values()).encode("utf-8"))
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


def build_toy(target):
    files = {}
    index = render_page(files).encode("utf-8")
    archive = BytesIO()
    with ZipFile(archive, "w") as package:
        package.writestr(ZipInfo("index.html"), index, compress_type=ZIP_DEFLATED)
        for name, data in sorted(files.items()):
            compression = ZIP_STORED if name.endswith(".webp") else ZIP_DEFLATED
            package.writestr(ZipInfo(name), data, compress_type=compression)
    write_output(target, archive.getvalue())


def build(include_toy=False):
    write_output(TARGET, render_page().encode("utf-8"))
    if include_toy:
        build_toy(TOY_ZIP)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--toy", action="store_true", help="also build the Toy upload ZIP")
    target.add_argument("--toy-only", type=Path, metavar="ZIP", help="only write the specified Toy ZIP")
    args = parser.parse_args()
    if args.toy_only is not None:
        build_toy(args.toy_only)
    else:
        build(args.toy)
