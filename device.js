// What does the game run on, and what does the hand use right now? The only place that decides this.
// kind: 'phone', 'tablet' or 'pc', checked once at start: graphics and button size.
// hand: 'touch' or 'mouse', follows the last real finger or mouse: controls, help text and aim help.
// Nothing here is stored about the player or sent anywhere, only the Settings choice is kept on this device.
(function (root) {
  // env = {nav, screen, matchMedia: q => boolean}, so tests can fake a device
  function deviceInfo(env) {
    const nav = env.nav || {}, scr = env.screen || {}, ua = String(nav.userAgent || ''), fingers = nav.maxTouchPoints | 0;
    const mq = q => { try { return !!env.matchMedia(q); } catch (e) { return false; } };
    const coarse = mq('(pointer: coarse)'), fine = mq('(pointer: fine)') || mq('(any-pointer: fine)');
    // an iPad, and an iPhone that asks for the desktop site, say they are a Mac. No Mac has a touch screen
    const ios = /iPhone|iPad|iPod/.test(ua) || /Macintosh/.test(ua) && fingers > 1;
    // Android that asks for the desktop site says it is Linux
    const android = /Android/.test(ua) || /X11; Linux/.test(ua) && fingers > 1 && coarse && !fine;
    const other = /Mobile|Tablet;|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const os = ios ? 'ios' : android ? 'android' : /Windows/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : 'other';
    const short = Math.min(scr.width || 0, scr.height || 0);
    const kind = ios || android || other ? (short < 600 ? 'phone' : 'tablet') : 'pc';
    // a PC starts with the mouse, unless it has a touch screen and knows no mouse at all
    const hand = kind !== 'pc' || !fine && (coarse || fingers > 0) ? 'touch' : 'mouse';
    // tap: made for fingers, so big buttons, fullscreen and landscape only. Fixed, or buttons would jump away under your finger
    return {kind, os, hand, tap: hand === 'touch', fingers: hand === 'touch' || fingers > 0, fine};
  }
  root.deviceInfo = deviceInfo;
  if (!root.document) return;

  const KEY = 'beamcade-hand'; // not part of the synced settings: your phone and your PC each have their own
  const MOVE = 20, REST = 800; // the mouse takes over after 20 px, and not right after a finger: some browsers move the mouse along with it
  const d = deviceInfo({nav: navigator, screen, matchMedia: q => matchMedia(q).matches});
  const subs = [];
  let hand = d.hand, pref = 'auto', mouseSeen = d.kind === 'pc' || d.fine, lastTouch = -1e9, mx = null, my = 0;
  // a choice that can not work here would lock you out of the match
  const can = p => p === 'touch' ? d.fingers : p === 'mouse' ? mouseSeen : true;
  function use(h) {
    if (h === hand) return;
    hand = h;
    subs.forEach(f => f(hand));
  }
  function set(p) {
    if (!['auto', 'touch', 'mouse'].includes(p) || !can(p)) return;
    pref = p;
    try { localStorage.setItem(KEY, p); } catch (e) {}
    if (p !== 'auto') use(p);
  }
  try { const p = localStorage.getItem(KEY); if ((p === 'touch' || p === 'mouse') && can(p)) { pref = p; hand = p; } } catch (e) {}
  // pointerType tells a finger from a mouse. Mouse events do not: phones send fake ones after a tap. A pen changes nothing
  const mouse = () => { mouseSeen = true; if (pref === 'auto') use('mouse'); };
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') { lastTouch = performance.now(); mx = null; if (pref === 'auto') use('touch'); }
    else if (e.pointerType === 'mouse') mouse();
  }, {capture: true, passive: true});
  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') { lastTouch = performance.now(); return; }
    if (e.pointerType !== 'mouse' || hand === 'mouse' || performance.now() - lastTouch < REST) return;
    if (mx === null) { mx = e.clientX; my = e.clientY; }
    else if (Math.hypot(e.clientX - mx, e.clientY - my) >= MOVE) { mx = null; mouse(); }
  }, {capture: true, passive: true});
  document.documentElement.classList.toggle('tap', d.tap);
  root.BCDev = {kind: d.kind, os: d.os, tap: d.tap, get hand() { return hand; }, get pref() { return pref; }, can, set, onHand(f) { subs.push(f); }};
})(typeof window !== 'undefined' ? window : globalThis);
