// Menu sheet layout for the life layer: header, Play (Cheese's Day, the folk tale hunt), Look around, Language, a quiet footer.
// It only moves and hides the nodes that index.html and alive.js put in #sheet; their handlers stay where they are.
// Copy: viewer/alive/i18n.json (scripts/menu_i18n.py). Labels follow <html lang>.
(() => {
  const SRC = document.currentScript && document.currentScript.src;
  const I18N_URL = SRC ? new URL("i18n.json", SRC).href : "alive/i18n.json";
  let A = null;                                   // alive/i18n.json, all languages
  const lang = () => document.documentElement.lang || "ko";
  const t = k => (A && ((A[lang()] || {})[k] || (A.ko || {})[k])) || "";
  const $ = id => document.getElementById(id);

  // the two buttons alive.js adds to the sheet: a row of two id-less .tog buttons (menuIntro, resetProgress)
  function aliveRow(sheet) {
    for (const r of sheet.querySelectorAll(":scope > .row")) {
      const b = [...r.children];
      if (b.length === 2 && b.every(x => x.tagName === "BUTTON" && !x.id && x.classList.contains("tog"))) return r;
    }
    return null;
  }

  let tries = 0;
  (function wait() {
    const S = window.SeoulAlive, sheet = $("sheet");
    if (S && S.panel && sheet && aliveRow(sheet) && $("bHome") && $("langs")) return build(S, sheet);
    if (++tries < 300) setTimeout(wait, 100);      // 30 s; without alive.js the base sheet stays as it is
  })();

  function build(Alive, sheet) {
    const css = document.createElement("style");
    css.textContent = `
#sheet{max-height:88dvh;word-break:keep-all;overflow-wrap:anywhere}
html:lang(ja) #sheet,html:lang(zh-Hans) #sheet{word-break:normal;line-break:strict}
#sheet [hidden]{display:none!important}
#sheet > h2[data-i18n="title"]{font-size:19px;margin:0 0 4px}
#sheet .mAbout{margin:0 0 4px}
#sheet .mH,#sheet > h2[data-i18n="language"]{margin:16px 0 8px;font-size:13px;font-weight:600;opacity:.6;letter-spacing:.5px}
#sheet .mBig{display:flex;gap:12px;align-items:center;width:100%;min-height:58px;box-sizing:border-box;text-align:left;margin:0 0 8px;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,236,200,.18);background:rgba(255,255,255,.06)}
#sheet .mBig svg{flex:none;width:34px;height:34px}
#sheet .mBig > span{flex:1;min-width:0}
#sheet .mBig.mHid i{opacity:.55}
#sheet .mBig .mChev{flex:none;display:grid;place-items:center;opacity:.7}
#sheet .mBig .mChev svg{width:20px;height:20px}
#sheet .mBig b{font-size:15px;font-weight:600;color:var(--gold,#ffd54a)}
#sheet .mBig i{font-style:normal;font-variant-numeric:tabular-nums;font-size:12.5px;margin-left:6px;color:#f3d9c4;white-space:nowrap}
#sheet .mHunt{display:flex;gap:8px;align-items:stretch}
#sheet .mHunt .mBig{flex:1;min-width:0}
#sheet .mAlbum{flex:none;margin:0 0 8px;padding:0 14px;min-height:44px;border-radius:12px;background:rgba(255,255,255,.08);font-size:13.5px;white-space:nowrap}
#sheet .row.mChips{margin:0 0 4px}
#sheet .tog{min-height:44px}
#sheet .mFoot{margin-top:18px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08);font-size:12px;line-height:1.6}
#sheet .mFoot p{margin:0;font-size:12px;opacity:1}
#sheet .mKeys{opacity:.6;margin-bottom:6px}
#sheet .mKeys span{display:block}
#sheet .mFoot .lic{margin:0;opacity:.6}
#sheet .tog.mLink{background:none;padding:0 4px;border-radius:6px;min-height:44px;font-size:12px;text-decoration:underline;text-underline-offset:3px;color:inherit}
#sheet .tog.mLink.on{background:none;color:var(--gold,#ffd54a)}
#sheet .mReset{display:block;margin:2px 0 0 -4px;opacity:.5}
@media (hover:hover){#sheet .mBig:hover,#sheet .mAlbum:hover{background:rgba(255,255,255,.11)} #sheet .mReset:hover{opacity:.85}}
@media (hover:none),(pointer:coarse){#sheet .mKeys{display:none}}
#sheet .mX{position:sticky;top:-10px;float:right;z-index:2;width:44px;height:44px;margin:-6px -8px 0 8px;display:grid;place-items:center;border-radius:50%;background:rgba(255,255,255,.08);color:var(--silk,#f3e9d8)}
#sheet .mX svg{width:18px;height:18px}
#menu .mIc{display:none;width:18px;height:18px}
#menu[aria-expanded="true"] span{display:none} #menu[aria-expanded="true"] .mIc{display:block}
#menu[aria-expanded="true"]{z-index:11}
@media (hover:hover){#sheet .mX:hover{background:rgba(255,255,255,.16)}}
@media (min-width:900px){
  #sheet{top:calc(62px + var(--st));bottom:auto;right:calc(8px + var(--sr));max-height:calc(100dvh - 70px - var(--st) - var(--sb));border-radius:16px;padding:16px 18px 10px;box-shadow:0 8px 32px rgba(0,0,0,.4)}
  #sheet .mX{top:-16px}
}`;
    document.head.appendChild(css);

    const panel = $("startPanel");
    const icon = sel => { const s = panel && panel.querySelector(sel + " svg"); return s ? s.cloneNode(true) : document.createElement("span"); };
    const el = (tag, cls, kids = []) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
    const btn = (cls, kids) => { const b = el("button", cls, kids); b.type = "button"; return b; };

    // base and alive nodes, moved (never recreated)
    const title = sheet.querySelector(':scope > h2[data-i18n="title"]');
    const about = sheet.querySelector(':scope > p[data-i18n="about"]');
    const help = sheet.querySelector(':scope > p[data-i18n="deskHelp"]');
    const lic = sheet.querySelector(":scope > p.lic");
    const langH = sheet.querySelector(':scope > h2[data-i18n="language"]'), langs = $("langs");
    const baseRow = $("bHome").parentElement;     // bFollowCat, bPlay, bSeams, bHome, bFull
    const aRow = aliveRow(sheet), [introBtn, resetBtn] = aRow.children;
    const bHome = $("bHome"), bFull = $("bFull"), bSeams = $("bSeams");

    // new nodes
    const pAbout = el("p", "mAbout");
    const hEnjoy = el("h3", "mH"), hBrowse = el("h3", "mH");
    const dayB = el("b"), dayN = el("i"), huntB = el("b"), huntN = el("i");
    const day = btn("mBig mDay", [icon(".day"), el("span", "", [dayB, dayN])]);
    const huntGo = btn("mBig", [icon(".hunt"), el("span", "", [huntB, huntN])]);
    const chev = document.createElement("i"); chev.className = "mChev";
    chev.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
    huntGo.append(chev);
    const hunt = el("div", "mHunt", [huntGo]);      // owner 12/09: the whole row opens the album (no separate album button)
    const chips = el("div", "row mChips");
    const keys = el("p", "mKeys", [el("span"), el("span"), el("span")]);
    const hMake = el("h3", "mH"), making = el("div", "row mChips mMaking");    // owner 12/09: 제작, chips like 둘러보기
    const foot = el("div", "mFoot");

    // order (mobile first, desktop the same)
    if (about) { about.hidden = true; about.after(pAbout); } else title.after(pAbout);
    pAbout.after(hEnjoy, day, hunt, hBrowse, chips);
    chips.append(bHome, bFull, introBtn);
    chips.after(langH, langs);
    if (help) help.hidden = true;
    baseRow.hidden = true; aRow.hidden = true;     // what is left in them: bFollowCat and bPlay (already hidden), nothing
    resetBtn.classList.add("mLink"); bSeams.removeAttribute("data-i18n");
    resetBtn.classList.add("mReset");
    making.append(bSeams);
    foot.append(keys); langs.after(hMake, making);
    if (lic) foot.append(lic);
    foot.append(resetBtn);
    sheet.append(foot);                            // after the hidden story list, so it is last

    const fsOK = !!document.fullscreenEnabled && !/iPhone|iPod/.test(navigator.userAgent);
    bFull.hidden = !fsOK;
    // F toggles full screen in index.html; the line goes where full screen does not exist
    keys.children[2].hidden = !fsOK;

    const huntOn = () => Alive.HUNT != null ? !!Alive.HUNT : !!(panel && !panel.querySelector(".hunt")?.hidden);
    const LS = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };

    function render() {
      if (!A) return;
      const n = Alive.DAY ? Alive.DAY.length : 12;
      const k = +(LS("seoulDayStep") || 0), mid = LS("seoulDayStep") != null && k > 0 && k < n && LS("seoulDayDone") !== "1";
      pAbout.textContent = t("menuAbout");
      hEnjoy.textContent = t("menuEnjoy"); hBrowse.textContent = t("menuBrowse");
      dayB.textContent = mid ? t("dayResume") : t("entryDay"); dayN.textContent = mid ? (k + 1) + "/" + n : "";
      day.hidden = !!Alive.failed;
      const found = Alive.hunt && Alive.hunt.found ? Alive.hunt.found.size : 0, N = Alive.SEC ? Alive.SEC.length : 10;
      huntB.textContent = t("entryHunt"); const hid = !!(Alive.hunt && Alive.hunt.off); huntN.textContent = found + "/" + N + (hid ? " (" + t("menuHuntHidden") + ")" : ""); huntGo.classList.toggle("mHid", hid);
      huntGo.setAttribute("aria-label", t("menuHuntAria")); hunt.hidden = !huntOn() || !!Alive.failed;
      keys.children[0].textContent = t("menuKeyZoom"); keys.children[1].textContent = t("menuKeyDay"); keys.children[2].textContent = t("menuKeyFull");
      hMake.textContent = t("menuMaking"); bSeams.textContent = t("menuSeams");
      xBtn.setAttribute("aria-label", t("menuClose")); xBtn.title = t("menuClose");
      hEnjoy.hidden = day.hidden && hunt.hidden;
    }

    const menu = $("menu");
    const closeSheet = () => { if (sheet.classList.contains("open")) menu.click(); };   // the base toggle
    // the start panel's own buttons start or resume the day and the hunt, so all three entry points behave alike
    day.onclick = () => { const b = panel && panel.querySelector(".day"); if (b) b.click(); else { closeSheet(); Alive.startTour("day", { k: 0 }); } };
    huntGo.onclick = () => { if (Alive.panel && Alive.panel.startHunt) Alive.panel.startHunt(); else { closeSheet(); if (Alive.huntUI && Alive.huntUI.open) Alive.huntUI.open(); } };   // closes the menu, opens the album
    resetBtn.addEventListener("click", () => setTimeout(render, 0));

    // closing (owner 12/09): the menu button toggles and turns into an X, an X in the header, Esc, a tap on the painting,
    // a downward swipe on phones; focus goes back to the menu button
    const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>';
    const xBtn = btn("mX"); xBtn.innerHTML = X; xBtn.onclick = () => { closeSheet(); const f = () => { try { menu.focus({ preventScroll: true }); } catch (e) {} }; f(); setTimeout(f, 0); };
    title.before(xBtn);
    const mIc = document.createElement("i"); mIc.className = "mIc"; mIc.innerHTML = X; menu.append(mIc);
    menu.setAttribute("aria-controls", "sheet");
    const isOpen = () => sheet.classList.contains("open");
    let wasOpen = isOpen();
    function sync() {
      const o = isOpen(); menu.setAttribute("aria-expanded", o ? "true" : "false");
      if (o) render();
      if (o && !wasOpen) { const ae = document.activeElement; if (!ae || ae === document.body || ae === menu) try { xBtn.focus({ preventScroll: true }); } catch (e) {} }
      if (!o && wasOpen) {
        const back = () => { const ae = document.activeElement; if (!ae || ae === document.body || sheet.contains(ae)) try { menu.focus({ preventScroll: true }); } catch (e) {} };
        back(); setTimeout(back, 0);      // again after the pointer's own default focus change (a mousedown can move focus to body)
      }
      wasOpen = o;
    }
    addEventListener("keydown", e => { if (e.key === "Escape" && isOpen()) { e.stopImmediatePropagation(); e.preventDefault(); closeSheet(); } }, true);
    // outside: the painting (and anything not the sheet or the menu button). The phone shade closes it itself.
    addEventListener("pointerdown", e => { if (isOpen() && !e.target.closest?.("#sheet,#menu,#shade")) closeSheet(); }, true);
    addEventListener("wheel", e => { if (isOpen() && !e.target.closest?.("#sheet,#menu")) closeSheet(); }, { capture: true, passive: true });
    let sw = null;
    sheet.addEventListener("touchstart", e => { const p = e.touches[0]; sw = e.touches.length === 1 && sheet.scrollTop <= 0 ? { x: p.clientX, y: p.clientY } : null; }, { passive: true });
    sheet.addEventListener("touchend", e => { if (!sw) return; const p = e.changedTouches[0], dy = p.clientY - sw.y, dx = Math.abs(p.clientX - sw.x); sw = null;
      if (dy > 70 && dy > 2 * dx && sheet.scrollTop <= 0) closeSheet(); }, { passive: true });
    new MutationObserver(sync).observe(sheet, { attributes: true, attributeFilter: ["class"] });
    sync();
    new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    fetch(I18N_URL, { cache: "no-cache" }).then(r => r.json()).then(d => { A = d; render(); }).catch(e => console.error("menu: i18n", e));
    window.SeoulMenu = { render };
  }
})();
