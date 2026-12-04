# 守望电竞经理存档编辑器

用于编辑浏览器单机游戏的 `OWEM1.` 存档码。HTML 版和 iOS 版均可离线使用，编辑和压缩在本机完成。

## 下载与使用

- **HTML 版**。用 Chrome 或 Edge 打开下载的文件，粘贴存档码并点击「导入存档」。编辑完成后点击「导出存档码」，即可全选复制或保存为 TXT、DOCX。[下载单文件 HTML](https://github.com/NAM1B0/owem-save-editor/releases/latest/download/owem-save-editor.html)
- **iOS 版**。支持 iOS 16 及以上版本，可用 AltStore Classic 或 Sideloadly 签名侧载。打开应用后可以粘贴存档码或选取 TXT。编辑完成后点「导出」，可全选复制或分享 TXT、DOCX。[下载 iOS IPA](https://github.com/NAM1B0/owem-save-editor/releases/latest/download/owem-save-editor-ios-1.0.0.ipa)

## 离线使用与网络权限

本编辑器可完全离线使用。如果 iOS 弹出「允许使用 WLAN 与行动数据」的提示，请直接选择「不允许」。存档码的导入、修改、复制和文件导出均在本机完成，编辑器不会上传你的存档。

## 可修改内容

| 页面 | 可以修改的内容 |
| --- | --- |
| 基础修改 | 资金、战术点、四种物资、图池默契、团队默契、声望、签约选手士气、俱乐部与建筑等级 |
| 进阶修改 | 签约选手的六项能力、潜力、疲劳和年龄。潜力下限按位置权重计算并向上取整 |
| 英雄熟练度 | 按选手与英雄编辑，支持最多 14 位小数的直接输入。HTML 版可按位置筛选，iOS 版可搜索英雄 |

编辑器沿用原始存档的 Gzip 压缩参数。没有改动的 JSON 数字保留原始文本精度，再次在游戏里保存时的精度取决于游戏本身。

## 构建 HTML 版

在仓库根目录执行：

```sh
python 存档编辑器源码/build.py
```

输出为 `守望电竞经理_存档编辑器.html`。构建使用 Python 标准库，压缩库和头像素材已包含在仓库中。

## 许可与素材

本项目原创代码采用 [MIT 许可证](LICENSE)。第三方压缩库和英雄美术的归属及适用范围见[第三方说明](THIRD_PARTY_NOTICES.md)。
