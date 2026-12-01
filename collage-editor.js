// Collage editor for Dreamtales — a small Canva-style editor on top of the live collage.
// Every collage piece (and the staircase) gets an extra outer transform, so pieces can be moved,
// scaled, rotated, flipped and re-layered without touching their own animations.
// The whale is its own piece (split off the nebula). New images can be dropped onto the page.
//
// Saved edits live in collage-edits.js (window.collageEdits) and are applied for every visitor.
// EDIT MODE: click the "Edit collage" button (bottom right), press E, or open the page with #edit.
//   click a piece = select · drag = move · corner handles = scale · round top handle = rotate
//   (Shift snaps to 15°) · arrows = nudge · H = hide while editing · Ctrl+Z / Ctrl+Y = undo / redo · Delete = remove an added image
//   drop image files onto the page = add them to the collage
// Select a piece + "Save image" = download its picture file (e.g. to open in Photoshop).
// When you're happy, press "Download collage-edits.js" (or Copy) and put that file in the repo,
// together with any image files you added.
(function () {
  const setTimeout = (window.__collageReal || window).setTimeout;
  const svgNode = document.getElementById("map");
  if (!svgNode) return;
  const svg = d3.select(svgNode);
  const NS = "http://www.w3.org/2000/svg";
  const STORE = "dreamtales-collage-edits";
  const editing = /[?&]edit\b/.test(location.search) || location.hash === "#edit";

  let edits = JSON.parse(JSON.stringify(window.collageEdits || {}));
  if (editing) { try { const s = localStorage.getItem(STORE); if (s) edits = JSON.parse(s); } catch (e) {} }
  edits.pieces = edits.pieces || {}; edits.order = edits.order || []; edits.added = edits.added || [];
  Object.values(edits.pieces).forEach(e => {                 // repair any broken saved values
    if (!isFinite(e.s) || e.s <= 0) e.s = 1;
    ["dx", "dy", "r"].forEach(k => { if (!isFinite(e[k])) e[k] = 0; });
    ["px", "py"].forEach(k => { if (e[k] != null && !isFinite(e[k])) delete e[k]; });
  });

  // ---------- the pieces ----------
  const items = [];
  function register(name, node, mainImg) {
    const wrap = document.createElementNS(NS, "g");
    wrap.setAttribute("class", "edit");
    while (node.firstChild) wrap.appendChild(node.firstChild);
    node.appendChild(wrap);
    const img = mainImg || wrap.querySelector("image");
    const num = a => parseFloat(img && img.getAttribute(a));
    const box = img && [num("x"), num("y"), num("width"), num("height")].every(isFinite)
      ? { x: num("x"), y: num("y"), width: num("width"), height: num("height") } : wrap.getBBox();
    const it = { name, node, wrap, img, box, tight: box, cx: box.x + box.width / 2, cy: box.y + box.height / 2 };
    items.push(it);
    return it;
  }
  svg.selectAll("g.piece").each(function (d) { register(d.name, this); });

  // the whale becomes its own piece, just above the nebula it dives out of
  const nebula = items.find(it => it.name === "nebula");
  const whaleImgs = nebula ? [...nebula.wrap.querySelectorAll('image[href^="whale-"]')] : [];
  if (whaleImgs.length) {
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "piece-whale");
    g.style.pointerEvents = "none";
    nebula.node.after(g);
    whaleImgs.forEach(im => g.appendChild(im));
    register("whale", g, whaleImgs[1] || whaleImgs[0]);   // whale-2.png shows the whole whale
  }
  const stairs = svgNode.querySelector("g.stairs");
  if (stairs) register("stairs", stairs, stairs.querySelector("image"));

  // images added by dropping them on the page
  function addImageNode(a, href) {
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "piece-added");
    const im = document.createElementNS(NS, "image");
    im.setAttribute("href", href || a.src);
    ["x", "y", "width", "height"].forEach((k, i) => im.setAttribute(k, [a.x, a.y, a.w, a.h][i]));
    im.setAttribute("filter", "url(#lift)");
    im.setAttribute("preserveAspectRatio", "none");
    g.appendChild(im);
    const pieces = items.filter(it => it.node.parentNode === svgNode && it.name !== "stairs");
    const last = pieces[pieces.length - 1];
    if (last) last.node.after(g); else svgNode.appendChild(g);
    const it = register(a.name, g, im);
    it.added = true;
    return it;
  }
  edits.added.forEach(a => addImageNode(a));

  // ---------- applying edits ----------
  const get = name => {
    if (!edits.pieces[name]) {
      const it = items.find(i => i.name === name);
      const t = it ? it.tight : null;
      edits.pieces[name] = { dx: 0, dy: 0, s: 1, r: 0, flip: false,
        px: t ? Math.round(t.x + t.width / 2) : 0, py: t ? Math.round(t.y + t.height / 2) : 0 };
    }
    const e = edits.pieces[name];
    if (e.px == null || e.py == null) {                    // older saves: keep turning around the old centre
      const it = items.find(i => i.name === name);
      if (it) { e.px = it.cx; e.py = it.cy; }
    }
    return e;
  };
  function apply(it) {
    const e = edits.pieces[it.name];
    if (!e) { it.wrap.removeAttribute("transform"); return; }
    const px = e.px != null ? e.px : it.cx, py = e.py != null ? e.py : it.cy;   // turn and scale around this point
    const sx = e.s * (e.flip ? -1 : 1);
    it.wrap.setAttribute("transform",
      `translate(${e.dx + px} ${e.dy + py}) rotate(${e.r}) scale(${sx} ${e.s}) translate(${-px} ${-py})`);
  }
  function applyOrder() {                                  // re-stack the pieces (the stairs stay at the back)
    const list = items.filter(it => it.name !== "stairs" && it.node.parentNode === svgNode);
    if (!edits.order.length || !list.length) return;
    const rank = n => { const i = edits.order.indexOf(n); return i < 0 ? 1e6 : i; };
    const all = [...svgNode.children];
    const last = list.reduce((a, it) => Math.max(a, all.indexOf(it.node)), -1);
    const anchor = all[last + 1] || null;
    list.slice().sort((a, b) => rank(a.name) - rank(b.name)).forEach(it => svgNode.insertBefore(it.node, anchor));
  }
  items.forEach(apply);
  applyOrder();

  // ---------- ways into edit mode ----------
  let started = false;
  const enterEdit = () => { location.hash = "edit"; location.reload(); };   // reload so it starts frozen
  const editBtn = document.createElement("button");
  editBtn.textContent = "✎ Edit collage";
  editBtn.setAttribute("style", "position:fixed;z-index:9999;right:14px;bottom:14px;font:13px system-ui,sans-serif;" +
    "padding:7px 12px;border-radius:8px;border:1px solid #d8d3c4;background:#fffdf6;color:#1f1b3a;cursor:pointer;" +
    "box-shadow:0 6px 18px rgba(0,0,0,.4)");
  editBtn.onclick = enterEdit;
  document.body.appendChild(editBtn);
  window.addEventListener("keydown", ev => {
    if (!started && (ev.key === "e" || ev.key === "E") && !ev.ctrlKey && !ev.metaKey &&
        !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) enterEdit();
  });
  if (editing) startEdit();

  function startEdit() {
  if (started) return;
  started = true;
  editBtn.remove();
  if (window.collagePause) window.collagePause();          // freeze the animations while editing

  // the starry sky is painted once; the whale shows its fullest picture
  [() => drawSky(performance.now() + 1e6), () => showWhale(1)].forEach(f => { try { f(); } catch (e) {} });

  // Show only each piece's ORIGINAL picture (from layers-data.js) plus the parts that make up the drawing.
  // Animation layers (dance frames, sparks, fire, heart, pupil, rabbits) are hidden while editing.
  const PARTS = ["dragon-wing-top.png", "dragon-wing-bottom.png", "sleeper-arms-2.png", "sparkler-tape.png"];
  items.forEach(it => {
    const d = it.node.__data__;
    const keepHrefs = new Set(PARTS.concat(d && d.image ? [d.image] : []));
    if (it.name === "whale") keepHrefs.add("whale-2.png");
    if (it.name === "stairs") keepHrefs.add("stairs-bg.png");
    if (it.added) return;
    const kept = [...it.wrap.querySelectorAll("image")].filter(im => keepHrefs.has(im.getAttribute("href")));
    const keepSet = new Set(kept);
    kept.forEach(im => { for (let n = im.parentNode; n && n !== it.wrap; n = n.parentNode) keepSet.add(n); });
    it.wrap.querySelectorAll("*").forEach(el => {
      if (keepSet.has(el)) { el.style.display = ""; if (el.tagName === "image") el.style.opacity = 1; }
      else if (![...keepSet].some(k => el.contains(k))) el.style.display = "none";
    });
    if (kept.length) {                                     // the original picture sets the box and the centre
      it.img = kept.find(im => d && im.getAttribute("href") === d.image) || kept[0];
    }
  });

  // hide everything that isn't a collage piece: the dream stars, title letters, rocket, tooltips, dream box
  const keep = new Set(items.map(it => it.node));
  [...svgNode.children].forEach(n => {
    if (!keep.has(n) && n.tagName.toLowerCase() !== "defs") n.style.display = "none";
  });
  // the page's own mouse handlers (sky hover, magnifier, lifts) are switched off while editing
  ["mousemove", "mouseover", "mouseout", "mouseenter", "mouseleave", "mousedown", "mouseup"].forEach(type =>
    svgNode.addEventListener(type, ev => ev.stopImmediatePropagation(), true));

  const css = document.createElement("style");
  css.textContent = `
    body.collage-edit #note, body.collage-edit #message, body.collage-edit #dreambar, body.collage-edit #back,
    body.collage-edit #sound, body.collage-edit #pageWrap { display: none !important; }
    body.collage-edit #map * { pointer-events: none !important; }
    body.collage-edit #map .ce-ui .h { pointer-events: all !important; }
    body.collage-edit #map { cursor: default; }
    body.collage-edit #map .piece .tag { display: none; }
    body.collage-edit *, body.collage-edit *::before, body.collage-edit *::after { animation-play-state: paused !important; }
    #ce-panel, #ce-bar { font: 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1f1b3a; }
    #ce-panel { position: fixed; z-index: 9999; left: 12px; bottom: 12px; width: 246px; background: #fffdf6;
      border-radius: 10px; padding: 10px 12px; box-shadow: 0 8px 28px rgba(0,0,0,.45); }
    #ce-panel h3 { margin: 0 0 6px; font-size: 14px; display: flex; justify-content: space-between; align-items: center; }
    #ce-panel h3 button { padding: 2px 8px; }
    #ce-panel .list { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; max-height: 150px; overflow: auto; }
    #ce-panel.min .body { display: none; }
    #ce-panel .hint { font-size: 11px; color: #5b5675; margin: 6px 0 0; }
    #ce-panel button, #ce-bar button { font: inherit; font-size: 12px; cursor: pointer; border: 1px solid #d8d3c4;
      background: #fff; color: #1f1b3a; border-radius: 6px; padding: 5px 8px; }
    #ce-panel button:hover, #ce-bar button:hover { background: #f1ecdd; }
    #ce-panel button.on { background: #1f1b3a; color: #fff; border-color: #1f1b3a; }
    #ce-panel button.new { border-style: dashed; }
    #ce-panel button.hidden { opacity: .45; text-decoration: line-through; }
    #ce-panel .row { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 6px; }
    #ce-panel .msg { font-size: 11px; margin-top: 6px; min-height: 14px; color: #3d6b3a; }
    #ce-bar { position: fixed; z-index: 9998; display: none; gap: 3px; padding: 4px; background: #fffdf6;
      border-radius: 8px; box-shadow: 0 6px 20px rgba(0,0,0,.45); white-space: nowrap; transform: translateX(-50%); }
    #ce-bar .info { align-self: center; padding: 0 6px; font-size: 11px; color: #5b5675; }
    #ce-bar .del { color: #a3242a; }
    #ce-drop { position: fixed; inset: 0; z-index: 9997; display: none; align-items: center; justify-content: center;
      background: rgba(125, 92, 255, .18); border: 4px dashed #7d5cff; color: #fff; font: 600 22px system-ui, sans-serif;
      text-shadow: 0 2px 8px #000; pointer-events: none; }`;
  document.head.appendChild(css);
  document.body.classList.add("collage-edit");

  // ---------- panel ----------
  const panel = document.createElement("div");
  panel.id = "ce-panel";
  panel.innerHTML = `
    <h3>Edit collage <button data-a="min" title="hide / show">–</button></h3>
    <div class="body">
      <div class="list"></div>
      <div class="row"><button data-a="add">+ Add image</button><button data-a="undo">↶ Undo</button><button data-a="redo">↷ Redo</button></div>
      <div class="row"><button data-a="download">Download collage-edits.js</button><button data-a="copy">Copy</button></div>
      <div class="row"><button data-a="showall">Show all</button><button data-a="resetall">Reset all</button><button data-a="exit">Exit edit mode</button></div>
      <p class="hint">Click a piece · drag to move · corners scale · top circle rotates (Shift snaps) · arrows nudge · H hides · Ctrl+Z undo · drop images on the page to add them</p>
      <div class="msg"></div>
    </div>`;
  document.body.appendChild(panel);
  const listEl = panel.querySelector(".list"), msgEl = panel.querySelector(".msg");
  const fileInput = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", multiple: true });
  fileInput.style.display = "none"; document.body.appendChild(fileInput);

  const bar = document.createElement("div");
  bar.id = "ce-bar";
  bar.innerHTML = `
    <button data-a="fwd" title="Bring forward (])">Forward</button>
    <button data-a="back" title="Send backward ([)">Backward</button>
    <button data-a="front" title="Bring to front">To front</button>
    <button data-a="bottom" title="Send to back">To back</button>
    <button data-a="flip" title="Flip horizontally">Flip</button>
    <button data-a="hide" title="Hide while editing (H)">Hide</button>
    <button data-a="reset" title="Back to original">Reset</button>
    <button data-a="saveimg" title="Download this piece's image file (to open in Photoshop)">Save image</button>
    <button data-a="delete" class="del" title="Remove this added image (Delete)">Delete</button>
    <span class="info"></span>`;
  document.body.appendChild(bar);
  const infoEl = bar.querySelector(".info"), delBtn = bar.querySelector("[data-a=delete]");

  const drop = document.createElement("div");
  drop.id = "ce-drop"; drop.textContent = "Drop images to add them to the collage";
  document.body.appendChild(drop);

  // ---------- selection box ----------
  const ui = svg.append("g").attr("class", "ce-ui");
  const frame = ui.append("g");
  const stroke = sel => sel.attr("stroke", "#7d5cff").attr("stroke-width", 2).attr("vector-effect", "non-scaling-stroke");
  const boxRect = frame.append("rect").attr("fill", "none").call(stroke);
  const rotLine = frame.append("line").call(stroke);
  const corners = ["nw", "ne", "se", "sw"].map(c => frame.append("rect").attr("class", "h").attr("fill", "#fff").call(stroke)
    .style("cursor", c === "nw" || c === "se" ? "nwse-resize" : "nesw-resize").datum(c));
  const rotKnob = frame.append("circle").attr("class", "h").attr("fill", "#fff").call(stroke).style("cursor", "grab").datum("rot");

  let sel = null;
  const say = t => { msgEl.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => msgEl.textContent = "", 3500); };
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(edits)); } catch (e) { say("could not save in this browser"); } };

  // ---------- undo / redo ----------
  const past = [], future = [];
  const snap = () => JSON.stringify(edits);
  function remember() { past.push(snap()); if (past.length > 100) past.shift(); future.length = 0; }
  function restore(json) {
    const before = new Set(edits.added.map(a => a.name));
    edits = JSON.parse(json);
    const after = new Set(edits.added.map(a => a.name));
    items.filter(it => it.added && !after.has(it.name)).forEach(removeItem);       // undo an add
    edits.added.filter(a => !before.has(a.name) && !items.some(it => it.name === a.name))
      .forEach(a => { const it = addImageNode(a, blobUrls[a.name]); readAlpha(it); });   // redo an add / undo a delete
    items.forEach(apply); applyOrder(); save(); refreshList(); select(sel && items.includes(sel) ? sel : null);
  }
  function undo() { if (!past.length) return say("nothing to undo"); future.push(snap()); restore(past.pop()); }
  function redo() { if (!future.length) return say("nothing to redo"); past.push(snap()); restore(future.pop()); }

  // ---------- precise picking: only where any of the piece's pictures has pixels ----------
  // A piece can be several pictures (the dragon is a body and two wings), so every visible picture counts.
  function visibleImages(it) {
    return [...it.wrap.querySelectorAll("image")].filter(im => {
      for (let n = im; n && n !== it.wrap; n = n.parentNode) if (getComputedStyle(n).display === "none") return false;
      return true;
    });
  }
  const attrBox = im => ({ x: +im.getAttribute("x") || 0, y: +im.getAttribute("y") || 0,
                           width: +im.getAttribute("width") || 0, height: +im.getAttribute("height") || 0 });
  function union(boxes) {
    boxes = boxes.filter(b => b && b.width > 0 && b.height > 0);
    if (!boxes.length) return null;
    const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y));
    const x1 = Math.max(...boxes.map(b => b.x + b.width)), y1 = Math.max(...boxes.map(b => b.y + b.height));
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  function readAlpha(it) {
    it.layers = visibleImages(it).map(img => ({ img, box: attrBox(img), tight: attrBox(img), alpha: null }));
    it.tight = union(it.layers.map(l => l.box)) || it.box;
    it.layers.forEach(l => {
      const href = l.img.getAttribute("href"); if (!href) return;
      const im = new Image();
      im.onload = () => {
        try {
          const k = Math.min(1, 300 / Math.max(im.width, im.height));
          const w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k));
          const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
          const cx = c.getContext("2d"); cx.drawImage(im, 0, 0, w, h);
          const a = cx.getImageData(0, 0, w, h).data;
          let x0 = w, y0 = h, x1 = -1, y1 = -1;
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 24) {
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
          l.alpha = { a, w, h };
          const b = l.box;
          l.tight = x1 < 0 ? null : { x: b.x + x0 / w * b.width, y: b.y + y0 / h * b.height,
                                      width: (x1 - x0 + 1) / w * b.width, height: (y1 - y0 + 1) / h * b.height };
          it.tight = union(it.layers.map(L => L.alpha ? L.tight : L.box)) || it.box;
          if (sel === it) draw();
        } catch (e) {}
      };
      im.src = href;
    });
  }
  items.forEach(readAlpha);

  const zoom = () => { const m = svgNode.getScreenCTM(); return m ? Math.hypot(m.a, m.b) : 1; };
  function toLocal(node, ev) {
    const m = node.getScreenCTM(); if (!m) return null;
    const p = svgNode.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
    return p.matrixTransform(m.inverse());
  }
  const local = (it, ev) => toLocal(it.wrap, ev);
  function layerHit(l, ev) {
    const q = toLocal(l.img, ev), b = l.box;
    if (!q || q.x < b.x || q.x > b.x + b.width || q.y < b.y || q.y > b.y + b.height) return false;
    if (!l.alpha) return true;
    const { a, w, h } = l.alpha;
    const x = Math.min(w - 1, Math.floor((q.x - b.x) / b.width * w)), y = Math.min(h - 1, Math.floor((q.y - b.y) / b.height * h));
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {   // a little tolerance
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && a[(yy * w + xx) * 4 + 3] > 24) return true;
    }
    return false;
  }
  const hitsPiece = (it, ev) => (it.layers || []).some(l => layerHit(l, ev));
  function pick(ev) {                                      // top-most piece with pixels under the mouse
    const stack = [...items].sort((a, b) =>
      a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1);
    return stack.find(it => !it.hidden && hitsPiece(it, ev)) || null;
  }

  // ---------- drawing the selection ----------
  function draw() {
    try { drawInner(); } catch (err) { say("selection error: " + err.message); }
  }
  function drawInner() {
    if (!sel) { ui.style("display", "none"); bar.style.display = "none"; return; }
    ui.style("display", null).raise();
    const e = get(sel.name), b = sel.tight;
    const pad = 6 / (zoom() * e.s);
    const x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.width + pad, y1 = b.y + b.height + pad;
    frame.attr("transform", sel.wrap.getAttribute("transform") || null);
    boxRect.attr("x", x0).attr("y", y0).attr("width", x1 - x0).attr("height", y1 - y0);
    const hs = 12 / (zoom() * e.s);
    const pts = { nw: [x0, y0], ne: [x1, y0], se: [x1, y1], sw: [x0, y1] };
    corners.forEach(c => c.attr("x", pts[c.datum()][0] - hs / 2).attr("y", pts[c.datum()][1] - hs / 2)
      .attr("width", hs).attr("height", hs).attr("rx", hs / 4));
    const midX = (x0 + x1) / 2, stem = 28 / (zoom() * e.s);
    rotLine.attr("x1", midX).attr("y1", y0).attr("x2", midX).attr("y2", y0 - stem);
    rotKnob.attr("cx", midX).attr("cy", y0 - stem).attr("r", hs * 0.6);
    const kr = rotKnob.node().getBoundingClientRect();
    if (kr.top < 8) {                                      // no room above (top of the screen): put it underneath
      rotLine.attr("y1", y1).attr("y2", y1 + stem);
      rotKnob.attr("cy", y1 + stem);
    }

    const rb = boxRect.node().getBoundingClientRect(), rk = rotKnob.node().getBoundingClientRect();
    const r = { top: Math.min(rb.top, rk.top), bottom: Math.max(rb.bottom, rk.bottom), left: rb.left, width: rb.width };
    bar.style.display = "flex";
    delBtn.style.display = sel.added ? "" : "none";
    const bh = bar.offsetHeight || 34;
    let y = r.top - bh - 12; if (y < 8) y = Math.min(r.bottom + 12, innerHeight - bh - 8);
    const x = Math.max(bar.offsetWidth / 2 + 8, Math.min(innerWidth - bar.offsetWidth / 2 - 8, r.left + r.width / 2));
    bar.style.left = x + "px"; bar.style.top = y + "px";
    infoEl.textContent = `${sel.name} · ${Math.round(e.s * 100)}% · ${Math.round(e.r)}°`;
    bar.querySelector("[data-a=hide]").textContent = sel.hidden ? "Show" : "Hide";
    listEl.querySelectorAll("button").forEach(btn => btn.classList.toggle("on", btn.dataset.n === sel.name));
  }
  function select(it) {
    sel = it;
    if (it) get(it.name);
    if (!it) listEl.querySelectorAll("button").forEach(btn => btn.classList.remove("on"));
    draw();
  }
  function refreshList() {
    listEl.innerHTML = "";
    items.forEach(it => {
      const b = document.createElement("button");
      b.textContent = it.name; b.dataset.n = it.name;
      if (it.added) b.classList.add("new");
      if (it.hidden) b.classList.add("hidden");
      b.onclick = () => select(it);
      listEl.appendChild(b);
    });
  }
  refreshList();

  // ---------- mouse ----------
  function pt(ev) {
    const p = svgNode.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
    return p.matrixTransform(svgNode.getScreenCTM().inverse());
  }
  // which handle is near the mouse (measured on screen, with a generous margin, so they are easy to grab)
  function handleAt(ev) {
    if (!sel) return null;
    const grab = [...corners, rotKnob].map(h => {
      const r = h.node().getBoundingClientRect();
      return { h: h.datum(), d: Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2)) };
    }).sort((a, b) => a.d - b.d)[0];
    return grab && grab.d <= 18 ? grab.h : null;
  }
  // is the mouse on (or just around) the selected piece's box?
  function nearBox(ev, margin) {
    const q = local(sel, ev); if (!q) return false;
    const t = sel.tight, e = get(sel.name), m = margin / (zoom() * e.s);
    return q.x >= t.x - m && q.x <= t.x + t.width + m && q.y >= t.y - m && q.y <= t.y + t.height + m;
  }
  const pivot = () => { const e = get(sel.name); return [e.px + e.dx, e.py + e.dy]; };
  let act = null;
  svgNode.addEventListener("pointerdown", ev => {
    if (ev.button !== 0) return;
    const handle = handleAt(ev), p = pt(ev);
    if (sel && handle) {
      const e = get(sel.name), [cx, cy] = pivot();
      act = handle === "rot" ? { kind: "rot", a0: Math.atan2(p.y - cy, p.x - cx), r0: e.r }
                             : { kind: "scale", d0: Math.hypot(p.x - cx, p.y - cy), s0: e.s };
    } else {
      // inside the selected piece's box keeps it selected (like Canva); otherwise pick what has pixels there
      const keepSel = sel && nearBox(ev, 14);
      const it = keepSel ? sel : pick(ev);
      select(it);
      if (!it) return;
      const e = get(it.name);
      act = { kind: "move", x: p.x, y: p.y, dx: e.dx, dy: e.dy };
    }
    act.before = snap(); act.changed = false;
    svgNode.setPointerCapture(ev.pointerId);
    ev.preventDefault(); ev.stopPropagation();
  }, true);
  const cursors = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", rot: "grab" };
  svgNode.addEventListener("pointermove", ev => {
    if (!act) svgNode.style.cursor = (sel && cursors[handleAt(ev)]) || (sel && nearBox(ev, 0) ? "move" : "default");
    if (!act || !sel) return;
    const p = pt(ev), e = get(sel.name), [cx, cy] = pivot();
    if (act.kind === "move") { e.dx = act.dx + p.x - act.x; e.dy = act.dy + p.y - act.y; }
    if (act.kind === "scale" && act.d0 > 1) e.s = Math.min(20, Math.max(0.05, act.s0 * Math.hypot(p.x - cx, p.y - cy) / act.d0));
    if (act.kind === "rot") {
      let r = act.r0 + (Math.atan2(p.y - cy, p.x - cx) - act.a0) * 180 / Math.PI;
      r = ((r + 540) % 360) - 180;
      if (ev.shiftKey) r = Math.round(r / 15) * 15;
      e.r = Math.round(r * 10) / 10;
    }
    act.changed = true;
    apply(sel); draw();
  });
  const endDrag = () => {
    if (!act) return;
    if (act.changed) { past.push(act.before); future.length = 0; save(); }
    act = null;
  };
  svgNode.addEventListener("pointerup", endDrag);
  svgNode.addEventListener("pointercancel", endDrag);
  svgNode.addEventListener("click", ev => { ev.stopPropagation(); ev.preventDefault(); }, true);
  let wheelT = null;
  svgNode.addEventListener("wheel", ev => {                // wheel = scale, Shift+wheel = rotate
    if (!sel) return;
    ev.preventDefault();
    if (!wheelT) remember();
    clearTimeout(wheelT); wheelT = setTimeout(() => { wheelT = null; save(); }, 400);
    const e = get(sel.name), step = ev.deltaY > 0 ? -1 : 1;
    if (ev.shiftKey) e.r = Math.round((e.r + step * 2) * 10) / 10;
    else e.s = Math.max(0.05, e.s * (1 + step * 0.04));
    apply(sel); draw();
  }, { passive: false });
  window.addEventListener("resize", draw);

  // ---------- layers ----------
  function restack(how) {
    if (!sel) return;
    if (sel.name === "stairs") return say("the staircase always stays at the back");
    const names = [...svgNode.children].map(n => items.find(it => it.node === n)).filter(Boolean)
      .filter(it => it.name !== "stairs").map(it => it.name);
    const i = names.indexOf(sel.name);
    const j = how === "front" ? names.length - 1 : how === "bottom" ? 0 : i + how;
    if (j < 0 || j >= names.length || j === i) return;
    remember();
    names.splice(i, 1); names.splice(j, 0, sel.name);
    edits.order = names; applyOrder(); draw(); save();
  }

  // ---------- adding images (drop or "+ Add image") ----------
  // The picture itself is kept in this browser (IndexedDB) until you add the file to the repo.
  const blobUrls = {};
  const db = new Promise(res => {
    try {
      const r = indexedDB.open("dreamtales-collage", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("files");
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
  const dbDo = (mode, fn) => db.then(d => d && new Promise(res => {
    try { const t = d.transaction("files", mode); const q = fn(t.objectStore("files")); t.oncomplete = () => res(q && q.result); t.onerror = () => res(null); }
    catch (e) { res(null); }
  }));
  // show added images from this browser's store (until the files are in the repo)
  edits.added.forEach(a => dbDo("readonly", s => s.get(a.name)).then(blob => {
    if (!blob) return;
    const it = items.find(i => i.name === a.name); if (!it) return;
    blobUrls[a.name] = URL.createObjectURL(blob);
    it.img.setAttribute("href", blobUrls[a.name]); readAlpha(it);
  }));

  function uniqueName(file) {
    let base = file.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "image";
    const ext = (file.name.match(/\.[^.]+$/) || [".png"])[0].toLowerCase();
    let name = base, n = 2;
    while (items.some(it => it.name === name)) name = base + "-" + n++;
    return { name, src: name + ext };
  }
  function addFiles(files, at) {
    const list = [...files].filter(f => /^image\//.test(f.type));
    if (!list.length) return say("only image files can be added");
    remember();
    list.forEach((file, i) => {
      const url = URL.createObjectURL(file);
      const probe = new Image();
      probe.onload = () => {
        const { name, src } = uniqueName(file);
        const w = Math.min(360, probe.width), h = w * probe.height / probe.width;
        const c = at || [720, 450];
        const a = { name, src, x: Math.round(c[0] - w / 2 + i * 24), y: Math.round(c[1] - h / 2 + i * 24), w: Math.round(w), h: Math.round(h) };
        edits.added.push(a);
        blobUrls[name] = url;
        dbDo("readwrite", s => s.put(file, name));
        const it = addImageNode(a, url);
        readAlpha(it);
        edits.order = [...svgNode.children].map(n => items.find(x => x.node === n)).filter(Boolean)
          .filter(x => x.name !== "stairs").map(x => x.name);
        save(); refreshList(); select(it);
        say(`added ${src} — add this file to the repo too`);
      };
      probe.src = url;
    });
  }
  let dragDepth = 0;
  window.addEventListener("dragenter", ev => { if ([...(ev.dataTransfer?.types || [])].includes("Files")) { dragDepth++; drop.style.display = "flex"; } });
  window.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; drop.style.display = "none"; } });
  window.addEventListener("dragover", ev => ev.preventDefault());
  window.addEventListener("drop", ev => {
    ev.preventDefault(); dragDepth = 0; drop.style.display = "none";
    if (ev.dataTransfer && ev.dataTransfer.files.length) { const p = pt(ev); addFiles(ev.dataTransfer.files, [p.x, p.y]); }
  });
  fileInput.addEventListener("change", () => { addFiles(fileInput.files); fileInput.value = ""; });

  // hide a piece while editing (only in edit mode; visitors always see everything)
  function setHidden(it, on) {
    it.hidden = on;
    it.node.style.visibility = on ? "hidden" : "";
    refreshList(); draw();
    say(on ? `${it.name} hidden while editing — "Show all" brings it back` : `${it.name} visible`);
  }
  function removeItem(it) {
    it.node.remove();
    items.splice(items.indexOf(it), 1);
    if (sel === it) sel = null;
  }
  function deleteSel() {
    if (!sel || !sel.added) return;
    remember();
    edits.added = edits.added.filter(a => a.name !== sel.name);
    delete edits.pieces[sel.name];
    edits.order = edits.order.filter(n => n !== sel.name);
    removeItem(sel); save(); refreshList(); select(null);
  }

  // ---------- saving ----------
  function fileText() {
    const clean = { pieces: {}, order: edits.order, added: edits.added };
    Object.entries(edits.pieces).forEach(([k, v]) => {
      if (v.dx || v.dy || v.s !== 1 || v.r || v.flip) clean.pieces[k] = {
        dx: Math.round(v.dx * 10) / 10, dy: Math.round(v.dy * 10) / 10,
        s: Math.round(v.s * 1000) / 1000, r: v.r, flip: !!v.flip, px: v.px, py: v.py };
    });
    return "// Collage edits made in edit mode (press E on the page). dx, dy = moved (collage pixels),\n" +
           "// s = size (1 = original), r = turn in degrees, flip = mirrored, px, py = the point it turns around.\n" +
           "// order = stacking, bottom to top. added = images dropped onto the collage (their files sit next to this one).\n" +
           "window.collageEdits = " + JSON.stringify(clean, null, 2) + ";\n";
  }
  const addedNote = () => edits.added.length ? " — also add: " + edits.added.map(a => a.src).join(", ") : "";

  // download the selected piece's picture as a file, with the name the site uses
  function saveImage(it) {
    const added = edits.added.find(x => x.name === it.name);
    const href = it.img && (it.img.getAttribute("href") || it.img.getAttribute("xlink:href"));
    if (!href) return say("no image file for this piece");
    const file = added ? added.src : decodeURIComponent(href.split("?")[0].split("/").pop());
    fetch(href).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(blob => {
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement("a"), { href: url, download: file });
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      say("saved " + file);
    }).catch(() => say("could not download " + file));
  }

  function run(a) {
    const e = sel && get(sel.name);
    if (a === "fwd") restack(1);
    if (a === "back") restack(-1);
    if (a === "front") restack("front");
    if (a === "bottom") restack("bottom");
    if (a === "flip" && e) { remember(); e.flip = !e.flip; apply(sel); draw(); save(); }
    if (a === "saveimg" && sel) saveImage(sel);
    if (a === "reset" && e) { remember(); delete edits.pieces[sel.name]; get(sel.name); apply(sel); draw(); save(); }
    if (a === "delete") deleteSel();
    if (a === "hide" && sel) setHidden(sel, !sel.hidden);
    if (a === "showall") { items.forEach(it => it.hidden && setHidden(it, false)); }
    if (a === "add") fileInput.click();
    if (a === "undo") undo();
    if (a === "redo") redo();
    if (a === "resetall") {
      remember();
      items.filter(it => it.added).forEach(removeItem);
      edits = { pieces: {}, order: [], added: [] }; items.forEach(apply); save(); refreshList();
      say("reset — reload to restore the original stacking"); select(null);
    }
    if (a === "copy") navigator.clipboard.writeText(fileText()).then(() => say("copied" + addedNote()), () => say("copy blocked — use Download"));
    if (a === "download") {
      const url = URL.createObjectURL(new Blob([fileText()], { type: "text/javascript" }));
      const link = Object.assign(document.createElement("a"), { href: url, download: "collage-edits.js" });
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say("saved collage-edits.js" + addedNote());
    }
    if (a === "min") panel.classList.toggle("min");
    if (a === "exit") { try { history.replaceState(null, "", location.pathname); } catch (e) {} location.reload(); }
  }
  [panel, bar].forEach(el => el.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (b && b.dataset.a) run(b.dataset.a);
  }));

  window.addEventListener("keydown", ev => {
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const k = ev.key, mod = ev.ctrlKey || ev.metaKey;
    if (mod && (k === "z" || k === "Z")) { ev.preventDefault(); return ev.shiftKey ? redo() : undo(); }
    if (mod && (k === "y" || k === "Y")) { ev.preventDefault(); return redo(); }
    if (k === "Escape") return select(null);
    if (!sel) return;
    if ((k === "Delete" || k === "Backspace") && sel.added) { ev.preventDefault(); return deleteSel(); }
    if (k === "h" || k === "H") return setHidden(sel, !sel.hidden);
    if (k === "]") return restack(1);
    if (k === "[") return restack(-1);
    const e = get(sel.name), n = ev.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] };
    if (!moves[k]) return;
    ev.preventDefault();
    if (!ev.repeat) remember();
    e.dx += moves[k][0]; e.dy += moves[k][1];
    apply(sel); draw(); save();
  });

  select(null);
  say("edit mode on — click a piece, or drop images to add them");
  }
})();
