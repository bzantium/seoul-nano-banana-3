// "How it was made" in five cards, opened from the menu's making-of row. Self-contained: its own strings
// (five languages), its own styles, images under alive/making/. The seam overlay stays one tap away on card 2.
(() => {
  const S = {
    ko: { open: "다섯 단계로 보기", title: "만든 과정", prev: "이전", next: "다음", close: "닫기", seams: "이음새 보기", blog: "블로그에서 자세히 보기",
      c: [["한 장의 밑그림", "먼저 Nano Banana 3가 새벽부터 밤까지 하루 전체를 8:1 그림 한 장에 그렸어요. 이후 모든 단계는 이 구도 위에 디테일만 더해요."],
          ["19개 창으로 다시 그리기", "밑그림을 겹치는 창 19개로 나눠 하나씩 다시 그렸어요. 이웃 창의 가장자리를 마스크로 그대로 지키며 그려서 이음새가 보이지 않아요."],
          ["8K로 키우기", "각 창을 2K에서 8K로 키웠어요. 구도는 그대로 두고 붓 자국과 종이 질감이 살아나요. 왼쪽이 2K, 오른쪽이 8K예요."],
          ["틀린 곳만 고치기", "엉터리 간판, 뭉개진 사람, 가짜 서명은 그 부분만 마스크로 다시 그렸어요. 나머지 픽셀은 그대로예요. 간판은 다른 모델이 글자를 그대로 읽어 낼 때까지 고쳤어요."],
          ["치즈를 걷게 하기", "전단지 속 치즈를 떼어 내고 빈자리를 메운 뒤, 걷는 동작 8프레임을 투명 배경으로 한 번에 받았어요. 그림은 그대로 두고 치즈만 그 위를 걸어요."]] },
    en: { open: "See it in five steps", title: "How it was made", prev: "Back", next: "Next", close: "Close", seams: "Show the seams", blog: "The full story on the blog",
      c: [["One sketch of the whole day", "Nano Banana 3 first painted the whole day, dawn to night, as one 8:1 picture. Every later step only adds detail to this layout."],
          ["Repainted in 19 windows", "The sketch was cut into 19 overlapping windows and each was repainted. A mask kept the neighbouring window's edge as it was, so no joins show."],
          ["Upscaled to 8K", "Each window went from 2K to 8K. The layout stays put while brush strokes and paper texture come through. Left 2K, right 8K."],
          ["Fixing only what was wrong", "Nonsense signs, smeared figures and fake signatures were repainted inside a mask, leaving every other pixel alone. A sign counted as fixed only when a second model read it back letter for letter."],
          ["Making Cheese walk", "Cheese was lifted out of the poster and the spot filled in, then her walk came back as eight frames on a transparent background in one request. The painting stays as it is; only she moves."]] },
    ja: { open: "5つのステップで見る", title: "制作の流れ", prev: "戻る", next: "次へ", close: "閉じる", seams: "つなぎ目を表示", blog: "ブログで詳しく見る",
      c: [["一日を一枚の下絵に", "まず Nano Banana 3 が夜明けから夜までの一日を8:1の一枚の絵に描きました。以降の工程はこの構図に細部を足すだけです。"],
          ["19の窓に分けて描き直す", "下絵を重なり合う19の窓に分け、一つずつ描き直しました。隣の窓の端をマスクでそのまま守るので、つなぎ目が見えません。"],
          ["8Kに拡大", "各窓を2Kから8Kに拡大しました。構図はそのままに、筆の跡と紙の質感が出てきます。左が2K、右が8Kです。"],
          ["間違った所だけ直す", "でたらめな看板、崩れた人物、偽のサインは、その部分だけマスクで描き直しました。ほかの画素はそのままです。看板は別のモデルが一字一句読み取れるまで直しました。"],
          ["チーズを歩かせる", "貼り紙からチーズを切り出して跡を埋め、歩く8コマを透明背景で一度に受け取りました。絵はそのままで、チーズだけがその上を歩きます。"]] },
    "zh-Hans": { open: "分五步看看", title: "制作过程", prev: "上一步", next: "下一步", close: "关闭", seams: "显示接缝", blog: "在博客中查看详情",
      c: [["一整天的草图", "先由 Nano Banana 3 把从黎明到夜晚的一整天画成一张 8:1 的画。之后的每一步都只是在这个构图上添加细节。"],
          ["分成 19 个窗口重画", "把草图切成 19 个相互重叠的窗口，逐个重画。用遮罩保留相邻窗口的边缘，所以看不出接缝。"],
          ["放大到 8K", "每个窗口从 2K 放大到 8K。构图不变，笔触和纸张质感显现出来。左边是 2K，右边是 8K。"],
          ["只改错的地方", "乱码招牌、模糊的人物和假签名，只在遮罩内重画，其余像素保持不变。招牌要等另一个模型能逐字读出来才算改好。"],
          ["让芝士走起来", "把芝士从寻猫启事里抠出来并补好空位，再一次请求拿到透明背景的 8 帧走路动画。画面保持原样，只有芝士在上面走。"]] },
    es: { open: "Verlo en cinco pasos", title: "Cómo se hizo", prev: "Atrás", next: "Siguiente", close: "Cerrar", seams: "Ver las uniones", blog: "La historia completa en el blog",
      c: [["Un boceto de todo el día", "Primero Nano Banana 3 pintó el día entero, del alba a la noche, en una sola imagen 8:1. Cada paso posterior solo añade detalle a esta composición."],
          ["Repintado en 19 ventanas", "El boceto se dividió en 19 ventanas solapadas y cada una se repintó. Una máscara conservó el borde de la ventana vecina, así que no se notan las uniones."],
          ["Ampliado a 8K", "Cada ventana pasó de 2K a 8K. La composición no se mueve y aparecen el trazo del pincel y la textura del papel. A la izquierda 2K, a la derecha 8K."],
          ["Corregir solo lo que estaba mal", "Letreros sin sentido, figuras borrosas y firmas falsas se repintaron dentro de una máscara, sin tocar ningún otro píxel. Un letrero solo contaba como corregido cuando otro modelo lo leía letra por letra."],
          ["Hacer caminar a Cheese", "Cheese salió del cartel, se rellenó su hueco y su paso llegó en una sola petición: ocho fotogramas sobre fondo transparente. La pintura no cambia; solo se mueve ella."]] },
  };
  const IMG = ["m1_master.jpg", "m2_windows.jpg", "m3_upscale.jpg", "m4_fixes.jpg", "m5_sheet.jpg"];
  const BLOG = "https://bzantium.github.io/posts/seoul-nano-banana-3/";
  const L = () => { const l = document.documentElement.lang || "ko"; return S[l] || S[l.split("-")[0]] || S.en; };
  const st = document.createElement("style");
  st.textContent = `
#making{position:fixed;inset:0;z-index:12;display:none;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.45)}
#making.on{display:flex}
#making .pg{width:min(100%,560px);max-height:92dvh;overflow:auto;box-sizing:border-box;border-radius:16px 16px 0 0;background:#f3e8d4;color:#2b241c;padding:14px 16px calc(14px + env(safe-area-inset-bottom));box-shadow:0 -6px 30px rgba(0,0,0,.35);border-top:6px solid #6b4f36;word-break:keep-all;overflow-wrap:anywhere}
html:lang(ja) #making .pg,html:lang(zh-Hans) #making .pg{word-break:normal;line-break:strict}
@media (min-width:720px){#making{align-items:center}#making .pg{border-radius:16px;border-top-width:0}}
#making .hd{display:flex;align-items:center;gap:8px;margin-bottom:10px}
#making .hd b{font-size:15px;color:#6b4f36} #making .hd i{font-style:normal;font-size:13px;color:#8a6e4e} #making .hd .x{margin-left:auto}
#making button{font:inherit;cursor:pointer}
#making .x{width:40px;height:40px;border:0;border-radius:50%;background:rgba(107,79,54,.1);color:#5a3d1e;font-size:18px}
#making figure{margin:0;border-radius:10px;overflow:hidden;background:#e7d8bc;display:flex;align-items:center;justify-content:center;height:min(46dvh,320px)}
#making figure img{display:block;max-width:100%;max-height:100%;object-fit:contain}
#making h3{margin:12px 0 4px;font-size:17px;color:#2b241c}
#making p{margin:0;font-size:14px;line-height:1.6;color:#3d3024;min-height:4.8em}
#making .ex{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
#making .ex button,#making .ex a{border:1px solid #b49b78;border-radius:18px;background:rgba(255,255,255,.4);color:#5a3d1e;font-size:13px;padding:7px 12px;text-decoration:none;min-height:36px;box-sizing:border-box;display:inline-flex;align-items:center}
#making .nav{display:flex;align-items:center;justify-content:space-between;margin-top:12px}
#making .nav button{min-width:88px;min-height:44px;border:0;border-radius:10px;background:#6b4f36;color:#fbeedd;font-size:14px;padding:0 14px}
#making .nav button[disabled]{opacity:.35;cursor:default}
#making .dots{display:flex;gap:6px} #making .dots i{width:7px;height:7px;border-radius:50%;background:#cdb894} #making .dots i.on{background:#b8322a}`;
  document.head.appendChild(st);
  const el = document.createElement("div"); el.id = "making"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
  el.innerHTML = '<div class="pg"><div class="hd"><b></b><i></i><button class="x" type="button">✕</button></div><figure><img alt="" decoding="async"></figure>' +
    '<h3></h3><p></p><div class="ex"></div><div class="nav"><button class="pv" type="button"></button><span class="dots"></span><button class="nx" type="button"></button></div></div>';
  document.body.appendChild(el);
  const $ = c => el.querySelector(c); let k = 0, back = null;
  for (let i = 0; i < IMG.length; i++) $(".dots").appendChild(document.createElement("i"));
  function draw() {
    const T = L(), [h, p] = T.c[k];
    $(".hd b").textContent = T.title; $(".hd i").textContent = (k + 1) + " / " + IMG.length;
    $(".x").setAttribute("aria-label", T.close); $(".x").title = T.close;
    const im = $("figure img"); im.src = "alive/making/" + IMG[k]; im.alt = h;
    $("h3").textContent = h; $("p").textContent = p;
    const ex = $(".ex"); ex.innerHTML = "";
    if (k === 1 && document.getElementById("bSeams")) { const b = document.createElement("button"); b.type = "button"; b.textContent = T.seams;
      b.onclick = () => { close(); const s = document.getElementById("bSeams"); if (s && !s.classList.contains("on")) s.click(); }; ex.appendChild(b); }
    if (k === IMG.length - 1) { const a = document.createElement("a"); a.href = BLOG + "?ref=showcase"; a.target = "_blank"; a.rel = "noopener"; a.textContent = T.blog; ex.appendChild(a); }
    $(".pv").textContent = "‹ " + T.prev; $(".pv").disabled = k === 0;
    $(".nx").textContent = k === IMG.length - 1 ? T.close : T.next + " ›";
    [...$(".dots").children].forEach((d, i) => d.classList.toggle("on", i === k));
    if (k + 1 < IMG.length) { const pre = new Image(); pre.src = "alive/making/" + IMG[k + 1]; }
  }
  function open() {
    const sheet = document.getElementById("sheet"), menu = document.getElementById("menu");
    if (sheet && sheet.classList.contains("open") && menu) menu.click();
    back = document.activeElement; k = 0; draw(); el.classList.add("on"); try { $(".nx").focus({ preventScroll: true }); } catch (e) {}
  }
  function close() { el.classList.remove("on"); const m = document.getElementById("menu"); try { (back && back.isConnected && back.offsetParent ? back : m)?.focus({ preventScroll: true }); } catch (e) {} }
  $(".x").onclick = close;
  $(".pv").onclick = () => { if (k > 0) { k--; draw(); } };
  $(".nx").onclick = () => { if (k < IMG.length - 1) { k++; draw(); } else close(); };
  el.addEventListener("click", e => { if (e.target === el) close(); });
  addEventListener("keydown", e => {
    if (!el.classList.contains("on")) return;
    // the viewer's own keys (arrows, Space, +/-) stay off while the cards are open; Tab, Enter and Space still work on the buttons
    if (e.key === "Escape") close(); else if (e.key === "ArrowRight") $(".nx").click(); else if (e.key === "ArrowLeft") $(".pv").click();
    else if (e.key === "Tab" || ((e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("#making"))) { e.stopImmediatePropagation(); return; }
    e.stopImmediatePropagation(); e.preventDefault();
  }, true);
  // the menu's making-of row: "see it in five steps" before the seam overlay
  (function hook(n) {     // menu.js lays the sheet out once the life layer is up: wait for its making-of row
  const row = document.querySelector("#sheet .mMaking");
  if (!row) { if (n < 600) setTimeout(() => hook(n + 1), 100); return; }
  {
    const b = document.createElement("button"); b.type = "button"; b.className = "mLink mMake"; b.onclick = open;
    const seams = document.getElementById("bSeams"); seams && seams.parentElement === row ? row.insertBefore(b, seams) : row.appendChild(b);
    const lab = () => { b.textContent = L().open; if (el.classList.contains("on")) draw(); };
    lab(); new MutationObserver(lab).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }
  })(0);
  window.SeoulMaking = { open, close };
})();
