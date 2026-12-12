<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/posters/hero-overview-dark.svg" />
    <img src="docs/posters/hero-overview.svg" width="100%" alt="Flip Web App · 反转工作台：把外语社区直接变成桌面母语 App" />
  </picture>
</p>

<p align="center">选定海外社区 → 注入 12 语种口语互译与反劫持底座 → 一键生成 Mac / iPhone 独立桌面 App 与浏览器扩展。</p>

<p align="center">
  <strong><a href="#快速开始">快速开始 →</a></strong> ·
  <a href="#旗舰标杆反转x-pro">反转X Pro 旗舰版</a> ·
  <a href="#一键打包任意外语社区">一键打包任意平台</a> ·
  <a href="#六项实战防坑底座">工程防坑底座</a> ·
  <a href="#关于作者">关于作者</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-1A1A18.svg" alt="License: MIT" /></a>
  <a href="#一键打包任意外语社区"><img src="https://img.shields.io/badge/Targets-macOS_.app_%2F_iOS_.app_%2F_Chrome_MV3-1A1A18.svg" alt="Targets: macOS / iOS / Chrome" /></a>
  <a href="#作为-agent-skill-安装"><img src="https://img.shields.io/badge/Agent_Skill-Claude_Code_%C2%B7_Codex_%C2%B7_Antigravity-FFD23F.svg?labelColor=1A1A18" alt="Agent Skill" /></a>
</p>

## 为什么做这个工具

平时刷海外一手社区（X、Reddit、Hacker News、Product Hunt、Bluesky、Substack）时，传统翻译插件要么满嘴生硬的 AI 翻译腔，要么一刀切把所有语种写死全翻；而到了手机上，浏览器装不了扩展，简单拿网页套壳又会接连撞上 **Cloudflare 无限 `Verifying`、登录后重定向白屏、点一下就被 `Get the app` 踢回原版客户端** 等一堆暗坑。

**Flip Web App（反转工作台）** 把我们在深度改造「反转X」过程中踩通的全部交互和原生容器底座，整理成了一套**开箱即用的三端成品 ＋ 跨平台一键打包工厂**：

| 模块 | 你能直接拿到什么 |
|---|---|
| [1. 反转X Pro 旗舰版](#旗舰标杆反转x-pro) | 适配 X 最新无 `data-testid` 页面架构的 Chrome 扩展 ＋ iPhone 桌面独立 App：12 语种自由勾选、帖主国家归属地徽章、夜间防黑字、发送前地道中译英 |
| [2. 跨平台一键打包脚手架](#一键打包任意外语社区) | 内置 Reddit / HN / Product Hunt / Bluesky / Threads / Substack / GitHub 预设，3 秒编译出带反色图标的 **Mac 独立 `.app`**、**iPhone Xcode 工程**与 **Chrome 插件** |
| [3. Agent Skill 技能包](#作为-agent-skill-安装) | 装进 Claude Code / Codex / Antigravity 后，直接对 AI 说「帮我把某某网站打包成反转翻译桌面 App」，自动抓选择器并出齐三端安装包 |

---

## 旗舰标杆：反转X Pro

在 [@alchaincyf/flip-for-x](https://github.com/alchaincyf/flip-for-x) 的初代双向翻译思路上深度重构，补齐日常高频刷推的核心体验：

- **12 语种独立勾选＋一键「仅翻外语」**：支持独立开关 `中文→英`、`英语`、`日语`、`韩语`、`德语`、`法语`、`西语`、`葡语`、`土语`、`俄语`、`阿语`、`其他外语`。取消勾选任意语种，屏幕上已翻译的对应帖子秒级还原原文。
- **零翻译腔的圈内口语**：外语译中文保留 `agent`、`token`、`prompt`、`benchmark`、`workflow`、`API`、`repo`、`PR` 等高频英文技术词，全角标点，网络黑话按语境意译；写中文回复时一键转成地道英文发出。
- **帖主真实国家/地区归属地徽章**：在作者昵称旁展示官方账号所在地旗帜标签（如 `🇺🇸 美国`、`🇯🇵 日本`、`🇩🇪 德国`），本地缓存 30 天且低频限流，不打断时间线自动刷新。
- **特定账号看原文白名单**：在任意博主主页或悬浮资料卡点一下「`⇄ 这个账号的帖子都看原文`」，或在弹窗里直接粘贴主页链接即可加入白名单。
- **多模型自由切换＋零配置兜底**：支持 DeepSeek、Claude、OpenAI、Gemini 及任意 OpenAI 兼容接口（OpenRouter / 硅基流动 / 百炼 / 本地 Ollama）；未填 API Key 或接口异常时自动切回 Google 翻译零配置兜底。

---

## 一键打包任意外语社区

只需一行命令，就能把内置预设或任意自定义外语网站打包成桌面独立应用：

```bash
# 一键把 Hacker News 打包成 Mac 桌面独立 .app + iPhone 工程 + Chrome 插件
python3 skill/flip-web-app/scripts/scaffold_flip_app.py \
  --preset hn \
  --out ./dist/FlipHN \
  --build-mac
```

目前已内置预设：`reddit`、`hn`、`producthunt`、`bluesky`、`threads`、`substack`、`github`、`x`。如果是预设之外的任意网站，只需写一份 10 行的 `platform.json`，还可顺手传入 `--icon-from logo.png` 自动生成反转配色高清图标。

---

## 六项实战防坑底座

| 常见套壳与插件翻车点 | Flip Web App 的工程解法 |
|---|---|
| **夜间模式文字全黑看不见** | 实时解析页面背景明度（`luminance < 128`）并监听主题切换，深色背景强制锁定高对比浅色字 |
| **内嵌网页卡死 `Verifying...`** | 不篡改页面主世界 `window.fetch`、不伪造过时系统版本，脚本与原生 `URLSession` 跨域桥接全量隔离在 `WKContentWorld` 独立沙箱 |
| **iOS 登录成功瞬间变白屏** | 动态读取本机真实系统版本补齐 `Safari/604.1` 尾标，消除平台向无尾标容器下发 `x-safari-https://` 强制跳转导致的空白页，并接管 `WebContent` 内存回收自动重连 |
| **顶部黑条与网页白底割裂** | 网页背景色变化时实时通知原生宿主同步安全区/标题栏底色与状态栏深浅字色，视觉与原生 App 完全一致 |
| **点哪都被 `Get the app` 踢走** | 原生导航层拦截 `twitter://`、`reddit://`、`itms-apps://`、`*.app.link` 等唤醒劫持协议，配合 DOM 层自动隐藏导流横幅 |
| **原帖链接与「显示更多」失效** | 占位符无损映射原帖 `<a>` 标签、代码块与长帖展开按钮，原位克隆保留站内路由点击事件 |

---

## 快速开始

### 1. 电脑安装《反转X Pro》Chrome 扩展
1. 下载本仓库，Chrome 打开 `chrome://extensions` 并开启右上角**「开发者模式」**。
2. 点击**「加载已解压的扩展程序」**，选择 `examples/flip-for-x-pro/chrome-extension`。
3. 点击浏览器右上角白底黑 `𝕏` 图标即可自由勾选想翻译的语种（可在「翻译模型」页填入自己的 API Key，不填默认走免费 Google 通道）。

### 2. 手机安装《反转X Pro》到 iPhone 桌面
1. 用数据线或同一 Wi-Fi 连接已开启开发者模式的 iPhone，用 Xcode 打开 `examples/flip-for-x-pro/ios-app/FlipForX.xcodeproj`。
2. 在 `Signing & Capabilities` 中选择你自己的 Apple ID（Personal Team 免费签名即可），编译运行安装到手机（或双击 `examples/flip-for-x-pro/一键安装到iPhone.command`）。
3. 首次打开点 `Sign in` 登录一次账号即可永久保存，点左下角黄色 `⇄` 悬浮球随时开关 12 类翻译语种。

### 3. 作为 Agent Skill 安装
把 `skill/flip-web-app` 复制到你的全局技能目录即可在任意对话里一句话调用：

```bash
# Antigravity
cp -R skill/flip-web-app ~/.gemini/config/skills/

# Claude Code / Codex 通用技能目录
cp -R skill/flip-web-app ~/.agents/skills/
```

---

## 关于作者

<table>
  <tr>
    <td width="110" align="center" valign="middle">
      <img src="docs/assets/creator-avatar.png" width="84" height="84" alt="捏捏番茄" />
    </td>
    <td valign="middle">
      <strong>你好，我是捏捏番茄。</strong><br/>
      <sub><strong>全网 60 万订阅的创作者 · AI Builder</strong></sub><br/>
      <sub>从编剧、全栈开发到流量运营，再到 AI Builder。喜欢挑战新事物，也希望在 AI 时代和大家一起找到新乐趣。</sub><br/><br/>
      <a href="https://x.com/iamcora13"><img src="https://img.shields.io/badge/X_%2F_Twitter-%40iamcora13-1A1A18.svg" alt="X @iamcora13" /></a>
      <a href="https://www.xiaohongshu.com/user/profile/67952aba000000000e01356a"><img src="https://img.shields.io/badge/小红书-捏捏番茄-1A1A18.svg" alt="小红书" /></a>
      <a href="https://www.douyin.com/user/MS4wLjABAAAA8HEddoRiC7edoHeoDC48MvCoZuZMcY_EPjBv551akE8"><img src="https://img.shields.io/badge/抖音-捏捏番茄-1A1A18.svg" alt="抖音" /></a>
      <img src="https://img.shields.io/badge/视频号-捏捏番茄-EAE6DD.svg?labelColor=1A1A18" alt="视频号" />
      <a href="https://fawen.fun"><img src="https://img.shields.io/badge/代表作-写了就发_fawen.fun-FFD23F.svg?labelColor=1A1A18" alt="写了就发" /></a>
    </td>
    <td width="136" align="center" valign="middle">
      <img src="docs/assets/wechat-public-qr.jpg" width="102" alt="公众号：捏捏番茄AI" /><br/>
      <sub>公众号 / 贴图号<br/><strong>捏捏番茄AI</strong></sub>
    </td>
  </tr>
</table>

---

## 致谢与许可

- X 浏览器扩展的初代双向翻译灵感源自 [@alchaincyf/flip-for-x](https://github.com/alchaincyf/flip-for-x)（MIT License），特此致谢。
- 本仓库采用 [MIT License](LICENSE) 开源。
