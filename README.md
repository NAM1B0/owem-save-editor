# 守望电竞经理存档编辑器

用于《守望先锋电竞经理》的存档编辑器，目前适配游戏 v0.14.68。可以导入游戏云码或 `OWEM1.` 长码，也可以从第一周创建新存档。

## 下载与使用

- **HTML 版**。用 Chrome 或 Edge 打开下载的文件，粘贴存档码并点击「导入存档」。编辑完成后点击「导出存档码」，即可全选复制或保存为 TXT、DOCX。[下载单文件 HTML](https://github.com/NAM1B0/owem-save-editor/releases/latest/download/owem-save-editor.html)
- **iOS 版**。支持 iOS 16 及以上版本，可用 AltStore Classic 或 Sideloadly 签名侧载。打开应用后可以粘贴存档码或选取 TXT。编辑完成后点「导出」，可全选复制或分享 TXT、DOCX。[前往发布页下载 iOS 版 IPA](https://github.com/NAM1B0/owem-save-editor/releases/latest)
- **B 站 Toy 版**。可直接在浏览器或 B 站 App 中使用。[打开存档编辑器](https://www.bilibili.com/toy/le5nbWXNYX)

## 离线使用与网络权限

先在游戏中为当前进度导出云码，再粘贴到编辑器。编辑器向原游戏云服务取回该次导出对应的长码。修改后，将导出的长码粘回游戏即可。旧档经原游戏整理后，部分早期邮件、生涯日志和比赛分图明细可能已被精简。

长码的导入、修改和导出都在本地完成。iOS 版首次打开时会尝试连接游戏云服务器。如果 iOS 弹出「允许使用 WLAN 与行动数据」的提示，请选择「允许」。

## 新建首周存档

选择经理生涯或传承挑战，再设置赛区、队名、队徽和初始资金。普通生涯可设置队徽星、本季目标、奖励档位和候选加码条款。传承挑战可选择代数、六项加成、三项挑战和老部下。老部下占一个名单位置。可以空队开局，也可以在选手市场预签选手。名单容量默认 8 人，可手动扩至 12 人。自由选手默认采用首周空队的直接签约年薪，已有合同的选手沿用原年薪，两者均可调整至 0–9999 万。每位选手可预签 1–99 年，默认 2 年，当前赛季算第一年。

两种生涯都可以在预签名单中逐人切换常规与对赌合同，也能将整份预签名单统一转为常规合同或对赌合同。转对赌时年薪减半并四舍五入，分成每人 20%，自开局日期生效。转常规时年薪翻倍，上限为 9999 万。转换保留合同年限，已是目标合同类型的选手保持原年薪。单独携带的老部下按游戏原有规则签约。

经理生涯开局选用「阵容换血」需要预签至少五人，默认以前五名为基准，可在预签名单中手动更换。移除基准选手后，按预签顺序自动补位。若预签人数不足五人，条款恢复为「无」。选用「薪资红线」后，增减预签选手或修改年薪时，预签年薪总额和薪资上限会实时更新。上限按预签年薪总额的 110% 四舍五入，最低 20 万。

## 可修改内容

| 页面 | 可以修改的内容 |
| --- | --- |
| 基础修改 | 资金、战术点、四种物资、仓库容量、图池默契、团队默契、声望、签约选手士气、俱乐部与建筑等级 |
| 进阶修改 | 签约选手的六项能力、潜力、疲劳、年龄、选手合同、对赌签约冷却、挂牌状态与买家报价，以及赞助合同。潜力下限按位置权重计算并向上取整 |
| 英雄熟练度 | 按选手与英雄编辑，支持最多 14 位小数的直接输入。HTML 版可按位置筛选，iOS 版可搜索英雄 |
| 模式专属修改 | 自动识别生涯类型。普通生涯可调整队徽星、主要目标、奖励难度和当季加码。传承挑战可调整加成、词条、任期和未领取的奖励，也能补签老部下 |

「不事买断」显示当前条款状态。传承点预估列出正赛资格和五年任期奖励，未达成时显示 +0。

四个页面各有「一键拉满」。基础页把仓库扩到每种 18 件，并把四种训练物资的库存各写入 9999。进阶页拉满签约选手的能力和潜力，将疲劳降到 0、年龄降到 1 岁，保留选手合同、挂牌和赞助合同。英雄页拉满所有签约选手的英雄池熟练度。模式页在普通生涯中将队徽星设为 99、奖励难度设为三档。在传承挑战中升满六项加成，若已有未领取的结算，则将奖励设为 99 点并同步明细。此操作无法撤销。

存档内容未改动时，直接导出会保留载入的长码，逐字符一致。修改后才重新压缩，未改动的 JSON 数字保留原始文本精度。

## 构建 HTML 版

在仓库根目录执行：

```sh
python 存档编辑器源码/build.py
```

输出为 `守望电竞经理_存档编辑器.html`。构建使用 Python 标准库，压缩库和头像素材已包含在仓库中。

## 构建 iOS 版

[iOS 源码](iOS存档编辑器/)包含 UIKit 应用入口、手机编辑界面、IPA 构建脚本和校验脚本。iOS 版复用仓库里的存档编解码器和游戏数据模型。

### macOS

安装包含 iOS SDK 的 [Xcode](https://developer.apple.com/xcode/) 和 Python 3。在仓库根目录执行以下命令。脚本会调用 Xcode 工具链生成 arm64 真机 IPA，并作临时签名。

```sh
xcrun --sdk iphoneos --show-sdk-path
python3 -m venv .venv
.venv/bin/python -m pip install Pillow
.venv/bin/python iOS存档编辑器/build_ios.py --out owem-save-editor-ios-1.0.5.ipa
.venv/bin/python iOS存档编辑器/verify_ipa.py owem-save-editor-ios-1.0.5.ipa
```

### Windows 交叉构建

准备 Python 3 和 iPhoneOS 设备 SDK。SDK 中的框架头文件和 `.tbd` 链接存根需要能在 Windows 上读取。1.0.5 使用 iPhoneOS 16.4 SDK、Zig 0.13.0、LLD 18.1.8 和 apple-codesign 0.29.0 构建。[Zig](https://ziglang.org/download/) · [LLD 文档](https://releases.llvm.org/18.1.8/tools/lld/docs/) · [apple-codesign](https://github.com/indygreg/apple-platform-rs/releases/tag/apple-codesign%2F0.29.0)

在仓库根目录运行下面的 PowerShell 命令，将工具和 SDK 路径改为本机实际路径。如果 LLVM 构建依赖额外的 DLL，也要让系统能找到这些 DLL。

```powershell
python -m venv .venv
& .\.venv\Scripts\python.exe -m pip install Pillow
& .\.venv\Scripts\python.exe iOS存档编辑器/build_ios.py `
  --sdk "C:\toolchains\iPhoneOS.sdk" `
  --zig "C:\toolchains\zig\zig.exe" `
  --ld64 "C:\toolchains\llvm\ld64.lld.exe" `
  --rcodesign "C:\toolchains\rcodesign.exe" `
  --out owem-save-editor-ios-1.0.5.ipa
& .\.venv\Scripts\python.exe iOS存档编辑器/verify_ipa.py owem-save-editor-ios-1.0.5.ipa
```

生成的 IPA 面向 iOS 16 及以上版本。安装时由 AltStore Classic 或 Sideloadly 使用你的 Apple 账号重新签名。

## 许可与素材

本项目原创代码采用 [MIT 许可证](LICENSE)。第三方压缩库和英雄美术的归属及适用范围见[第三方说明](THIRD_PARTY_NOTICES.md)。
