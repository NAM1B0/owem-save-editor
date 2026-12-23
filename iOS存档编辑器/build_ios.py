"""Build a device IPA for personal re-signing. No signing identity or account is embedded."""
import argparse
import base64
import hashlib
import json
import os
import plistlib
import re
import stat
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
DESKTOP = HERE.parent / "存档编辑器源码"
BUNDLE_ID = "io.github.nam1b0.owemsaveeditor"
EXECUTABLE = "OWEMEditor"
VERSION = "1.0.10"
BUILD_NUMBER = "28"
FRAMEWORKS = ("UIKit", "Foundation", "WebKit", "UniformTypeIdentifiers", "CoreGraphics")


def mobile_web():
    def read(path):
        return path.read_text(encoding="utf-8")
    raw = read(HERE / "phone.html")
    for fragment in ("save-notices", "career-form", "career-replace"):
        marker = "<!--__" + fragment.upper().replace("-", "_") + "__-->"
        if raw.count(marker) != 1:
            raise ValueError("Missing shared template: " + fragment)
        raw = raw.replace(marker, read(DESKTOP / (fragment + ".html")).strip())
    handles = read(DESKTOP / "assets/player-handles.json").replace("<", "\\u003c")
    retirement = read(DESKTOP / "assets/retirement.json").replace("<", "\\u003c")
    sponsors = json.dumps(json.loads(read(DESKTOP / "assets/sponsors.json")), ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    opening = base64.b64encode((DESKTOP / "assets/career-opening.json.gz").read_bytes()).decode("ascii")
    for key, body in {
        "STYLE": "\n".join(read(p) for p in (DESKTOP / "career.css", HERE / "phone.css", DESKTOP / "mode.css", DESKTOP / "hero.css", DESKTOP / "extension.css")), "PHONE": read(HERE / "phone.js"),
        "CLOUD": read(DESKTOP / "cloud.js"), "CAREER": read(DESKTOP / "career.js"),
        "CAREER_DATA": f'const RETIREMENT_DATA={retirement};\nconst SPONSOR_BRANDS={sponsors};\nconst PLAYER_HANDLES={handles};\nconst CAREER_OPENING="{opening}";',
        "PAKO": "/*\n" + read(DESKTOP / "assets/pako.LICENSE") + "\n*/\n" + read(DESKTOP / "assets/pako.min.js"),
        "HEROES": read(DESKTOP / "assets/heroes.json"), "CODEC": read(DESKTOP / "codec.js"),
        "CONTRACTS": "\n".join(read(DESKTOP / filename) for filename in (
            "hero-rules.js", "contracts.js", "contract-controls.js", "mode-rules.js", "squad.js", "squad-ui.js", "mode-ui.js", "hero-ui.js", "season.js", "signing.js", "recruitment.js", "sponsor.js", "retirement.js", "extension.js", "market.js")),
        "MODEL": read(DESKTOP / "model.js")
    }.items():
        marker = "/*__" + key + "__*/"
        if raw.count(marker) != 1 or (key != "STYLE" and "</script" in body.lower()):
            raise ValueError("Invalid HTML build marker: " + key)
        raw = raw.replace(marker, body)
    return raw


def icons(app):
    master = Image.new("RGB", (1024, 1024), "#223750")
    draw = ImageDraw.Draw(master)
    for color, points in [
        ("#ffb545", [(13,10),(38,10),(33,17),(9,17)]),
        ("#ffb545", [(34,20),(41,20),(24,42),(16,42)]),
        ("white", [(12,20),(29,20),(24,27),(8,27)]),
        ("white", [(11,30),(21,30),(17,36),(7,36)])
    ]:
        draw.polygon([(round(x*1024/50),round(y*1024/50)) for x,y in points], fill=color)
    by_size = {20:(1,2,3),29:(1,2,3),40:(1,2,3),60:(2,3),76:(1,2),83.5:(2,)}
    resize_filter = getattr(Image, "Resampling", Image).LANCZOS
    for size, scales in by_size.items():
        for scale in scales:
            n = round(size*scale)
            suffix = "" if scale == 1 else f"@{scale}x"
            master.resize((n,n), resize_filter).save(app / f"AppIcon{size}x{size}{suffix}.png")


def info(sdk_name):
    def primary(sizes):
        return {"CFBundlePrimaryIcon":{"CFBundleIconFiles":[f"AppIcon{size}x{size}" for size in sizes],
                                      "UIPrerenderedIcon":True}}
    orientations = ["UIInterfaceOrientationPortrait","UIInterfaceOrientationLandscapeLeft","UIInterfaceOrientationLandscapeRight"]
    return {
        "CFBundleDevelopmentRegion":"zh_CN", "CFBundleLocalizations":["zh-Hans"],
        "CFBundleDisplayName":"存档编辑器","CFBundleExecutable":EXECUTABLE,"CFBundleIdentifier":BUNDLE_ID,
        "CFBundleInfoDictionaryVersion":"6.0","CFBundleName":"OWEM Editor","CFBundlePackageType":"APPL",
        "CFBundleShortVersionString":VERSION,"CFBundleVersion":BUILD_NUMBER,"CFBundleSupportedPlatforms":["iPhoneOS"],
        "MinimumOSVersion":"16.0","DTPlatformName":"iphoneos","DTSDKName":sdk_name,"LSRequiresIPhoneOS":True,
        "UIDeviceFamily":[1,2],"UIRequiredDeviceCapabilities":["arm64"],"UILaunchScreen":{},
        "UISupportedInterfaceOrientations":orientations,"UISupportedInterfaceOrientations~ipad":orientations+["UIInterfaceOrientationPortraitUpsideDown"],
        "CFBundleIcons":primary((60,40,29,20)),"CFBundleIcons~ipad":primary((83.5,76,40,29,20)),
        "UIApplicationSupportsIndirectInputEvents":True,
        "UIApplicationSceneManifest":{"UIApplicationSupportsMultipleScenes":False,"UISceneConfigurations":{
            "UIWindowSceneSessionRoleApplication":[{"UISceneConfigurationName":"Editor","UISceneClassName":"UIWindowScene","UISceneDelegateClassName":"OWSceneDelegate"}]}}
    }


def run(args, work=None):
    subprocess.run([str(x) for x in args], cwd=work, check=True)


def compile_executable(args, work, app):
    if args.sdk:
        sdk = args.sdk.resolve()
    elif sys.platform == "darwin":
        sdk = Path(subprocess.check_output(["xcrun","--sdk","iphoneos","--show-sdk-path"], text=True).strip())
    else:
        raise SystemExit("Supply --sdk, --zig, --ld64 and --rcodesign for a Windows cross-build.")
    settings = json.loads((sdk / "SDKSettings.json").read_text(encoding="utf-8"))
    canonical = settings["CanonicalName"]
    if not canonical.startswith("iphoneos"):
        raise ValueError("A physical iPhoneOS SDK is required.")
    opts = ["-target","arm64-apple-ios16.0","-isysroot",sdk,"-DUSE_UIKIT_PUBLIC_HEADERS=1","-fno-modules",
            "-fobjc-arc","-fblocks","-Oz","-Werror=unguarded-availability-new"]
    frameworks = [a for f in FRAMEWORKS for a in ("-framework",f)]
    if args.zig:
        zig = args.zig.resolve()
        run([zig,"clang",*opts,"-isystem",zig.parent/"lib/include","-c",HERE/"Main.m","-o",work/"host.o"],work)
        if not args.ld64:
            raise SystemExit("Supply the LLVM Mach-O linker with --ld64.")
        run([args.ld64,"-arch","arm64","-platform_version","ios","16.0",canonical[len("iphoneos"):],
             "-syslibroot",sdk,"-L",sdk/"usr/lib","-F",sdk/"System/Library/Frameworks",
             "-headerpad","0x1000","-adhoc_codesign","-o",app/EXECUTABLE,work/"host.o",
             *frameworks,"-lobjc","-lSystem"],work)
    else:
        run(["xcrun","--sdk","iphoneos","clang",*opts,HERE/"Main.m",*frameworks,
             "-Wl,-headerpad,0x1000","-o",app/EXECUTABLE],work)
    return canonical


def protect_published_ipa(destination):
    if not destination.exists():
        return
    # Keep the workspace release and its archived GitHub asset intact.
    name = re.fullmatch(r"(?:守望电竞经理_存档编辑器_iOS_|owem-save-editor-ios-)(\d+\.\d+\.\d+)\.ipa",
                        destination.name, re.IGNORECASE)
    if not name:
        return
    version = name[1]
    archive = HERE.parent / "outputs" / ("GitHub_v" + version) / f"owem-save-editor-ios-{version}.ipa"
    if version != VERSION or archive.is_file():
        raise SystemExit(f"保留已有的 {version} 安装包。请使用当前未发布版本的文件名。")


def package(app, destination):
    # iOS installers inspect UNIX executable permissions even for archives assembled on Windows.
    destination.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=destination.stem+"-", suffix=".tmp", dir=destination.parent)
    os.close(fd)
    try:
        with zipfile.ZipFile(temporary,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
            prefix = "Payload/" + app.name + "/"
            dirs = ["Payload/", prefix]
            dirs.extend(prefix + p.relative_to(app).as_posix() + "/" for p in sorted(app.rglob("*")) if p.is_dir())
            for folder in dirs:
                item = zipfile.ZipInfo(folder,date_time=(2026,1,1,0,0,0))
                item.create_system = 3
                item.external_attr = ((stat.S_IFDIR | 0o755) << 16) | 0x10
                z.writestr(item,b"",compress_type=zipfile.ZIP_STORED)
            for p in sorted(app.rglob("*")):
                if not p.is_file():
                    continue
                dest = prefix + p.relative_to(app).as_posix()
                item = zipfile.ZipInfo(dest,date_time=(2026,1,1,0,0,0))
                item.create_system = 3
                item.external_attr = (stat.S_IFREG | (0o755 if p == app/EXECUTABLE else 0o644)) << 16
                z.writestr(item,p.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
        protect_published_ipa(destination)
        os.replace(temporary,destination)
    finally:
        Path(temporary).unlink(missing_ok=True)


def build(args, work):
    protect_published_ipa(args.out)
    if f'name="application-version" content="{VERSION}"' not in (DESKTOP / "layout.html").read_text(encoding="utf-8"):
        raise SystemExit("请同步 HTML、Toy 和 iOS 的编辑器版本号。")
    app = work / (EXECUTABLE+".app")
    app.mkdir()
    (app/"Web").mkdir()
    (app/"Web/editor.html").write_bytes(mobile_web().encode("utf-8"))
    icons(app)
    notices = ("英雄头像及相关美术归原权利人所有，来源 https://ow.blizzard.cn/heroes/ 。\n"
               "本应用是独立开发的 OWEM1 存档工具。\n\npako 2.1.0\n" +
               (DESKTOP/"assets/pako.LICENSE").read_text(encoding="utf-8"))
    (app/"ThirdPartyNotices.txt").write_text(notices,encoding="utf-8")
    sdk_name = compile_executable(args,work,app)
    (app/"Info.plist").write_bytes(plistlib.dumps(info(sdk_name),fmt=plistlib.FMT_BINARY))
    if args.rcodesign:
        run([args.rcodesign,"sign","--digest","sha256","--timestamp-url","none",app],work)
    elif sys.platform == "darwin":
        run(["/usr/bin/codesign","--force","--sign","-","--timestamp=none",app],work)
    else:
        raise SystemExit("An ad-hoc bundle signing tool is required.")
    package(app,args.out)
    print(args.out.resolve(), args.out.stat().st_size, hashlib.sha256(args.out.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for opt in ("sdk","zig","ld64","rcodesign","work"):
        parser.add_argument("--"+opt,type=Path)
    parser.add_argument("--out",type=Path,default=HERE.parent/f"守望电竞经理_存档编辑器_iOS_{VERSION}.ipa")
    args = parser.parse_args()
    if args.work:
        args.work.mkdir(parents=True,exist_ok=False)
        build(args,args.work.resolve())
    else:
        with tempfile.TemporaryDirectory(prefix="owem-ipa-") as tmp:
            build(args,Path(tmp))

