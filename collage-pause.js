// Lets the collage editor freeze every animation on the page while editing.
// Loaded before everything else, so all timers and animation frames go through here.
// window.collagePause() stops them (edit mode); leaving edit mode reloads the page.
(function () {
  const real = {
    setTimeout: window.setTimeout.bind(window),
    setInterval: window.setInterval.bind(window),
    raf: window.requestAnimationFrame.bind(window)
  };
  window.__collageReal = real;                 // the editor keeps using the real timers
  // opening the page in edit mode (#edit or ?edit) freezes it from the very start,
  // so every piece shows its starting picture, before any animation has run
  let paused = location.hash === "#edit" || /[?&]edit\b/.test(location.search);
  window.collagePause = () => {
    paused = true;
    document.querySelectorAll("audio, video").forEach(m => { try { m.pause(); } catch (e) {} });
  };
  window.setInterval = (fn, ms, ...a) => real.setInterval(() => { if (!paused) typeof fn === "function" ? fn(...a) : 0; }, ms);
  window.setTimeout = (fn, ms, ...a) => real.setTimeout(() => { if (!paused && typeof fn === "function") fn(...a); }, ms);
  window.requestAnimationFrame = fn => real.raf(t => { if (!paused) fn(t); });
})();
