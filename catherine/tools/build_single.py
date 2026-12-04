# -*- coding: utf-8 -*-
"""
把网页打成一个自包含的 HTML 文件：dist/叶卡捷琳娜-加冕之前.html
样式、脚本、剧情数据全部内联，双击即可离线运行，也方便上传到任何静态托管。

运行：
    python tools/build_single.py
"""

import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")
DIST = os.path.join(ROOT, "dist")


def read(path):
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def main():
    html = read(os.path.join(WEB, "index.html"))
    css = read(os.path.join(WEB, "style.css"))
    app = read(os.path.join(WEB, "app.js"))
    story = read(os.path.join(ROOT, "data", "story.js"))
    stats = read(os.path.join(ROOT, "data", "stats.js"))

    html = html.replace('<link rel="stylesheet" href="style.css">', "<style>\n" + css + "\n</style>")

    scripts = (
        "<script>\n" + story + "\n</script>\n"
        "<script>\n" + stats + "\n</script>\n"
        "<script>\n" + app + "\n</script>"
    )
    html = re.sub(
        r'<script src="\.\./data/story\.js"></script>\s*'
        r'<script src="\.\./data/stats\.js"></script>\s*'
        r'<script src="app\.js"></script>',
        lambda m: scripts,
        html,
    )

    os.makedirs(DIST, exist_ok=True)
    out = os.path.join(DIST, "叶卡捷琳娜-加冕之前.html")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    print("written:", os.path.relpath(out, ROOT), f"({os.path.getsize(out) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()