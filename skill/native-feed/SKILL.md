---
name: native-feed
description: >-
  母语刷（NativeFeed）：将任意海外或外语资讯/社区平台（如 X、Reddit、Hacker News、Product Hunt、Bluesky、Threads、Substack、GitHub Discussions 等）
  一键改造成自带「地道口语母语翻译＋12语种自由勾选＋作者白名单＋输入框一键中译英＋反色高清图标」的独立桌面 App（支持 Mac 电脑桌面独立 .app、iPhone 手机桌面独立 App 及 Chrome 浏览器插件三端输出）。
  当用户说「用母语刷打包这个网站」「把这个网站做成母语桌面App」「给某某平台做个同款母语刷/插件」「用 native-feed 打包」时使用。
---

# native-feed（母语刷）：任意外语社区一键打包桌面母语 App 工作流

把任意外语/多语种网站封装成**点开桌面图标就能像刷母语软件一样直接看、直接回**的独立客户端（Mac 桌面 `.app` / iPhone 桌面 `.app` / Chrome 扩展三端同源）。

## 核心设计铁律（实战沉淀的 6 条防坑底座）

脚手架 [scaffold_flip_app.py](./scripts/scaffold_flip_app.py) 已内置以下全部机制，适配新平台时**严禁破坏或回退**：

1. **地道口语互译 + 12 语种自由勾选（非死板机翻）**
   - 默认支持 `中文→英`、`英语`、`日语`、`韩语`、`德语`、`法语`、`西语`、`葡语`、`土语`、`俄语`、`阿语`、`其他外语` 12 类独立开关，附带一键 **「仅翻外语」「全选」「清空」**；取消勾选任意语种时，屏幕已译内容立即无损还原原文（`unrender`）。
   - 外语译中文保持科技/社区自然口语，保留 `agent / token / prompt / benchmark / workflow / API / repo / PR` 等高频英文术语与全角标点；内置 DeepSeek 极速通道（`deepseek-flash` ↔ `deepseek-chat` 自动回退）＋ Google 双通道兜底。
2. **无损 DOM 渲染与夜间模式防黑字**
   - 原帖链接、`@提及`、展开按钮全部克隆保留点击事件，译文末尾附 `⇄` 单帖看原文胶囊。
   - 实时计算页面背景明度（`lumOf(bg) < 128`），夜间模式强制浅色字兜底，杜绝黑底黑字。
3. **隔离沙箱注入（防 Cloudflare `Verifying...` 死循环）**
   - Mac / iPhone 原生端一律将脚本与 `xbtHttp` 跨域桥接挂载在 `WKContentWorld.world(name: "FlipIsolated")` 独立隔离世界，**严禁**往 `.page` 主世界注入 `fetch/XHR` 猴子补丁，**严禁**写死旧版系统的假 `customUserAgent`。
4. **动态真实 `Safari` 尾标（防登录后 `x-safari-https://` 白屏）**
   - 原生 `WKWebView` 必须读取本机真实 `ProcessInfo.processInfo.operatingSystemVersion`，设置 `cfg.applicationNameForUserAgent = "Version/\(major).\(minor) Mobile/15E148 Safari/604.1"`（iOS）或对应桌面尾标（macOS），防止平台登录后把无尾标容器 `302` 重定向至 `x-safari-https://` 造成白屏；同时实现 `webViewWebContentProcessDidTerminate` 自动重载。
5. **彻底拦截「Get the app / 在应用中打开」原生劫持**
   - 同时在 `WKNavigationDelegate` 层拦截平台私有唤醒协议（如 `reddit://`、`twitter://`、`bluesky://`、`itms-apps://`、`*.app.link`）并在登录收尾被拦截时自动回跳首页，配合 CSS/DOM 隐藏网页内导流横幅。
6. **顶部状态栏/标题栏与页面主题无缝同色 + 反转配色图标**
   - 网页背景色变化时通过 `xbtHttp` 的 `theme` 消息同步更新原生顶部安全区/标题栏底色与深浅色状态栏文字，消除顶部黑条割裂感；图标默认生成高辨识度的「反转配色」（如白底黑标）。

---

## 标准执行流程（4 步交付）

### 第 1 步：确认目标平台参数与端形态
1. 先查阅 [platform-presets.md](./references/platform-presets.md) 是否已有现成预设（已内置 `reddit`、`hn`、`producthunt`、`bluesky`、`threads`、`substack`、`github`、`x`）。
2. 若是预设之外的新网站：先用 `search_web` 或浏览器快速确认该网站的：
   - **首页 URL** 与**域名列表**（如 `www.reddit.com`、`old.reddit.com`）；
   - **正文选择器 `post_selector`**（帖子标题、正文段落、评论区文本节点，注意排除代码块 `pre, code` 与导航按钮）；
   - **作者选择器 `author_selector`**（用于「这个人的帖子都看原文」白名单）；
   - **输入框选择器 `editor_selector`**（默认 `textarea, [contenteditable="true"]` 即可覆盖绝大多数平台）；
   - **劫持协议 `block_schemes`**（该平台跳原生客户端的 URL Scheme）。
3. 确认用户需要的交付端：
   - **Mac 电脑桌面独立 `.app`**（默认编译到项目目录并可拷入 `/Applications` 或桌面）；
   - **iPhone 手机桌面独立 `.app`**（检测到已配对 iPhone 时直接用 `xcodebuild` + `xcrun devicectl` 无线签名安装）；
   - **Chrome 浏览器未打包插件**（`chrome-extension/` 目录）。
   - 若用户只说「打包成桌面 App」，可同时产出 **Mac 桌面 `.app` + iPhone 工程 + Chrome 插件**，让用户在电脑和手机桌面都能点开即用。

### 第 2 步：准备平台配置 JSON 与图标
在输出目录写一份 `platform.json`（也可直接传 `--preset <名称>` 使用内置预设）：

```json
{
  "app_name": "反转Reddit",
  "bundle_slug": "FlipReddit",
  "bundle_id": "com.flipwebapp.FlipReddit",
  "home_url": "https://www.reddit.com/",
  "hosts": ["reddit.com", "www.reddit.com", "sh.reddit.com"],
  "post_selector": "shreddit-post [slot='title'], shreddit-post [slot='text-body'] p, shreddit-comment [slot='comment'] p, [data-testid='post-title'], .md p",
  "exclude_selector": "pre, code, nav, header, button, [data-xbt]",
  "author_selector": "a[href*='/user/']",
  "author_regex": "/user/([A-Za-z0-9_-]{2,32})",
  "block_schemes": ["reddit", "itms-apps", "itms-appss"],
  "icon_letter": "R",
  "icon_invert_from": ""
}
```
- 如果用户上传了原平台 logo 图片，把图片绝对路径填入 `icon_invert_from`，脚手架会自动对图片做色彩反转并生成全套圆角/方形高清图标；否则按 `icon_letter` 自动绘制白底黑字反转几何图标。

### 第 3 步：运行一键脚手架生成与编译
执行 [scaffold_flip_app.py](./scripts/scaffold_flip_app.py)：

```bash
python3 ~/.gemini/config/skills/native-feed/scripts/scaffold_flip_app.py \
  --config /path/to/platform.json \
  --out /path/to/output_dir \
  --build-mac
```

- `--build-mac`：调用本机 `swiftc` 与 `iconutil` 直接在输出目录生成免 Xcode 依赖、原生 Apple Silicon 的 **`<app_name>.app`**（3 秒编译完成，双击即可在 Mac 独立窗口刷该平台）。
- 如需同步装到用户的 iPhone：
  1. **注意免费开发者签名额度**：Personal Team单台 iPhone 最多同时运行 **3 个** 免费签名 App。安装新 iPhone App 前先用 `xcrun devicectl device info apps --device <UUID>` 检查槽位。
  2. 运行生成目录内的 `一键安装到iPhone.command`（内部使用 `-derivedDataPath /tmp/...` 避开 Finder 扩展属性干扰，自动签名并无线推送）。

### 第 4 步：交付前必做校验
1. `node --check` 校验生成的 `userscript.user.js` 与 `chrome-extension/content.js` 零语法错误。
2. Mac `.app` 编译后用 `codesign --verify` 或直接检查 `Contents/MacOS/` 可执行文件与 `AppIcon.icns` 是否齐全。
3. iPhone 端若已连接真机并安装，确保登录态保留（覆盖安装不先卸载）、顶部状态栏底色与网页底色一致。
