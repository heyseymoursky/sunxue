"""用 posts/NN.md（中文）和 posts/NN.en.md（英文）生成网页和 README。用法：python3 build.py"""
import hashlib, html, math, re
from datetime import date
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).parent
ORIGIN, BASE = "https://heyseymoursky.github.io", "/sunxue/"
SITE = ORIGIN + "/sunxue"
X_URL, REPO = "https://x.com/imseymourskye", "https://github.com/heyseymoursky/sunxue"
AVATAR = "https://github.com/heyseymoursky.png"
DATES = {"00": "2026-12-29", "01": "2026-12-30"}  # 每篇的发布日期
TWEETS = {  # 每篇的原推文，发布后再填
    "00": "https://x.com/imseymourskye/status/2137704728775754129",
    "01": "https://x.com/imseymourskye/status/2138065796131930174",
}
FONTS = "https://fonts.googleapis.com/css2?display=swap&family="
LATIN = FONTS + "Literata:ital,opsz,wght@0,7..72,400..700;1,7..72,400..700"
# 引用用的楷体：霞鹜文楷 GB（大陆规范字形，OFL 许可）。谷歌字体里只有繁体版，“既”“没”“值”会显示成繁体写法
KAI = ("https://cdn.jsdelivr.net/npm/lxgw-wenkai-gb-web@1.530.0/lxgwwenkaigb-regular/result.min.css",
       "sha384-pD0b/VpUP2aIBAAuTLKtfTWz7EGd0WUbysmGwnQ9yAi5xI2QXQ4wjP/httGsssNI")

T = {
    "zh": dict(code="zh-CN", base="", star="在 GitHub 上点 Star", tweet="原推文", series="孙学不如孙同学", all="全部文章", toc="本页目录", export="导出图片",
               prev="上一篇", next="下一篇", no="第 {} 篇", theme="切换浅色和深色", switch="中文",
               intro="连载推文，孙宇晨 2016 年付费课《财富自由革命之路》", note="<small>（内含 AI 生成的英文版）</small>"),
    "en": dict(code="en", base="en/", star="Star on GitHub", tweet="Original post on X", series="Sunology Is No Match for Student Sun", all="All posts", toc="On this page", export="Export images",
               prev="Previous", next="Next", no="No. {}", theme="Switch between light and dark", switch="English",
               intro="A serialized thread on Yuchen Sun’s paid course from 2016, "
                     "<em>The Revolutionary Road to Financial Freedom</em>.", note=""),
}
OTHER = {"zh": "en", "en": "zh"}


def asset(name):
    """文件一变网址就变，读者不会拿到旧样式。"""
    return f"{BASE}{name}?v={hashlib.md5((ROOT / name).read_bytes()).hexdigest()[:8]}"


def fonts(page):
    """手机系统没有宋体和楷体，要跟着网页下载。宋体只取本页用到的字，每次最多取 500 个（再多谷歌会改发整套字体）。"""
    plain = lambda s: "".join(c for c in html.unescape(re.sub(r"<[^>]+>", "", s)) if c.isprintable())
    banner = plain("".join(re.findall(r'<h1 class="title.*?</h1>', page, re.S)))
    quotes = plain("".join(re.findall(r"<blockquote>.*?</blockquote>", page, re.S)))
    urls = [(LATIN, "")]
    for name, chars in (("Noto+Serif+SC:wght@400..700", set(plain(page)) | set(map(chr, range(32, 127)))), ("ZCOOL+KuaiLe", set(banner))):
        chars = "".join(sorted(chars))
        urls += [(f"{FONTS}{name}&text={quote(chars[i:i + 500])}", "") for i in range(0, len(chars), 500)]
    if re.search("[\u4e00-\u9fff]", quotes): urls.append((KAI[0], f' integrity="{KAI[1]}" crossorigin'))
    # 先显示文字，字体到了再换上；连不上字体网站时也不会白屏
    return "\n".join(f'<link rel="stylesheet" href="{html.escape(u)}"{more} media="print" onload="this.media=\'all\'">' for u, more in urls)


def day(d, lang):
    d = date.fromisoformat(d)
    return f"{d.year} 年 {d.month} 月 {d.day} 日" if lang == "zh" else f"{d:%B} {d.day}, {d.year}"


def inline(s):
    s = html.escape(s, quote=False)
    s = re.sub(r"\*\*\*(.+?)\*\*\*", r"<strong><em>\1</em></strong>", s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"\*(.+?)\*", r"<em>\1</em>", s)
    s = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", r'<a href="\2">\1</a>', s)
    return re.sub(r'(?<!["=>])(https?://[A-Za-z0-9\-._~/?#@!$&+,;=%]+)', lambda m: f'<a href="{m[1]}">{re.sub("(?<=[^/])/(?=[^/])", "/<wbr>", m[1])}</a>', s)


CLOSE, OPEN = "”’》）」】，。、；：", "“‘《（「【"


def tidy(s):
    """标点排整齐，文字不变：引号只占半个字宽；两个标点挨着时，挤掉中间那半个字的空白；
    “…” 与 “…” 这种标点和汉字之间手敲的空格不显示。用标签控制，各家浏览器效果一样。"""
    def one(t):
        out = ""
        for i, c in enumerate(t):
            a, b = t[i - 1:i], t[i + 1:i + 2]
            if c == " " and a and b and (a in CLOSE and (b in OPEN or b >= "\u4e00") or b in OPEN and a >= "\u4e00"): out += '<i class="sp"> </i>'
            elif c in "“”‘’": out += f'<i class="qm">{c}</i>'
            elif b and (c in CLOSE and b in CLOSE + OPEN + "？！" or c in OPEN + "？！" and b in OPEN): out += f'<i class="half">{c}</i>'
            elif not i and c in OPEN: out += f'<i class="edge-in">{c}</i>'
            else: out += c
        return re.sub(r"([\u4e00-\u9fff])(·{3}|…+)", r'<span class="dots">\1\2</span>', out)  # 省略号不单独掉到下一行
    bits = re.split(r"(<[^>]+>)", s)
    return "".join(b if k % 2 else one(b) for k, b in enumerate(bits))


def quoted(s):
    """引用：末尾的出处单独成行；听众提问和孙宇晨的回答分开。"""
    s = re.sub(r"(\s*(?:——《[^》]+》|— “[^”]+”))$", r"<cite>\1</cite>", s)
    return re.sub(r"^(“[^”？?]*[？?] ?)((?:答：|Answer: ).*?)(?=<cite>|$)", r'<span class="ask">\1</span><span class="reply">\2</span>', s)


def body(md, lang="zh"):
    """每一行就是一段，和推文里的换行一致。返回正文和小标题列表。"""
    neat = tidy if lang == "zh" else str
    out, heads, kind = [], [], None
    for line in md.splitlines():
        line = line.strip()
        new = "ul" if line.startswith("- ") else "blockquote" if line.startswith(">") else None
        if kind != new and (line or new or kind == "blockquote"):  # 空行隔开的引用各自成段
            if kind: out.append(f"</{kind}>")
            if new: out.append(f"<{new}>")
            kind = new
        if not line: continue
        if new == "ul": out.append(f"<li>{neat(inline(line[2:]))}</li>")
        elif new: out.append(f"<p>{neat(quoted(inline(line[1:].strip())))}</p>")
        elif line.startswith("## "):
            heads.append(line[3:])
            out.append(f'<h2 id="s{len(heads)}">{neat(inline(line[3:]))}</h2>')
        else: out.append(f"<p>{neat(inline(line))}</p>")
    if kind: out.append(f"</{kind}>")
    return "\n".join(out), heads


def puffs(ys, y=90):
    """页面和天空交界的云边。"""
    d, x = [f"M-60 {y}V{ys[0]}"], -60
    for i, b in enumerate(ys[1:]):
        nx = x + (190, 130, 230, 160, 210)[i % 5]
        r = math.hypot(nx - x, b - ys[i]) * .72
        d.append(f"A{r:.0f} {r:.0f} 0 0 1 {nx} {b}")
        x = nx
    return "".join(d) + f"V{y}Z"


EDGE = ('<svg class="edge" viewBox="0 0 1600 80" preserveAspectRatio="xMidYMax slice" aria-hidden="true">'
        f'<path d="{puffs([58, 50, 56, 64, 54, 60, 66, 56, 50, 60, 54])}"/></svg>')


def sun():
    p = lambda r, a: f"{r * math.sin(a):.1f} {-r * math.cos(a):.1f}"
    rays = "".join(f"M{p(31, a - .2)}L{p(45, a)}L{p(31, a + .2)}Z" for a in (math.tau * k / 10 for k in range(10)))
    return f'<svg class="sun" viewBox="-50 -50 100 100" aria-hidden="true"><path d="{rays}"/><circle r="25"/></svg>'


THEME = ("try{var t=localStorage.theme}catch(e){}"
         "document.documentElement.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')")


def tabs(lang, now):
    """板块切换。主页和杂谈在另一个仓库 heyseymoursky.github.io。"""
    names = {"zh": ("全部", T["zh"]["series"], "杂谈"), "en": ("All", "Sunology", "Blog")}[lang]
    links = zip(("/", BASE + T[lang]["base"], "/blog/"), names)
    return '<nav class="tabs">' + "".join(
        f'<a href="{u}"{' aria-current="true"' if u == now else ''}>{n}</a>' for u, n in links) + "</nav>"


BANNER = f'<span role="img" aria-label="孙学不如孙同学">孙{sun()}学<b>不如</b>孙同学</span>'


def top(link, name, lang, no, banner=""):
    """文章最上面一行：所属板块和“导出图片”按钮。no（第几篇）和 banner（封面横幅上的字）印在图片上，点按钮时才用到（见 shots.js）。"""
    font = f' data-font="{html.escape(FONTS)}ZCOOL+KuaiLe&amp;text={quote("孙学不如同")}"' if banner else ""
    words = f'<p class="title" lang="zh-CN">{banner}</p>' if banner else ""
    return (f'<div class="series"><a href="{link}">{name}</a><button id="export" type="button" data-js="{asset("shots.js")}">{T[lang]["export"]}</button></div>'
            f'<template id="cover" data-no="{no}"{font}>{words}{EDGE}</template>')


def entry(url, title, sub, text, meta):
    """列表里的一篇文章。"""
    return (f'<li><a href="{url}"><h2>{html.escape(title)}{sub}</h2><p>{html.escape(text)}</p></a>'
            f'<p class="meta">{meta}</p></li>')


def lead(md):
    """开头几句，列表里最多显示两行。引用的原话不算。"""
    s = " ".join(l.strip().replace("*", "") for l in md.splitlines() if l.strip() and not l.startswith(("#", "- ", ">")))
    return re.sub(r"(?<=[。！？：…·”）]) ", "", s)[:200]


def page(path, lang, title, desc, main, kind, alt=None, root=None, foot=None, head="", now=None):
    """path 以 / 开头。alt：{语言: 路径}，有另一种语言的版本时才传。now：当前板块的路径。"""
    t, url = T[lang], ORIGIN + path
    e = lambda s: html.escape(re.sub(r"<[^>]+>|\*", "", s))
    links = "".join(f'<link rel="alternate" hreflang="{T[l]["code"]}" href="{ORIGIN}{p}">\n' for l, p in (alt or {}).items())
    switch = "".join(
        f'<span aria-current="true" lang="{T[l]["code"]}">{T[l]["switch"]}</span>' if l == lang else
        f'<a href="{p}" hreflang="{T[l]["code"]}" lang="{T[l]["code"]}">{T[l]["switch"]}</a>' for l, p in (alt or {}).items())
    me = f'<a class="me" href="/"><img src="{AVATAR}?size=240" alt="" width="30" height="30">Seymour</a>{tabs(lang, now)}'
    label, link = foot or (t["star"], REPO)
    f = (root / path[1:] if root else ROOT / path.removeprefix(BASE)) / "index.html"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(f"""<!DOCTYPE html>
<html lang="{t['code']}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{url}">
<meta name="twitter:card" content="summary">
<link rel="canonical" href="{url}">
{links}<link rel="icon" href="{BASE}icon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="{asset('style.css')}">
{fonts(title + ''.join(T[l]['switch'] for l in T) + me + label + main)}
{head}<script>{THEME}</script>
<script src="{asset('site.js')}" defer></script>
</head>
<body class="{kind}">
<div class="bar">{me if kind == 'read' else '<span></span>'}
<div class="tools">{f'<div class="langs">{switch}</div>' if switch else ''}<button id="theme" type="button" aria-label="{t['theme']}" title="{t['theme']}"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.25"/><path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z"/></svg></button></div></div>
{main}
<footer>{EDGE if kind == 'comic' else ''}<p><a href="{X_URL}">X</a><a href="{link}">{label}</a></p></footer>
</body>
</html>
""", encoding="utf-8")


def board(path, lang, title, desc, items, banner="", intro="", **kw):
    """一个板块：头像、名字和板块切换固定不动，换的是横幅上的字和下面的文章。"""
    name = "h1" if not banner else "p"
    page(path, lang, title, desc, f"""<div class="sky">{f'<h1 class="title wrap" lang="zh-CN">{banner}</h1>' if banner else ''}{EDGE}</div>
<main class="wrap">
<header class="hello"><img src="{AVATAR}?size=460" alt="" width="184" height="184">
<div><{name} class="name" lang="en">Seymour</{name}>
<p lang="en">See More Sky</p></div></header>
{tabs(lang, path)}
{f'<p class="intro">{intro}</p>' if intro else ''}
<ul class="list">
{items}
</ul>
</main>""", "comic", **kw)


def load(lang):
    out = {}
    for f in sorted((ROOT / "posts").glob("[0-9][0-9].md" if lang == "zh" else "[0-9][0-9].en.md")):
        head, md = f.read_text(encoding="utf-8").strip().split("\n", 1)
        out[f.name[:2]] = {"date": DATES[f.name[:2]], "title": head.split("｜")[-1].strip(), "md": md}
    return out


POSTS = {l: load(l) for l in T}

for lang, t in T.items():
    o = OTHER[lang]
    ocode, posts, nos = T[o]["code"], POSTS[lang], list(POSTS[lang])
    for i, no in enumerate(nos):
        p, twin = posts[no], POSTS[o].get(no)
        text, heads = body(p["md"], lang)
        toc = "".join(f'<li><a href="#s{k}">{tidy(html.escape(h)) if lang == "zh" else html.escape(h)}</a></li>' for k, h in enumerate(heads, 1))
        near = [(nos[i - 1], "prev")] if i else []
        near += [(nos[i + 1], "next")] if i + 1 < len(nos) else []
        nav = "".join(f'<a href="{BASE}{t["base"]}{n}/"><small>{t[w]}</small>{html.escape(posts[n]["title"])}</a>' for n, w in near)
        first = next(l for l in p["md"].splitlines() if l.strip() and not l.startswith("#"))
        sub = f'<p class="sub" lang="{ocode}">{html.escape(twin["title"])}</p>' if twin else ""
        ai = f'<span class="ai">AI-generated from the <a href="{BASE}{no}/" hreflang="zh-CN">Chinese original</a></span>' if lang == "en" else ""
        tweet = f'<a href="{TWEETS[no]}">{t["tweet"]}</a>' if no in TWEETS else ""
        page(f"{BASE}{t['base']}{no}/", lang, f"{t['series']}｜{p['title']}" if lang == "zh" else f"{p['title']} | {t['series']}", first,
             f"""<main class="post">
<header>{top(BASE + t['base'], t['series'], lang, t['no'].format(no), BANNER)}
<h1>{tidy(html.escape(p['title'])) if lang == 'zh' else html.escape(p['title'])}</h1>
{sub}
<p class="meta"><span>{t['no'].format(no)}</span><time datetime="{p['date']}">{day(p['date'], lang)}</time>{tweet}{ai}</p></header>
<details class="toc"><summary>{t['toc']}<span class="now"></span></summary><ol>{toc}</ol></details>
<article>
{text}
</article>
<nav>{nav}<a href="{BASE}{t['base']}">{t['all']}</a></nav>
</main>""", "read", {l: f"{BASE}{T[l]['base']}{no}/" for l in T if no in POSTS[l]}, now=BASE + t["base"])

    sub = lambda no: f'<small lang="{ocode}">{html.escape(POSTS[o][no]["title"])}</small>' if no in POSTS[o] else ""
    board(BASE + t["base"], lang, t["series"], t["intro"], "\n".join(
        entry(f"{BASE}{t['base']}{no}/", p["title"], sub(no), lead(p["md"]),
              f'<span>{t["no"].format(no)}</span><time datetime="{p["date"]}">{day(p["date"], lang)}</time>')
        for no, p in posts.items()),
        banner=BANNER, intro=t["intro"] + t["note"],
        alt={l: BASE + T[l]["base"] for l in T})

index = "\n".join(f"- [{no} {p['title']}]({SITE}/{no}/)" + (f"（[English]({SITE}/en/{no}/)）" if no in POSTS["en"] else "")
                  for no, p in POSTS["zh"].items())
(ROOT / "README.md").write_text(f"""# {T['zh']['series']}

{T['zh']['intro']}（内含 AI 生成的英文版）

在线阅读：{SITE}/

觉得有意思的话，欢迎点个 Star。

## 目录

{index}

## Links

- 推特：{X_URL}
- 连载网站：{SITE}/
- GitHub 仓库：{REPO}
""", encoding="utf-8")
print({l: len(p) for l, p in POSTS.items()})
