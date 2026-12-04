# -*- coding: utf-8 -*-
"""
第二版构建脚本：校验 + 统计 + 生成网页数据与文档。
    python tools/build.py
"""

import json
import os
import sys
from collections import defaultdict, deque

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import content  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")


def build_payload():
    return {
        "meta": content.META,
        "stats": content.STATS,
        "chapters": content.CHAPTERS,
        "nodes": content.NODES,
        "endings": content.ENDINGS,
    }


def validate(payload):
    errs = []
    nodes, endings = payload["nodes"], payload["endings"]
    start = payload["meta"]["start"]
    known = set(nodes) | set(endings)
    chapters = {c["n"] for c in payload["chapters"]}

    if start not in nodes:
        errs.append(f"start 节点不存在: {start}")

    for nid, n in nodes.items():
        if n.get("id") != nid:
            errs.append(f"{nid}: id 不一致")
        if n.get("chapter") not in chapters:
            errs.append(f"{nid}: 章节号 {n.get('chapter')} 不在章节目录里")
        if not n.get("beats"):
            errs.append(f"{nid}: 没有 beats")
        for bi, beat in enumerate(n.get("beats", [])):
            if not beat:
                errs.append(f"{nid}.beats[{bi}]: 空分镜")
        if not n.get("choices"):
            errs.append(f"{nid}: 没有选项")
        for c in n.get("choices", []):
            if not c.get("next"):
                errs.append(f"{nid}.{c.get('key')}: 没有结果边")
            if c["next"] and "cond" in c["next"][-1]:
                errs.append(f"{nid}.{c['key']}: 最后一条边必须是无条件的默认边")
            for e in c["next"]:
                if e["to"] not in known:
                    errs.append(f"{nid}.{c['key']}: 指向不存在的节点 {e['to']}")
                if not e.get("outcome"):
                    errs.append(f"{nid}.{c['key']} -> {e['to']}: outcome 为空")
                for ob in e.get("outcome", []):
                    if not ob:
                        errs.append(f"{nid}.{c['key']} -> {e['to']}: 空的 outcome 分镜")

    for eid, e in endings.items():
        for k in ("title", "rank", "kind", "text", "epitaph", "hint", "chapter"):
            if k not in e:
                errs.append(f"{eid}: 缺少字段 {k}")

    # 可达性
    adj = defaultdict(list)
    for nid, n in nodes.items():
        for c in n["choices"]:
            for e in c["next"]:
                adj[nid].append(e["to"])
    seen, q = {start}, deque([start])
    while q:
        cur = q.popleft()
        for nxt in adj[cur]:
            if nxt not in seen:
                seen.add(nxt)
                q.append(nxt)
    for nid in nodes:
        if nid not in seen:
            errs.append(f"节点不可达: {nid}")
    for eid in endings:
        if eid not in seen:
            errs.append(f"结局不可达: {eid}")

    return errs


def analyse(payload):
    nodes, endings = payload["nodes"], payload["endings"]
    start = payload["meta"]["start"]

    indeg = defaultdict(int)
    adj = defaultdict(list)
    edges = []
    for nid, n in nodes.items():
        for c in n["choices"]:
            for e in c["next"]:
                adj[nid].append(e["to"])
                indeg[e["to"]] += 1
                edges.append({"from": nid, "to": e["to"], "key": c["key"], "cond": e.get("cond")})

    all_nodes = list(nodes) + list(endings)
    q = deque([n for n in all_nodes if indeg[n] == 0])
    indeg2, topo = dict(indeg), []
    while q:
        cur = q.popleft()
        topo.append(cur)
        for nxt in adj[cur]:
            indeg2[nxt] -= 1
            if indeg2[nxt] == 0:
                q.append(nxt)
    if len(topo) != len(all_nodes):
        raise SystemExit("图中存在环，无法统计路径。")

    paths = defaultdict(int)
    paths[start] = 1
    for cur in topo:
        for e in edges:
            if e["from"] == cur:
                paths[e["to"]] += paths[cur]

    beats = sum(len(n["beats"]) for n in nodes.values())
    paras = sum(len(b) for n in nodes.values() for b in n["beats"])
    out_beats = sum(len(e["outcome"]) for n in nodes.values() for c in n["choices"] for e in c["next"])
    out_paras = sum(len(b) for n in nodes.values() for c in n["choices"] for e in c["next"] for b in e["outcome"])
    chars = 0
    for n in nodes.values():
        for b in n["beats"]:
            chars += sum(len(p) for p in b)
        for c in n["choices"]:
            chars += len(c["text"])
            for e in c["next"]:
                for b in e["outcome"]:
                    chars += sum(len(p) for p in b)
    for e in endings.values():
        chars += sum(len(p) for p in e["text"]) + len(e["epitaph"])

    by_rank = defaultdict(int)
    for e in endings.values():
        by_rank[e["rank"]] += 1

    return {
        "chapters": len(payload["chapters"]),
        "decisionNodes": len(nodes),
        "endingNodes": len(endings),
        "choices": sum(len(n["choices"]) for n in nodes.values()),
        "edges": len(edges),
        "conditionalEdges": sum(1 for e in edges if e.get("cond")),
        "beats": beats + out_beats,
        "paragraphs": paras + out_paras,
        "chars": chars,
        "structuralPaths": sum(paths[eid] for eid in endings),
        "endingPaths": {eid: paths[eid] for eid in endings},
        "rankCount": dict(sorted(by_rank.items())),
        "starter": {
            "机敏": content.STATS["wit"]["initial"],
            "人心": content.STATS["heart"]["initial"],
            "忍耐": content.STATS["patience"]["initial"],
            "声望": content.STATS["fame"]["initial"],
            "嫌疑": content.STATS["suspicion"]["initial"],
        },
    }


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    print("  written:", os.path.relpath(path, ROOT))


def main():
    payload = build_payload()
    errs = validate(payload)
    if errs:
        print("校验失败：")
        for e in errs:
            print("  x", e)
        raise SystemExit(1)

    stats = analyse(payload)
    os.makedirs(DATA, exist_ok=True)

    write(os.path.join(DATA, "story.json"), json.dumps(payload, ensure_ascii=False, indent=2))
    write(os.path.join(DATA, "story.js"),
          "/* 由 tools/build.py 自动生成，请勿手改。源文件：tools/content.py */\n"
          "window.CTG_DATA = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n")
    write(os.path.join(DATA, "stats.json"), json.dumps(stats, ensure_ascii=False, indent=2))
    write(os.path.join(DATA, "stats.js"),
          "/* 由 tools/build.py 自动生成，请勿手改。 */\n"
          "window.CTG_STATS = " + json.dumps(stats, ensure_ascii=False, separators=(",", ":")) + ";\n")

    print("\n=== 结构统计 ===")
    for k in ("chapters", "decisionNodes", "endingNodes", "choices", "edges",
              "conditionalEdges", "beats", "paragraphs", "chars", "structuralPaths"):
        print(f"  {k:<18} {stats[k]}")
    print(f"  rankCount          {stats['rankCount']}")
    print("\n  各结局结构路径数：")
    for eid, cnt in stats["endingPaths"].items():
        print(f"    {eid}  {payload['endings'][eid]['title']:<10} {cnt:>6}")


if __name__ == "__main__":
    main()