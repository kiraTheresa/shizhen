"""Render our fictitious example apps with a fresh browser profile. Author: 6.3 Astra."""

import json
import math
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

OUT = Path(__file__).resolve().parents[1] / "samples"
CSS = """
* { box-sizing:border-box }
body { font: 24px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif; margin:0; color:#192337; overflow:hidden; position:relative; width:1200px; height:750px; background:#fff }
h1,h2,h3,p {margin:0} b {font-weight:620} small {font-size:.75em}
.bar {height:84px;display:flex;align-items:center;gap:38px;padding:0 52px;font-size:22px}
.row {display:flex; align-items:center} .between {justify-content:space-between} .muted {color:#8991a4}
.mono {font-family:Menlo,monospace} .pill {border-radius:60px; padding:12px 27px;display:inline-block;font-size:20px}
svg {position:absolute} section {position:relative}
"""
examples = []


def add(title, time, content, tags=(), topics=(), note=""):
    index = len(examples) + 1
    examples.append(
        (
            dict(
                name=title + ".png",
                file=f"{index:02}.png",
                time=time,
                tags=tags,
                topics=topics,
                note=note,
            ),
            content,
        )
    )


def orbit(cyan=False):
    rings = ""
    for i in range(144):
        rad = i * 2 * math.pi / 144
        h = (176 if cyan else 218) + 35 * (1 + math.cos(rad))
        rings += f'<ellipse transform="translate({465 + 220 * math.cos(rad)} {450 + 220 * math.sin(rad)}) rotate({i * 2.5 + 50 * math.sin(rad * 3)})" rx="108" ry="185" fill="none" stroke="hsl({h},100%,{72 + 12 * math.sin(rad * 4)}%)" stroke-width="3.8" opacity=".88"/>'
    return f"""<div style="height:100%;background:radial-gradient(ellipse at 72% 66%,#292c72, #0b0b20 54%,#090914);color:white">
    <div class="bar">✳　<b>Orbit®</b><span style="flex:1"></span> Studio　 Projects　 Journal　 <span class="pill" style="border:1px solid #ffffff80">Let's talk　↗</span></div>
    <svg width="900" height="900" style="right:-123px;top:-54px;transform:rotate(-34deg) scaleY(.75)">{rings}</svg>
    <section style="margin:118px 72px"><small>●　 INDEPENDENT DESIGN STUDIO</small>
    <h1 style="font-size:168px;letter-spacing:-10px;margin:0 0 10px">Orbit.</h1>
    <p style="color:#c5c6df;font-size:26px;line-height:1.5">Digital experiences that move<br>between art and technology.</p>
    <p class="pill" style="margin-top:60px;background:white;color:black">Explore work　 ↘</p></section></div>"""


def diagram(new):
    def table(x, y, c, name, *cols):
        body = "".join(
            f'<div class="row between" style="padding:13px 21px;border-top:1px solid #e9eaf2">{col}<small style="color:#7a8091">{["PK", "FK", "FK", ""][j] if name == "借阅记录" else ("PK" if not j else ("FK" if j == 1 and name == "馆藏副本" else ""))}</small></div>'
            for j, col in enumerate(cols)
        )
        return f'<section style="position:absolute;left:{x}px;top:{y}px;border:2px solid {c};width:273px;font-size:25px;border-radius:15px;background:white;overflow:hidden;box-shadow:0 9px 18px #36427b0c"><h3 style="background:{c};padding:16px 20px">▦　{name}</h3>{body}</section>'

    copy = table(460, 516, "#c4e9ff", "馆藏副本", "副本编号", "书目编号") if new else ""
    return f"""<div style="height:100%;background:radial-gradient(#d9dce9 1.5px, transparent 1.5px) 0 0 / 21px 21px,#fafbff">
    <div class="bar" style="background:white;border-bottom:2px solid #edf0f7"><b style="color:#5543c9;font-size:32px">◈</b> 图书馆借阅系统　/　数据模型　<span class="muted">v{2 if new else 1}.0</span><span style="flex:1"></span>−　 100%　 ＋</div>
    <svg width="1200" height="660" style="top:85px"><path d="M326 208 H452 {"M600 363 V530 H1004 V332" if new else "M728 208 H870"}" fill="none" stroke="#697898" stroke-width="4"/><path d="M445 198 l-13 10 13 10 {"M590 374 l10 13 10 -13" if new else "M735 198 l13 10 -13 10"}" fill="none" stroke="#697898" stroke-width="4"/></svg>
    {table(58, 188, "#c3d5ff", "读者", "读者编号", "姓名", "院系")}
    {table(460, 150, "#d7ccff", "借阅记录", "借阅编号", "读者编号", "副本编号" if new else "书目编号", "借出时间")}
    {table(865, 188, "#ace9d9", "书目", "书目编号", "书名", "作者")}{copy}</div>"""


def settings():
    return """<div style="background:#f1f2f7;height:100%;padding:36px 106px"><div class="row between" style="font-size:29px;color:#1670fb">〈 返回 <b style="color:black;font-size:34px">添加 VPN 配置</b> 完成</div>
    <div style="margin:48px 0;background:white;padding:0 42px;border-radius:23px;font-size:31px">
    <div class="row between" style="padding:26px 0;border-bottom:1px solid #ddd">类型 <span>IKEv2　 〉</span></div>
    <div class="row between" style="padding:26px 0;border-bottom:1px solid #ddd">描述 <span>图书馆</span></div>
    <div class="row between" style="padding:26px 0;border-bottom:1px solid #ddd">服务器 <b style="color:#0068dc;font:35px Menlo">vpn.example.org</b></div>
    <div class="row between" style="padding:26px 0">远程 ID <span>library</span></div></div>
    <p style="margin:-8px 0 18px 32px;color:#74747f">身份验证</p>
    <div class="row between" style="background:white;padding:32px 42px;border-radius:23px;font-size:31px">用户鉴定 <span>用户名　 〉</span></div></div>"""


def campus():
    towers = "".join(
        f'<rect x="{i * 54 + 16}" y="132" width="21" height="128" fill="#a7d5ff"/>'
        for i in range(7)
    )
    return f"""<div class="bar"><span style="color:#1746a9;font-size:35px">◉</span><b>大学信息中心</b><span style="flex:1"></span>服务指南　　 网络服务　　 帮助中心</div>
    <div style="height:299px;background:linear-gradient(115deg,#1238aa,#2275f1 70%,#75c5f8);color:white;padding:60px 84px">
    <svg width="422" height="300" style="right:80px;top:83px;opacity:.78"><circle cx="194" cy="264" r="231" fill="#ffffff15"/><path fill="#dbeeff" d="M0 101L189 19 378 101V121H0Z M0 265H378V278H0Z M-16 282H400V304H-16Z"/>{towers}<circle cx="189" cy="78" r="20" fill="#66a7eb"/></svg>
    <p>NETWORK SERVICES　 /　 01</p><h1 style="font-size:65px;margin-top:26px">校园网接入指南</h1>
    <p style="margin-top:16px">校外访问 · 移动端 VPN</p></div>
    <section style="padding:45px 86px"><h2>如何从校外访问图书馆资源？</h2>
    <p style="margin:24px 0;color:#54637b;line-height:1.8;font-size:28px">打开系统设置，在通用设置中选择 VPN 与设备管理。<br>添加新的配置，选择 IKEv2，按下一页示例填写服务器地址。</p>
    <p style="color:#286bd9">查看常见问题　 →</p></section>"""


def terminal(fixed=False):
    lines = [
        '<span style="color:#92e4b4">➜</span>  <span style="color:#82c9ff">web-client</span>  git:(main)  npm run dev',
        "",
        "&gt; vite --host",
        "",
        '<span style="color:#b4ea82">  VITE v6.0.1</span>   ready in 218 ms',
        "",
        "  ➜  Local:   http://localhost:5173/",
        "  ➜  press h + enter to show help",
        "",
    ]
    lines += (
        [
            '<span style="color:#83e3af">[200] GET /api/books　 26ms</span>',
            "[db] connected to localhost:5432",
        ]
        if fixed
        else [
            '<span style="color:#ff818f;font:600 31px Helvetica;letter-spacing:1px">Error: connect ECONNREFUSED 127.0.0.1:5432</span>',
            "    at TCPConnectWrap.afterConnect",
            "    at node:net:1637:16",
        ]
    )
    return f"""<div style="height:100%;background:#191d29;color:#d0d8ef"><div class="bar" style="background:#272c3b;height:66px"><span style="color:#fb695f">● <span style="color:#ffc553">●</span> <span style="color:#62d384">●</span></span><span style="margin:auto">web-client — zsh　　</span></div>
    <pre class="mono" style="padding:10px 54px;font-size:30px;line-height:1.46">{chr(10).join(lines)}<br>▍</pre></div>"""


def chart():
    paths = ""
    for i, c in enumerate(["#f58642", "#7562ed", "#0fae97"]):
        points = " ".join(
            f"{x * 9 + 105},{435 - (365 - 28 * i) * (1 - math.exp(-(0.035 - i * 0.008) * x)) + math.sin(x * 0.72 + i) * 16 * math.exp(-0.025 * x)}"
            for x in range(110)
        )
        paths += f'<polyline points="{points}" stroke="{c}" fill="none" stroke-width="6"/><rect x="{630 + i * 155}" y="290" width="30" height="8" fill="{c}"/><text x="{672 + i * 155}" y="304">实验 {i + 1}</text>'
    grid = "".join(
        f'<path d="M100 {i * 81 + 48} H1100" stroke="#dfe1eb" stroke-width="2"/><text fill="#787989" x="38" y="{i * 81 + 54}">{1 - i * 0.2:.1f}</text>'
        for i in range(6)
    )
    return f"""<div style="padding:54px 78px"><h2>模型评估　<span class="muted">/　Validation accuracy</span></h2>
    <svg width="1200" height="535" style="left:0;top:130px">{grid}{paths}</svg>
    <div style="margin-top:530px;font-size:25px;text-align:center">训练轮次 (Epoch)</div></div>"""


def mountains():
    layers = ""
    for i, c in enumerate(["#b0d8c1", "#78b2a6", "#408b81", "#126662", "#064844"]):
        points = " ".join(
            f"{x * 10},{355 + i * 70 + 85 * math.sin(0.055 * x + i * 2.3) + 35 * math.sin(0.137 * x + i * 2) + 9 * math.sin(2.3 * x) + 6 * math.sin(0.83 * x)}"
            for x in range(121)
        )
        layers += f'<polygon points="0,750 {points} 1200,750" fill="{c}"/>'
    return f"""<svg width="1200" height="750"><rect width="1200" height="750" fill="#eaf0d3"/><circle cx="865" cy="207" r="109" fill="#ffad69"/>{layers}</svg>
    <section style="padding:55px 72px;color:#144d44"><b>▲　山野手记　/　HIKING LOG</b>
    <h1 style="font-family:Songti SC;font-size:97px;letter-spacing:8px;margin-top:65px">去山里吧</h1>
    <div style="margin-top:336px;color:white" class="row between">周末徒步路线　·　北高峰　 ↗ <span>6.8 km　　3h 20m</span></div></section>"""


def colors():
    blocks = "".join(
        f'<div style="flex:1"><div style="background:#{hexcode};height:370px;border-radius:90px 90px 18px 18px"></div><p style="margin-top:24px">#{hexcode}</p></div>'
        for hexcode in ["F3ABB5", "FF7446", "F9CE5B", "B1B6F4", "6051CD"]
    )
    return f"""<div style="padding:58px 75px;background:#fffaf3;height:100%"><div class="row between"><h1 style="font:italic 74px Georgia">Soft Contrast</h1><span>Palette　 06 / 12</span></div>
    <div class="row mono" style="margin:62px 0;gap:17px">{blocks}</div></div>"""


def note(title, subtitle, body, color="#2253a9", bg="#ffffff"):
    return f"""<div style="height:100%;background:{bg};padding:68px 96px"><div class="row between" style="color:{color};font-weight:600">▤　我的笔记　　 /　　 {subtitle}<span>···</span></div>
    <h1 style="font-size:58px;margin:54px 0 33px">{title}</h1>
    {"".join(f'<div style="padding:23px 0;border-top:2px solid #19233718;font-size:30px"><span style="color:{color}">0{i + 1}　　 </span>{line}</div>' for i, line in enumerate(body))}</div>"""


def ticket():
    return """<div style="height:100%;background:#cde6fc;padding:65px"><div style="background:#fff;border-radius:35px;overflow:hidden"><div class="bar" style="background:#2076d4;color:white;height:100px">▣　 电子客票　　　 <b>12 月 30 日　周三</b></div>
    <div style="padding:64px 85px"><div class="row between" style="font-size:62px"><b>杭州东</b><span style="color:#2163c9;font-size:36px">—— G 102 ——→</span><b>上海虹桥</b></div>
    <div class="row between" style="color:#70819b;margin-top:21px;font-size:32px">09:41　出发<span>1 时 06 分</span><span>10:47　到达</span></div>
    <div class="row between" style="border-top:3px dashed #d2d8e3;margin-top:56px;padding:46px 0;font-size:34px"><b>05 车　12 F</b> <span>二等座</span> <span>检票口 18 B</span></div></div></div></div>"""


def poster():
    return (
        """<div style="background:#ffdb3b;height:100%;padding:60px 69px;color:#221c14"><div class="row between">design lab.　　✴ <b>LECTURE　 /　 VOL.06</b></div><h1 style="font:900 162px/.9 Helvetica;letter-spacing:-10px;margin:105px 0 64px">Type<br>Matters<span style="color:#e24c20">.</span></h1>
    <svg width="470" height="470" style="right:20px;top:140px">"""
        + "".join(
            f'<rect x="202" y="28" width="66" height="414" fill="#e24c20" transform="rotate({i * 22.5} 235 235)"/>'
            for i in range(8)
        )
        + """</svg>
    <div class="row between" style="font-size:32px">字体设计公开课　 /　 线上讲座 <span>12.26　19:30</span></div></div>"""
    )


add("Orbit · 工作室首页", "0 16:08:27", orbit(), ["灵感"], ["界面灵感"])
add(
    "借阅系统关系图 · 修订版",
    "0 15:42:10",
    diagram(True),
    ["数据库", "课程设计"],
    note="借阅已改为按副本登记。",
)
add("VPN 配置", "0 14:21:27", settings(), ["网络"], ["校园生活"])
add("校园网接入指南", "0 14:21:00", campus(), ["网络"], ["校园生活"])
add("本地连接报错", "0 11:42:12", terminal(), ["调试"], ["开发备忘"])
add("验证集准确率", "0 10:33:01", chart(), ["实验"], ["答辩素材"])
add("北高峰徒步路线", "0 09:38:54", mountains(), ["出行"])
add("Soft Contrast · 配色", "0 09:12:32", colors(), ["灵感"], ["界面灵感"])
add("字体设计公开课", "1 20:34:12", poster(), ["灵感"], ["界面灵感"])
add("高铁行程", "1 19:48:10", ticket(), ["出行"])
add(
    "借阅系统关系图 · 初稿",
    "1 15:22:36",
    diagram(False),
    ["数据库", "课程设计"],
    ["数据库课程设计"],
)
add("连接调试记录", "1 14:28:19", terminal(True), ["调试"], ["开发备忘"])
add(
    "报告提纲",
    "2 20:04:20",
    note(
        "课程报告 · 提纲",
        "课程设计",
        [
            "需求分析与业务流程",
            "概念结构与约束",
            "逻辑模型与关系模式",
            "测试用例与运行结果",
        ],
    ),
    ["课程设计"],
    ["数据库课程设计"],
)
add("Orbit · 颜色试稿", "2 18:03:32", orbit(True), ["灵感"], ["界面灵感"])
add(
    "图书馆开放安排",
    "2 12:36:22",
    note(
        "图书馆冬季开放时间",
        "校园通知",
        [
            "周一至周日　08:00 至 22:00",
            "自习室提前半小时开放",
            "一楼服务台　借还与咨询",
            "节假日开放安排另行通知",
        ],
        "#056749",
        "#f3faf7",
    ),
    [],
    ["校园生活"],
)
add(
    "答辩准备清单",
    "2 08:55:04",
    note(
        "开题准备",
        "待办清单",
        [
            "整理两条真实检索路径",
            "录制手机导入和电脑检索",
            "核对截图里的每一个字段",
            "准备离线演示材料",
        ],
        "#824cbd",
        "#f7f5ff",
    ),
    [],
    ["答辩素材"],
)

if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        for meta, html in examples:
            page = Path(tmp) / meta["file"].replace(".png", ".html")
            page.write_text(
                f'<!doctype html><meta charset="utf-8"><style>{CSS}</style><body>{html}</body>'
            )
        run(
            [
                "swift",
                str(Path(__file__).with_name("render.swift")),
                str(OUT),
                *sorted(Path(tmp).glob("*.html")),
            ],
            check=True,
            timeout=90,
        )
    (OUT / "index.json").write_text(
        json.dumps([m for m, _ in examples], ensure_ascii=False, indent=2)
    )
