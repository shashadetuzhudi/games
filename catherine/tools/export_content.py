# -*- coding: utf-8 -*-
"""
导出校对稿：
    docs/校对稿.html          可打印的全文（含每章体量统计）
    docs/章节内容总表.xlsx     总览 / 全文 / 结局 三张表
    docs/全文.txt             纯文本，便于检索

运行：
    python tools/export_content.py
"""

import html
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import content  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
os.makedirs(DOCS, exist_ok=True)


def text_len(s):
    return len(s)


def chapter_stats():
    out = []
    for ch in content.CHAPTERS:
        nodes = [n for n in content.NODES.values() if n["chapter"] == ch["n"]]
        nodes.sort(key=lambda n: n["order"])
        pre_beats = sum(len(n["beats"]) for n in nodes)
        pre_paras = sum(len(b) for n in nodes for b in n["beats"])
        pre_chars = sum(text_len(p) for n in nodes for b in n["beats"] for p in b)
        choices = sum(len(n["choices"]) for n in nodes)
        options = choices
        out_beats = sum(len(e["outcome"]) for n in nodes for c in n["choices"] for e in c["next"])
        out_paras = sum(len(b) for n in nodes for c in n["choices"] for e in c["next"] for b in e["outcome"])
        out_chars = sum(text_len(p) for n in nodes for c in n["choices"] for e in c["next"] for b in e["outcome"] for p in b)
        out.append({
            "n": ch["n"], "title": ch["title"], "year": ch["year"], "place": ch["place"],
            "nodes": nodes, "preBeats": pre_beats, "preParas": pre_paras, "preChars": pre_chars,
            "choices": choices, "options": options,
            "outBeats": out_beats, "outParas": out_paras, "outChars": out_chars,
            "screens": pre_beats + out_beats,
            "paras": pre_paras + out_paras,
            "chars": pre_chars + out_chars,
        })
    return out


# ---------------------------------------------------------------- HTML

def build_html(stats):
    total = {
        "screens": sum(s["screens"] for s in stats),
        "paras": sum(s["paras"] for s in stats),
        "chars": sum(s["chars"] for s in stats),
        "choices": sum(s["choices"] for s in stats),
        "options": sum(s["options"] for s in stats),
    }

    css = """
    :root { --ink:#1c1a17; --muted:#6b645a; --line:#d8d2c4; --accent:#8a6d3b; }
    * { box-sizing:border-box; }
    body { margin:0; background:#fff; color:var(--ink);
           font-family:"Songti SC","Noto Serif SC","SimSun",Georgia,serif; line-height:1.9; }
    .wrap { max-width:900px; margin:0 auto; padding:48px 40px 80px; }
    h1 { font-size:30px; letter-spacing:.08em; margin:0 0 6px; font-weight:600; }
    .sub { color:var(--muted); font-size:12.5px; letter-spacing:.08em; margin-bottom:34px; }
    h2 { font-size:21px; margin:0 0 4px; letter-spacing:.06em; }
    .ch-meta { color:var(--muted); font-size:12px; letter-spacing:.14em; margin-bottom:10px; }
    .ch-stats { font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;
                font-size:12px; color:var(--accent); letter-spacing:.04em;
                border-top:1px solid var(--line); border-bottom:1px solid var(--line);
                padding:8px 0; margin-bottom:24px; }
    table { width:100%; border-collapse:collapse; margin:0 0 34px;
            font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif; font-size:12.5px; }
    th,td { border:1px solid var(--line); padding:6px 8px; text-align:left; }
    th { background:#f6f3ec; font-weight:600; letter-spacing:.06em; }
    td.num,th.num { text-align:right; font-variant-numeric:tabular-nums; }
    tfoot td { font-weight:600; background:#faf8f3; }
    .node { margin:0 0 30px; }
    h3 { font-size:15px; margin:0 0 2px; letter-spacing:.06em; }
    .node-meta { font-size:11.5px; color:var(--muted); margin-bottom:10px; }
    .beat { margin:0 0 12px; }
    .tag { display:inline-block; min-width:44px; font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;
           font-size:10.5px; color:var(--accent); letter-spacing:.08em; vertical-align:2px; }
    .p { margin:0 0 .5em; text-indent:2em; text-align:justify; }
    .prompt { margin:14px 0 10px; padding:8px 12px; border-left:2px solid var(--accent);
              background:#faf8f3; font-size:14px; }
    .opt { margin:0 0 4px 0; font-size:13.5px; }
    .opt b { display:inline-block; width:20px; color:var(--accent); }
    .out { margin:10px 0 14px; padding:10px 14px; background:#f7f5ef; border:1px solid #ece7da; }
    .out .tag { color:#8a6d3b; }
    .cond { font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;
            font-size:11px; color:#9a6b4f; margin-left:8px; }
    .chap { page-break-before:always; }
    .chap:first-of-type { page-break-before:auto; }
    @media print {
      .wrap { max-width:none; padding:0; }
      body { font-size:10.5pt; }
      h1 { font-size:18pt; }
      h2 { font-size:14pt; }
      .ch-stats { font-size:8.5pt; }
      table { font-size:8.5pt; }
      .out { background:#f7f5ef !important; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    }
    """

    def esc(s):
        return html.escape(s)

    parts = []
    parts.append("<!DOCTYPE html><html lang='zh-CN'><head><meta charset='utf-8'>")
    parts.append("<title>叶卡捷琳娜：加冕之前 · 全文校对稿</title>")
    parts.append("<style>" + css + "</style></head><body><div class='wrap'>")
    parts.append("<h1>叶卡捷琳娜：加冕之前 · 全文校对稿</h1>")
    parts.append("<div class='sub'>生成于 " + datetime.now().strftime("%Y-%m-%d %H:%M") +
                 " · 八章 · 十二个抉择 · 十二种结局</div>")

    # 总表
    parts.append("<h2 style='margin-bottom:14px'>各章体量</h2>")
    parts.append("<table><thead><tr><th>章</th><th>标题</th><th>年份</th>"
                 "<th class='num'>屏</th><th class='num'>段落</th><th class='num'>字数</th>"
                 "<th class='num'>抉择</th><th class='num'>选项</th></tr></thead><tbody>")
    for s in stats:
        parts.append(
            "<tr><td>第" + "一二三四五六七八九十"[s["n"] - 1] + "章</td><td>" + esc(s["title"]) + "</td><td>" +
            esc(s["year"]) + "</td><td class='num'>" + str(s["screens"]) + "</td><td class='num'>" +
            str(s["paras"]) + "</td><td class='num'>" + f"{s['chars']:,}" + "</td><td class='num'>" +
            str(s["choices"]) + "</td><td class='num'>" + str(s["options"]) + "</td></tr>"
        )
    parts.append("</tbody><tfoot><tr><td colspan='3'>合计</td><td class='num'>" + str(total["screens"]) +
                 "</td><td class='num'>" + str(total["paras"]) + "</td><td class='num'>" +
                 f"{total['chars']:,}" + "</td><td class='num'>" + str(total["choices"]) +
                 "</td><td class='num'>" + str(total["options"]) + "</td></tr></tfoot></table>")

    # 正文
    for s in stats:
        parts.append("<section class='chap'>")
        parts.append("<h2>第" + "一二三四五六七八九十"[s["n"] - 1] + "章 · " + esc(s["title"]) + "</h2>")
        parts.append("<div class='ch-meta'>" + esc(s["year"]) + " · " + esc(s["place"]) + "</div>")
        parts.append("<div class='ch-stats'>开场 " + str(s["preBeats"]) + " 屏 / " + str(s["preParas"]) +
                     " 段 / " + f"{s['preChars']:,}" + " 字 ｜ 抉择 " + str(s["choices"]) +
                     " 处 / " + str(s["options"]) + " 个选项 ｜ 后续 " + str(s["outBeats"]) +
                     " 屏 / " + str(s["outParas"]) + " 段 / " + f"{s['outChars']:,}" + " 字</div>")

        for node in s["nodes"]:
            parts.append("<div class='node'>")
            parts.append("<h3>" + esc(node["id"]) + " · " + esc(node["title"]) + "</h3>")
            parts.append("<div class='node-meta'>" + esc(node["place"]) + "</div>")

            for bi, beat in enumerate(node["beats"]):
                parts.append("<div class='beat'><span class='tag'>屏 " + str(bi + 1) + "</span>")
                for p in beat:
                    parts.append("<p class='p'>" + esc(p) + "</p>")
                parts.append("</div>")

            parts.append("<div class='prompt'>" + esc(node["prompt"]) + "</div>")
            for c in node["choices"]:
                parts.append("<p class='opt'><b>" + esc(c["key"]) + "</b>" + esc(c["text"]) + "</p>")
                for e in c["next"]:
                    cond = ""
                    if e.get("cond"):
                        cond = "<span class='cond'>（" + esc(e.get("note", "条件")) + "）</span>"
                    parts.append("<div class='out'><span class='tag'>结果 " + esc(c["key"]) +
                                 "</span>" + cond)
                    for beat in e["outcome"]:
                        for p in beat:
                            parts.append("<p class='p'>" + esc(p) + "</p>")
                    parts.append("</div>")
            parts.append("</div>")
        parts.append("</section>")

    parts.append("</div></body></html>")
    return "".join(parts)


# ---------------------------------------------------------------- XLSX

def build_xlsx(stats):
    from openpyxl import Workbook
    from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
    from openpyxl.utils import get_column_letter

    head_font = Font(bold=True, color="FFFFFF", size=11)
    head_fill = PatternFill("solid", fgColor="6F5F3A")
    thin = Side(style="thin", color="D8D2C4")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    wb = Workbook()

    # --- 总览
    ws = wb.active
    ws.title = "总览"
    headers = ["章", "标题", "年份", "地点", "屏", "段落", "字数", "抉择", "选项", "开场屏", "后续屏"]
    ws.append(headers)
    for s in stats:
        ws.append(["第" + "一二三四五六七八九十"[s["n"] - 1] + "章", s["title"], s["year"], s["place"],
                   s["screens"], s["paras"], s["chars"], s["choices"], s["options"],
                   s["preBeats"], s["outBeats"]])
    total_row = ["合计", "", "", "",
                 sum(s["screens"] for s in stats), sum(s["paras"] for s in stats),
                 sum(s["chars"] for s in stats), sum(s["choices"] for s in stats),
                 sum(s["options"] for s in stats), sum(s["preBeats"] for s in stats),
                 sum(s["outBeats"] for s in stats)]
    ws.append(total_row)

    # --- 全文
    ws2 = wb.create_sheet("全文")
    ws2.append(["章", "章名", "抉择点", "屏号", "类型", "条件", "文本"])
    for s in stats:
        for node in s["nodes"]:
            for bi, beat in enumerate(node["beats"]):
                for p in beat:
                    ws2.append(["第" + "一二三四五六七八九十"[s["n"] - 1] + "章", s["title"],
                                node["title"], "场景 " + str(bi + 1), "场景", "", p])
            for c in node["choices"]:
                ws2.append(["第" + "一二三四五六七八九十"[s["n"] - 1] + "章", s["title"],
                            node["title"], "抉择", "抉择", "", c["key"] + "｜" + c["text"]])
                for e in c["next"]:
                    for beat in e["outcome"]:
                        for p in beat:
                            ws2.append(["第" + "一二三四五六七八九十"[s["n"] - 1] + "章", s["title"],
                                        node["title"], "结果 " + c["key"], "结果",
                                        e.get("note", "") if e.get("cond") else "", p])

    # --- 结局
    ws3 = wb.create_sheet("结局")
    ws3.append(["ID", "标题", "评级", "类型", "触发", "正文", "墓志铭"])
    for eid, e in content.ENDINGS.items():
        ws3.append([eid, e["title"], e["rank"], e["kind"], e["hint"],
                    "".join(e["text"]), e["epitaph"]])

    # 样式
    for sheet, widths in ((ws, [10, 14, 12, 20, 8, 8, 10, 8, 8, 10, 10]),
                          (ws2, [10, 12, 14, 12, 8, 18, 90]),
                          (ws3, [8, 16, 8, 12, 40, 80, 30])):
        for i, w in enumerate(widths, start=1):
            sheet.column_dimensions[get_column_letter(i)].width = w
        for cell in sheet[1]:
            cell.font = head_font
            cell.fill = head_fill
            cell.alignment = Alignment(horizontal="center", vertical="center")
            cell.border = border
        sheet.freeze_panes = "A2"
        for row in sheet.iter_rows(min_row=2):
            for cell in row:
                cell.border = border
                cell.alignment = Alignment(vertical="top", wrap_text=True)

    for cell in ws[ws.max_row]:
        cell.font = Font(bold=True)

    path = os.path.join(DOCS, "章节内容总表.xlsx")
    wb.save(path)
    return path


def build_txt(stats):
    lines = ["叶卡捷琳娜：加冕之前 · 全文", ""]
    for s in stats:
        lines.append("=" * 60)
        lines.append("第" + "一二三四五六七八九十"[s["n"] - 1] + "章 · " + s["title"] +
                     "（" + s["year"] + " · " + s["place"] + "）")
        lines.append("屏 %d ｜ 段落 %d ｜ 字数 %d ｜ 抉择 %d ｜ 选项 %d" %
                     (s["screens"], s["paras"], s["chars"], s["choices"], s["options"]))
        lines.append("=" * 60)
        for node in s["nodes"]:
            lines.append("")
            lines.append("【" + node["id"] + " · " + node["title"] + "】")
            for beat in node["beats"]:
                for p in beat:
                    lines.append("  " + p)
            lines.append("  >> " + node["prompt"])
            for c in node["choices"]:
                lines.append("     " + c["key"] + ". " + c["text"])
                for e in c["next"]:
                    if e.get("cond"):
                        lines.append("        （条件：" + e.get("note", "") + "）")
                    for beat in e["outcome"]:
                        for p in beat:
                            lines.append("        " + p)
        lines.append("")
    path = os.path.join(DOCS, "全文.txt")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    return path


def main():
    stats = chapter_stats()
    print(f"章节 {len(stats)}，屏 {sum(s['screens'] for s in stats)}，"
          f"段落 {sum(s['paras'] for s in stats)}，字数 {sum(s['chars'] for s in stats):,}")
    h = build_html(stats)
    hp = os.path.join(DOCS, "校对稿.html")
    with open(hp, "w", encoding="utf-8", newline="\n") as f:
        f.write(h)
    print("written:", os.path.relpath(hp, ROOT))
    xp = build_xlsx(stats)
    print("written:", os.path.relpath(xp, ROOT))
    tp = build_txt(stats)
    print("written:", os.path.relpath(tp, ROOT))


if __name__ == "__main__":
    main()