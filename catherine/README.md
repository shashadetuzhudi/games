# 叶卡捷琳娜：加冕之前

> 八章，十二个抉择，十二种结局。
> 一个关于她怎么走到皇位上的历史推演故事。

![首页](docs/shot-home.png)

## 直接开始

| 方式 | 文件 | 说明 |
|---|---|---|
| 单文件版 | [`dist/叶卡捷琳娜-加冕之前.html`](dist/叶卡捷琳娜-加冕之前.html) | 样式、脚本、剧情数据全部内联，双击即玩 |
| 开发版 | [`web/index.html`](web/index.html) | 引用 `data/` 与 `web/`，改完刷新即见 |

都不需要服务器，不需要联网。

首页三个按钮：**开始游戏 / 分支图谱 / 结局图鉴**。有存档时多一个「继续上回」。

**操作**：点任意处翻页；`空格` / `回车` / `↓` / `→` 也可以；抉择时按 `1`—`4`。右上角「回顾」随时查看局势与十二次抉择的账。

## 规模

| 项 | 数量 |
|---|---:|
| 章 | 8 |
| 抉择点 | 12 |
| 屏 | 140 |
| 段落 | 316 |
| 正文（场景文本） | 9,902 字 |
| 连同选项、提示、结局 | 约 11,700 字 |
| 结局 | 12 |

## 改内容

内容只有一个源头：[`tools/content.py`](tools/content.py)。改完依次跑：

```bash
python tools/build.py           # 生成 data/ 与 web/ 所需数据
python tools/export_content.py  # 生成校对稿、总表、全文
python tools/build_single.py    # 生成 dist/ 单文件
```

## 校对材料

| 文件 | 用途 |
|---|---|
| [`docs/校对稿.html`](docs/校对稿.html) | 总表 + 全文，按章排版，可直接打印（A4 分页） |
| [`docs/章节内容总表.xlsx`](docs/章节内容总表.xlsx) | 三张表：总览 / 全文 / 结局，可筛选统计 |
| [`docs/全文.txt`](docs/全文.txt) | 纯文本全文，便于全文检索 |

## 目录

```
catherine/
├── README.md / 项目背景.md / 项目结果.md
├── data/          story.json / story.js / stats.json / stats.js
├── docs/          截图、校对稿、章节内容总表、全文.txt
├── dist/          单文件版 HTML
├── tools/         content.py（唯一内容源）/ build.py / export_content.py / build_single.py / sim.js
└── web/           index.html / style.css / app.js
```

## 版本说明

开发过程中迭代过四版：一屏一抉择 → 向下追加 → 翻页 + 箭头 → 首页精简。仓库只收录最终版，前三版未入库。

## 说明

历史推演故事，不是历史教科书。史实是骨架，对白、细节与个别配角为戏剧化处理。详见[项目背景](项目背景.md)。