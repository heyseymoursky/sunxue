// 深浅切换，记住读者的选择
const root = document.documentElement;
document.getElementById("theme").onclick = () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.theme = root.dataset.theme; } catch {}
};

// 目录：标出当前一节；宽屏一直展开，窄屏点开后选完就收起
const toc = document.querySelector(".toc");
if (toc) {
  const wide = matchMedia("(min-width: 56rem)");
  const fit = () => { toc.open = wide.matches; };
  fit(); wide.onchange = fit;
  const heads = [...document.querySelectorAll("article h2")];
  const links = [...toc.querySelectorAll("a")];
  const now = toc.querySelector(".now");
  let picked = -1; // 刚点过的一节：靠近页尾时滚不到顶，也要标对
  const mark = () => {
    const end = innerHeight + scrollY >= document.body.scrollHeight - 4;
    const i = picked >= 0 ? picked : end ? heads.length - 1 : heads.filter(h => h.getBoundingClientRect().top < innerHeight * .3).length - 1;
    links.forEach((a, k) => k === i ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
    now.textContent = i < 0 ? "" : links[i].textContent;
  };
  links.forEach((a, k) => a.addEventListener("click", () => { picked = k; fit(); mark(); }));
  for (const e of ["wheel", "touchmove", "keydown"]) addEventListener(e, () => { picked = -1; }, { passive: true });
  addEventListener("click", e => { if (!toc.contains(e.target)) fit(); });
  addEventListener("keydown", e => { if (e.key === "Escape") fit(); });
  addEventListener("scroll", mark, { passive: true }); mark();
}

// 导出图片：点了才加载出图脚本
const shot = document.getElementById("export");
if (shot) shot.onclick = async () => {
  shot.disabled = true;
  try { await (await import(shot.dataset.js)).open(); } finally { shot.disabled = false; }
};
