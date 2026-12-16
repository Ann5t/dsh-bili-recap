# B 站视频回顾 · dsh-bili-recap

在 DeepSeek Harness 里发一条 B 站链接，先读一小段讲解。想看某个操作怎么做，展开那一节就能看截图，也可以直接跳回原片。

[安装](#安装) · [使用与排错](docs/guide.md) · [更新记录](CHANGELOG.md) · [English](README.en.md)

## 发一条链接试试

以 Chatchan 的 [TextFold 演示](https://www.bilibili.com/video/BV1JHJD6fEU8) 为例。视频接近五分钟，如果你只想知道「文字折叠」是什么，读到这里就够了。

> 作者拿出自己做的 TextFold：拖一下滑杆，满屏论文就被折成几张章节卡片，想细看还能对着原文展开、顺着证据追问；读完还可以把标注、问答和原文一起打包存走。

想看看滑杆拖到底会怎样？从 [00:35](https://www.bilibili.com/video/BV1JHJD6fEU8?t=35) 看原片，或在聊天里点 **查看完整图文**。下面是同一份回顾导出的离线页面，展开了第一节。

<img src="docs/preview-summary.png" alt="TextFold 图文回顾，含简述、原片时间链接和展开后的五级折叠演示" width="720">

## 安装

在 DeepSeek Harness 的 **插件 → 添加插件** 中粘贴以下地址。

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.3.4/dsh-bili-recap-0.3.4.tgz
```

1. 启用 **B站视频回顾**，确认版本为 `0.3.4`。升级后重启 Harness。通过源码安装的用户请更新原目录，避免安装两份。
2. 登录 DeepSeek，确认 Flash 可用。视频没有可用字幕时需要 DeepSeek ASR，可在 Harness 的语音输入设置里检查。看公开视频可以先不填 B 站 Cookie。
3. 新建会话，直接发送 `https://www.bilibili.com/video/BV1JHJD6fEU8`。Windows x64 首次需要 FFmpeg 时会自动下载并校验；其他平台请先安装 FFmpeg。

**费用提醒**　只发链接也会开始分析。默认一次生成完整图文，收起章节不会节省本次费用。单次预计新增费用超过 ¥1 时会先询问，实际费用可能高于估算。[费用怎么算？](docs/guide.md#费用与续接)

开发与实测环境为 Windows 桌面版 Harness `0.3.0-rc.2`，要求 DSH `^0.3.0-rc.2`、内置 Node.js 24 或更高版本。使用预构建包无需自行编译。

## 读完以后

- **追问某个细节**　在右侧图文里引用一张截图或一段文字，回到聊天里问「这里和上一步差在哪？」
- **换个会话接着用**　在左侧「B站视频」按标题、UP 主或 BV 号找回记录。也可以直接说「参考之前那条 TextFold 演示，解释它怎么保留原文」。
- **发给别人**　分享 `summary.html` 就能离线看图。想修改文字，使用 `summary.md` 并保留图片目录。手动修改 Markdown 不会同步改写 HTML。

## 哪些地方需要核对

插件优先读取字幕，必要时转写音频。遇到静音演示会改看画面。

**看到「仅据画面整理」时**，这次回顾没有核对语音。你仍能看截图、点时间回到原片。需要核对作者的原话时，重新发送链接即可重试语音处理，可能产生新费用。[了解视觉版与草稿恢复](docs/guide.md#为什么只拿到了视觉版)

热评和弹幕样本能帮忙理解笑点，但观众的猜测和纠错仍需核实。短暂出现的数字、小字和图表可能看错，重要结论请点时间链接回看。

仅支持账号有权观看的 B 站普通投稿。音频预处理和抽帧在本机完成，转写所需音频、分析用文字和截图会发送给 DeepSeek。不要在聊天或 Issue 里粘贴 Cookie。[数据、权限与故障排查](docs/guide.md)

## 开发

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

[贡献指南](CONTRIBUTING.md) · [设计记录](docs/adr) · [反馈问题](https://github.com/Ann5t/dsh-bili-recap/issues)

社区项目，与哔哩哔哩及 DeepSeek 官方无关联。采用 [MIT 许可](LICENSE)。感谢 [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect)、[marked](https://github.com/markedjs/marked) 和 [fflate](https://github.com/101arrowz/fflate)。
