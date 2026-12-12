# 常用海外平台 DOM 选择器与防劫持预设清单

以下预设已内置于 `scripts/scaffold_flip_app.py`（可通过 `--preset <key>` 直接调用，也可在此基础上按目标网站最新 DOM 微调）：

## 1. `reddit`（Reddit 社区）
- **首页**：`https://www.reddit.com/`
- **域名**：`reddit.com`, `www.reddit.com`, `sh.reddit.com`, `old.reddit.com`
- **`post_selector`**：`shreddit-post [slot="title"], shreddit-post [slot="text-body"] p, shreddit-post [slot="text-body"] li, shreddit-comment [slot="comment"] p, shreddit-comment [slot="comment"] li, [data-testid="post-title"], .md p`
- **`author_selector`**：`a[href*="/user/"]`（正则 `/user/([A-Za-z0-9_-]{2,32})`）
- **`block_schemes`**：`reddit`, `itms-apps`, `itms-appss`
- **特别注意**：Reddit 手机网页端有大量 `shreddit-experience-tree` / `"Open in Reddit App"` 弹窗横幅，需在 `upsell_selectors` 中隐藏 `shreddit-async-loader[bundlename*="app_selector"], xpromo-app-selector, shreddit-experience-tree`。

## 2. `hn`（Hacker News）
- **首页**：`https://news.ycombinator.com/`
- **域名**：`news.ycombinator.com`
- **`post_selector`**：`.titleline > a, .commtext`
- **`author_selector`**：`a.hnuser`（正则 `user\?id=([A-Za-z0-9_-]+)`）
- **`block_schemes`**：`itms-apps`, `itms-appss`

## 3. `producthunt`（Product Hunt）
- **首页**：`https://www.producthunt.com/`
- **域名**：`producthunt.com`, `www.producthunt.com`
- **`post_selector`**：`[data-test^="post-item"] a[href^="/posts/"], [data-test="post-tagline"], [data-test="comment-body"] p, main article p`
- **`author_selector`**：`a[href^="/@"]`（正则 `/@([A-Za-z0-9_-]+)`）
- **`block_schemes`**：`producthunt`, `itms-apps`, `itms-appss`

## 4. `bluesky`（Bluesky）
- **首页**：`https://bsky.app/`
- **域名**：`bsky.app`
- **`post_selector`**：`[data-testid="postText"], [data-testid="profileHeaderDescription"]`
- **`author_selector`**：`a[href^="/profile/"]`（正则 `/profile/([A-Za-z0-9._-]+)`）
- **`block_schemes`**：`bluesky`, `bsky`, `itms-apps`, `itms-appss`

## 5. `threads`（Meta Threads）
- **首页**：`https://www.threads.net/`
- **域名**：`threads.net`, `www.threads.net`, `threads.com`, `www.threads.com`
- **`post_selector`**：`div[dir="auto"] > span[dir="auto"], article div[dir="auto"]`
- **`author_selector`**：`a[href^="/@"]`（正则 `/@([A-Za-z0-9._]+)`）
- **`block_schemes`**：`barcelona`, `instagram`, `itms-apps`, `itms-appss`

## 6. `substack`（Substack 专栏与 Notes）
- **首页**：`https://substack.com/home`
- **域名**：`substack.com`, `*.substack.com`
- **`post_selector`**：`.feed-item-body p, .post-preview-title, .post-preview-description, .available-content p, .body.markup p, .comment-body p`
- **`author_selector`**：`a[href*="substack.com/@"]`（正则 `/@([A-Za-z0-9_-]+)`）
- **`block_schemes`**：`substack`, `itms-apps`, `itms-appss`

## 7. `github`（GitHub Issues / Discussions / Trending）
- **首页**：`https://github.com/trending`
- **域名**：`github.com`
- **`post_selector`**：`article.Box-row > p, .markdown-body p, .markdown-body li, .js-issue-title`
- **`exclude_selector`**：`pre, code, .blob-code, .pl-s, nav, header, button, [data-xbt]`
- **`author_selector`**：`a.author`
- **`block_schemes`**：`github`, `itms-apps`

## 8. `x`（X / Twitter 基准版）
- **首页**：`https://x.com/home`
- **域名**：`x.com`, `twitter.com`
- **`post_selector`**：`[data-testid="tweetText"], article div[lang][dir="auto"], [data-testid="twitter-article-title"]`
- **`author_selector`**：`[data-testid="User-Name"] a[href^="/"], [id$="-author"] a[href^="/"]`
- **`block_schemes`**：`twitter`, `x`, `itms-apps`, `itms-appss`
