// 把当前文章切成一组 3:4 的图片，每张底部带 Seymour 的标识。点“导出图片”时才加载。
// 先用网页自己的样式排好版（.card），再照着每个字的位置画到画布上，所以图片和网页是同一套字体和版式。
const W = 768, H = 1024, SCALE = 3, TOP = 48, COL = 680; // 每张 2304×3072
const LIMIT = 912; // 正文最低到哪里，再往下是标识
const MOST = 6; // 一篇最多几张
const SKY = 1.7; // 封面横幅只有一条，天空按横幅的 1.7 倍高画，露出下半截
const AVATAR = "https://avatars.githubusercontent.com/u/374912386?s=320"; // heyseymoursky 的 GitHub 头像
const en = document.documentElement.lang === "en";
const CLOSERS = /^[”’）》)]/, END = en ? /[.?!][”’)]*\s*$/ : /[。！？][”’）》]*\s*$/;
const make = (tag, cls, html = "") => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });
const wait = (promise, ms) => Promise.race([promise, new Promise(r => setTimeout(r, ms))]);

const picture = (src, cors) => new Promise((ok, no) => {
  const i = new Image();
  if (cors) i.crossOrigin = "anonymous";
  i.onload = () => ok(i); i.onerror = no; i.src = src;
});

/* ---------- 排版 ---------- */

// 一句话、一个小标题、一个出处，各是一块；图片只在块与块之间断开
function cut(article) {
  const atoms = [], push = (block, wrap, nodes, kind) => atoms.push({ block, wrap, nodes, kind });
  const split = t => t.match(en ? /[^.?!,;]+[.?!,;]*[”’)]*\s*|[.?!,;]+[”’)]*\s*/g : /[^。！？，；]+[。！？，；]*|[。！？，；]+/g) || [];
  const sentences = (el, block, wrap, kind) => {
    let run = [], size = 0, ended = false;
    const flush = () => { if (run.length) push(block, wrap, run, kind); run = []; size = 0; ended = false; };
    for (const n of [...el.childNodes].flatMap(n => n.nodeType === 3 ? split(n.data).map(t => new Text(t)) : [n])) {
      if (ended && !CLOSERS.test(n.textContent)) flush();
      run.push(n); size += n.textContent.length;
      // 特别长的一句，一张图可能放不下，才允许在逗号处断开
      ended = ended || n.nodeName === "BR" || END.test(n.textContent) || size > (en ? 560 : 200) && /[，；,;]\s*$/.test(n.textContent);
    }
    flush();
  };
  for (const el of article.children) {
    if (el.tagName === "H2") {
      if (el.textContent === "Links") break; // 图片里点不了链接，每张底部已经有网址
      push(el, null, [...el.childNodes], "h2");
    } else if (el.tagName === "IMG") push(el, null, [], "img");
    else if (/^[OU]L$/.test(el.tagName)) [...el.children].forEach((li, k) => { li.value = k + 1; sentences(li, el, li, "li"); });
    else if (el.tagName === "BLOCKQUOTE") for (const p of el.children) {
      const cite = p.querySelector("cite"), ask = p.querySelector(".ask"), reply = p.querySelector(".reply");
      cite?.remove();
      if (ask) { push(p, ask, [...ask.childNodes], "ask"); sentences(reply, p, reply, "quote"); } else sentences(p, p, null, "quote");
      if (cite) push(p, cite, [...cite.childNodes], "cite");
    } else sentences(el, el, null, "p");
  }
  return atoms;
}

function compose(atoms) {
  const art = document.createElement("article");
  let block, outer, wrap, inner;
  for (const a of atoms) {
    if (a.block !== block) {
      block = a.block; wrap = null; outer = block.cloneNode(false); outer.removeAttribute("id");
      if (["quote", "ask", "cite"].includes(a.kind)) { const q = document.createElement("blockquote"); q.append(outer); art.append(q); } else art.append(outer);
    }
    if (a.wrap !== wrap || !a.wrap) { wrap = a.wrap; inner = wrap ? outer.appendChild(wrap.cloneNode(false)) : outer; }
    inner.append(...a.nodes.map(n => n.cloneNode(true)));
  }
  art.normalize();
  return art;
}

// 每张尽量排满，少拆段落，不拆引用；小标题和冒号结尾的句子不落在最后一行。
// 返回每张图到第几块为止，和最后一张空着多少（0 到 1）
function paginate(first, test, atoms, line) {
  const n = atoms.length, best = Array(n + 1).fill(null);
  const fill = (card, i, j) => { const art = card.appendChild(compose(atoms.slice(i, j))), left = (LIMIT - bottom(card, art)) / line; art.remove(); return left; };
  const cost = (left, j) => {
    if (!best[j] || (j < n && (["h2", "ask"].includes(atoms[j - 1].kind) || atoms[j].kind === "cite" || /[：:]\s*$/.test(atoms[j - 1].nodes.map(x => x.textContent).join(""))))) return Infinity;
    const broken = j < n && atoms[j].block === atoms[j - 1].block && atoms[j].kind !== "li";
    return best[j].cost + 60 + (j < n ? left * left : left / 2) + (broken ? (atoms[j].kind === "p" ? 7 : 40) : 0);
  };
  const pick = (card, i) => {
    for (let j = i + 1, left; j <= n && (left = fill(card, i, j)) >= 0; j++) { const c = cost(left, j); if (c < (best[i]?.cost ?? Infinity)) best[i] = { cost: c, j }; }
  };
  best[n] = { cost: 0 };
  test.replaceChildren();
  for (let i = n - 1; i > 0; i--) pick(test, i);
  pick(first, 0); // 第一张上面有横幅和标题
  if (!best[0]) return null;
  const ends = [];
  for (let i = 0; i < n; i = best[i].j) ends.push(best[i].j);
  return { ends, empty: fill(test, ends.at(-2) ?? 0, n) * line / LIMIT };
}

// 字从大到小试，直到一篇不超过 MOST 张、最后一张也不是只剩几行；中文每行正好排满整数个字
const SIZES = en ? [26, 25, 24, 23, 22, 21] : [25, 26, 27, 28, 29, 30].map(n => COL / n);
const bottom = (card, el) => el.getBoundingClientRect().bottom - card.getBoundingClientRect().top;

function layout(root, atoms, cover, no) {
  const first = root.appendChild(make("section", "card cover")), test = root.appendChild(make("section", "card"));
  first.append(...cover);
  const n = atoms.length, head = bottom(first, first.lastChild);
  let best;
  for (const zi of SIZES) {
    root.style.setProperty("--zi", zi + "px");
    const last = zi === SIZES[SIZES.length - 1], all = compose(atoms); test.replaceChildren(all);
    if (!last && head + all.offsetHeight > MOST * LIMIT) continue; // 明显放不下，直接试下一号
    const now = paginate(first, test, atoms, parseFloat(getComputedStyle(all).lineHeight));
    if (now && (!best || now.ends.length < best.ends.length)) best = { ...now, zi };
    if (best && best.ends.length <= MOST && best.empty < .7) break;
  }
  if (!best) throw new Error("有一句话太长，一张图放不下");
  root.style.setProperty("--zi", best.zi + "px");
  test.remove();
  let from = 0;
  best.ends.forEach((to, k) => {
    const card = k ? root.appendChild(make("section", "card")) : first, art = card.appendChild(compose(atoms.slice(from, to))); from = to;
    for (const img of art.querySelectorAll("img")) { // 这一张还有空，配图就放大一些
      const k = Math.min(COL / img.width, (img.height + LIMIT - bottom(card, art)) / img.height);
      if (k > 1) Object.assign(img, { width: img.width * k, height: img.height * k });
    }
  });
  const cards = [...root.children], text = s => s.replace(/\s/g, "");
  if (text(cards.map(c => c.querySelector("article")?.textContent ?? "").join("")) !== text(atoms.flatMap(a => a.nodes.map(x => x.textContent)).join(""))) throw new Error("图片里的字和网页对不上");
  // 标识：头像、名字、X 账号、这一篇的网址，右边是第几篇、第几张
  const url = document.querySelector("link[rel=canonical]").href.replace(/^https:\/\/|\/$/g, "");
  cards.forEach((c, k) => {
    const foot = c.appendChild(make("div", "sign", `<img alt=""><p><b>Seymour</b><span>@imseymourskye</span></p><p class="url"></p><div class="no">${no}<br><i>${k + 1} / ${cards.length}</i></div>`));
    foot.querySelector(".url").textContent = url;
  });
  return cards;
}

/* ---------- 画图 ---------- */

const baselines = new Map(); // 每种字体：字框顶部到基线的距离。英文页里的中文字要按中文量
function baseline(from, font, root) {
  const lang = from.closest("[lang]").lang, key = lang + font;
  if (!baselines.has(key)) {
    const el = root.appendChild(make("div", ""));
    el.style.cssText = "position:absolute;top:0;left:0;white-space:nowrap;line-height:2";
    el.lang = lang; el.style.font = font; el.style.lineHeight = "2";
    el.innerHTML = '<span>字x</span><b style="display:inline-block;width:0;height:0"></b>';
    const r = document.createRange(); r.setStart(el.firstChild.firstChild, 1); r.setEnd(el.firstChild.firstChild, 2);
    baselines.set(key, el.lastChild.getBoundingClientRect().bottom - r.getBoundingClientRect().top);
    el.remove();
  }
  return baselines.get(key);
}

function drawText(ctx, node, at, root) {
  const cs = getComputedStyle(node.parentElement), size = parseFloat(cs.fontSize);
  if (!size || !node.data.trim()) return;
  const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, base = baseline(node.parentElement, font, root);
  const runs = [], range = document.createRange();
  let i = 0;
  for (const c of node.data) { // 西文按词画，汉字和标点一个一个画
    range.setStart(node, i); range.setEnd(node, i += c.length);
    const r = range.getClientRects()[0], last = runs[runs.length - 1];
    if (!c.trim() || !r) { runs.push(null); continue; }
    const kind = c === "—" ? "dash" : c < "\u2e80" && (en || !/[“”‘’]/.test(c)) ? "latin" : "";
    if (last && kind && last.kind === kind && Math.abs(last.top - r.top) < 1) { last.text += c; last.right = r.right; } else runs.push({ text: c, kind, left: r.left, right: r.right, top: r.top });
  }
  ctx.font = font; ctx.fillStyle = cs.color; ctx.textBaseline = "alphabetic";
  const stroke = parseFloat(cs.webkitTextStrokeWidth) || 0;
  for (const r of runs) if (r) {
    if (r.kind === "dash" && !en) { // 中文破折号在画布上会换成短的那种，直接画成一条线
      ctx.fillRect(r.left - at.left + size * .06, r.top - at.top + base - size * .42, r.right - r.left - size * .12, size * .052); continue;
    }
    // 有的标点在网页里只占半个字宽，画布上是整个字宽：前引号、前括号靠右对齐，其余靠左
    const extra = ctx.measureText(r.text).width - (r.right - r.left);
    const x = r.left - at.left - (/^[“‘《（「【]$/.test(r.text) && extra > size * .3 ? extra : 0), y = r.top - at.top + base;
    if (stroke) { ctx.strokeStyle = cs.webkitTextStrokeColor; ctx.lineWidth = stroke; ctx.lineJoin = "miter"; ctx.miterLimit = 4; ctx.strokeText(r.text, x, y); }
    ctx.fillText(r.text, x, y);
  }
}

function drawSvg(ctx, svg, box) {
  const v = svg.viewBox.baseVal, fit = svg.getAttribute("preserveAspectRatio") || "";
  const s = Math[fit.includes("slice") ? "max" : "min"](box.w / v.width, box.h / v.height);
  if (getComputedStyle(svg).overflowX !== "visible") { ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip(); }
  ctx.translate(box.x + (box.w - v.width * s) / 2 - v.x * s, box.y + (box.h - v.height * s) / (fit.includes("YMax") ? 1 : 2) - v.y * s);
  ctx.scale(s, s);
  for (const el of svg.children) {
    const cs = getComputedStyle(el), p = el.tagName === "circle" ? new Path2D() : new Path2D(el.getAttribute("d"));
    if (el.tagName === "circle") p.arc(0, 0, el.r.baseVal.value, 0, Math.PI * 2);
    ctx.fillStyle = cs.fill; ctx.strokeStyle = cs.stroke; ctx.lineWidth = parseFloat(cs.strokeWidth); ctx.lineJoin = cs.strokeLinejoin;
    if (cs.paintOrder.startsWith("stroke")) { ctx.stroke(p); ctx.fill(p); } else { ctx.fill(p); ctx.stroke(p); }
  }
}

function draw(ctx, el, at, art) {
  const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  const box = { x: r.left - at.left, y: r.top - at.top, w: r.width, h: r.height };
  const scoped = f => { ctx.save(); f(); ctx.restore(); };
  if (el.classList.contains("sky")) scoped(() => {
    ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
    const h = box.h * SKY, w = 1600 * h / 440; ctx.drawImage(art.sky, box.x + (box.w - w) * .86, box.y + box.h - h, w, h); // 横幅很矮，只取天空的下半截
  });
  else if (!/^rgba\(.*, 0\)$|^transparent$/.test(cs.backgroundColor)) { ctx.fillStyle = cs.backgroundColor; ctx.fillRect(box.x, box.y, box.w, box.h); }
  if (el.tagName === "EM" && cs.backgroundImage !== "none") { // 强调的淡紫底色
    ctx.fillStyle = cs.getPropertyValue("--mark");
    for (const q of el.getClientRects()) ctx.fillRect(q.left - at.left, q.top - at.top + q.height * .58, q.width, q.height * .36);
  }
  const rule = parseFloat(cs.borderTopWidth);
  if (rule && cs.borderTopStyle === "solid") { ctx.fillStyle = cs.borderTopColor; ctx.fillRect(box.x, box.y, box.w, rule); }
  if (el.matches("blockquote + blockquote")) { ctx.fillStyle = cs.getPropertyValue("--line"); ctx.fillRect(44, box.y, COL, 1.5); }
  if (el.tagName === "IMG") return scoped(() => {
    const face = el.closest(".sign");
    if (face) { ctx.beginPath(); ctx.arc(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, 0, Math.PI * 2); ctx.clip(); }
    const img = face ? art.face : art.images.get(el.src);
    if (img) ctx.drawImage(img, box.x, box.y, box.w, box.h);
  });
  if (el.tagName === "svg") return scoped(() => drawSvg(ctx, el, box));
  if (el.tagName === "LI") { // 编号和圆点不在文字里，单独画
    const range = document.createRange(); range.selectNodeContents(el);
    const q = range.getClientRects()[0], font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.font = font; ctx.textAlign = "right"; ctx.fillStyle = cs.getPropertyValue("--link");
    ctx.fillText(el.parentElement.tagName === "OL" ? el.value + "." : "•", box.x - 12, q.top - at.top + baseline(el, font, art.root));
    ctx.textAlign = "left";
  }
  for (const n of el.childNodes) n.nodeType === 3 ? drawText(ctx, n, at, art.root) : n.nodeType === 1 && draw(ctx, n, at, art);
}

/* ---------- 生成 ---------- */

async function render(tell) {
  const root = document.body.appendChild(make("div", "shots")); root.lang = document.documentElement.lang;
  try {
    const banner = document.getElementById("cover");
    if (banner.dataset.font && !document.querySelector(`link[href="${banner.dataset.font}"]`)) { // 横幅上的漫画字体，平时不加载
      const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: banner.dataset.font });
      const loaded = new Promise(r => { link.onload = link.onerror = r; }); document.head.append(link); await wait(loaded, 8000);
    }
    const page = document.querySelector(".post"), source = page.querySelector("article").cloneNode(true);
    // 先取图片：头像、天空、正文配图
    const svg = await (await fetch(new URL("sky.svg", import.meta.url))).text(), tall = 150 * SKY * SCALE;
    const art = { root, images: new Map() };
    [art.sky, art.face] = await Promise.all([
      picture("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace("<svg ", `<svg width="${Math.round(1600 * tall / 440)}" height="${tall}" `))), picture(AVATAR, true)]);
    for (const img of source.querySelectorAll("img")) {
      const real = await picture(img.src); art.images.set(img.src, real);
      const k = Math.min(COL / real.naturalWidth, LIMIT * .45 / real.naturalHeight);
      Object.assign(img, { width: Math.round(real.naturalWidth * k), height: Math.round(real.naturalHeight * k), loading: "eager" });
    }
    // 等字体到齐再量尺寸。字体网站连不上时最多等一会儿，用系统字体出图
    const atoms = cut(source), title = make("h1", "big", page.querySelector("h1").innerHTML);
    title.style.fontSize = en ? "52px" : Math.max(48, Math.min(COL / title.textContent.length, 76)) + "px";
    const no = banner.dataset.no, cover = [make("div", "sky", banner.innerHTML), make("p", "no", no), title, ...[...page.querySelectorAll(".sub, .ai")].map(x => x.cloneNode(true))];
    root.append(make("section", "card cover"), make("section", "card"));
    root.firstChild.append(...cover); root.lastChild.append(compose(atoms), make("div", "sign", `<p><b>Seymour</b><span>@0123456789 / </span></p><div class="no">${no}</div>`));
    const need = new Map(); // 每种字体用到的字
    for (const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); walk.nextNode();) {
      const cs = getComputedStyle(walk.currentNode.parentElement), f = `${cs.fontStyle} ${cs.fontWeight} 17px ${cs.fontFamily}`;
      need.set(f, (need.get(f) || "") + walk.currentNode.data);
    }
    await wait(Promise.all([...need].map(([f, t]) => document.fonts.load(f, t).catch(() => 0))), 20000);
    await wait(document.fonts.ready, 8000);
    root.replaceChildren();

    const cards = layout(root, atoms, cover, no), files = [];
    const canvas = Object.assign(document.createElement("canvas"), { width: W * SCALE, height: H * SCALE }), ctx = canvas.getContext("2d");
    canvas.lang = root.lang; if ("lang" in ctx) ctx.lang = root.lang; // 破折号等按中文字形画
    const name = "Seymour-" + location.pathname.split("/").filter(Boolean).join("-");
    for (const [k, card] of cards.entries()) {
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      draw(ctx, card, card.getBoundingClientRect(), art);
      let blob = await new Promise(r => canvas.toBlob(r, "image/png"));
      if (blob.size > 4.5e6) blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", .94)); // 有照片的那张会很大，X 每张最多 5 MB
      files.push(new File([blob], `${name}-${String(k + 1).padStart(2, "0")}.${blob.type === "image/png" ? "png" : "jpg"}`, { type: blob.type }));
      tell(k + 1, cards.length);
    }
    return files;
  } finally { root.remove(); }
}

/* ---------- 保存 ---------- */

// 打成一个 ZIP（PNG 已经压缩过，只装不压）
async function zip(files) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const parts = [], index = [];
  let at = 0;
  const pack = list => { // [字节数, 值]…
    const v = new DataView(new ArrayBuffer(list.reduce((s, [n]) => s + n, 0))); let o = 0;
    for (const [n, x] of list) { n === 2 ? v.setUint16(o, x, true) : v.setUint32(o, x, true); o += n; }
    return v.buffer;
  };
  const d = new Date(), stamp = [[2, d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1], [2, (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()]];
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer()), name = new TextEncoder().encode(f.name);
    let crc = 0xffffffff;
    for (const b of data) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
    const info = [[2, 20], [2, 0], [2, 0], ...stamp, [4, ~crc >>> 0], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    parts.push(pack([[4, 0x04034b50], ...info]), name, data);
    index.push(pack([[4, 0x02014b50], [2, 20], ...info, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), name);
    at += 30 + name.length + data.length;
  }
  const size = index.reduce((s, x) => s + x.byteLength, 0);
  return new Blob([...parts, ...index, pack([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])], { type: "application/zip" });
}

function download(blob, name) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

const touch = matchMedia("(pointer: coarse)").matches;
async function save(files) {
  if (touch && navigator.canShare?.({ files })) { // 手机：系统分享面板里可以一次存进相册
    try { return await navigator.share({ files }); } catch (e) { if (e.name === "AbortError") return; }
  }
  if (touch) for (const f of files) { download(f, f.name); await new Promise(r => setTimeout(r, 400)); } // 有的安卓浏览器一次最多分享 10 张，改成逐张下载
  else download(await zip(files), files[0].name.replace(/-\d+\.\w+$/, ".zip"));
}

/* ---------- 预览窗口 ---------- */

const T = en
  ? { title: "Images", making: "Making images…", count: n => `${n} images`, save: "Save all", close: "Close", hint: touch ? "You can also touch and hold one image to save it." : "Saves one ZIP file. Click an image to save just that one.", fail: "The images could not be made. Check your connection and try again." }
  : { title: "导出图片", making: "正在生成图片…", count: n => `共 ${n} 张`, save: "保存全部", close: "关闭", hint: touch ? "也可以长按某一张，单独保存。" : "保存下来是一个 ZIP 压缩包。点某一张可以单独保存。", fail: "图片没有生成。检查一下网络，再点一次“导出图片”。" };

export async function open() {
  const box = document.body.appendChild(make("dialog", "export", `<header><h2>${T.title}</h2><p role="status">${T.making}</p><button type="button" class="close" aria-label="${T.close}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg></button></header><div class="strip"></div><footer><p>${T.hint}</p><button type="button" class="save" disabled>${T.save}</button></footer>`));
  const status = box.querySelector("[role=status]"), button = box.querySelector(".save"), urls = [];
  box.querySelector(".close").onclick = () => box.close();
  box.onclick = e => { if (e.target === box) box.close(); };
  box.onclose = () => { urls.forEach(u => URL.revokeObjectURL(u)); box.remove(); };
  box.showModal();
  try {
    const files = await render((k, n) => { status.textContent = `${T.making} ${k} / ${n}`; });
    files.forEach((f, k) => {
      const img = Object.assign(new Image(), { src: URL.createObjectURL(f), alt: `${k + 1} / ${files.length}`, width: W, height: H }); urls.push(img.src);
      const cell = touch ? img : Object.assign(document.createElement("a"), { href: img.src, download: f.name });
      if (cell !== img) cell.append(img);
      box.querySelector(".strip").append(cell);
    });
    status.textContent = T.count(files.length);
    button.disabled = false;
    button.onclick = () => save(files);
    return files;
  } catch (e) { console.error(e); status.textContent = T.fail; }
}
