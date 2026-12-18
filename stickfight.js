/* STICK FIGHT v1 - browser draft. Plain ES5-style JS (Chrome 80 compatible: no ?. or ??).
   Fixed-timestep physics (60 Hz) with render interpolation, keyboard input, bots, items, 3 stages.
   Low-spec path: static stage art is blitted, drawing resolution drops when frames miss,
   particles and the fighter halo shrink when the device is behind. Simulation speed does not. */
(function(){
'use strict';
var SF = window.SF = window.SF || {};
var W = 1920, H = 1080, STEP = 1 / 60;
var TAU = Math.PI * 2, FS = 1.3;
var COLORS = ['#ff2a2a', '#1f6bff', '#ffee00', '#2fd36b', '#00e5ff', '#ff4fd8', '#ff8c1a', '#b07cff'];
var BOTNAMES = ['Omar', 'Noor', 'Bilal', 'Hina', 'Saad', 'Areeba', 'Daniyal', 'Mahnoor'];
var qs = {}; location.search.replace(/^\?/, '').split('&').forEach(function(kv){ if (!kv) return; var p = kv.split('='); qs[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '1'); });
var DEMO = qs.demo === '1';
var HOME = location.pathname.indexOf('/stickfight/') >= 0 ? '../index.html' : 'index.html';   // folder layout vs flat upload layout

/* ---------------- utils ---------------- */
function clamp(v, a, b){ return v < a ? a : v > b ? b : v; }
function lerp(a, b, t){ return a + (b - a) * t; }
function rnd(a, b){ return a + Math.random() * (b - a); }
function pick(arr){ return arr[(Math.random() * arr.length) | 0]; }
function approach(v, target, d){ if (v < target) return Math.min(target, v + d); if (v > target) return Math.max(target, v - d); return v; }
function rr(g, x, y, w, h, r, c){ SF.Stages.rr(g, x, y, w, h, r, c); }
var Sound = SF.Sound || {};
function snd(n, a){ if (Sound[n]) try { Sound[n](a); } catch (e) {} }

/* ---------------- canvas ---------------- */
var cv = document.getElementById('c'), g = cv.getContext('2d', {alpha: false});
var view = {s: 1, ox: 0, oy: 0, dpr: 1};
/* Drawing scale only. 1 keeps the full backing store. Lower steps cost fewer pixels
   and do not change the 1920x1080 simulation or the controls. */
var GFX_SCALES = [1, 0.75, 0.55, 0.42];
var PART_CAP = [120, 64, 32, 16];
var gfx = {level: 0, scale: 1, weak: false, floor: 0, cool: 0, gapMs: 16.7, med: 16.7, upHold: 0};
var gapHist = new Float32Array(16);
var gapSort = new Float32Array(16);
var gapN = 0;
function deviceLevel(){
  var nav = window.navigator || {}, cores = nav.hardwareConcurrency || 0, mem = nav.deviceMemory || 0;
  var ua = nav.userAgent || '';
  var android = ua.indexOf('Android') !== -1;
  var tv = ua.indexOf('TV') !== -1 || ua.indexOf('AFT') !== -1 || ua.indexOf('BRAVIA') !== -1 || ua.indexOf('CrKey') !== -1 || ua.indexOf('MiBOX') !== -1 || ua.indexOf('MIBOX') !== -1 || ua.indexOf('SmartTV') !== -1;
  if (mem && mem <= 1) return 3;
  if (tv && (!cores || cores <= 4)) return 2;
  if (cores && cores <= 2) return 2;
  if (mem && mem <= 2 && (android || (cores && cores <= 4))) return 2;
  if (android && cores && cores <= 4) return 1;
  return 0;
}
function setGfxLevel(level){
  if (level < 0) level = 0;
  if (level > 3) level = 3;
  if (level === gfx.level) return;
  gfx.level = level;
  gfx.scale = GFX_SCALES[level];
  gfx.cool = 12;
  gfx.upHold = 0;
  gapN = 0;
  resize();
}
function noteGap(ms){
  gfx.gapMs = ms;
  if (gfx.cool > 0){ gfx.cool--; return; }
  if (!G || G.scene !== 'play') return;
  if (ms > 250) return;
  gapHist[gapN] = ms;
  gapN++;
  if (gapN < 16) return;
  var i, j, a, med, n = gapN;
  for (i = 0; i < n; i++) gapSort[i] = gapHist[i];
  for (i = 1; i < n; i++){
    a = gapSort[i]; j = i;
    while (j > 0 && gapSort[j - 1] > a){ gapSort[j] = gapSort[j - 1]; j--; }
    gapSort[j] = a;
  }
  med = gapSort[n >> 1];
  gfx.med = med;
  gapN = 0;
  if (med > 21 && gfx.level < 3) setGfxLevel(gfx.level + 1);
  else if (med < 15.2 && gfx.level > 0){
    gfx.upHold++;
    if (gfx.upHold >= 3) setGfxLevel(gfx.level - 1);
  } else gfx.upHold = 0;
}
gfx.level = deviceLevel();
gfx.weak = gfx.level > 0;
gfx.floor = gfx.level;
gfx.scale = GFX_SCALES[gfx.level];
function resize(){
  var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  var rs = gfx.scale || 1;
  var ww = window.innerWidth, wh = window.innerHeight;
  cv.width = Math.max(2, Math.round(ww * dpr * rs));
  cv.height = Math.max(2, Math.round(wh * dpr * rs));
  cv.style.width = ww + 'px'; cv.style.height = wh + 'px';
  var s = Math.min(cv.width / W, cv.height / H);
  view.s = s; view.dpr = dpr; view.ox = (cv.width - W * s) / 2; view.oy = (cv.height - H * s) / 2;
  g.imageSmoothingEnabled = gfx.level < 2;
}
window.addEventListener('resize', resize); resize();

/* ---------------- keyboard ---------------- */
var KEYS = [
  {name: 'P1', left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], a: ['KeyF'], b: ['KeyG'], c: ['KeyH'], label: 'W A S D  +  F G H', short: 'WASD + FGH', join: 'F'},
  {name: 'P2', left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], a: ['Numpad1', 'KeyK'], b: ['Numpad2', 'Period'], c: ['Numpad3', 'Quote'], label: "Arrows  +  Num 1 2 3  (or K . ')", short: 'Arrows + Num 123', join: 'Num 1 / K'},
  {name: 'P3', left: ['KeyJ'], right: ['KeyL'], up: ['KeyI'], down: ['Comma'], a: ['KeyU'], b: ['KeyO'], c: ['KeyP'], label: 'I J , L  +  U O P', short: 'IJ,L + UOP', join: 'U'},
  {name: 'P4', left: ['Numpad4'], right: ['Numpad6'], up: ['Numpad8'], down: ['Numpad5'], a: ['Numpad7'], b: ['Numpad9'], c: ['NumpadDivide'], label: 'Num 4 5 6 8  +  Num 7 9 /', short: 'Num 4568 + 7 9 /', join: 'Num 7'},
  /* P5-P8: phone controllers (Pocket Arcade TV app). No key is shared with another set or with M / N (mute), - = (fighters), Esc, Enter, Space. */
  {name: 'P5', left: ['KeyC'], right: ['KeyB'], up: ['KeyT'], down: ['KeyV'], a: ['KeyE'], b: ['KeyR'], c: ['KeyQ'], label: 'T C V B  +  E R Q', short: 'TCVB + ERQ', join: 'E'},
  {name: 'P6', left: ['KeyZ'], right: ['Digit1'], up: ['KeyY'], down: ['KeyX'], a: ['Digit2'], b: ['Digit3'], c: ['Digit4'], label: 'Y Z X 1  +  2 3 4', short: 'YZX1 + 234', join: '2'},
  {name: 'P7', left: ['Digit7'], right: ['Digit8'], up: ['Digit5'], down: ['Digit6'], a: ['Digit9'], b: ['Digit0'], c: ['Semicolon'], label: '5 6 7 8  +  9 0 ;', short: '5678 + 90;', join: '9'},
  {name: 'P8', left: ['Backslash'], right: ['NumpadMultiply'], up: ['BracketLeft'], down: ['BracketRight'], a: ['Numpad0'], b: ['NumpadDecimal'], c: ['NumpadEnter'], label: '[ ] \\ Num*  +  Num 0 . Enter', short: '[ ] \\ Num*', join: 'Num 0'}
];
// P2's backup keys (K . ') no longer share a key with any other set (before: P2 backup B = L = P3 right).
var held = {}, pressed = {}, released = {};
var anyKeyQueue = [];
function codeOf(e){
  var c = e.code;
  if (c && c !== 'Unidentified') return c;
  var kc = e.keyCode;
  if (kc >= 96 && kc <= 105) return 'Numpad' + (kc - 96);
  if (kc === 106) return 'NumpadMultiply'; if (kc === 111) return 'NumpadDivide'; if (kc === 110) return 'NumpadDecimal';
  var k = e.key || '';
  if (k.length === 1){ if (k === ' ') return 'Space'; if (k === ';') return 'Semicolon'; if (k === ',') return 'Comma'; if (k === '/') return 'NumpadDivide';
    var u = k.toUpperCase(); if (u >= 'A' && u <= 'Z') return 'Key' + u; if (u >= '0' && u <= '9') return 'Digit' + u; }
  return k;
}
var PREVENT = {ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Space: 1, NumpadDivide: 1, Slash: 1, Tab: 1};
window.addEventListener('keydown', function(e){
  var c = codeOf(e);
  if (PREVENT[c]) e.preventDefault();
  if (e.repeat) return;
  held[c] = true; pressed[c] = true; anyKeyQueue.push(c);
}, {passive: false});
window.addEventListener('keyup', function(e){ var c = codeOf(e); held[c] = false; released[c] = true; });
window.addEventListener('blur', function(){ held = {}; });
function dn(list){ for (var i = 0; i < list.length; i++) if (held[list[i]]) return true; return false; }
function pr(list){ for (var i = 0; i < list.length; i++) if (pressed[list[i]]) return true; return false; }
function rl(list){ for (var i = 0; i < list.length; i++) if (released[list[i]]) return true; return false; }
function menuPressed(){ var q = anyKeyQueue; anyKeyQueue = []; return q; }

/* per-slot input snapshot, filled every physics step. One object per slot, rewritten in place. */
var slotInp = [];
function readSlot(slot){
  var k = KEYS[slot];
  var inp = slotInp[slot];
  if (!inp) inp = slotInp[slot] = {x: 0, y: 0, a: false, b: false, c: false, aP: false, bP: false, cP: false, aR: false, upP: false, downP: false, jumpHeld: false, downHeld: false, upHeld: false};
  inp.x = (dn(k.right) ? 1 : 0) - (dn(k.left) ? 1 : 0);
  inp.y = (dn(k.down) ? 1 : 0) - (dn(k.up) ? 1 : 0);
  inp.a = dn(k.a); inp.b = dn(k.b); inp.c = dn(k.c);
  inp.aP = pr(k.a); inp.bP = pr(k.b); inp.cP = pr(k.c); inp.aR = rl(k.a);
  inp.upP = pr(k.up); inp.downP = pr(k.down);
  inp.jumpHeld = dn(k.up); inp.downHeld = dn(k.down); inp.upHeld = dn(k.up);
  return inp;
}

/* ---------------- poses (from the approved mockup stick.js) ---------------- */
var POSES = {
  idle:   {hd: [0, -98], nk: [0, -84], hp: [0, -46], h1: [16, -58], h2: [-14, -58], f1: [12, 0], f2: [-12, 0], k1: [8, -24], k2: [-8, -24], e1: [10, -64], e2: [-8, -66]},
  run:    {hd: [6, -96], nk: [3, -82], hp: [-2, -46], h1: [20, -66], h2: [-18, -60], f1: [26, -2], f2: [-24, -8], k1: [18, -22], k2: [-14, -26], e1: [18, -70], e2: [-14, -72]},
  run2:   {hd: [4, -97], nk: [2, -83], hp: [-1, -46], h1: [-16, -62], h2: [18, -64], f1: [-18, -4], f2: [22, -2], k1: [-10, -26], k2: [14, -22], e1: [-12, -70], e2: [16, -72]},
  punch1: {hd: [4, -97], nk: [2, -83], hp: [0, -46], h1: [40, -80], h2: [8, -64], f1: [16, 0], f2: [-16, 0], k1: [10, -24], k2: [-10, -24], e1: [24, -80], e2: [-2, -66]},
  punch2: {hd: [4, -97], nk: [2, -83], hp: [0, -46], h1: [42, -70], h2: [6, -60], f1: [16, 0], f2: [-16, 0], k1: [10, -24], k2: [-10, -24], e1: [24, -72], e2: [-4, -64]},
  windup: {hd: [0, -97], nk: [0, -83], hp: [0, -46], h1: [14, -66], h2: [4, -60], f1: [14, 0], f2: [-14, 0], k1: [8, -24], k2: [-8, -24], e1: [8, -70], e2: [0, -66]},
  kick:   {hd: [-6, -94], nk: [-3, -81], hp: [0, -46], h1: [-16, -70], h2: [-22, -56], f1: [46, -50], f2: [-10, 0], k1: [26, -46], k2: [-6, -24], e1: [-4, -78], e2: [-14, -62]},
  bigkick:{hd: [-12, -90], nk: [-8, -78], hp: [0, -48], h1: [-26, -66], h2: [-30, -50], f1: [58, -62], f2: [-12, 0], k1: [30, -52], k2: [-8, -24], e1: [-10, -76], e2: [-20, -60]},
  charge: {hd: [-4, -94], nk: [-2, -81], hp: [0, -44], h1: [-20, -62], h2: [-16, -54], f1: [10, 0], f2: [-18, -6], k1: [4, -22], k2: [-20, -30], e1: [-12, -68], e2: [-8, -60]},
  grab:   {hd: [4, -97], nk: [2, -83], hp: [0, -46], h1: [38, -74], h2: [36, -62], f1: [16, 0], f2: [-16, 0], k1: [10, -24], k2: [-10, -24], e1: [22, -76], e2: [20, -66]},
  guard:  {hd: [2, -96], nk: [1, -82], hp: [0, -46], h1: [14, -84], h2: [16, -66], f1: [12, 0], f2: [-14, 0], k1: [10, -24], k2: [-10, -24], e1: [12, -72], e2: [4, -64]},
  hit:    {hd: [-10, -92], nk: [-6, -80], hp: [0, -46], h1: [-22, -84], h2: [-26, -64], f1: [14, -4], f2: [-18, 0], k1: [4, -26], k2: [-12, -24], e1: [-16, -74], e2: [-14, -64]},
  jump:   {hd: [4, -98], nk: [2, -84], hp: [0, -48], h1: [18, -100], h2: [-16, -96], f1: [14, -14], f2: [-10, -8], k1: [16, -30], k2: [-12, -28], e1: [12, -90], e2: [-10, -88]},
  swing:  {hd: [4, -97], nk: [2, -83], hp: [0, -46], h1: [34, -100], h2: [26, -92], f1: [16, 0], f2: [-16, 0], k1: [10, -24], k2: [-10, -24], e1: [20, -90], e2: [14, -86]},
  swing2: {hd: [6, -95], nk: [3, -82], hp: [0, -46], h1: [40, -62], h2: [32, -58], f1: [16, 0], f2: [-16, 0], k1: [10, -24], k2: [-10, -24], e1: [24, -78], e2: [18, -74]},
  ledge:  {hd: [4, -94], nk: [2, -80], hp: [0, -42], h1: [18, -120], h2: [6, -114], f1: [12, 2], f2: [-6, 4], k1: [10, -22], k2: [-2, -18], e1: [14, -102], e2: [4, -96]},
  /* pull-up: hands stay near the lip while the body rises, then a knee comes up */
  /* pull: hands stay on the lip, knees come up. mantle: one foot plants, then stand */
  climb1: {hd: [6, -68], nk: [3, -56], hp: [0, -30], h1: [10, -102], h2: [3, -98], f1: [18, -40], f2: [6, -22], k1: [14, -52], k2: [4, -36], e1: [8, -80], e2: [2, -76]},
  climb2: {hd: [16, -62], nk: [12, -50], hp: [6, -26], h1: [22, -18], h2: [10, -12], f1: [28, -36], f2: [-8, 2], k1: [20, -22], k2: [-2, -12], e1: [18, -30], e2: [8, -22]},
  climb3: {hd: [3, -92], nk: [1, -78], hp: [0, -42], h1: [16, -58], h2: [-8, -56], f1: [12, 0], f2: [-10, 0], k1: [8, -22], k2: [-6, -22], e1: [12, -64], e2: [-2, -62]},
  dragged:{hd: [8, -90], nk: [5, -76], hp: [-4, -42], h1: [34, -72], h2: [28, -58], f1: [-18, 5], f2: [8, 3], k1: [-10, -14], k2: [2, -12], e1: [22, -68], e2: [16, -58]},
  taunt:  {hd: [0, -98], nk: [0, -84], hp: [0, -46], h1: [18, -100], h2: [-18, -100], f1: [12, 0], f2: [-12, 0], k1: [8, -24], k2: [-8, -24], e1: [12, -92], e2: [-12, -92]},
  crouch: {hd: [2, -70], nk: [0, -58], hp: [0, -30], h1: [18, -40], h2: [-12, -40], f1: [16, 0], f2: [-16, 0], k1: [20, -16], k2: [-18, -16], e1: [12, -46], e2: [-6, -46]}
};
var PKEYS = ['hd', 'nk', 'hp', 'h1', 'h2', 'f1', 'f2', 'k1', 'k2', 'e1', 'e2'];
function blendPose(a, b, t){
  var o = {}, i, k;
  for (i = 0; i < PKEYS.length; i++){ k = PKEYS[i]; o[k] = [lerp(a[k][0], b[k][0], t), lerp(a[k][1], b[k][1], t)]; }
  return o;
}
var LIMB_A = ['nk', 'nk', 'e1', 'nk', 'e2', 'hp', 'k1', 'hp', 'k2'];
var LIMB_B = ['hp', 'e1', 'h1', 'e2', 'h2', 'k1', 'f1', 'k2', 'f2'];
function strokeLimbs(p, w, col){
  var i, a, b;
  g.strokeStyle = col; g.lineWidth = w;
  g.beginPath();
  for (i = 0; i < 9; i++){
    a = p[LIMB_A[i]]; b = p[LIMB_B[i]];
    g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
  }
  g.stroke();
}

/* pose smoothing is applied in presentPose (see motion animation below) */
function smoothPose(f){
  return visualPose(f);
}
/* Draw a stick person. o: x,y feet, scale, color, pose (object), face, rot, alpha, item (fn), shine.
   Halo and body stay the same colours and widths. Each pass is one batched stroke instead of a stroke per limb. */
function drawStick(o){
  var p = o.pose, c = o.color, s = o.scale || 1;
  var baseA = o.alpha == null ? 1 : o.alpha;
  g.save();
  g.translate(o.x, o.y);
  var piv = o.pivot || 0;
  if (piv) g.translate(0, piv);
  g.rotate(o.rot || 0);
  if (piv) g.translate(0, -piv);
  var sq = o.squash || 0;
  g.scale(s * (o.face || 1) * (1 + sq * 0.6), s * (1 - sq));
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.globalAlpha = baseA * 0.22;
  strokeLimbs(p, 13, c);
  g.fillStyle = c; g.beginPath(); g.arc(p.hd[0], p.hd[1], 17, 0, TAU); g.fill();
  g.globalAlpha = baseA;
  strokeLimbs(p, 7, c);
  g.fillStyle = c; g.beginPath(); g.arc(p.hd[0], p.hd[1], 13, 0, TAU); g.fill();
  if (o.eyes !== false){ g.fillStyle = '#12102e'; g.beginPath(); g.arc(p.hd[0] + 6, p.hd[1] - 2, 2.6, 0, TAU); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(p.hd[0] - 4, p.hd[1] - 5, 3.6, 0, TAU); g.fill();
  if (o.item) o.item(g, p, c);
  else if (o.fighter) drawHeldItem(g, p, o.fighter);
  g.restore();
}
/* floppy ragdoll: limbs swing with phase, body spins. Points live in RD so a tumble allocates nothing. */
var RD = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
function rp(i, x, y){ RD[i][0] = x; RD[i][1] = y; }
function strokeRagdoll(w){
  g.lineWidth = w; g.beginPath();
  g.moveTo(RD[0][0], RD[0][1]); g.lineTo(RD[1][0], RD[1][1]);
  g.moveTo(RD[1][0], RD[1][1]); g.lineTo(RD[2][0], RD[2][1]);
  g.moveTo(RD[1][0], RD[1][1]); g.lineTo(RD[4][0], RD[4][1]);
  g.moveTo(RD[4][0], RD[4][1]); g.lineTo(RD[5][0], RD[5][1]);
  g.moveTo(RD[1][0], RD[1][1]); g.lineTo(RD[6][0], RD[6][1]);
  g.moveTo(RD[6][0], RD[6][1]); g.lineTo(RD[7][0], RD[7][1]);
  g.moveTo(RD[0][0], RD[0][1]); g.lineTo(RD[8][0], RD[8][1]);
  g.moveTo(RD[8][0], RD[8][1]); g.lineTo(RD[9][0], RD[9][1]);
  g.moveTo(RD[0][0], RD[0][1]); g.lineTo(RD[10][0], RD[10][1]);
  g.moveTo(RD[10][0], RD[10][1]); g.lineTo(RD[11][0], RD[11][1]);
  g.stroke();
}
function drawRagdoll(o){
  var c = o.color, s = o.scale || 1, ph = o.phase || 0;
  var baseA = o.alpha == null ? 1 : o.alpha;
  var sw = Math.sin(ph) * 14, sw2 = Math.cos(ph * 1.3) * 14;
  var hx = 30 + sw2 * 0.2, hy = -26;
  g.save();
  g.translate(o.x, o.y); g.rotate(o.rot || 0); g.scale(s, s);
  g.lineCap = 'round'; g.strokeStyle = c; g.fillStyle = c;
  rp(0, 0, 0); rp(1, 14, -16); rp(2, hx - 8, hy + 6); rp(3, hx, hy);
  rp(4, 4 + sw * 0.4, -34); rp(5, -12 + sw, -44 + sw2 * 0.5);
  rp(6, 30, -4 + sw2 * 0.4); rp(7, 46 + sw2 * 0.5, -12 + sw);
  rp(8, -16 - sw * 0.5, 14); rp(9, -30 - sw, 8 + sw2);
  rp(10, 10 + sw2 * 0.5, 20); rp(11, 4 + sw, 38 + sw2 * 0.4);
  g.globalAlpha = baseA * 0.22; strokeRagdoll(13);
  g.beginPath(); g.arc(RD[3][0], RD[3][1], 17, 0, TAU); g.fill();
  g.globalAlpha = baseA; strokeRagdoll(7);
  g.beginPath(); g.arc(RD[3][0], RD[3][1], 13, 0, TAU); g.fill();
  g.restore();
}

/* ---------------- items ---------------- */
var ITEMS = {
  bat:       {name: 'Baseball bat', kind: 'melee', dmg: 13, kb: 560, reach: 105},
  sword:     {name: 'Sword', kind: 'melee', dmg: 12, kb: 520, reach: 115},
  pan:       {name: 'Frying pan', kind: 'melee', dmg: 15, kb: 600, reach: 90},
  boomerang: {name: 'Boomerang', kind: 'thrown', uses: 4, dmg: 9, kb: 380},
  bomb:      {name: 'Bouncy bomb', kind: 'thrown', uses: 3, dmg: 18, kb: 760},
  pistol:    {name: 'Pistol', kind: 'ranged', uses: 6, dmg: 7, kb: 300},
  ak:        {name: 'AK-47', kind: 'ranged', uses: 18, dmg: 4, kb: 150},
  shotgun:   {name: 'Shotgun', kind: 'ranged', uses: 5, dmg: 3, kb: 86},
  sniper:    {name: 'Sniper rifle', kind: 'ranged', uses: 4, dmg: 17, kb: 540},
  rocket:    {name: 'Missile launcher', kind: 'ranged', uses: 3, dmg: 22, kb: 740},
  shield:    {name: 'Shield', kind: 'power'},
  jetpack:   {name: 'Jetpack', kind: 'power', fuel: 6}
};
var ITEM_KEYS = ['bat', 'sword', 'pan', 'boomerang', 'bomb', 'pistol', 'ak', 'shotgun', 'sniper', 'rocket', 'shield', 'jetpack'];
var ITEM_LIFE = 30;

function drawItemIcon(g, k, x, y, s, rot){
  g.save(); g.translate(x, y); g.rotate(rot || 0); g.scale(s || 1, s || 1); g.lineCap = 'round'; g.lineJoin = 'round';
  function R(x, y, w, h, r, c){ rr(g, x, y, w, h, r, c); }
  if (k === 'bat'){ g.rotate(-0.7); R(-8, -50, 16, 70, 8, '#c98a45'); R(-4, 16, 8, 30, 3, '#8a5a28'); }
  if (k === 'sword'){ g.rotate(-0.7); g.fillStyle = '#d8dde6'; g.beginPath(); g.moveTo(-6, 10); g.lineTo(-6, -40); g.lineTo(0, -54); g.lineTo(6, -40); g.lineTo(6, 10); g.closePath(); g.fill(); R(-22, 10, 44, 7, 3, '#ffd23d'); R(-4, 17, 8, 26, 3, '#8a5a28'); }
  if (k === 'pan'){ g.fillStyle = '#3a3a44'; g.beginPath(); g.arc(-10, 4, 32, 0, 7); g.fill(); g.fillStyle = '#5a5a66'; g.beginPath(); g.arc(-10, 4, 24, 0, 7); g.fill(); R(20, -2, 44, 10, 5, '#2a2a32'); }
  if (k === 'boomerang'){ g.strokeStyle = '#d9a35a'; g.lineWidth = 14; g.beginPath(); g.moveTo(-40, 26); g.quadraticCurveTo(-10, -50, 40, -10); g.stroke(); }
  if (k === 'bomb'){ g.fillStyle = '#2a2a34'; g.beginPath(); g.arc(-4, 10, 32, 0, 7); g.fill(); R(6, -30, 12, 14, 3, '#555'); g.strokeStyle = '#d9a35a'; g.lineWidth = 4; g.beginPath(); g.moveTo(12, -30); g.quadraticCurveTo(26, -46, 36, -34); g.stroke(); g.fillStyle = '#ffee00'; g.beginPath(); g.arc(38, -32, 7, 0, 7); g.fill(); }
  if (k === 'pistol'){ R(-36, -22, 62, 18, 4, '#6b7382'); R(-30, -6, 16, 34, 4, '#4a4f5a'); R(-6, -6, 14, 8, 2, '#4a4f5a'); }
  if (k === 'ak'){
    R(-48, -8, 22, 12, 2, '#7a4e28'); R(-28, -12, 46, 12, 2, '#2a2d33'); R(16, -10, 36, 7, 2, '#1a1c20'); R(48, -12, 6, 11, 1, '#3a3e46');
    R(-30, 0, 8, 16, 2, '#5a3a22'); R(8, -20, 4, 8, 1, '#2a2d33');
    g.fillStyle = '#3a2e24'; g.beginPath(); g.moveTo(-8, 0); g.lineTo(2, 0); g.quadraticCurveTo(0, 18, -14, 24); g.lineTo(-20, 16); g.quadraticCurveTo(-12, 12, -8, 0); g.closePath(); g.fill();
  }
  if (k === 'shotgun'){
    R(-50, -6, 26, 12, 2, '#8a5a28'); R(-26, -10, 28, 14, 2, '#4a3424'); R(0, -8, 52, 6, 2, '#2c2e34'); R(0, 0, 40, 5, 2, '#3e4148');
    R(14, 4, 16, 8, 2, '#7a5230'); R(-22, 4, 8, 16, 2, '#3a2a1c');
  }
  if (k === 'sniper'){
    R(-52, -5, 24, 10, 2, '#5a4030'); R(-30, -8, 24, 12, 2, '#2a2e28'); R(-8, -5, 64, 5, 1, '#1c1e22'); R(52, -7, 8, 9, 1, '#3a3e44');
    R(-4, -18, 28, 8, 3, '#1a1e24'); R(-28, 4, 8, 14, 2, '#2a2420');
    g.strokeStyle = '#9eb4c8'; g.lineWidth = 2; g.beginPath(); g.moveTo(4, -14); g.lineTo(4, -8); g.moveTo(16, -14); g.lineTo(16, -8); g.stroke();
  }
  if (k === 'rocket'){
    R(-50, -14, 92, 24, 8, '#3d4a32'); R(-42, -8, 70, 8, 3, '#7d8f58'); R(-58, -18, 14, 32, 4, '#2a3324');
    R(-16, 8, 10, 16, 2, '#2a3324'); R(-6, -24, 22, 10, 3, '#22262a');
    g.fillStyle = '#e4e7ee'; g.beginPath(); g.moveTo(40, -6); g.lineTo(58, 0); g.lineTo(40, 6); g.closePath(); g.fill();
    g.fillStyle = '#ff5a2a'; g.beginPath(); g.arc(44, 0, 3.5, 0, 7); g.fill();
  }
  if (k === 'shield'){ g.fillStyle = '#9fd3ff'; g.beginPath(); g.moveTo(0, -44); g.lineTo(36, -30); g.lineTo(32, 10); g.quadraticCurveTo(20, 38, 0, 48); g.quadraticCurveTo(-20, 38, -32, 10); g.lineTo(-36, -30); g.closePath(); g.fill(); g.fillStyle = '#4f8fc0'; g.beginPath(); g.arc(0, -2, 12, 0, 7); g.fill(); }
  if (k === 'jetpack'){
    R(-26, -34, 22, 60, 9, '#c9ced8'); R(4, -34, 22, 60, 9, '#c9ced8');
    g.fillStyle = '#ff9d2e';
    g.beginPath(); g.moveTo(-23, 28); g.lineTo(-15, 52); g.lineTo(-7, 28); g.fill();
    g.beginPath(); g.moveTo(7, 28); g.lineTo(15, 52); g.lineTo(23, 28); g.fill();
  }
  g.restore();
}
/* item held in hand, drawn in the stick's local space (called inside drawStick) */
function drawHeldItem(gg, p, f){
  var k = f.item;
  if (!k) return;
  if (k === 'shield'){ drawItemIcon(gg, 'shield', 30, -62, 0.62, 0); return; }
  if (k === 'jetpack'){ return; }
  var hx = p.h1[0], hy = p.h1[1];
  var rot = -0.9;
  if (f.atk && f.atk.kind === 'swing') rot = swingItemRot(f.atk.t, f.atk.dur);
  if (k === 'pistol' || k === 'ak' || k === 'shotgun' || k === 'sniper' || k === 'rocket'){
    var kick = 0;
    if (f.atk && f.atk.kind === 'shoot'){ var ku = f.atk.t / 0.12; if (ku > 1) ku = 1; kick = Math.sin(ku * Math.PI) * 0.35; }
    drawItemIcon(gg, k, hx + 16, hy + 2, k === 'pistol' ? 0.55 : 0.5, -0.08 - kick);
    return;
  }
  drawItemIcon(gg, k, hx + 6, hy - 4, 0.55, rot);
}

/* ---------------- game state ---------------- */
var G = {
  scene: 'menu',      // menu | lobby | play | over
  mode: 'solo',       // solo | multi
  menuIdx: 0, total: 4, diff: 'normal',
  stageIdx: 0, stage: null, stageT: 0,
  fighters: [], drops: [], projs: [], parts: [], texts: [],
  time: 0, slowmo: 0, shake: 0, hitstop: 0,
  winner: null, endT: 0, roundOver: false,
  lobby: [], lobbyHold: 0, lobbyHoldSlot: -1, startCount: 0,
  stats: {drops: 0, pickups: 0, expiredHeld: 0, expiredDrop: 0, kos: 0, rounds: 0}
};
var DIFF = {
  easy:   {react: 0.42, aggr: 0.45, guard: 0.08, grab: 0.12, recover: 0.75, aim: 0.5},
  normal: {react: 0.26, aggr: 0.68, guard: 0.2, grab: 0.25, recover: 0.9, aim: 0.75},
  hard:   {react: 0.14, aggr: 0.88, guard: 0.38, grab: 0.4, recover: 0.98, aim: 0.95}
};

function makeFighter(i, human, slot, name){
  return {
    i: i, color: COLORS[i], human: human, slot: slot, name: name,
    x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, face: 1,
    ground: null, onGround: false, coyote: 0, jbuf: 0, jumps: 0, dropT: 0,
    ledge: null, ledgeSide: 0, ledgeCd: 0,
    lives: 3, dmg: 0, kos: 0, alive: true, out: false,
    state: 'idle', st: 0,          // state timer
    atk: null, combo: 0, comboT: 0, chargeT: 0, charging: false,
    guard: false, guardT: 0, stun: 0,
    holding: null, heldBy: null, grabT: 0,
    tumble: false, rot: 0, ragPhase: 0,
    inv: 0, respawnT: 0, spawnX: 0,
    item: null, itemT: 0, itemUses: 0, fuel: 0, jetting: false,
    inp: null, prev: {}, bot: null, anim: 0, pose: 'idle',
    lastHitBy: -1, dead: false, cTapT: -9, koFlash: 0
  };
}

/* ---------------- stage helpers ---------------- */
function stageAngle(alpha){ var st = G.stage; return st.rock ? lerp(st.pangle, st.angle, alpha == null ? 1 : alpha) : 0; }
function platX(p, alpha){ return alpha == null ? p.cx : lerp(p.pcx, p.cx, alpha); }
function platY(p, alpha){ return alpha == null ? p.cy : lerp(p.pcy, p.cy, alpha); }
function surf(p, x, alpha){
  var st = G.stage;
  if (p.deck && st.rock){ var a = stageAngle(alpha); return platY(p, alpha) + (x - platX(p, alpha)) * Math.tan(a); }
  return platY(p, alpha);
}
function platLeft(p){ return p.cx; }
function platRight(p){ return p.cx + p.w; }

/* ---------------- spawning ---------------- */
function spawnPoints(){
  var st = G.stage, pts = [], k;
  for (k = 0; k < st.plats.length; k++){
    var p = st.plats[k], n = Math.max(1, Math.floor(p.w / 260));
    for (var j = 0; j < n; j++) pts.push({p: p, u: (j + 1) / (n + 1)});
  }
  return pts;
}
function placeFighter(f, fromTop){
  var pts = spawnPoints(), best = pts[0], bestD = -1;
  for (var k = 0; k < pts.length; k++){
    var x = pts[k].p.cx + pts[k].p.w * pts[k].u, d = 1e9;
    for (var j = 0; j < G.fighters.length; j++){ var o = G.fighters[j]; if (o === f || o.out || o.respawnT > 0) continue; d = Math.min(d, Math.abs(o.x - x) + Math.abs(o.y - pts[k].p.cy) * 0.5); }
    if (d > bestD){ bestD = d; best = pts[k]; }
  }
  f.x = best.p.cx + best.p.w * best.u; f.y = fromTop ? -160 : surf(best.p, f.x);
  f.px = f.x; f.py = f.y; f.vx = 0; f.vy = 0;
  f.ground = fromTop ? null : best.p; f.onGround = !fromTop;
  f.state = 'idle'; f.atk = null; f.tumble = false; f.rot = 0; f.stun = 0; f.holding = null; f.heldBy = null;
  f.ledge = null; f.climbing = false; f.climbLedge = null; f.dmg = 0; f.jumps = 0; f.inv = fromTop ? 2.2 : 2.5; f.respawnT = 0; f.guard = false; f.charging = false;
  f.item = null; f.itemT = 0; f.jetting = false;
  f.face = f.x < W / 2 ? 1 : -1;
  f.flipAge = -1; f.landAge = 9; f.landPow = 0; f.skid = 0; f.trail = 0; f.leanSm = 0; f.landKick = 0;
  f._mi = 0; f.dispPose = null; f.visPose = null; f._sec = null; f._off = null; f._spin = 0; f._pivot = 0;
  f.gait = Math.random();
}

function startRound(stageIdx){
  G.stageIdx = stageIdx == null ? (Math.random() * SF.Stages.list.length) | 0 : stageIdx;
  G.stage = SF.Stages.make(G.stageIdx);
  G.stageT = 0; SF.Stages.update(G.stage, 0);
  G.drops = []; G.projs = []; G.parts = []; G.texts = [];
  G.time = 0; G.slowmo = 0; G.shake = 0; G.hitstop = 0; G.roundOver = false; G.winner = null; G.endT = 0;
  G.nextDrop = rnd(3, 5);
  G.stats.rounds++;
  for (var i = 0; i < G.fighters.length; i++){
    var f = G.fighters[i];
    f.lives = 3; f.out = false; f.alive = true; f.kos = 0; f.dead = false;
    placeFighter(f, false);
    f.inv = 1.0;
    if (!f.human) f.bot = makeBot();
  }
  G.scene = 'play';
  if (Sound.setScene) Sound.setScene('play');
}
function makeBot(){ return {think: rnd(0, 0.3), tx: 0, want: {}, jumpCd: 0, atkCd: 0, target: null, dropT: 0, dir: 0}; }

function setupSolo(){
  G.fighters = [];
  G.fighters.push(makeFighter(0, true, 0, 'P1'));
  for (var i = 1; i < G.total; i++) G.fighters.push(makeFighter(i, false, -1, 'Bot ' + BOTNAMES[i % BOTNAMES.length]));
}
function setupMulti(){
  G.fighters = [];
  var n = 0, humans = 0;
  for (var s = 0; s < G.lobby.length; s++) if (G.lobby[s]) humans++;
  var total = Math.max(G.total, humans, 2);
  for (s = 0; s < G.lobby.length; s++) if (G.lobby[s]) G.fighters.push(makeFighter(n++, true, s, 'P' + (s + 1)));
  while (G.fighters.length < total){ var i = G.fighters.length; G.fighters.push(makeFighter(i, false, -1, 'Bot ' + BOTNAMES[i % BOTNAMES.length])); }
}
function setupDemo(){
  G.fighters = [];
  for (var i = 0; i < 8; i++) G.fighters.push(makeFighter(i, false, -1, 'Bot ' + BOTNAMES[i % BOTNAMES.length]));
  G.diff = 'normal';
}

/* ---------------- effects ---------------- */
var partPool = [];
var SMOKE_COLS = ['#ff9d2e', '#888899', '#ffee66'];
var JET_COLS = ['#ff9d2e', '#ffee00', '#ffffff'];
function partBudget(n){
  var mul = gfx.level === 0 ? 1 : gfx.level === 1 ? 0.55 : gfx.level === 2 ? 0.3 : 0.12;
  var k = (n * mul + 0.5) | 0;
  if (k < 1 && n >= 4 && gfx.level < 3) k = 1;
  return k;
}
function emitPart(x, y, vx, vy, life, col, r, grav, puff){
  if (G.parts.length >= PART_CAP[gfx.level]) return;
  var p = partPool.length ? partPool.pop() : null;
  if (!p) p = {x: 0, y: 0, vx: 0, vy: 0, life: 0, t: 0, col: '', r: 0, grav: 0, puff: false};
  p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.t = 0; p.col = col; p.r = r; p.grav = grav; p.puff = !!puff;
  G.parts.push(p);
}
function burst(x, y, col, n, spd){
  n = partBudget(n);
  for (var i = 0; i < n; i++){ var a = rnd(0, TAU), v = rnd(spd * 0.3, spd); emitPart(x, y, Math.cos(a) * v, Math.sin(a) * v - 60, rnd(0.25, 0.5), col, rnd(3, 7), 600, false); }
}
function poof(x, y){
  var n = partBudget(9), i, a, v;
  for (i = 0; i < n; i++){ a = rnd(0, TAU); v = rnd(30, 120); emitPart(x, y, Math.cos(a) * v, Math.sin(a) * v - 40, rnd(0.4, 0.7), '#f1eeff', rnd(9, 18), -40, true); }
  snd('poof');
}
function floatText(x, y, txt, col, size){ G.texts.push({x: x, y: y, txt: txt, col: col || '#fff', t: 0, life: 0.8, size: size || 34}); }
function shake(a){ G.shake = Math.max(G.shake, a); }

/* ---------------- combat ---------------- */
var ATTACKS = {
  punch1: {dur: 0.24, hit0: 0.05, hit1: 0.13, dmg: 5, kb: 90, kbs: 1.0, reach: 72, ang: 0.25, pose: 'punch1'},
  punch2: {dur: 0.24, hit0: 0.05, hit1: 0.13, dmg: 5, kb: 100, kbs: 1.0, reach: 74, ang: 0.25, pose: 'punch2'},
  kick:   {dur: 0.36, hit0: 0.08, hit1: 0.2, dmg: 9, kb: 430, kbs: 4.6, reach: 92, ang: 0.55, pose: 'kick'},
  bigkick:{dur: 0.46, hit0: 0.06, hit1: 0.22, dmg: 14, kb: 560, kbs: 6.2, reach: 104, ang: 0.7, pose: 'bigkick'},
  swing:  {dur: 0.34, hit0: 0.08, hit1: 0.2, dmg: 12, kb: 520, kbs: 5.0, reach: 108, ang: 0.6, pose: 'swing'}
};
function canAct(f){ return !f.out && f.respawnT <= 0 && f.stun <= 0 && !f.heldBy && !f.ledge && !f.climbing && f.state !== 'ko'; }

function startAttack(f, kind, power){
  var A = ATTACKS[kind];
  f.atk = {kind: kind, t: 0, dur: A.dur, hit: [], power: power || 1};
  f.state = 'attack';
  if (kind === 'swing') snd('weapon'); else if (kind === 'kick' || kind === 'bigkick') {} else snd('whiff');
}
function knockback(target, src, dmg, kb, kbs, ang, dir, big){
  target.dmg += dmg;
  var p = target.dmg;
  var v = kb + kbs * p * 1.15;
  v *= (1 + Math.max(0, p - 100) / 250);
  if (target.heldBy) releaseGrab(target.heldBy, target);
  target.vx = Math.cos(ang) * v * dir;
  target.vy = -Math.sin(ang) * v - 80;
  target.stun = clamp(0.18 + v / 1800, 0.18, 0.9);
  target.ground = null; target.onGround = false; target.ledge = null; target.climbing = false; target.climbLedge = null;
  target.atk = null; target.charging = false; target.guard = false;
  target.tumble = v > 620;
  target.rot = 0; target.state = 'hit';
  target.lastHitBy = src ? src.i : -1;
  target.face = -dir;
  var hx = target.x, hy = target.y - 60;
  burst(hx, hy, big ? '#ffee00' : '#ffffff', big ? 14 : 7, big ? 520 : 320);
  if (big){ G.slowmo = Math.max(G.slowmo, 0.45); G.hitstop = 0.06; shake(16); floatText(hx, hy - 40, pick(['POW!', 'WHAM!', 'BAM!']), '#ffee00', 46); }
  else { G.hitstop = Math.max(G.hitstop, 0.03); shake(4); }
}
function breakGuard(f){ f.guard = false; f.stun = 0.6; f.state = 'hit'; burst(f.x + f.face * 30, f.y - 60, '#9fd3ff', 8, 260); floatText(f.x, f.y - 130, 'GUARD BREAK', '#9fd3ff', 26); }

/* melee hit test: target in front arc */
function meleeHits(f, reach, targets){
  var A = f.atk, out = [];
  for (var j = 0; j < targets.length; j++){
    var t = targets[j];
    if (t === f || t.out || t.respawnT > 0 || t.inv > 0 || t.state === 'ko') continue;
    if (A.hit.indexOf(t) >= 0) continue;
    var dx = (t.x - f.x) * f.face, dy = (t.y - 55) - (f.y - 55);
    if (dx > -20 && dx < reach + 24 && Math.abs(t.y - f.y) < 90 && Math.abs(dy) < 90) out.push(t);
  }
  return out;
}
function resolveMelee(f){
  var A = f.atk, D = ATTACKS[A.kind];
  if (A.t < D.hit0 || A.t > D.hit1) return;
  var reach = D.reach;
  if (A.kind === 'swing' && f.item && ITEMS[f.item]) reach = ITEMS[f.item].reach;
  var hits = meleeHits(f, reach, G.fighters);
  for (var k = 0; k < hits.length; k++){
    var t = hits[k]; A.hit.push(t);
    var dir = f.face;
    var facing = (f.x - t.x) * t.face > 0;     // target faces the attacker
    if (t.guard && facing && A.kind !== 'swing'){
      t.dmg += D.dmg * 0.15; t.vx = dir * 160; burst(t.x + t.face * 30, t.y - 65, '#9fd3ff', 5, 200); snd('guard');
      continue;
    }
    if (t.guard && A.kind === 'swing' && t.item !== 'shield') breakGuard(t);
    else if (t.guard && facing && t.item === 'shield'){ burst(t.x + t.face * 30, t.y - 65, '#9fd3ff', 6, 220); snd('guard'); t.vx = dir * 120; continue; }
    var dmg = D.dmg, kb = D.kb, kbs = D.kbs, big = false;
    if (A.kind === 'swing' && f.item && ITEMS[f.item]){ dmg = ITEMS[f.item].dmg; kb = ITEMS[f.item].kb; big = dmg >= 14; }
    if (A.kind === 'bigkick'){ dmg = D.dmg * A.power; kb = D.kb * (0.7 + 0.3 * A.power); big = A.power > 0.75; }
    if (A.kind === 'kick') big = t.dmg > 110;
    knockback(t, f, dmg, kb, kbs, D.ang + (t.dmg > 80 ? 0.15 : 0), dir, big || t.dmg + dmg > 150 && A.kind !== 'punch1');
    if (A.kind === 'kick' || A.kind === 'bigkick') snd('kick', A.kind === 'bigkick'); else if (A.kind === 'swing') snd('weapon'); else snd('punch', A.kind === 'punch2');
    if (t.combo !== undefined) {}
  }
}

/* grabs */
function tryGrab(f){
  if (f.item && ITEMS[f.item].kind === 'melee'){ throwMelee(f); return; }
  var best = null, bd = 1e9;
  for (var j = 0; j < G.fighters.length; j++){
    var t = G.fighters[j];
    if (t === f || t.out || t.respawnT > 0 || t.inv > 0 || t.heldBy || t.holding || t.climbing) continue;
    var dx = (t.x - f.x) * f.face;
    if (dx > -10 && dx < 78 && Math.abs(t.y - f.y) < 60 && dx < bd){ bd = dx; best = t; }
  }
  f.state = 'grabtry'; f.st = 0.22;
  if (!best){ snd('whiff'); return; }
  if (best.guard && best.item !== 'shield' && (f.x - best.x) * best.face > 0){ best.guard = false; }
  if (best.ledge){ best.ledge = null; best.climbing = false; }
  f.holding = best; best.heldBy = f; f.grabT = 0; best.stun = 0; best.atk = null; best.tumble = false; best.guard = false;
  best.ground = null; best.onGround = false;
  f.state = 'holding'; best.state = 'held';
  snd('grab');
}
function releaseGrab(holder, victim){
  if (holder) holder.holding = null;
  if (victim) victim.heldBy = null;
  if (holder && holder.state === 'holding') holder.state = 'idle';
}
function throwHeld(f, inp){
  var t = f.holding; if (!t) return;
  var dx = inp.x, dy = inp.y;
  var dir = dx !== 0 ? dx : f.face;
  var ang, v = 780 + t.dmg * 3.2;
  if (dy < 0){ ang = dx !== 0 ? 1.05 : Math.PI / 2; }
  else if (dy > 0 && f.onGround){ ang = -0.0; v *= 0.8; }
  else if (dy > 0){ ang = -1.0; }
  else ang = 0.28;
  t.heldBy = null; f.holding = null; f.state = 'idle'; f.regrab = 0.4;
  t.dmg += 8;
  t.vx = Math.cos(ang) * v * dir; t.vy = -Math.sin(ang) * v;
  if (dy > 0 && f.onGround){ t.vy = 500; t.vx = dir * 300; }
  t.stun = 0.6; t.tumble = true; t.ground = null; t.onGround = false; t.inv = 0; t.lastHitBy = f.i;
  t.state = 'hit'; t.x = f.x + dir * 40;
  burst(t.x, t.y - 60, '#ffffff', 8, 300); shake(8); snd('kick', false);
  f.atk = {kind: 'throwanim', t: 0, dur: 0.25, hit: []};
}
function throwMelee(f){
  var k = f.item; if (!k) return;
  var dirx = f.inp && f.inp.x !== 0 ? f.inp.x : f.face, diry = f.inp ? f.inp.y : 0;
  var vx = dirx * 1000, vy = -160;
  if (diry < 0){ vy = -900; vx = dirx * 500; }
  if (diry > 0){ vy = 500; vx = dirx * 700; }
  G.projs.push({type: k, melee: true, x: f.x + f.face * 30, y: f.y - 70, px: f.x, py: f.y - 70, vx: vx, vy: vy, owner: f, rot: 0, life: 3, hit: [], dead: false});
  f.item = null; f.itemT = 0;
  snd('whiff');
}

/* items use via A */
function isGun(k){ return k === 'pistol' || k === 'ak' || k === 'shotgun' || k === 'sniper' || k === 'rocket'; }
function aimVector(f){
  var inp = f.inp || {x: 0, y: 0};
  var dx = inp.x || 0, dy = inp.y || 0;
  if (dx === 0 && dy === 0){ dx = f.face || 1; dy = 0; }
  var L = Math.sqrt(dx * dx + dy * dy) || 1;
  return {x: dx / L, y: dy / L};
}
function pushProj(pr){
  pr.px = pr.x; pr.py = pr.y;
  if (!pr.hit) pr.hit = [];
  pr.dead = false; pr.rot = pr.rot || 0; pr.age = pr.age || 0;
  G.projs.push(pr);
}
function spendAmmo(f){
  f.itemUses--;
  if (f.itemUses <= 0){ poof(f.x, f.y - 70); f.item = null; f.itemT = 0; return false; }
  return true;
}
function fireRound(f, kind){
  var aim = aimVector(f), base = Math.atan2(aim.y, aim.x), i, ang, m, sp, spec;
  function muzzle(a){ return {x: f.x + Math.cos(a) * 52, y: f.y - 74 + Math.sin(a) * 18}; }
  if (kind === 'shotgun'){
    var spreads = [-0.24, -0.12, 0, 0.12, 0.24];
    for (i = 0; i < spreads.length; i++){
      ang = base + spreads[i] + rnd(-0.02, 0.02);
      m = muzzle(ang); sp = rnd(920, 1080);
      pushProj({type: 'pellet', x: m.x, y: m.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, owner: f, life: 0.22, dmg: 3, kb: 86, kbs: 0.65, hang: 0.18});
    }
    snd('shot'); spendAmmo(f); return;
  }
  if (kind === 'rocket'){
    m = muzzle(base); sp = 520;
    pushProj({type: 'rocket', x: m.x, y: m.y, vx: Math.cos(base) * sp, vy: Math.sin(base) * sp, owner: f, life: 2.4, dmg: 22, kb: 740, kbs: 5.8, radius: 175});
    snd('shot'); spendAmmo(f); return;
  }
  spec = kind === 'sniper'
    ? {type: 'sniper', sp: 2400, life: 0.48, dmg: 17, kb: 540, kbs: 4.6, hang: 0.08, big: true, spread: 0}
    : kind === 'ak'
    ? {type: 'bullet', sp: 1480, life: 0.7, dmg: 4, kb: 150, kbs: 1.15, hang: 0.16, spread: 0.045}
    : {type: 'bullet', sp: 1500, life: 1.1, dmg: 7, kb: 260, kbs: 2.4, hang: 0.2, spread: 0};
  ang = base + (spec.spread ? rnd(-spec.spread, spec.spread) : 0);
  m = muzzle(ang);
  pushProj({type: spec.type, x: m.x, y: m.y, vx: Math.cos(ang) * spec.sp, vy: Math.sin(ang) * spec.sp, owner: f, life: spec.life, dmg: spec.dmg, kb: spec.kb, kbs: spec.kbs, hang: spec.hang, big: spec.big});
  emitPart(m.x, m.y, Math.cos(ang) * 80, Math.sin(ang) * 80, 0.08, '#ffee00', kind === 'sniper' ? 7 : 4, 0, false);
  snd('shot'); spendAmmo(f);
}
function useItemA(f){
  var k = f.item, D = ITEMS[k];
  if (!D) return false;
  if (D.kind === 'melee'){ if (!f.atk) startAttack(f, 'swing'); return true; }
  if (isGun(k)){
    if (f.atk) return true;
    if (f.itemUses <= 0){ f.item = null; return true; }
    var dur = k === 'ak' ? 0.4 : k === 'shotgun' ? 0.48 : k === 'sniper' ? 0.55 : k === 'rocket' ? 0.42 : 0.28;
    var burstLeft = 0;
    if (k === 'ak'){ burstLeft = 2; if (f.itemUses < 3) burstLeft = f.itemUses - 1; if (burstLeft < 0) burstLeft = 0; }
    f.atk = {kind: 'shoot', t: 0, dur: dur, hit: [], gun: k, burstLeft: burstLeft, burstAcc: 0};
    fireRound(f, k);
    if (!f.item) f.atk.burstLeft = 0;
    return true;
  }
  if (k === 'boomerang' || k === 'bomb'){
    if (f.atk) return true;
    f.atk = {kind: 'toss', t: 0, dur: 0.26, hit: []};
    var dx = f.inp ? f.inp.x : 0, dy = f.inp ? f.inp.y : 0;
    var d = dx !== 0 ? dx : f.face;
    var pr = {type: k, x: f.x + d * 30, y: f.y - 80, vx: 0, vy: 0, owner: f, life: k === 'bomb' ? 2.6 : 3, rot: 0, hit: [], dead: false, age: 0,returning: false};
    if (k === 'boomerang'){ pr.vx = d * 900; pr.vy = dy < 0 ? -600 : dy > 0 ? 300 : -80; }
    else { pr.vx = d * 620; pr.vy = dy < 0 ? -820 : -520; if (dy > 0){ pr.vy = 200; } }
    pr.px = pr.x; pr.py = pr.y;
    G.projs.push(pr);
    f.itemUses--; snd('whiff');
    if (f.itemUses <= 0){ f.item = null; f.itemT = 0; if (k === 'boomerang') floatText(f.x, f.y - 140, 'LAST THROW', '#fff', 22); }
    return true;
  }
  return false; // shield / jetpack: A = normal punches
}

/* pickup */
function tryPickup(f){
  if (f.item) return false;
  var best = null, bd = 1e9;
  for (var i = 0; i < G.drops.length; i++){
    var d = G.drops[i]; if (!d.landed || d.dead) continue;
    var dx = Math.abs(d.x - f.x), dy = Math.abs(d.y - f.y);
    if (dx < 60 && dy < 70 && dx + dy < bd){ bd = dx + dy; best = d; }
  }
  if (!best) return false;
  best.dead = true;
  f.item = best.kind; f.itemT = ITEM_LIFE;
  var D = ITEMS[best.kind];
  f.itemUses = D.uses || 0; f.fuel = D.fuel || 0;
  G.stats.pickups++;
  burst(f.x, f.y - 60, '#ffee00', 8, 240); snd('pickup');
  floatText(f.x, f.y - 140, D.name.toUpperCase(), '#ffee00', 24);
  return true;
}

/* ---------------- drops ---------------- */
function spawnDrop(){
  var st = G.stage;
  var kind = pick(ITEM_KEYS);
  // aim at a random platform (prefer main ones)
  var p = pick(st.plats);
  var x = clamp(p.cx + rnd(0.12, 0.88) * p.w, 120, W - 120);
  G.drops.push({kind: kind, x: x, y: -80, px: x, py: -80, vy: 0, landed: false, plat: null, t: 0, target: p, sway: rnd(0, TAU), dead: false, vx: 0});
  G.stats.drops++;
}
function updateDrops(dt){
  var st = G.stage;
  G.nextDrop -= dt;
  if (G.nextDrop <= 0){
    var active = 0; for (var q = 0; q < G.drops.length; q++) if (!G.drops[q].dead) active++;
    if (active < 3) spawnDrop();
    G.nextDrop = rnd(4.5, 8);
  }
  for (var i = G.drops.length - 1; i >= 0; i--){
    var d = G.drops[i];
    d.px = d.x; d.py = d.y;
    if (d.dead){ G.drops.splice(i, 1); continue; }
    if (!d.landed){
      d.vy = approach(d.vy, 150, 400 * dt);
      d.y += d.vy * dt;
      d.x += Math.sin(G.time * 2 + d.sway) * 30 * dt;
      // land on first platform surface below
      var bestP = null, bestY = 1e9;
      for (var k = 0; k < st.plats.length; k++){
        var p = st.plats[k];
        if (d.x < p.cx - 4 || d.x > p.cx + p.w + 4) continue;
        var sy = surf(p, d.x);
        if (sy >= d.y - 2 && sy < bestY && d.py <= sy + 2){ bestY = sy; bestP = p; }
      }
      if (bestP){ d.landed = true; d.plat = bestP; d.y = bestY; d.t = 0; snd('land'); }
      else if (d.y > H + 100){ d.dead = true; }
    } else {
      d.t += dt;
      if (d.plat){ d.x += d.plat.dx; d.y = surf(d.plat, d.x); }
      if (d.t >= ITEM_LIFE){ poof(d.x, d.y - 30); G.stats.expiredDrop++; d.dead = true; }
      // platform drifted? keep; if island moved horizontally it's carried via dx
    }
  }
}

/* ---------------- projectiles ---------------- */
function explode(pr, dmg, radius, kb, kbs){
  if (dmg == null) dmg = 18;
  if (radius == null) radius = 150;
  if (kb == null) kb = 620;
  if (kbs == null) kbs = 5.5;
  burst(pr.x, pr.y, '#ff9d2e', 22, 620); burst(pr.x, pr.y, '#ffee00', 10, 380); burst(pr.x, pr.y, '#ff4b3b', 8, 480);
  snd('boom'); shake(18); G.slowmo = Math.max(G.slowmo, 0.3);
  for (var j = 0; j < G.fighters.length; j++){
    var t = G.fighters[j];
    if (t.out || t.respawnT > 0 || t.inv > 0 || t.state === 'ko') continue;
    if (t === pr.owner && pr.age < 0.3) continue;
    var dx = t.x - pr.x, dy = (t.y - 55) - pr.y, dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < radius){
      var dir = dx >= 0 ? 1 : -1; if (Math.abs(dx) < 8) dir = pick([-1, 1]);
      if (t.guard && t.item !== 'shield') breakGuard(t);
      knockback(t, pr.owner, dmg * (1 - dist / (radius * 2)), kb, kbs, 0.7, dir, true);
    }
  }
  pr.dead = true;
}
function rocketHitsPlat(pr){
  var st = G.stage, k, p, sy;
  if (!st) return false;
  for (k = 0; k < st.plats.length; k++){
    p = st.plats[k];
    if (pr.x < p.cx - 6 || pr.x > p.cx + p.w + 6) continue;
    sy = surf(p, pr.x);
    if ((pr.py - sy) * (pr.y - sy) <= 0) return true;
    if (pr.y >= sy && pr.y <= sy + 36 && pr.py > sy - 8) return true;
  }
  return false;
}
function updateProjs(dt){
  var st = G.stage;
  for (var i = G.projs.length - 1; i >= 0; i--){
    var pr = G.projs[i];
    pr.px = pr.x; pr.py = pr.y;
    pr.age = (pr.age || 0) + dt;
    pr.life -= dt; pr.rot += dt * 14;
    var k;
    if (pr.type === 'boomerang' && pr.age > 0.55 && !pr.returning){ pr.returning = true; pr.hit = []; }
    if (pr.returning){
      var o = pr.owner, tx = o.x, ty = o.y - 70;
      var ax = tx - pr.x, ay = ty - pr.y, L = Math.sqrt(ax * ax + ay * ay) || 1;
      pr.vx = approach(pr.vx, ax / L * 950, 4000 * dt); pr.vy = approach(pr.vy, ay / L * 950, 4000 * dt);
      if (L < 40 && !o.out){ pr.dead = true; }
    }
    if (pr.type === 'bomb' || pr.melee) pr.vy += 1500 * dt;
    if (pr.type === 'rocket') pr.vy += 90 * dt;
    if (pr.type === 'boomerang' && !pr.returning) pr.vy += 120 * dt;
    pr.x += pr.vx * dt; pr.y += pr.vy * dt;
    // bounce on platforms
    if (pr.type === 'bomb' || pr.melee){
      for (k = 0; k < st.plats.length; k++){
        var p = st.plats[k];
        if (pr.x < p.cx || pr.x > p.cx + p.w) continue;
        var sy = surf(p, pr.x);
        if (pr.py <= sy + 1 && pr.y >= sy && pr.vy > 0){
          if (pr.melee){ pr.dead = true; burst(pr.x, sy, '#cccccc', 4, 160); break; }
          pr.y = sy; pr.vy = -pr.vy * 0.62; pr.vx *= 0.9; if (Math.abs(pr.vy) < 120) pr.vy = 0;
        }
      }
    }
    // hit fighters
    if (!pr.dead){
      for (var j = 0; j < G.fighters.length; j++){
        var t = G.fighters[j];
        if (t.out || t.respawnT > 0 || t.state === 'ko') continue;
        if (t === pr.owner && (pr.age < 0.35 || (pr.returning && false))) continue;
        if (t === pr.owner && !pr.returning && pr.type !== 'bomb') continue;
        if (t === pr.owner && pr.type === 'bomb') continue;
        if (t.inv > 0) continue;
        if (pr.hit.indexOf(t) >= 0) continue;
        var hitR = pr.type === 'pellet' ? 26 : pr.type === 'rocket' ? 32 : pr.type === 'sniper' ? 34 : 38;
        if (Math.abs(t.x - pr.x) < hitR && pr.y > t.y - 115 && pr.y < t.y + 8){
          pr.hit.push(t);
          var dir = pr.vx >= 0 ? 1 : -1;
          if (pr.type === 'bomb'){ explode(pr); break; }
          if (pr.type === 'rocket'){
            if (t.guard && t.item === 'shield'){ snd('guard'); burst(t.x, t.y - 60, '#9fd3ff', 6, 220); pr.dead = true; break; }
            explode(pr, pr.dmg || 22, pr.radius || 170, pr.kb || 740, pr.kbs || 5.8); break;
          }
          var facing = (pr.x - t.x) * t.face > 0 || true;
          if (t.guard && t.item === 'shield'){ snd('guard'); burst(t.x, t.y - 60, '#9fd3ff', 5, 200); if (pr.type !== 'boomerang') pr.dead = true; continue; }
          if (t.guard) breakGuard(t);
          if (pr.type === 'bullet' || pr.type === 'pellet' || pr.type === 'sniper'){
            knockback(t, pr.owner, pr.dmg || 7, pr.kb || 260, pr.kbs || 2.4, pr.hang || 0.2, dir, !!pr.big);
            snd(pr.type === 'sniper' ? 'kick' : 'punch'); pr.dead = true;
          }
          else if (pr.type === 'boomerang'){ knockback(t, pr.owner, 9, 340, 3.2, 0.35, dir, false); snd('throwHit'); }
          else if (pr.melee){ knockback(t, pr.owner, 16, 640, 6, 0.6, dir, true); snd('throwHit'); pr.dead = true; }
          if (pr.dead) break;
        }
      }
    }
    if (pr.type === 'bomb' && !pr.dead && pr.life <= 0) explode(pr);
    if (pr.type === 'rocket' && !pr.dead && (pr.life <= 0 || rocketHitsPlat(pr))) explode(pr, pr.dmg || 22, pr.radius || 170, pr.kb || 740, pr.kbs || 5.8);
    if (pr.type === 'rocket' && !pr.dead && gfx.level < 2 && Math.random() < (gfx.level === 0 ? 0.65 : 0.22)){
      emitPart(pr.x - pr.vx * 0.02, pr.y - pr.vy * 0.02, rnd(-24, 24), rnd(-24, 24), 0.28, pick(SMOKE_COLS), rnd(3, 6), -30, true);
    }
    if (pr.x < -200 || pr.x > W + 200 || pr.y > H + 200 || (pr.life <= 0 && pr.type !== 'bomb' && pr.type !== 'rocket')) pr.dead = true;
    if (pr.dead){
      if (pr.type === 'boomerang' && pr.owner && pr.owner.item === 'boomerang' && pr.owner.itemUses <= 0){ /* already cleared */ }
      G.projs.splice(i, 1);
    }
  }
}

/* ---------------- ledges ---------------- */
function ledgeEdgeX(p, side){ return side < 0 ? p.cx : p.cx + p.w; }
function findLedge(f, reach, yAbove, yBelow, minVy){
  if (!f || f.vy < minVy || f.holding || f.heldBy || f.climbing || !G.stage) return null;
  var best = null, bd = 1e9, k, s, p, ex, ey, dx;
  for (k = 0; k < G.stage.plats.length; k++){
    p = G.stage.plats[k];
    for (s = -1; s <= 1; s += 2){
      ex = ledgeEdgeX(p, s); ey = surf(p, ex); dx = Math.abs(f.x - ex);
      if (dx >= reach || dx >= bd) continue;
      if (f.y < ey + yAbove || f.y > ey + yBelow) continue;
      if (s < 0 && f.x > ex + 14) continue;
      if (s > 0 && f.x < ex - 14) continue;
      bd = dx; best = {p: p, s: s};
    }
  }
  return best;
}
function catchLedge(f, p, side, fromButton){
  var ex = ledgeEdgeX(p, side);
  f.ledge = p; f.ledgeSide = side; f.ledgeT = 0;
  f.vy = 0; f.vx = 0; f.jumps = 0; f.tumble = false; f.rot = 0;
  f.ground = null; f.onGround = false; f.charging = false; f.atk = null; f.climbing = false;
  f.x = ex + side * 16; f.y = surf(p, ex) + 112;
  if (fromButton) snd('grab');
}
function startClimb(f){
  if (!f.ledge || f.climbing) return;
  f.climbing = true; f.climbT = 0; f.climbDur = 0.92;
  f.climbLedge = f.ledge; f.climbSide = f.ledgeSide;
  f.ledge = null; f.vx = 0; f.vy = 0; f.ground = null; f.onGround = false;
  snd('jump');
}
function dropLedge(f){
  var side = f.ledgeSide || 0;
  f.ledge = null; f.ledgeCd = 0.45; f.vy = 80; f.vx = side * 40; f.climbing = false;
}
function updateClimb(f, dt){
  var L = f.climbLedge, s = f.climbSide;
  if (!L){ f.climbing = false; return; }
  f.climbT += dt;
  var dur = f.climbDur || 0.92, u = f.climbT / dur;
  if (u < 0) u = 0; if (u > 1) u = 1;
  var ex = ledgeEdgeX(L, s), ey = surf(L, ex);
  var hangX = ex + s * 16, hangY = ey + 112;
  var midX = ex + s * 10, midY = ey + 78;
  var lipX = ex - s * 8, lipY = ey + 28;
  var topX = ex - s * 34, topY = ey;
  var x, y, a, b;
  if (u < 0.42){
    a = u / 0.42; a = a * a * (3 - 2 * a);
    x = hangX + (midX - hangX) * a; y = hangY + (midY - hangY) * a;
  } else if (u < 0.78){
    b = (u - 0.42) / 0.36; b = b * b * (3 - 2 * b);
    x = midX + (lipX - midX) * b; y = midY + (lipY - midY) * b;
  } else {
    b = (u - 0.78) / 0.22; b = b * b * (3 - 2 * b);
    x = lipX + (topX - lipX) * b; y = lipY + (topY - lipY) * b;
  }
  f.x = x; f.y = y; f.vx = 0; f.vy = 0; f.face = -s; f.onGround = false; f.ground = null;
  if (u >= 1){
    f.climbing = false; f.climbLedge = null;
    f.x = topX; f.y = topY; f.ground = L; f.onGround = true; f.jumps = 0; f.vy = 0; f.vx = 0;
    f.inv = Math.max(f.inv || 0, 0.22); f.squash = 0.1; f.landAge = 0; f.landPow = 0.45;
    snd('land');
  }
}
function fighterInGrabRange(f){
  var j, t, dx;
  for (j = 0; j < G.fighters.length; j++){
    t = G.fighters[j];
    if (t === f || t.out || t.respawnT > 0 || t.inv > 0 || t.heldBy || t.holding || t.climbing) continue;
    dx = (t.x - f.x) * f.face;
    if (dx > -10 && dx < 78 && Math.abs(t.y - f.y) < 60) return true;
  }
  return false;
}
function tryButtonLedge(f){
  var hit = null, p, left, right;
  if (f.holding || f.ledge || f.climbing) return false;
  if (!f.onGround) hit = findLedge(f, 64, -16, 145, -700);
  else if (f.ground && !fighterInGrabRange(f)){
    p = f.ground; left = p.cx; right = p.cx + p.w;
    if (f.x - left < 34) hit = {p: p, s: -1};
    else if (right - f.x < 34) hit = {p: p, s: 1};
  }
  if (!hit) return false;
  catchLedge(f, hit.p, hit.s, true);
  return true;
}
function placeCarried(h, v, sparks){
  if (!h || !v) return;
  var dir = h.face || 1, stretch = Math.abs(h.vx || 0) / RUN;
  if (stretch > 1) stretch = 1;
  v.x = h.x + dir * (68 + stretch * 26);
  v.y = h.y + (h.onGround ? Math.abs(Math.sin((h.anim || 0) * 16)) * stretch * 6 : 0);
  v.vx = h.vx; v.vy = 0; v.face = -dir;
  v.ground = h.onGround ? h.ground : null; v.onGround = !!h.onGround;
  v.rot = 0; v.tumble = false;
  if (sparks && gfx.level < 2 && h.onGround && stretch > 0.3 && Math.random() < (gfx.level === 0 ? 0.4 : 0.15)){
    emitPart(v.x - dir * 12, v.y, -dir * rnd(40, 110), rnd(-60, -12), 0.22, 'rgba(230,230,255,.85)', rnd(2, 3.5), 320, false);
  }
}

/* ---------------- bot AI ---------------- */
function clearInp(inp){
  inp.x = 0; inp.y = 0; inp.a = false; inp.b = false; inp.c = false;
  inp.aP = false; inp.bP = false; inp.cP = false; inp.aR = false;
  inp.upP = false; inp.downP = false; inp.jumpHeld = false;
  inp.downHeld = false; inp.upHeld = false; inp.bReleased = false;
  return inp;
}
function botInput(f, dt){
  var D = DIFF[G.diff] || DIFF.normal, b = f.bot, st = G.stage;
  var inp = f._binp;
  if (!inp) inp = f._binp = {x: 0, y: 0, a: false, b: false, c: false, aP: false, bP: false, cP: false, aR: false, upP: false, downP: false, jumpHeld: false, downHeld: false, upHeld: false, bReleased: false};
  clearInp(inp);
  b.think -= dt; b.jumpCd -= dt; b.atkCd -= dt;
  // held state carried between decisions
  var w = b.want;
  if (!w) w = b.want = {x: 0, y: 0, aHold: false, aTap: false, bTap: false, bHold: false, cHold: false, jump: false, down: false, aRelease: false};
  if (b.think <= 0){
    b.think = D.react * rnd(0.7, 1.3);
    w.x = 0; w.y = 0; w.aHold = false; w.aTap = false; w.bTap = false; w.bHold = false; w.cHold = false; w.jump = false; w.down = false; w.aRelease = false;
    var i, o;
    // find target: nearest alive opponent
    var tgt = null, td = 1e9;
    for (i = 0; i < G.fighters.length; i++){
      o = G.fighters[i]; if (o === f || o.out || o.respawnT > 0) continue;
      var dd = Math.abs(o.x - f.x) + Math.abs(o.y - f.y) * 1.2;
      if (dd < td){ td = dd; tgt = o; }
    }
    b.target = tgt;
    // offstage recovery
    var cx = W / 2, offstage = !f.onGround && !f.ledge && (f.y > 820 || f.x < 200 || f.x > W - 200);
    if (f.ledge){ w.jump = true; w.y = -1; w.bTap = true; }
    else if (f.climbing){ /* finish the pull-up */ }
    else if (offstage || (!f.onGround && f.vy > 200 && f.y > 760 && !overAnyPlatform(f.x))){
      var lip = findLedge(f, 72, -18, 140, -680);
      if (lip){ w.bTap = true; w.x = lip.s < 0 ? 1 : -1; }
      else {
      var dir = f.x < cx ? 1 : -1;
      // aim for nearest platform edge
      var best = null, bd = 1e9;
      for (i = 0; i < st.plats.length; i++){ var p = st.plats[i]; var ex = clamp(f.x, p.cx + 30, p.cx + p.w - 30); if (Math.abs(ex - f.x) + Math.max(0, p.cy - f.y) * 0.3 < bd){ bd = Math.abs(ex - f.x); best = ex; } }
      if (best != null) dir = best > f.x ? 1 : -1;
      w.x = Math.random() < D.recover ? dir : 0;
      if (b.jumpCd <= 0 && (f.vy > -100) && Math.random() < D.recover){ w.jump = true; b.jumpCd = 0.32; }
      if (f.item === 'jetpack'){ w.jump = true; }
      }
    } else if (f.holding){
      // drag toward the nearest edge, then throw with A while B stays held
      b.holdT = (b.holdT || 0) + D.react;
      var left = f.x < cx;
      w.x = left ? -1 : 1;
      w.bHold = true;
      if (b.holdT > 0.55 + Math.random() * 0.5){
        if (Math.random() < 0.35) w.y = -1;
        w.aTap = true; b.holdT = 0;
      }
    } else {
      // item?
      var drop = null, dpd = 1e9;
      if (!f.item) for (i = 0; i < G.drops.length; i++){ var dr = G.drops[i]; if (!dr.landed || dr.dead) continue; var d2 = Math.abs(dr.x - f.x) + Math.abs(dr.y - f.y); if (d2 < dpd){ dpd = d2; drop = dr; } }
      var goal = null;
      if (drop && dpd < 700 && Math.random() < 0.8){ goal = {x: drop.x, y: drop.y}; b.goingItem = drop; }
      else { b.goingItem = null; if (tgt) goal = {x: tgt.x, y: tgt.y}; }
      if (b.goingItem && Math.abs(b.goingItem.x - f.x) < 50 && Math.abs(b.goingItem.y - f.y) < 60){ w.bTap = true; }
      if (goal){
        var gx = goal.x - f.x, gy = goal.y - f.y;
        w.x = Math.abs(gx) > 24 ? (gx > 0 ? 1 : -1) : 0;
        // jump if goal is above or gap ahead or random hop
        if (gy < -70 && b.jumpCd <= 0){ w.jump = true; b.jumpCd = 0.5; }
        if (!f.onGround && f.vy > 0 && gy < -40 && f.jumps < 2 && b.jumpCd <= 0){ w.jump = true; b.jumpCd = 0.4; }
        if (f.onGround && w.x !== 0 && !groundAhead(f, w.x) && b.jumpCd <= 0){ w.jump = true; b.jumpCd = 0.5; }
        if (gy > 90 && f.onGround && f.ground && f.ground.oneWay && Math.abs(gx) < 120 && Math.random() < 0.5){ w.down = true; w.jump = true; }
        if (!b.goingItem && tgt){
          var near = Math.abs(gx) < 100 && Math.abs(gy) < 70;
          if (near && f.item === 'shotgun' && b.atkCd <= 0 && Math.random() < D.aim){ w.aTap = true; b.atkCd = 0.5; }
          else if (near && b.atkCd <= 0){
            var r = Math.random();
            if (tgt.atk && r < D.guard){ w.cHold = true; b.guardT = 0.4; }
            else if (r < D.grab && !f.item){ w.bHold = true; b.grabHold = 0.25; }
            else if (Math.random() < D.aggr){
              if (f.item && ITEMS[f.item].kind === 'melee' && Math.random() < 0.15){ w.bTap = true; w.x = gx >= 0 ? 1 : -1; }
              else if (Math.random() < 0.15){ w.aHold = true; b.chargeHold = rnd(0.3, 0.9); }
              else { w.aTap = true; }
              b.atkCd = rnd(0.12, 0.3);
            }
          } else if (!near && f.item && (isGun(f.item) || f.item === 'boomerang' || f.item === 'bomb')){
            var maxR = f.item === 'shotgun' ? 340 : (f.item === 'rocket' ? 760 : 820);
            var minR = f.item === 'shotgun' ? 70 : (f.item === 'sniper' ? 160 : 110);
            var yTol = f.item === 'sniper' ? 80 : 140;
            if (Math.abs(gy) < yTol && Math.abs(gx) < maxR && Math.abs(gx) > minR && b.atkCd <= 0 && Math.random() < D.aim * 0.65){
              w.aTap = true; w.x = gx >= 0 ? 1 : -1; b.atkCd = f.item === 'ak' ? 0.45 : 0.6;
            }
          }
          // edge awareness: don't chase off edges when recovering from tumble
        }
      }
    }
  }
  // continuous holds
  if (b.chargeHold > 0){ b.chargeHold -= dt; w.aHold = b.chargeHold > 0; if (!w.aHold) w.aRelease = true; }
  if (b.grabHold > 0){ b.grabHold -= dt; w.bHold = true; }
  if (b.guardT > 0){ b.guardT -= dt; w.cHold = b.guardT > 0; }
  inp.x = w.x || 0;
  if (w.jump){ inp.upP = true; inp.y = -1; w.jump = false; }
  if (w.down){ inp.downP = true; inp.y = 1; w.down = false; }
  if (b.jumpHeldT > 0){ b.jumpHeldT -= dt; }
  inp.jumpHeld = !!inp.upP || (f.item === 'jetpack' && !f.onGround && f.y > 500);
  if (w.aTap){ inp.aP = true; w.aTap = false; }
  inp.a = !!w.aHold;
  if (w.aRelease){ inp.aR = true; w.aRelease = false; }
  if (w.bTap){ inp.bP = true; w.bTap = false; }
  inp.b = !!w.bHold;
  if (b.releaseB){ inp.b = false; b.releaseB = false; inp.bReleased = true; }
  inp.c = !!w.cHold;
  return inp;
}
function overAnyPlatform(x){
  var st = G.stage;
  for (var k = 0; k < st.plats.length; k++){ var p = st.plats[k]; if (x > p.cx - 10 && x < p.cx + p.w + 10) return true; }
  return false;
}
function groundAhead(f, dir){
  if (!f.ground) return true;
  var x = f.x + dir * 70;
  return x > f.ground.cx - 5 && x < f.ground.cx + f.ground.w + 5;
}

/* ---------------- fighter update ---------------- */
var GRAV = 2500, MAXFALL = 1500, RUN = 470, ACC_G = 4200, ACC_A = 2600, FRIC_G = 3800, FRIC_A = 700;
var JUMP_V = -1080, DJUMP_V = -980;
var ZERO_INP = {x: 0, y: 0, a: false, b: false, c: false, aP: false, bP: false, cP: false, aR: false, upP: false, downP: false, jumpHeld: false, downHeld: false, upHeld: false};
function easeTo(v, target, rate, dt){ return target + (v - target) * Math.exp(-rate * dt); }

function updateFighter(f, dt){
  f.px = f.x; f.py = f.y;
  if (f.out) return;
  var inp = f.inp;
  if (!f.human && f.bot && f.bot.aiOff) inp = f.inp = ZERO_INP;
  f.anim += dt;
  if (f.squash > 0) f.squash = Math.max(0, f.squash - dt * 1.6);
  if (f.inv > 0) f.inv -= dt;
  if (f.ledgeCd > 0) f.ledgeCd -= dt;
  if (f.regrab > 0) f.regrab -= dt;
  if (f.stun > 0) f.stun -= dt;
  if (f.dropT > 0) f.dropT -= dt;
  if (f.comboT > 0){ f.comboT -= dt; if (f.comboT <= 0) f.combo = 0; }
  if (f.state === 'grabtry'){ f.st -= dt; if (f.st <= 0) f.state = 'idle'; }

  // held item timer
  if (f.item){
    f.itemT -= dt;
    if (f.itemT <= 0){ poof(f.x, f.y - 80); G.stats.expiredHeld++; f.item = null; f.itemT = 0; }
  }

  if (f.respawnT > 0){
    f.respawnT -= dt;
    if (f.respawnT <= 0) placeFighter(f, true);
    return;
  }

  // carried by platform
  if (f.ground){ f.x += f.ground.dx; if (!f.ground.deck) f.y += f.ground.dy; else f.y = surf(f.ground, f.x); }

  // ---- held by someone ----
  if (f.heldBy){
    var h = f.heldBy;
    if (h.out || h.respawnT > 0){ releaseGrab(h, f); }
    else placeCarried(h, f, false);
    return;
  }

  // ---- climb ----
  if (f.climbing){
    updateClimb(f, dt);
    return;
  }

  // ---- ledge hang. Up or B starts the pull-up. Down (or away) drops. ----
  if (f.ledge){
    var L = f.ledge;
    var ex = ledgeEdgeX(L, f.ledgeSide);
    f.x = ex + f.ledgeSide * 16;
    f.y = surf(L, ex) + 112;
    f.vx = 0; f.vy = 0; f.face = -f.ledgeSide;
    f.ledgeT = (f.ledgeT || 0) + dt;
    if (inp.upP || inp.bP) startClimb(f);
    else if (inp.downP || (inp.x === f.ledgeSide && f.ledgeT > 0.18)) dropLedge(f);
    else if (f.ledgeT > 5) dropLedge(f);
    if (f.climbing) updateClimb(f, dt);
    return;
  }

  var busy = f.atk && f.atk.kind !== 'throwanim';
  var controllable = f.stun <= 0 && !f.tumble;

  // ---- guard ----
  f.guard = false;
  if (inp.c && controllable && !busy && !f.holding && f.onGround){ f.guard = true; f.charging = false; }

  // ---- buttons ----
  // buffer A taps so combo taps pressed during the previous attack are not lost
  if (inp.aP) f.aBuf = 0.18; else if (f.aBuf > 0) f.aBuf -= dt;
  if (f.aBuf > 0 && !f.atk && !f.charging && controllable && !f.guard && !f.holding){
    inp = f.inp = Object.assign({}, inp, {aP: true});
    f.aBuf = 0;
  }
  if (inp.bP && !controllable && !f.holding && !f.onGround && !f.ledge && !f.climbing && f.stun < 0.85 && !f.heldBy){
    if (!(f.item && ITEMS[f.item].kind === 'melee') && !tryPickup(f)) tryButtonLedge(f);
  }
  if (controllable && !f.guard){
    if (inp.bP){
      if (f.holding){ /* throw is attack, or releasing B */ }
      else if (f.item && ITEMS[f.item].kind === 'melee'){ /* thrown below */ }
      else if (tryPickup(f)) f.pickedNow = true;
      else tryButtonLedge(f);
    }
    if (inp.b && !f.holding && !f.bWasHeld && f.bHoldT === undefined) f.bHoldT = 0;
    if (inp.b){
      f.bHoldT = (f.bHoldT || 0) + dt;
      if (f.bHoldT > 0.18 && !f.holding && f.onGround && !(f.regrab > 0) && !(f.item && ITEMS[f.item].kind === 'melee') && !busy){ tryGrab(f); f.bHoldT = -99; }
    } else f.bHoldT = 0;
    if (!inp.b && f.bPrev && f.holding){ throwHeld(f, inp); }
    if (inp.bP && f.item && ITEMS[f.item].kind === 'melee' && !f.holding && !f.pickedNow){ throwMelee(f); }
    if (inp.bP) f.pickedNow = false;
    f.bPrev = inp.b;
    if (f.holding && inp.aP){
      throwHeld(f, inp);
      f.aBuf = 0;
      inp = f.inp = Object.assign({}, inp, {aP: false});
    }

    if (f.holding){
      f.holdTime = (f.holdTime || 0) + dt;
      if (f.holdTime > 3){ var v = f.holding; releaseGrab(f, v); v.stun = 0.2; f.holdTime = 0; }
    } else f.holdTime = 0;

    // A
    if (inp.aP && !busy){
      var used = f.item ? useItemA(f) : false;
      if (!used){ f.charging = true; f.chargeT = 0; f.aWasTap = true; }
    }
    if (f.charging){
      f.chargeT += dt;
      if (!inp.a){
        f.charging = false;
        if (f.chargeT >= 0.3){ startAttack(f, 'bigkick', clamp(f.chargeT / 0.9, 0.45, 1)); snd('kick', true); }
        else {
          var kind = f.combo === 0 ? 'punch1' : f.combo === 1 ? 'punch2' : 'kick';
          startAttack(f, kind);
          f.combo = (f.combo + 1) % 3; f.comboT = 0.55;
        }
      } else if (f.chargeT > 1.4){ f.charging = false; startAttack(f, 'bigkick', 1); snd('kick', true); }
    }
  } else {
    f.charging = false;
    if (!inp.b && f.bPrev && f.holding) throwHeld(f, inp);
    f.bPrev = inp.b;
  }

  // holding someone: drag them to the side we are facing (updated again after movement)

  // ---- attack timers ----
  if (f.atk){
    f.atk.t += dt;
    if (f.atk.kind === 'shoot' && f.atk.gun === 'ak' && f.atk.burstLeft > 0 && f.item === 'ak'){
      f.atk.burstAcc += dt;
      if (f.atk.burstAcc >= 0.07){
        f.atk.burstAcc = 0; f.atk.burstLeft--;
        fireRound(f, 'ak');
        if (f.item !== 'ak') f.atk.burstLeft = 0;
      }
    }
    if (f.atk.kind !== 'throwanim' && f.atk.kind !== 'shoot' && f.atk.kind !== 'toss') resolveMelee(f);
    if (f.atk.t >= f.atk.dur){ f.atk = null; if (f.state === 'attack') f.state = 'idle'; }
  }

  // ---- horizontal movement ----
  var accel = f.onGround ? ACC_G : ACC_A;
  var wantX = 0;
  if (controllable && !f.guard && !busy && !f.holding) wantX = inp.x;
  else if (controllable && f.holding) wantX = inp.x * 0.78;
  else if (f.guard) wantX = 0;
  if (f.charging && f.onGround) wantX = 0;
  // smooth curves: velocity eases toward its target (exponential), so no instant stop and no long slide
  if (wantX !== 0){
    var target = wantX * RUN * (f.holding ? 1 : 1);
    if (Math.abs(f.vx) > RUN && Math.sign(f.vx) === wantX) f.vx = easeTo(f.vx, target, 1.6, dt);   // knockback momentum bleeds off gently
    else {
      var rate = f.onGround ? 16 : 7;
      if (f.onGround && Math.sign(f.vx) !== wantX && Math.abs(f.vx) > 30) rate = 26;          // turn-around without a hitch
      f.vx = easeTo(f.vx, target, rate, dt);
    }
    if (!busy && !f.holding) f.face = wantX > 0 ? 1 : -1;
    if (f.holding && inp.x) f.face = inp.x > 0 ? 1 : -1;
  } else {
    var dr = f.onGround ? 13 : 1.6;
    if (f.stun > 0 || f.tumble) dr = f.onGround ? 3.2 : 0.6;
    f.vx = easeTo(f.vx, 0, dr, dt);
    if (Math.abs(f.vx) < 3) f.vx = 0;
  }
  if (f.guard) f.vx = easeTo(f.vx, 0, 14, dt);
  // pirate deck slope: slide
  if (f.onGround && f.ground && f.ground.deck && G.stage.rock){ f.vx += Math.sin(G.stage.angle) * 900 * dt; }

  // ---- jump ----
  if (inp.upP) f.jbuf = 0.12;
  if (f.jbuf > 0) f.jbuf -= dt;
  if (f.onGround){ f.coyote = 0.1; f.jumps = 0; } else if (f.coyote > 0) f.coyote -= dt;
  if (f.jbuf > 0 && controllable && !f.guard){
    if (inp.downHeld && f.onGround && f.ground && f.ground.oneWay){ f.dropT = 0.22; f.ground = null; f.onGround = false; f.jbuf = 0; f.coyote = 0; }
    else if (f.coyote > 0){
      if (f.ground){ f.vx += f.ground.dx / STEP; if (!f.ground.deck) f.vy = f.ground.dy / STEP; }   // carry platform velocity
      f.vy += JUMP_V; f.jbuf = 0; f.coyote = 0; f.ground = null; f.onGround = false; f.jumps = 1; f.jumping = true; snd('jump'); }
    else if (f.jumps < 2){ f.vy = DJUMP_V; f.jbuf = 0; f.jumps = 2; f.tumble = false; f.jumping = true; snd('jump'); burst(f.x, f.y, 'rgba(255,255,255,.8)', 4, 140); }
  }
  // variable jump height: releasing Up early adds gravity smoothly instead of cutting speed
  if (f.jumping && !inp.jumpHeld && f.vy < -380 && !f.tumble && f.stun <= 0) f.vy += 2600 * dt;
  if (f.vy >= 0) f.jumping = false;

  // ---- jetpack ----
  f.jetting = false;
  if (f.item === 'jetpack' && inp.jumpHeld && !f.onGround && f.fuel > 0 && controllable){
    f.vy = approach(f.vy, -380, 3000 * dt); f.fuel -= dt; f.jetting = true; f.tumble = false;
    if (gfx.level < 2 && Math.random() < (gfx.level === 0 ? 0.5 : 0.18)) emitPart(f.x - 14, f.y - 30, rnd(-40, 40), rnd(100, 200), 0.3, pick(JET_COLS), rnd(4, 8), 0, false);
  }
  if (f.item === 'jetpack' && f.fuel <= 0 && f.fuel > -1){ }

  // ---- gravity ----
  if (!f.onGround){
    var grav = f.tumble ? GRAV * 0.92 : (f.vy < 0 ? 2150 : 2850);
    f.vy = Math.min(MAXFALL, f.vy + grav * dt);
  }

  var prevFeet = f.y;
  f.x += f.vx * dt;
  f.y += f.vy * dt;

  // ---- platform collisions ----
  var wasGround = f.ground;
  if (f.onGround && f.ground){
    var gp = f.ground;
    if (f.x < gp.cx - 6 || f.x > gp.cx + gp.w + 6){ f.ground = null; f.onGround = false; }
    else { f.y = surf(gp, f.x); f.vy = 0; }
  }
  if (!f.onGround && f.vy >= 0 && f.dropT <= 0){
    var st = G.stage, best = null, bestY = 1e9;
    for (var k = 0; k < st.plats.length; k++){
      var p = st.plats[k];
      if (f.x < p.cx - 2 || f.x > p.cx + p.w + 2) continue;
      var sy = surf(p, f.x);
      if (prevFeet <= sy + 4 && f.y >= sy && sy < bestY){ bestY = sy; best = p; }
    }
    if (best){
      var impact = f.vy;
      f.y = bestY; f.ground = best; f.onGround = true; f.jumps = 0;
      if (f.tumble){
        if (impact > 700){ f.vy = -impact * 0.35; f.onGround = false; f.ground = null; snd('land'); }
        else { f.tumble = false; f.vy = 0; f.stun = Math.max(f.stun, 0.25); }
      } else f.vy = 0;
      f.rot = 0;
      if (!f.tumble || f.onGround) f.squash = clamp(impact / 1400, 0.06, 0.2);
      if (f.onGround && !f.tumble) f.landKick = impact;
      if (impact > 500) snd('land');
    }
  }
  // solid platform sides? main platforms are thick: only tops matter (fighters can pass under / through sides). OK.

  // ---- ledge grab (automatic catch while falling; B also grabs, above) ----
  if (!f.onGround && !f.ledge && !f.climbing && !f.holding && f.vy > -200 && f.ledgeCd <= 0 && f.stun < 0.5 && !f.tumble){
    var autoLip = findLedge(f, 34, 10, 95, -200);
    if (autoLip) catchLedge(f, autoLip.p, autoLip.s, false);
  }
  if (f.ledge){
    var lockX = ledgeEdgeX(f.ledge, f.ledgeSide);
    f.x = lockX + f.ledgeSide * 16; f.y = surf(f.ledge, lockX) + 112; f.vx = 0; f.vy = 0;
  }
  if (f.holding) placeCarried(f, f.holding, true);

  // tumble rotation
  if (f.tumble){ f.rot += dt * (f.vx >= 0 ? 9 : -9); f.ragPhase += dt * 12; }
  else f.rot = 0;

  tickMotion(f, dt, inp);

  // ---- KO ----
  if (f.y > H + 140 || f.x < -160 || f.x > W + 160 || f.y < -900){
    ko(f);
  }
}
function ko(f){
  if (f.holding){ var v = f.holding; releaseGrab(f, v); }
  if (f.heldBy) releaseGrab(f.heldBy, f);
  f.lives--; G.stats.kos++;
  if (f.lastHitBy >= 0 && G.fighters[f.lastHitBy] && f.lastHitBy !== f.i) G.fighters[f.lastHitBy].kos++;
  snd('koCrash'); shake(14);
  burst(clamp(f.x, 20, W - 20), clamp(f.y, 20, H - 20), f.color, 18, 500);
  f.ledge = null; f.climbing = false; f.climbLedge = null; f.tumble = false; f.atk = null; f.item = null; f.itemT = 0;
  if (f.lives <= 0){ f.out = true; floatText(clamp(f.x, 200, W - 200), clamp(f.y - 80, 100, H - 200), f.name + ' OUT', f.color, 40); }
  else { f.respawnT = 1.4; floatText(clamp(f.x, 200, W - 200), clamp(f.y - 80, 100, H - 200), 'KO!', '#ffee00', 52); }
  checkEnd();
}
function checkEnd(){
  var alive = [], i;
  for (i = 0; i < G.fighters.length; i++) if (!G.fighters[i].out) alive.push(G.fighters[i]);
  if (alive.length <= 1 && !G.roundOver){
    G.roundOver = true; G.winner = alive[0] || null; G.endT = 2.2;
  }
}

/* ---------------- physics step ---------------- */
function step(dt){
  var i, f;
  if (G.scene !== 'play'){ updateUI(dt); return; }
  // time scaling
  var scale = 1;
  if (G.slowmo > 0){ G.slowmo -= dt; scale = 0.35; }
  if (G.hitstop > 0){ G.hitstop -= dt; scale = 0.05; }
  var sdt = dt * scale;
  G.time += sdt; G.stageT += sdt;
  SF.Stages.update(G.stage, G.stageT);

  // gather inputs
  for (i = 0; i < G.fighters.length; i++){
    f = G.fighters[i];
    if (f.human) f.inp = readSlot(f.slot); else f.inp = botInput(f, sdt);
  }
  for (i = 0; i < G.fighters.length; i++) updateFighter(G.fighters[i], sdt);
  updateProjs(sdt);
  if (!G.roundOver) updateDrops(sdt);

  // particles (swap-remove into a pool so a burst does not churn the heap)
  for (i = G.parts.length - 1; i >= 0; i--){
    var p = G.parts[i];
    p.t += dt;
    if (p.t > p.life){
      partPool.push(p);
      var lastP = G.parts.pop();
      if (i < G.parts.length) G.parts[i] = lastP;
      continue;
    }
    p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt;
  }
  for (i = G.texts.length - 1; i >= 0; i--){ var tx = G.texts[i]; tx.t += dt; tx.y -= 50 * dt; if (tx.t > tx.life) G.texts.splice(i, 1); }
  G.shake = Math.max(0, G.shake - dt * 40);

  if (G.roundOver){
    G.endT -= dt;
    if (G.endT <= 0){ G.scene = 'over'; G.overIdx = 0; snd('win'); if (Sound.setScene) Sound.setScene('over');
      if (DEMO){ G.demoWait = 2.5; }
    }
  }
  // edge presses consumed at end of step
  pressed = {}; released = {};
}

/* ---------------- UI / menus ---------------- */
var menuItems = ['VS COMPUTER', 'MULTIPLAYER', 'HOW TO PLAY'];
function openLobby(){
  G.scene = 'lobby'; G.lobby = [false, false, false, false, false, false, false, false]; G.lobbyHold = 0; G.lobbyHoldSlot = -1;
  G.stage = SF.Stages.make(0); SF.Stages.update(G.stage, 0);
  if (Sound.setScene) Sound.setScene('lobby');
}
function updateUI(dt){
  var keys = menuPressed(), k, i;
  if (G.scene === 'menu'){
    for (i = 0; i < keys.length; i++){
      k = keys[i];
      if (G.showHelp){ if (k === 'Escape' || k === 'Enter' || k === 'Space' || k === 'KeyF') G.showHelp = false; continue; }
      if (k === 'ArrowUp' || k === 'KeyW'){ G.menuIdx = (G.menuIdx + menuItems.length - 1) % menuItems.length; snd('menuMove'); }
      else if (k === 'ArrowDown' || k === 'KeyS'){ G.menuIdx = (G.menuIdx + 1) % menuItems.length; snd('menuMove'); }
      else if (k === 'ArrowLeft' || k === 'KeyA'){ adjust(-1); }
      else if (k === 'ArrowRight' || k === 'KeyD'){ adjust(1); }
      else if (k === 'Enter' || k === 'Space' || k === 'KeyF'){
        snd('menuOk');
        if (G.menuIdx === 0){ G.mode = 'solo'; setupSolo(); startRound(qs.stage != null ? +qs.stage : null); }
        else if (G.menuIdx === 1){ G.mode = 'multi'; openLobby(); }
        else G.showHelp = true;
      }
      else if (k === 'Escape'){ location.href = HOME; }
    }
  } else if (G.scene === 'lobby'){
    // join: press A on your key set
    for (var s = 0; s < KEYS.length; s++){
      if (pr(KEYS[s].a)){
        if (!G.lobby[s]){ G.lobby[s] = true; snd('pickup'); }
      }
      if (held[KEYS[s].b[0]] || (KEYS[s].b[1] && held[KEYS[s].b[1]])){ /* leave with B hold? skip */ }
    }
    // total fighters adjust with left/right arrows only if P2 not joined? Use - and = keys and arrows when nobody uses them: use [ ] keys or +/-.
    for (i = 0; i < keys.length; i++){
      k = keys[i];
      if (k === 'Escape'){ G.scene = 'menu'; }
      if (k === 'Equal' || k === 'NumpadAdd'){ G.total = clamp(G.total + 1, 2, 8); snd('menuMove'); }
      if (k === 'Minus' || k === 'NumpadSubtract'){ G.total = clamp(G.total - 1, 2, 8); snd('menuMove'); }
    }
    // hold A 1s to start (any joined slot)
    var holding = false;
    for (s = 0; s < KEYS.length; s++) if (G.lobby[s] && dn(KEYS[s].a)) holding = true;
    if (holding){ G.lobbyHold += dt; if (G.lobbyHold >= 1){ snd('menuOk'); setupMulti(); startRound(qs.stage != null ? +qs.stage : null); } }
    else G.lobbyHold = Math.max(0, G.lobbyHold - dt * 2);
    G.lobbyT = (G.lobbyT || 0) + dt;
  } else if (G.scene === 'over'){
    if (DEMO){ G.demoWait -= dt; if (G.demoWait <= 0){ setupDemo(); startRound(qs.stage != null ? +qs.stage : null); } pressed = {}; released = {}; return; }
    for (i = 0; i < keys.length; i++){
      k = keys[i];
      if (k === 'ArrowUp' || k === 'KeyW'){ G.overIdx = (G.overIdx + 2) % 3; snd('menuMove'); }
      else if (k === 'ArrowDown' || k === 'KeyS'){ G.overIdx = (G.overIdx + 1) % 3; snd('menuMove'); }
      else if (k === 'Enter' || k === 'Space' || k === 'KeyF'){
        snd('menuOk');
        if (G.overIdx === 0){ if (G.mode === 'solo') setupSolo(); else setupMulti(); startRound(null); }
        else if (G.overIdx === 1){ if (G.mode === 'multi') openLobby(); else G.scene = 'menu'; }
        else { location.href = HOME; }
      }
      else if (k === 'Escape'){ G.scene = 'menu'; if (Sound.setScene) Sound.setScene('menu'); }
    }
  } else if (G.scene === 'play'){
  }
  pressed = {}; released = {};
}
function adjust(d){
  if (G.menuIdx === 0){ G.total = clamp(G.total + d, 2, 8); snd('menuMove'); }
  else if (G.menuIdx === 1){ G.diff = d > 0 ? (G.diff === 'easy' ? 'normal' : 'hard') : (G.diff === 'hard' ? 'normal' : 'easy'); snd('menuMove'); }
}
// in-play pause / escape
window.addEventListener('keydown', function(e){
  var c = codeOf(e);
  if (c === 'Escape' && G.scene === 'play' && !DEMO){ G.scene = 'menu'; if (Sound.setScene) Sound.setScene('menu'); }
});

/* ---------------- rendering ---------------- */
function drawBackgroundMenu(){
  var st = G.stage;
  if (!st){ G.stage = SF.Stages.make(0); SF.Stages.update(G.stage, 0); st = G.stage; }
  st.draw(g, W, H, menuT, st);
}
var menuT = 0;

/* ---------------- motion animation (visual only) ----------------
   Run is a 6-step cycle. Air, landing, skid and attacks are separate poses.
   Hit timing, speeds and hurtboxes are unchanged. */
var scratch = null, scratchB = null;
var _ft = [0, 0], _ftb = [0, 0], _j = [0, 0, 0, 0];
var LEG_KEYS = [
  [24, 0],
  [4, 0],
  [-18, -5],
  [-26, -8],
  [14, -26],
  [22, -6]
];
var ARM_ANG = [-1.45, -0.55, 0.2, 1.45, 0.55, -0.4];
function P(hd, nk, hp, h1, h2, f1, f2, k1, k2, e1, e2){
  return {hd: hd, nk: nk, hp: hp, h1: h1, h2: h2, f1: f1, f2: f2, k1: k1, k2: k2, e1: e1, e2: e2};
}
var TUCK = P([2, -104], [1, -90], [0, -52], [16, -116], [-18, -112], [12, -30], [-14, -26], [18, -46], [-8, -42], [10, -104], [-12, -100]);
var APEX = P([1, -100], [0, -86], [0, -48], [24, -98], [-22, -96], [12, -10], [-14, -8], [14, -32], [-12, -30], [14, -90], [-12, -88]);
var FALL = P([-5, -98], [-2, -84], [0, -48], [48, -78], [-50, -76], [16, -4], [-18, -4], [10, -26], [-12, -26], [28, -84], [-30, -82]);
var HOVER = P([2, -98], [1, -84], [0, -46], [18, -72], [-20, -74], [14, -8], [-12, -6], [12, -28], [-10, -26], [12, -78], [-14, -80]);
var STRETCH = P([0, -114], [0, -98], [0, -54], [14, -104], [-16, -102], [6, 0], [-6, 0], [4, -32], [-4, -32], [10, -100], [-10, -98]);
var ATK = {
  punch1: {
    wind: P([-6, -96], [-4, -82], [-2, -44], [-22, -78], [12, -64], [4, 0], [-16, -1], [0, -20], [-12, -26], [-10, -88], [4, -70]),
    strike: P([9, -95], [7, -81], [4, -46], [54, -64], [-8, -62], [18, 0], [-12, 0], [12, -22], [-8, -24], [32, -72], [-2, -68]),
    rec: P([2, -98], [1, -84], [1, -46], [28, -62], [-6, -58], [14, 0], [-12, 0], [10, -24], [-8, -24], [18, -70], [-2, -66])
  },
  punch2: {
    wind: P([-4, -100], [-2, -86], [-1, -46], [-16, -62], [8, -80], [6, -1], [-14, 0], [2, -22], [-10, -24], [-6, -74], [2, -84]),
    strike: P([8, -94], [6, -80], [5, -46], [56, -50], [-10, -72], [20, 0], [-10, 0], [14, -22], [-6, -24], [34, -56], [-4, -76]),
    rec: P([2, -97], [1, -83], [1, -46], [26, -56], [0, -66], [14, 0], [-12, 0], [10, -24], [-8, -24], [16, -64], [0, -70])
  },
  kick: {
    wind: P([-8, -94], [-4, -80], [-2, -42], [26, -70], [16, -56], [-30, -20], [-4, 0], [-14, -40], [0, -20], [16, -78], [8, -64]),
    strike: P([-10, -90], [-6, -78], [2, -44], [-22, -80], [-28, -58], [54, -46], [-12, 0], [32, -42], [-8, -22], [-10, -84], [-18, -64]),
    rec: P([-2, -96], [-1, -83], [0, -46], [-4, -66], [-10, -58], [24, -12], [-10, 0], [16, -30], [-6, -24], [4, -74], [-4, -66])
  },
  bigkick: {
    wind: P([-10, -88], [-6, -76], [0, -40], [-26, -58], [-18, -50], [-6, -2], [-24, -10], [0, -18], [-16, -32], [-16, -66], [-10, -56]),
    strike: P([-16, -84], [-12, -72], [2, -40], [-32, -74], [-36, -52], [66, -68], [-14, 0], [38, -54], [-8, -20], [-18, -82], [-24, -60]),
    rec: P([-4, -94], [-2, -82], [0, -46], [-10, -64], [-14, -56], [30, -18], [-12, 0], [18, -32], [-8, -24], [-2, -72], [-8, -64])
  },
  swing: {
    wind: P([-4, -98], [-3, -84], [-2, -46], [-22, -102], [-12, -92], [6, 0], [-16, -2], [2, -24], [-12, -26], [-10, -94], [-2, -88]),
    strike: P([10, -92], [7, -78], [5, -46], [50, -54], [34, -68], [18, 0], [-10, 0], [12, -22], [-6, -24], [30, -74], [18, -80]),
    rec: P([6, -96], [4, -82], [2, -46], [34, -34], [18, -48], [12, 0], [-8, 0], [8, -24], [-4, -24], [22, -50], [12, -58])
  },
  shoot: {
    wind: P([-2, -98], [-1, -84], [0, -46], [-8, -70], [6, -64], [10, 0], [-12, 0], [6, -24], [-8, -24], [0, -78], [2, -68]),
    strike: P([6, -96], [4, -82], [2, -46], [48, -68], [-4, -64], [14, 0], [-12, 0], [10, -24], [-8, -24], [28, -74], [0, -68]),
    rec: P([2, -97], [1, -83], [0, -46], [24, -66], [-2, -60], [12, 0], [-12, 0], [8, -24], [-8, -24], [14, -72], [0, -66])
  },
  toss: {
    wind: P([-2, -97], [-1, -83], [0, -46], [10, -88], [6, -78], [8, 0], [-12, 0], [6, -24], [-8, -24], [6, -86], [2, -80]),
    strike: P([6, -94], [4, -80], [2, -46], [46, -70], [36, -64], [16, 0], [-10, 0], [10, -24], [-6, -24], [26, -76], [20, -72]),
    rec: P([2, -97], [1, -83], [0, -46], [22, -64], [12, -60], [12, 0], [-12, 0], [8, -24], [-8, -24], [14, -70], [6, -66])
  },
  throwanim: {
    wind: P([2, -97], [1, -83], [0, -46], [20, -78], [18, -68], [10, 0], [-12, 0], [6, -24], [-8, -24], [12, -80], [10, -72]),
    strike: P([8, -94], [6, -80], [4, -46], [48, -66], [42, -58], [18, 0], [-8, 0], [12, -22], [-4, -24], [28, -72], [24, -66]),
    rec: P([2, -97], [1, -83], [0, -46], [24, -64], [16, -60], [12, 0], [-12, 0], [8, -24], [-8, -24], [14, -70], [8, -66])
  }
};
function blankPose(){
  var o = {}, i;
  for (i = 0; i < PKEYS.length; i++) o[PKEYS[i]] = [0, 0];
  return o;
}
function poseBufs(){ if (!scratch){ scratch = blankPose(); scratchB = blankPose(); } }
function copyPoseInto(dst, src){
  var i, k;
  for (i = 0; i < PKEYS.length; i++){ k = PKEYS[i]; dst[k][0] = src[k][0]; dst[k][1] = src[k][1]; }
  return dst;
}
function lerpPoseInto(dst, a, b, t){
  var u = t, i, k, x, y;
  if (u < 0) u = 0; else if (u > 1) u = 1;
  for (i = 0; i < PKEYS.length; i++){
    k = PKEYS[i];
    x = a[k][0] + (b[k][0] - a[k][0]) * u;
    y = a[k][1] + (b[k][1] - a[k][1]) * u;
    dst[k][0] = x; dst[k][1] = y;
  }
  return dst;
}
function dropBody(pose, dy){
  var keys = ['hd', 'nk', 'hp', 'e1', 'h1', 'e2', 'h2', 'k1', 'k2'], i;
  for (i = 0; i < keys.length; i++) pose[keys[i]][1] += dy;
}
function rotateUpper(pose, ang){
  if (!ang) return;
  var c = Math.cos(ang), s = Math.sin(ang), i, keys = ['nk', 'hd', 'e1', 'h1', 'e2', 'h2'];
  var hx = pose.hp[0], hy = pose.hp[1], p, x, y;
  for (i = 0; i < keys.length; i++){
    p = pose[keys[i]];
    x = p[0] - hx; y = p[1] - hy;
    p[0] = hx + x * c - y * s;
    p[1] = hy + x * s + y * c;
  }
}
function sample2(out, keys, phase){
  var n = keys.length;
  var x = phase - Math.floor(phase);
  if (x < 0) x += 1;
  x *= n;
  var i = x | 0;
  if (i >= n) i = n - 1;
  if (i < 0) i = 0;
  var j = i + 1; if (j >= n) j = 0;
  var u = x - i;
  u = u * u * (3 - 2 * u);
  var a = keys[i], b = keys[j];
  out[0] = a[0] + (b[0] - a[0]) * u;
  out[1] = a[1] + (b[1] - a[1]) * u;
  return out;
}
function sampleN(arr, phase){
  var n = arr.length;
  var x = phase - Math.floor(phase);
  if (x < 0) x += 1;
  x *= n;
  var i = x | 0;
  if (i >= n) i = n - 1;
  if (i < 0) i = 0;
  var j = i + 1; if (j >= n) j = 0;
  var u = x - i;
  u = u * u * (3 - 2 * u);
  return arr[i] + (arr[j] - arr[i]) * u;
}
function runBob(phase){
  var step = phase * 2;
  step = step - Math.floor(step);
  var x = (step - 0.18) * Math.PI / 0.42;
  var d = Math.cos(x);
  if (d < 0) d = 0;
  return d;
}
function ikJoint(joint, ax, ay, tx, ty, l1, l2, pole){
  var dx = tx - ax, dy = ty - ay;
  var d0 = Math.sqrt(dx * dx + dy * dy);
  var maxL = (l1 + l2) * 1.14;
  var minL = Math.abs(l1 - l2) + 1;
  if (d0 < 0.001){ dx = 0; dy = minL; d0 = minL; }
  var d = d0;
  if (d0 > maxL){ dx = dx * maxL / d0; dy = dy * maxL / d0; d = maxL; tx = ax + dx; ty = ay + dy; }
  else if (d0 < minL){ dx = dx * minL / d0; dy = dy * minL / d0; d = minL; tx = ax + dx; ty = ay + dy; }
  var inv = 1 / d;
  var ux = dx * inv, uy = dy * inv;
  var cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  if (cosA > 1) cosA = 1; else if (cosA < -1) cosA = -1;
  var sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  if (pole < 0) sinA = -sinA;
  var px = -uy, py = ux;
  joint[0] = ax + (ux * cosA + px * sinA) * l1;
  joint[1] = ay + (uy * cosA + py * sinA) * l1;
  joint[2] = tx; joint[3] = ty;
  return joint;
}
function placeArm(dst, ek, hk, neck, ang){
  var reach = 34;
  var hx = neck[0] + Math.sin(ang) * reach;
  var hy = neck[1] + Math.cos(ang) * reach;
  var mx = neck[0] + (hx - neck[0]) * 0.52;
  var my = neck[1] + (hy - neck[1]) * 0.52;
  var dx = hx - neck[0], dy = hy - neck[1];
  var len = Math.sqrt(dx * dx + dy * dy) || 1;
  var px = -dy / len, py = dx / len;
  if (py > 0){ px = -px; py = -py; }
  dst[ek][0] = mx + px * 8;
  dst[ek][1] = my + py * 8;
  dst[hk][0] = hx;
  dst[hk][1] = hy;
}
function swingItemRot(t, dur){
  var D = ATTACKS.swing, hit0 = D.hit0, hit1 = D.hit1, u, u3;
  if (t <= hit0){ u = hit0 > 0 ? t / hit0 : 1; u = u * u; return lerp(-2.25, 0.2, u); }
  if (t <= hit1) return lerp(0.2, 0.65, (t - hit0) / (hit1 - hit0));
  u3 = (t - hit1) / ((dur - hit1) > 0.001 ? (dur - hit1) : 1);
  if (u3 < 0) u3 = 0; if (u3 > 1) u3 = 1;
  u3 = 1 - (1 - u3) * (1 - u3);
  return lerp(0.65, 1.2, u3);
}
function buildIdle(dst, t){
  copyPoseInto(dst, POSES.idle);
  var s = Math.sin(t * 2.05), c = Math.cos(t * 2.05);
  var breathe = Math.sin(t * 2.7) * 1.25;
  dst.hp[0] += s * 6;
  dst.hp[1] += Math.abs(s) * 1.1;
  dst.nk[0] += -s * 3.2;
  dst.nk[1] += breathe * 0.75;
  dst.hd[0] += -s * 4.5;
  dst.hd[1] += breathe;
  dst.h1[0] += -s * 3.5;
  dst.h2[0] += -s * 3.5;
  dst.h1[1] += c * 1.6;
  dst.h2[1] += -c * 1.4;
  dst.e1[0] += -s * 2;
  dst.e2[0] += -s * 2;
  dst.e1[1] += c * 0.8;
  dst.e2[1] += -c * 0.8;
  if (s >= 0){
    dst.k2[1] -= s * 5; dst.k2[0] += s * 3; dst.f2[1] -= s * 1.5; dst.f1[0] += s * 1.5;
  } else {
    var a = -s;
    dst.k1[1] -= a * 5; dst.k1[0] -= a * 3; dst.f1[1] -= a * 1.5; dst.f2[0] -= a * 1.5;
  }
}
var _nk = [0, 0];
function buildRun(dst, f){
  var phase = f.gait || 0;
  var bob = runBob(phase);
  var hipY = -49 + bob * 11;
  var hipX = Math.sin(phase * TAU) * 2.2;
  _nk[0] = hipX + 4; _nk[1] = hipY - 36;
  dst.hp[0] = hipX; dst.hp[1] = hipY;
  dst.nk[0] = _nk[0]; dst.nk[1] = _nk[1];
  dst.hd[0] = _nk[0] + 1.5; dst.hd[1] = _nk[1] - 15;
  sample2(_ft, LEG_KEYS, phase);
  sample2(_ftb, LEG_KEYS, phase + 0.5);
  ikJoint(_j, hipX, hipY, hipX + _ft[0], _ft[1], 24, 24, -1);
  dst.k1[0] = _j[0]; dst.k1[1] = _j[1]; dst.f1[0] = _j[2]; dst.f1[1] = _j[3];
  ikJoint(_j, hipX, hipY, hipX + _ftb[0], _ftb[1], 24, 24, -1);
  dst.k2[0] = _j[0]; dst.k2[1] = _j[1]; dst.f2[0] = _j[2]; dst.f2[1] = _j[3];
  placeArm(dst, 'e1', 'h1', _nk, sampleN(ARM_ANG, phase));
  placeArm(dst, 'e2', 'h2', _nk, sampleN(ARM_ANG, phase + 0.5));
  rotateUpper(dst, f.leanSm || 0);
}
function buildSkid(dst, f){
  dst.hp[0] = -8; dst.hp[1] = -38;
  dst.nk[0] = -6; dst.nk[1] = -74;
  dst.hd[0] = -4; dst.hd[1] = -90;
  dst.h1[0] = 26; dst.h1[1] = -64; dst.e1[0] = 12; dst.e1[1] = -72;
  dst.h2[0] = -18; dst.h2[1] = -60; dst.e2[0] = -12; dst.e2[1] = -70;
  dst.f1[0] = 34; dst.f1[1] = 0; dst.k1[0] = 16; dst.k1[1] = -16;
  dst.f2[0] = 12; dst.f2[1] = 0; dst.k2[0] = 2; dst.k2[1] = -14;
  var wob = Math.sin((f.anim || 0) * 36) * clamp(Math.abs(f.vx || 0) / 450, 0, 1) * 1.4;
  dst.hd[0] += wob; dst.h1[1] += wob; dst.h2[1] -= wob;
  rotateUpper(dst, -0.38);
}
function landFactor(f){
  var age = f.landAge;
  if (age == null || age > 0.58 || age < 0) return 0;
  return Math.exp(-age * 4.0) * Math.cos(age * 8.6) * (f.landPow == null ? 1 : f.landPow);
}
function buildGround(dst, f){
  var spd = Math.abs(f.vx || 0);
  var runW = (spd - 30) / 160;
  if (runW < 0) runW = 0; else if (runW > 1) runW = 1;
  var sk = f.skid || 0;
  if (sk < 0) sk = 0; else if (sk > 1) sk = 1;
  buildIdle(dst, f.anim || 0);
  if (runW > 0.001){ buildRun(scratchB, f); lerpPoseInto(dst, dst, scratchB, runW); }
  if (sk > 0.03){ buildSkid(scratchB, f); lerpPoseInto(dst, dst, scratchB, sk); }
  var lk = landFactor(f);
  if (lk > 0.04){
    var cw = lk * (1 - runW * 0.72) * (1 - sk * 0.45);
    if (cw > 1) cw = 1;
    if (cw > 0.03) lerpPoseInto(dst, dst, POSES.crouch, cw);
    var dip = lk * (runW > sk ? runW : 0) * 9;
    if (dip > 0.4) dropBody(dst, dip);
  } else if (lk < -0.04){
    var sw = -lk; if (sw > 1) sw = 1;
    lerpPoseInto(dst, dst, STRETCH, sw * (1 - runW * 0.45));
  }
}
function buildAir(dst, f){
  var vy = f.vy || 0, air = vy / 820, flipping, lean;
  if (air < -1) air = -1; else if (air > 1) air = 1;
  flipping = f.flipAge >= 0 && f.flipAge < 0.5;
  if (flipping) copyPoseInto(dst, TUCK);
  else if (f.jetting){
    if (air < 0) lerpPoseInto(dst, HOVER, TUCK, -air);
    else copyPoseInto(dst, HOVER);
  } else if (air < 0) lerpPoseInto(dst, APEX, TUCK, -air);
  else lerpPoseInto(dst, APEX, FALL, air);
  lean = f.leanSm || 0;
  if (flipping) lean *= 0.15;
  rotateUpper(dst, lean);
}
function buildHit(dst, f, stun){
  copyPoseInto(dst, POSES.hit);
  var w = stun > 0.45 ? 1 : stun / 0.45, s;
  if (w < 0) w = 0;
  dst.hd[0] -= 8 * w; dst.nk[0] -= 4 * w;
  dst.h1[0] -= 6 * w; dst.h2[0] -= 8 * w; dst.h1[1] -= 4 * w;
  s = Math.sin((f.anim || 0) * 26) * w * 4;
  dst.h1[1] += s; dst.h2[0] += s * 0.5; dst.f1[0] += s * 0.35;
}
function buildLedge(dst, f){
  copyPoseInto(dst, POSES.ledge);
  var t = f.ledgeT || 0;
  var s = Math.sin(t * 2.6), s2 = Math.sin(t * 2.6 + 1.4);
  dst.f1[0] += s * 9; dst.f1[1] += s * s * 3; dst.k1[0] += s * 5;
  dst.f2[0] += s2 * 7; dst.k2[0] += s2 * 4;
  dst.hd[1] += Math.sin(t * 3) * 1.2;
}
function buildClimb(dst, f){
  var u = (f.climbT || 0) / (f.climbDur || 0.92);
  if (u < 0) u = 0; if (u > 1) u = 1;
  if (u < 0.42) lerpPoseInto(dst, POSES.ledge, POSES.climb1, u / 0.42);
  else if (u < 0.78) lerpPoseInto(dst, POSES.climb1, POSES.climb2, (u - 0.42) / 0.36);
  else lerpPoseInto(dst, POSES.climb2, POSES.climb3, (u - 0.78) / 0.22);
  var sh = Math.sin(u * 22) * (1 - u) * 1.8;
  dst.hd[0] += sh; dst.hp[1] += Math.abs(sh) * 0.6;
}
function buildDragged(dst, f){
  copyPoseInto(dst, POSES.dragged);
  var h = f.heldBy, spd = h ? Math.abs(h.vx || 0) : 0, w = spd / 320;
  if (w > 1) w = 1;
  var step = Math.sin((f.anim || 0) * 14);
  dst.f1[0] -= w * 12; dst.f2[0] -= w * 7;
  dst.f1[1] += Math.abs(step) * w * 5;
  dst.hd[0] -= w * 7; dst.h1[0] += 3;
  dst.k1[1] -= Math.abs(step) * 5 * w;
  dst.k2[1] -= Math.abs(step) * 3 * w;
}
function buildGuard(dst, f){
  copyPoseInto(dst, POSES.guard);
  var b = Math.sin((f.anim || 0) * 2.5) * 1.4;
  dst.hd[1] += b; dst.nk[1] += b * 0.55;
  dst.h1[1] += b * 0.8; dst.h2[1] += b * 0.7;
  dst.hp[0] += Math.sin((f.anim || 0) * 1.7) * 1.5;
}
function buildGrab(dst, f){
  copyPoseInto(dst, POSES.grab);
  var s = Math.sin((f.anim || 0) * 2.2) * 1.5;
  dst.hd[1] += s; dst.h1[0] += 2 + s; dst.h2[0] += 2; dst.hp[0] += s * 0.4;
  if (f.onGround && Math.abs(f.vx || 0) > 40){
    var step = Math.sin((f.gait || 0) * TAU);
    dst.f1[0] += step * 8; dst.f2[0] -= step * 8;
    dst.k1[0] += step * 4; dst.k2[0] -= step * 4;
    dst.hp[1] += Math.abs(step) * 2;
  }
  rotateUpper(dst, (f.leanSm || 0) * 0.45);
}
function nextAtkKind(f){
  if (f.chargeT >= 0.3) return 'bigkick';
  if (f.combo === 1) return 'punch2';
  if (f.combo === 2) return 'kick';
  return 'punch1';
}
function buildCharge(dst, f){
  var kind = nextAtkKind(f);
  var wind = (ATK[kind] || ATK.punch1).wind;
  var u = f.chargeT >= 0.3 ? 1 : (f.chargeT || 0) / 0.1;
  if (u > 1) u = 1; if (u < 0) u = 0;
  u = 1 - (1 - u) * (1 - u);
  buildIdle(dst, f.anim || 0);
  lerpPoseInto(dst, dst, wind, u);
  if (f.chargeT > 0.3){
    var sh = Math.sin((f.anim || 0) * 32) * Math.min(1, (f.chargeT - 0.3) * 1.6) * 1.5;
    dst.hd[0] += sh; dst.h1[1] += sh;
  }
}
function buildAttack(dst, f){
  var k = f.atk.kind;
  var pack = ATK[k] || ATK.punch1;
  var D = ATTACKS[k];
  var hit0 = D ? D.hit0 : 0.05, hit1 = D ? D.hit1 : 0.14;
  var dur = f.atk.dur || (D ? D.dur : 0.28);
  var t = f.atk.t || 0, u, u2, u3, jab, span;
  if (t < 0) t = 0;
  if (t < hit0){
    u = hit0 > 0.001 ? t / hit0 : 1;
    lerpPoseInto(dst, pack.wind, pack.strike, u * u);
  } else if (t <= hit1){
    copyPoseInto(dst, pack.strike);
    span = hit1 - hit0; if (span < 0.001) span = 1;
    u2 = (t - hit0) / span;
    jab = Math.sin(u2 * Math.PI) * 5;
    if (k === 'kick' || k === 'bigkick'){ dst.f1[0] += jab * 1.4; dst.k1[0] += jab * 0.7; dst.hd[0] -= jab * 0.2; }
    else { dst.h1[0] += jab; dst.e1[0] += jab * 0.65; dst.hd[0] += jab * 0.22; dst.hp[0] += jab * 0.12; }
  } else {
    span = dur - hit1; if (span < 0.001) span = 1;
    u3 = (t - hit1) / span;
    if (u3 < 0) u3 = 0; if (u3 > 1) u3 = 1;
    u3 = 1 - (1 - u3) * (1 - u3);
    lerpPoseInto(dst, pack.strike, pack.rec, u3);
  }
  if (!f.onGround){
    if (k === 'kick' || k === 'bigkick'){ dst.f2[1] -= 10; dst.k2[1] -= 8; dst.h1[1] -= 6; dst.h2[1] -= 6; }
    else { dst.f1[1] -= 12; dst.f2[1] -= 10; dst.k1[1] -= 8; dst.k2[1] -= 7; }
  }
}
function buildPoseInto(dst, f){
  poseBufs();
  if (f.heldBy){ buildDragged(dst, f); return; }
  if (f.climbing){ buildClimb(dst, f); return; }
  if (f.ledge){ buildLedge(dst, f); return; }
  if (f.guard){ buildGuard(dst, f); return; }
  if (f.holding || f.state === 'grabtry'){ buildGrab(dst, f); return; }
  if (f.charging){ buildCharge(dst, f); return; }
  if (f.atk){ buildAttack(dst, f); return; }
  if (f.stun > 0){ buildHit(dst, f, f.stun); return; }
  if (!f.onGround){ buildAir(dst, f); return; }
  buildGround(dst, f);
}
function applySpin(f){
  f._spin = 0; f._pivot = 0;
  if (f.flipAge >= 0 && !f.onGround && !f.tumble && !(f.stun > 0) && !f.atk){
    var u = f.flipAge / 0.46;
    if (u < 0) u = 0; else if (u > 1) u = 1;
    var e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    f._spin = -e * TAU;
    f._pivot = -50;
  }
}
function presentPose(f, target){
  var dt, now, a, i, k, tc, snapArm, snapLeg, vx, vy, gain, cap, ox, oy, tx, ty, s, tr;
  if (f._adt != null) dt = f._adt;
  else {
    now = performance.now();
    dt = Math.min(0.05, Math.max(0.001, (now - (f.poseAt || now)) / 1000));
    f.poseAt = now;
  }
  if (dt < 0.001) dt = 0.001;
  if (!f.dispPose){
    f.dispPose = blankPose(); copyPoseInto(f.dispPose, target);
    f.visPose = blankPose(); copyPoseInto(f.visPose, target);
    f._sec = blankPose(); copyPoseInto(f._sec, target);
    f._off = blankPose();
    return f.visPose;
  }
  tc = (f.atk || f.charging || f.stun > 0.04 || f.climbing) ? 0.012 : 0.032;
  a = 1 - Math.exp(-dt / tc);
  for (i = 0; i < PKEYS.length; i++){
    k = PKEYS[i];
    f.dispPose[k][0] += (target[k][0] - f.dispPose[k][0]) * a;
    f.dispPose[k][1] += (target[k][1] - f.dispPose[k][1]) * a;
  }
  snapArm = snapLeg = false;
  if (f.atk){
    if (f.atk.kind === 'kick' || f.atk.kind === 'bigkick') snapLeg = true;
    else snapArm = true;
  }
  if (!f.visPose) f.visPose = blankPose();
  for (i = 0; i < PKEYS.length; i++){
    k = PKEYS[i];
    vx = (target[k][0] - f._sec[k][0]) / dt;
    vy = (target[k][1] - f._sec[k][1]) / dt;
    f._sec[k][0] = target[k][0];
    f._sec[k][1] = target[k][1];
    gain = 0.003; cap = 2.5;
    if (k === 'h1' || k === 'h2'){ gain = 0.01; cap = 6; }
    else if (k === 'f1' || k === 'f2'){ gain = 0.006; cap = 3.5; }
    else if (k === 'e1' || k === 'e2' || k === 'k1' || k === 'k2'){ gain = 0.007; cap = 4; }
    else if (k === 'hd'){ gain = 0.006; cap = 3.5; }
    if (snapArm && (k === 'h1' || k === 'e1' || k === 'hd' || k === 'nk')) gain = 0;
    if (snapLeg && (k === 'f1' || k === 'k1' || k === 'hd')) gain = 0;
    ox = f._off[k][0]; oy = f._off[k][1];
    tx = clamp(-vx * gain, -cap, cap);
    ty = clamp(-vy * gain, -cap, cap);
    s = 1 - Math.exp(-dt * 14);
    ox += (tx - ox) * s; oy += (ty - oy) * s;
    f._off[k][0] = ox; f._off[k][1] = oy;
    f.visPose[k][0] = f.dispPose[k][0] + ox;
    f.visPose[k][1] = f.dispPose[k][1] + oy;
  }
  if (!f.atk && !f.charging){
    tr = (f.trail || 0) * 8;
    if (tr > 8) tr = 8; else if (tr < -8) tr = -8;
    f.visPose.h1[0] += tr; f.visPose.h2[0] += tr * 0.9;
    f.visPose.e1[0] += tr * 0.45; f.visPose.e2[0] += tr * 0.45;
    f.visPose.hd[0] -= tr * 0.3;
    f.visPose.f1[0] += tr * (f.onGround ? 0.18 : 0.35);
    f.visPose.f2[0] += tr * (f.onGround ? 0.18 : 0.35);
  }
  if (f.onGround && !f.atk){
    if (f.visPose.f1[1] > 1.5) f.visPose.f1[1] = 1.5;
    if (f.visPose.f2[1] > 1.5) f.visPose.f2[1] = 1.5;
  }
  return f.visPose;
}
function visualPose(f){
  poseBufs();
  buildPoseInto(scratch, f);
  applySpin(f);
  return presentPose(f, scratch);
}
function tickMotion(f, dt, inp){
  var ix, face, localV, push, ax, localAx, trailT, spd, busyPose, skidT, rate, leanT, pow;
  if (!f._mi){
    f._mi = 1;
    f._og = !!f.onGround;
    if (f.gait == null) f.gait = Math.random();
    if (f.trail == null) f.trail = 0;
    if (f.skid == null) f.skid = 0;
    if (f.leanSm == null) f.leanSm = 0;
    if (f.flipAge == null) f.flipAge = -1;
    if (f.landAge == null) f.landAge = 9;
    if (f.landPow == null) f.landPow = 0;
    f._pvx = f.vx; f._pj = f.jumps || 0;
    return;
  }
  ix = inp ? (inp.x || 0) : 0;
  face = f.face || 1;
  localV = (f.vx || 0) * face;
  push = ix * face;
  ax = ((f.vx || 0) - (f._pvx || 0)) / (dt > 0.0001 ? dt : 0.0001);
  f._pvx = f.vx;
  localAx = ax * face;
  trailT = -localAx / 8500;
  if (trailT > 1) trailT = 1; else if (trailT < -1) trailT = -1;
  f.trail += (trailT - f.trail) * Math.min(1, dt * 10);
  spd = Math.abs(f.vx || 0);
  busyPose = f.atk || f.guard || f.charging || f.ledge || f.heldBy;
  skidT = 0;
  if (f.onGround && !busyPose && !f.holding){
    if (localV > 140 && push <= 0) skidT = (localV - 140) / 260;
    else if (localV < -60) skidT = (-localV) / 200;
    if (skidT > 1) skidT = 1; if (skidT < 0) skidT = 0;
  }
  f.skid += (skidT - f.skid) * Math.min(1, dt * 16);
  if (f.onGround && spd > 28 && !busyPose && f.skid < 0.72){
    rate = 1.25 + 2.25 * clamp(spd / 470, 0, 1.25);
    f.gait += dt * rate;
    if (f.gait > 400) f.gait -= 400;
  }
  leanT = 0;
  if (!f.onGround){
    leanT = localV / 820;
    if (leanT > 0.48) leanT = 0.48; else if (leanT < -0.36) leanT = -0.36;
  } else if (skidT > 0.12) leanT = -0.08 * skidT;
  else if (spd > 45){
    leanT = 0.11;
    if (push > 0 && localV < 300) leanT += 0.18 * (1 - localV / 300);
    if (localAx > 400) leanT += clamp(localAx / 18000, 0, 0.12);
  }
  if (leanT > 0.55) leanT = 0.55; else if (leanT < -0.55) leanT = -0.55;
  f.leanSm += (leanT - f.leanSm) * Math.min(1, dt * 9);
  if ((f.jumps || 0) === 2 && f._pj !== 2) f.flipAge = 0;
  else if (f.flipAge >= 0){
    f.flipAge += dt;
    if (f.flipAge > 0.58 || f.onGround) f.flipAge = -1;
  }
  if (f.onGround && f.flipAge >= 0) f.flipAge = -1;
  f._pj = f.jumps || 0;
  if (f.onGround && !f._og){
    f.landAge = 0;
    pow = (f.landKick || 320) / 980;
    if (pow < 0.28) pow = 0.28; if (pow > 1) pow = 1;
    f.landPow = pow;
  } else if (f.landAge < 2) f.landAge += dt;
  f._og = !!f.onGround;
  f.landKick = 0;
}

var stickO = {x: 0, y: 0, scale: 1, color: '#fff', pose: null, face: 1, rot: 0, pivot: 0, alpha: 1, item: null, fighter: null, squash: 0, eyes: true};
var ragO = {x: 0, y: 0, scale: 1, color: '#fff', rot: 0, phase: 0, alpha: 1};
var labelCv = {};
function fighterLabel(f){
  var key = f.i + '|' + f.name + '|' + (f.human ? 1 : 0);
  var c = labelCv[key];
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 240; c.height = 48;
  var cg = c.getContext('2d');
  cg.textAlign = 'center';
  cg.font = '700 17px Oxanium, sans-serif';
  cg.fillStyle = '#ffffff';
  cg.fillText(f.name, 120, 16);
  cg.font = '800 20px Oxanium, sans-serif';
  cg.fillStyle = f.color;
  cg.fillText(f.human ? '▼' : '▽', 120, 39);
  labelCv[key] = c;
  return c;
}
function drawFighter(f, alpha){
  if (f.out || f.respawnT > 0) return;
  var x = lerp(f.px, f.x, alpha), y = lerp(f.py, f.y, alpha);
  var alphaV = 1;
  if (f.inv > 0 && Math.floor(f.inv * 12) % 2 === 0) alphaV = 0.45;
  var S = FS;
  if (f.onGround && gfx.level < 2){ g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(x, y + 3, 30, 7, 0, 0, TAU); g.fill(); }
  if (f.item === 'jetpack'){
    g.save(); g.globalAlpha = alphaV; drawItemIcon(g, 'jetpack', x - f.face * 22, y - 62, 0.5, 0);
    if (f.jetting){
      var flame = gfx.level === 0 ? Math.random() * 10 : 6;
      g.fillStyle = '#ff9d2e'; g.beginPath(); g.moveTo(x - f.face * 30, y - 40); g.lineTo(x - f.face * 22, y - 10 - flame); g.lineTo(x - f.face * 14, y - 40); g.fill();
    }
    g.restore();
  }
  if (f.tumble || (f.stun > 0 && !f.onGround && Math.abs(f.vx) + Math.abs(f.vy) > 700)){
    ragO.x = x; ragO.y = y - 50; ragO.scale = S; ragO.color = f.color; ragO.rot = f.rot; ragO.phase = f.ragPhase; ragO.alpha = alphaV;
    drawRagdoll(ragO);
  } else {
    var rot = 0;
    if (f.ground && f.ground.deck && G.stage.rock && f.onGround) rot = stageAngle(alpha);
    var sq = f.squash || 0;
    if ((f.landAge == null ? 9 : f.landAge) < 0.42) sq *= 0.42;
    f._adt = frameDt;
    var pose = smoothPose(f);
    var spin = f._spin || 0;
    stickO.x = x; stickO.y = y; stickO.scale = S; stickO.color = f.color; stickO.pose = pose; stickO.face = f.face;
    stickO.rot = rot + spin; stickO.pivot = spin ? (f._pivot || 0) : 0; stickO.alpha = alphaV; stickO.item = null; stickO.fighter = f; stickO.squash = sq; stickO.eyes = true;
    drawStick(stickO);
  }
  if (f.guard){
    g.strokeStyle = f.item === 'shield' ? 'rgba(159,211,255,.95)' : 'rgba(200,220,255,.7)';
    g.lineWidth = f.item === 'shield' ? 6 : 4;
    g.beginPath(); g.arc(x, y - 55, 66, 0, TAU);
    if (gfx.level < 2){ g.fillStyle = 'rgba(159,211,255,.13)'; g.fill(); }
    g.stroke();
  }
  if (f.charging && f.chargeT > 0.3 && gfx.level < 2){
    g.strokeStyle = 'rgba(255,238,0,' + (0.3 + 0.5 * clamp(f.chargeT / 0.9, 0, 1)) + ')';
    g.lineWidth = 4; g.beginPath(); g.arc(x, y - 55, 60 + Math.sin(f.anim * 30) * 4, 0, TAU); g.stroke();
  }
  g.drawImage(fighterLabel(f), x - 120, y - 146 * FS - 16);
}

function drawDrops(alpha){
  for (var i = 0; i < G.drops.length; i++){
    var d = G.drops[i]; if (d.dead) continue;
    var x = lerp(d.px, d.x, alpha), y = lerp(d.py, d.y, alpha);
    var fade = 1;
    if (d.landed && d.t > ITEM_LIFE - 5) fade = (Math.floor(G.time * 8) % 2) ? 0.35 : 1;
    g.save(); g.globalAlpha = fade;
    if (!d.landed){
      // parachute crate
      g.fillStyle = '#ff6b6b'; g.beginPath(); g.arc(x, y - 110, 50, Math.PI, 0); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - 17, y - 110); g.arc(x, y - 110, 17, Math.PI, 0); g.lineTo(x + 17, y - 110); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 50, y - 110); g.lineTo(x - 24, y - 50); g.moveTo(x + 50, y - 110); g.lineTo(x + 24, y - 50); g.stroke();
      rr(g, x - 28, y - 54, 56, 52, 6, '#c98a45'); g.strokeStyle = '#8a5a28'; g.lineWidth = 4; g.strokeRect(x - 28, y - 54, 56, 52);
      g.fillStyle = '#fff'; g.font = '800 24px Oxanium, sans-serif'; g.textAlign = 'center'; g.fillText('?', x, y - 18); g.textAlign = 'left';
    } else {
      rr(g, x - 28, y - 54, 56, 52, 6, '#c98a45'); g.strokeStyle = '#8a5a28'; g.lineWidth = 4; g.strokeRect(x - 28, y - 54, 56, 52);
      drawItemIcon(g, d.kind, x, y - 28, 0.36, 0);
      // countdown ring on landed drop
      var frac = 1 - d.t / ITEM_LIFE, low = d.t > ITEM_LIFE - 5;
      g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 5; g.beginPath(); g.arc(x + 30, y - 58, 14, 0, TAU); g.stroke();
      g.strokeStyle = low ? '#ff3b3b' : '#ffee00'; g.beginPath(); g.arc(x + 30, y - 58, 14, -Math.PI / 2, -Math.PI / 2 + frac * TAU); g.stroke();
    }
    g.restore();
  }
}
function drawProjs(alpha){
  for (var i = 0; i < G.projs.length; i++){
    var p = G.projs[i], x = lerp(p.px, p.x, alpha), y = lerp(p.py, p.y, alpha);
    if (p.type === 'bullet'){ g.fillStyle = '#ffee00'; g.save(); g.translate(x, y); g.rotate(Math.atan2(p.vy, p.vx)); g.fillRect(-12, -3, 24, 6); g.restore(); }
    else if (p.type === 'pellet'){ g.fillStyle = '#ffb020'; g.beginPath(); g.arc(x, y, 4.5, 0, TAU); g.fill(); }
    else if (p.type === 'sniper'){
      g.save(); g.translate(x, y); g.rotate(Math.atan2(p.vy, p.vx));
      g.fillStyle = '#e8fbff'; g.fillRect(-26, -2, 52, 4); g.fillStyle = '#7ee0ff'; g.fillRect(-10, -3.5, 18, 7); g.restore();
    } else if (p.type === 'rocket'){
      g.save(); g.translate(x, y); g.rotate(Math.atan2(p.vy, p.vx));
      var flick = 10 + Math.sin((p.age || 0) * 42) * 7;
      g.fillStyle = '#ff6a1a'; g.beginPath(); g.moveTo(-18, -6); g.lineTo(-20 - flick, 0); g.lineTo(-18, 6); g.fill();
      g.fillStyle = '#ffe56a'; g.beginPath(); g.moveTo(-16, -3); g.lineTo(-16 - flick * 0.5, 0); g.lineTo(-16, 3); g.fill();
      g.fillStyle = '#d5d8e0'; g.fillRect(-16, -6, 30, 12);
      g.fillStyle = '#3e4a30'; g.fillRect(-2, -7, 12, 14);
      g.fillStyle = '#ff4b3b'; g.beginPath(); g.moveTo(14, -6); g.lineTo(28, 0); g.lineTo(14, 6); g.closePath(); g.fill();
      g.restore();
    } else drawItemIcon(g, p.type, x, y, 0.5, p.rot);
  }
}
var partFont = '';
function drawParts(){
  var cheap = gfx.level >= 2, i, p, a, rad;
  for (i = 0; i < G.parts.length; i++){
    p = G.parts[i]; a = 1 - p.t / p.life;
    g.globalAlpha = a * (p.puff ? 0.8 : 1); g.fillStyle = p.col;
    rad = p.r * (p.puff ? 1 + p.t * 1.5 : 1);
    if (cheap) g.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
    else { g.beginPath(); g.arc(p.x, p.y, rad, 0, TAU); g.fill(); }
  }
  g.globalAlpha = 1;
  for (i = 0; i < G.texts.length; i++){
    var t = G.texts[i]; g.globalAlpha = 1 - Math.max(0, (t.t / t.life - 0.6) / 0.4);
    var font = '800 ' + t.size + 'px Oxanium, sans-serif';
    if (font !== partFont){ g.font = font; partFont = font; }
    g.textAlign = 'center';
    if (gfx.level < 1){ g.lineWidth = 6; g.strokeStyle = '#12102e'; g.strokeText(t.txt, t.x, t.y); }
    g.fillStyle = t.col; g.fillText(t.txt, t.x, t.y);
  }
  g.globalAlpha = 1; g.textAlign = 'left';
}

function drawItemHud(f, x, y, r){
  if (!f.item) return;
  var frac = clamp(f.itemT / ITEM_LIFE, 0, 1), low = f.itemT <= 5;
  var blinkOn = !low || (Math.floor(G.time * 8) % 2 === 0);
  g.save();
  g.globalAlpha = blinkOn ? 1 : 0.3;
  g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.arc(x, y, r * 0.75, 0, TAU); g.fill();
  drawItemIcon(g, f.item, x, y, r / 62, 0);
  g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
  g.strokeStyle = low ? '#ff3b3b' : '#ffee00'; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + frac * TAU); g.stroke();
  g.fillStyle = '#fff'; g.font = '800 14px Oxanium, sans-serif'; g.textAlign = 'center';
  var label = Math.ceil(f.itemT) + 's';
  var D = ITEMS[f.item];
  if (D.uses) label += ' ·' + f.itemUses;
  if (f.item === 'jetpack') label += ' ·' + Math.ceil(f.fuel);
  g.fillText(label, x, y + r + 16);
  g.restore();
  g.textAlign = 'left';
}
var hudCv = null, hudG2 = null, hudSig = -1;
var hudL = {n: 0, gap: 14, cw: 0, ch: 132, x0: 0, y0: 0};
function hudLayout(){
  var n = G.fighters.length, gap = 14, total;
  hudL.n = n; hudL.gap = gap; hudL.ch = 132;
  hudL.cw = Math.min(330, (W - 60 - gap * (n - 1)) / n);
  total = hudL.cw * n + gap * (n - 1);
  hudL.x0 = (W - total) / 2;
  hudL.y0 = H - hudL.ch - 18;
  return hudL;
}
function hudSignature(){
  var h = (G.stageIdx + 1) * 1000003 + G.fighters.length * 10007 + (Math.floor(G.time) | 0);
  var i, f;
  for (i = 0; i < G.fighters.length; i++){
    f = G.fighters[i];
    h = (h * 33 + (f.dmg | 0) * 17 + f.lives * 3 + (f.out ? 1 : 0) + (f.respawnT > 0 ? 8 : 0)) | 0;
  }
  return h;
}
function drawHudChrome(){
  var L = hudLayout(), n = L.n, cw = L.cw, ch = L.ch, x0 = L.x0, y0 = L.y0, gap = L.gap;
  var i, f, x, l, pct, lbl, secs, tm, r;
  for (i = 0; i < n; i++){
    f = G.fighters[i]; x = x0 + i * (cw + gap);
    g.save();
    g.globalAlpha = f.out ? 0.4 : 0.86;
    rr(g, x, y0, cw, ch, 18, '#14103c');
    g.globalAlpha = f.out ? 0.4 : 1;
    g.strokeStyle = f.color; g.lineWidth = 3; g.beginPath();
    r = 18; g.moveTo(x + r, y0); g.arcTo(x + cw, y0, x + cw, y0 + ch, r); g.arcTo(x + cw, y0 + ch, x, y0 + ch, r); g.arcTo(x, y0 + ch, x, y0, r); g.arcTo(x, y0, x + cw, y0, r); g.closePath(); g.stroke();
    g.fillStyle = f.color; g.beginPath(); g.arc(x + 22, y0 + 26, 10, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.font = '800 ' + (cw < 250 ? 18 : 22) + 'px Oxanium, sans-serif'; g.fillText(f.name, x + 40, y0 + 33);
    for (l = 0; l < 3; l++){ g.fillStyle = l < f.lives ? f.color : 'rgba(255,255,255,.15)'; g.beginPath(); g.arc(x + cw - 20 - l * 20, y0 + 26, 7, 0, TAU); g.fill(); }
    pct = Math.round(f.dmg);
    g.font = '800 ' + (cw < 250 ? 38 : 50) + 'px Oxanium, sans-serif';
    g.fillStyle = f.out ? '#888' : pct < 50 ? '#ffd23d' : pct < 100 ? '#ff9d2e' : '#ff4b3b';
    g.fillText(f.out ? 'OUT' : pct + '%', x + 18, y0 + (cw < 250 ? 84 : 90));
    if (f.respawnT > 0){ g.font = '700 16px Oxanium, sans-serif'; g.fillStyle = '#cfc9ff'; g.fillText('respawning', x + 18, y0 + 118); }
    g.restore();
  }
  g.font = '800 22px Oxanium, sans-serif';
  lbl = 'STAGE ' + (G.stageIdx + 1) + ' · ' + G.stage.name.toUpperCase();
  rr(g, 30, 24, g.measureText(lbl).width + 36, 44, 14, 'rgba(20,16,60,.7)'); g.fillStyle = '#fff'; g.fillText(lbl, 48, 54);
  secs = Math.floor(G.time); tm = Math.floor(secs / 60) + ':' + ('0' + (secs % 60)).slice(-2);
  rr(g, W - 130, 24, 100, 44, 14, 'rgba(20,16,60,.7)'); g.fillStyle = '#ffee00'; g.fillText(tm, W - 112, 54);
  g.textAlign = 'left'; g.globalAlpha = 1;
}
function drawHUD(){
  var sig = hudSignature(), saved, L, i, f;
  if (!hudCv){
    hudCv = document.createElement('canvas');
    hudCv.width = W; hudCv.height = H;
    hudG2 = hudCv.getContext('2d');
  }
  if (sig !== hudSig){
    hudSig = sig;
    hudG2.setTransform(1, 0, 0, 1, 0, 0);
    hudG2.clearRect(0, 0, W, H);
    saved = g; g = hudG2;
    drawHudChrome();
    g = saved;
  }
  g.drawImage(hudCv, 0, 0);
  L = hudLayout();
  for (i = 0; i < L.n; i++){
    f = G.fighters[i];
    if (f.item) drawItemHud(f, L.x0 + i * (L.cw + L.gap) + L.cw - 44, L.y0 + 80, 26);
  }
  if (G.slowmo > 0){ rr(g, W / 2 - 90, 24, 180, 44, 14, 'rgba(20,16,60,.7)'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '800 22px Oxanium, sans-serif'; g.fillText('SLOW-MO', W / 2, 54); g.textAlign = 'left'; }
  if (G.roundOver){ g.fillStyle = 'rgba(10,8,30,.35)'; g.fillRect(0, 0, W, H); }
}

var saveCx = [], saveCy = [];
function drawStageInterp(st, alpha){
  var k, p, n = st.plats.length, sa;
  for (k = 0; k < n; k++){
    p = st.plats[k];
    saveCx[k] = p.cx; saveCy[k] = p.cy;
    p.cx = p.pcx + (p.cx - p.pcx) * alpha;
    p.cy = p.pcy + (p.cy - p.pcy) * alpha;
  }
  sa = st.angle;
  if (st.rock) st.angle = st.pangle + (st.angle - st.pangle) * alpha;
  st.draw(g, W, H, G.stageT, st);
  for (k = 0; k < n; k++){ p = st.plats[k]; p.cx = saveCx[k]; p.cy = saveCy[k]; }
  st.angle = sa;
}
var cam = {x: W / 2, y: H / 2, z: 1, vx: 0, vy: 0, vz: 0, shakeT: 0};
function camSpring(pos, vel, target, omega, dt){
  var a = -2 * omega * vel - omega * omega * (pos - target);
  camSpring.v = vel + a * dt;
  camSpring.p = pos + camSpring.v * dt;
}
function updateCamera(alpha){
  var dt = frameDt > 0.05 ? 0.05 : (frameDt > 0 ? frameDt : 1 / 60);
  var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, n = 0;
  if (G.scene === 'play' && !G.roundOver){
    for (var i = 0; i < G.fighters.length; i++){
      var f = G.fighters[i];
      if (f.out || f.respawnT > 0) continue;
      var x = lerp(f.px, f.x, alpha), y = lerp(f.py, f.y, alpha);
      if (y < -100 || y > H + 60 || x < -80 || x > W + 80) continue;   // ignore fighters flying off
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y - 120); maxY = Math.max(maxY, y);
      n++;
    }
  }
  var tx = W / 2, ty = H / 2, tz = 1;
  if (n > 0){
    var bw = (maxX - minX) + 760, bh = (maxY - minY) + 460;
    tz = clamp(Math.min(W / bw, H / bh), 1, 1.16);
    tx = (minX + maxX) / 2; ty = (minY + maxY) / 2 + 30;
    var hw = W / (2 * tz), hh = H / (2 * tz);
    tx = clamp(tx, hw, W - hw); ty = clamp(ty, hh, H - hh);
  }
  camSpring(cam.z, cam.vz, tz, 3.2, dt); cam.z = camSpring.p; cam.vz = camSpring.v;
  camSpring(cam.x, cam.vx, tx, 4.0, dt); cam.x = camSpring.p; cam.vx = camSpring.v;
  camSpring(cam.y, cam.vy, ty, 4.0, dt); cam.y = camSpring.p; cam.vy = camSpring.v;
  var hw2 = W / (2 * cam.z), hh2 = H / (2 * cam.z);
  cam.x = clamp(cam.x, hw2, W - hw2); cam.y = clamp(cam.y, hh2, H - hh2);
  cam.shakeT += dt;
}
function drawPlay(alpha){
  var st = G.stage;
  g.save();
  drawStageInterp(st, alpha);
  drawDrops(alpha);
  // draw fighters: held victims after holders
  var i;
  for (i = 0; i < G.fighters.length; i++) if (!G.fighters[i].heldBy) drawFighter(G.fighters[i], alpha);
  for (i = 0; i < G.fighters.length; i++) if (G.fighters[i].heldBy) drawFighter(G.fighters[i], alpha);
  drawProjs(alpha);
  drawParts();
  g.restore();
  if (G.time < 1.6 && !G.roundOver){
    var a = G.time < 1.0 ? 1 : 1 - (G.time - 1.0) / 0.6;
    g.globalAlpha = a; g.textAlign = 'center'; g.font = '800 120px Oxanium, sans-serif'; g.lineWidth = 12; g.strokeStyle = '#000';
    var txt = G.time < 1.2 ? 'FIGHT!' : 'FIGHT!';
    g.strokeText(txt, W / 2, H / 2 - 60); g.fillStyle = '#ffee00'; g.fillText(txt, W / 2, H / 2 - 60); g.textAlign = 'left'; g.globalAlpha = 1;
  }
}

function text(str, x, y, size, col, align, weight){
  g.font = (weight || 800) + ' ' + size + 'px Oxanium, sans-serif'; g.fillStyle = col || '#fff'; g.textAlign = align || 'left'; g.fillText(str, x, y); g.textAlign = 'left';
}
function button(x, y, w, h, label, sel, sub){
  rr(g, x, y, w, h, h / 2, sel ? '#ffee00' : '#3a3480');
  text(label, x + 40, y + h / 2 + 12, 34, sel ? '#1a1640' : '#e6e2ff', 'left');
  if (sub) text(sub, x + w - 40, y + h / 2 + 9, 24, sel ? '#1a1640' : '#a9a1ff', 'right', 700);
}
var menuStage = null;
function drawMenu(){
  menuT += 1 / 60;
  if (!menuStage){ menuStage = SF.Stages.make(0); SF.Stages.update(menuStage, 0); G.stage = menuStage; }
  menuStage.draw(g, W, H, menuT, menuStage);
  text('POCKET ARCADE GAMES', W / 2, 110, 22, '#8f86e0', 'center');
  g.font = '800 150px Oxanium, sans-serif'; g.textAlign = 'center';
  g.fillStyle = '#fff'; g.fillText('STICK', W / 2 - 175, 270); g.fillStyle = '#ffee00'; g.fillText('FIGHT', W / 2 + 190, 270); g.textAlign = 'left';
  text('Knock everyone off the stage. Last one standing wins.', W / 2, 330, 28, '#cfc9ff', 'center', 600);
  var x = W / 2 - 300;
  button(x, 400, 600, 78, 'VS COMPUTER', G.menuIdx === 0, 'fighters  ◀ ' + G.total + ' ▶');
  button(x, 496, 600, 78, 'MULTIPLAYER', G.menuIdx === 1, '◀ bots: ' + G.diff.toUpperCase() + ' ▶');
  button(x, 592, 600, 78, 'HOW TO PLAY', G.menuIdx === 2);
  // fighters on the roof — idle sway, run cycle, and a slow kick so the title isn't a still
  var cols = COLORS;
  for (var i = 0; i < 5; i++){
    var fx = [200, 380, 1560, 1720, 1400][i];
    var face = i < 2 ? 1 : -1;
    var pose, item = null;
    if (i === 3){
      pose = POSES.swing;
      item = function(gg, p){ drawItemIcon(gg, 'bat', p.h1[0] + 6, p.h1[1] - 30, 0.6, -0.3); };
    } else {
      var df = decor(i, face);
      df.atk = null; df.guard = false; df.charging = false; df.onGround = true; df.vy = 0; df.skid = 0; df.stun = 0;
      df.ledge = null; df.heldBy = null; df.holding = null; df.jetting = false; df.tumble = false; df.anim = menuT;
      if (i === 0){ var durK = 0.36; df.atk = {kind: 'kick', t: (menuT * 0.55) % durK, dur: durK}; df.vx = 0; df.leanSm = 0.04; }
      else if (i === 2){ df.guard = true; df.vx = 0; df.leanSm = 0; }
      else if (i === 4){ df.vx = 470; df.gait = menuT * 3.4; df.leanSm = 0.14; }
      else { df.vx = 0; df.leanSm = 0; }
      pose = visualPose(df);
    }
    drawStick({x: fx, y: 780, scale: 1.25, color: cols[i], pose: pose, face: face, item: item});
  }
  text('▲▼ choose    ◀▶ fighters / bot difficulty    Enter / F = OK    M mute    Esc back to games', W / 2, 1040, 22, '#cfc9ff', 'center', 700);
  if (G.showHelp) drawHelp();
}
function drawHelp(){
  g.fillStyle = 'rgba(10,8,30,.88)'; g.fillRect(0, 0, W, H);
  rr(g, 260, 90, 1400, 900, 30, '#322d78');
  text('HOW TO PLAY', W / 2, 170, 54, '#ffee00', 'center');
  var lines = [
    'Move: left / right. Up = jump (again in the air = double jump). Down + Up on a thin platform = drop through.',
    'Beside a ledge in the air, B grabs it. Falling past an edge also catches. Up or B climbs. Down lets go.',
    'A: punch, punch, kick. Hold A = big kick. While grabbing someone, A throws them the way the arrow points.',
    'B: tap picks up an item. Hold B grabs a fighter and left / right drags them. No arrow throws the way you face.',
    'Bat, sword or pan: A swings, B throws it once. Shield blocks hits. Jetpack: hold Up in the air.',
    'Guns: pistol, AK-47 burst, shotgun spread, sniper shot, missile launcher. Rockets explode. Ammo is limited.',
    'C: hold to guard. Blocks punches. Grabs and weapons break your guard unless you hold a shield.',
    'Damage % makes knockback stronger. Off the stage loses a life. 3 lives. Crates last 30 s. Last one standing wins.'
  ];
  for (var i = 0; i < lines.length; i++) text(lines[i], 320, 240 + i * 48, 23, '#e6e2ff', 'left', 600);
  text('KEYBOARD', 320, 650, 28, '#ffee00');
  for (i = 0; i < KEYS.length; i++) text(KEYS[i].name + ':   ' + KEYS[i].label + (i < 4 ? '     (A B C = attack, pick up / grab, guard)' : '     (phone controller)'), 320, 695 + i * 22, 19, '#fff', 'left', 700);
  text('Menus: arrows + Enter. In a match Esc = menu. M = mute.', 320, 880, 22, '#cfc9ff', 'left', 600);
  text('Press Enter or Esc to close', W / 2, 950, 22, '#a9a1ff', 'center', 700);
}
function drawLobby(){
  G.lobbyT = (G.lobbyT || 0) + 1 / 60;
  var st = G.stage; st.draw(g, W, H, G.lobbyT * 0.3, st);
  text('STICK FIGHT · MULTIPLAYER LOBBY', 60, 70, 22, '#8f86e0');
  text('Join with your keyboard', 60, 135, 60, '#fff');
  text('Everyone is the same stick fighter. Colours are given out automatically as players join.', 60, 178, 24, '#cfc9ff', 'left', 600);
  // platform
  rr(g, 60, 720, 1240, 40, 18, '#463c8c');
  var joined = 0, s;
  for (s = 0; s < KEYS.length; s++){
    var x = 135 + s * 150;
    if (G.lobby[s]){
      var col = COLORS[joined];
      g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); g.ellipse(x, 722, 52, 13, 0, 0, TAU); g.stroke();
      var lf = decor(s, 1);
      lf.atk = null; lf.guard = false; lf.charging = false; lf.onGround = true; lf.vx = 0; lf.vy = 0; lf.skid = 0; lf.leanSm = 0; lf.stun = 0;
      lf.ledge = null; lf.heldBy = null; lf.holding = null; lf.jetting = false; lf.tumble = false; lf.anim = G.lobbyT || 0;
      drawStick({x: x, y: 720, scale: 1.25, color: col, pose: visualPose(lf), face: 1});
      text('P' + (s + 1) + (joined === 0 ? ' · host' : ''), x, 810, 26, col, 'center');
      joined++;
    } else {
      drawStick({x: x, y: 720, scale: 1.25, color: '#b9b2ff', pose: POSES.idle, face: 1, alpha: 0.22, eyes: false});
      text('P' + (s + 1), x, 810, 26, '#8f86e0', 'center');
      text('press ' + KEYS[s].join, x, 842, 17, '#a9a1ff', 'center', 600);
    }
    text(KEYS[s].short, x, 880, 15, '#cfc9ff', 'center', 600);
  }
  // side panel
  rr(g, 1380, 60, 480, 760, 28, '#322d78');
  text('MATCH SETUP', 1620, 120, 22, '#8f86e0', 'center');
  text('Fighters', 1420, 190, 28, '#cfc9ff', 'left', 700); text(String(G.total), 1820, 190, 34, '#ffee00', 'right');
  text('− / + keys change total fighters (2-8)', 1420, 225, 19, '#a9a1ff', 'left', 600);
  text('Bots', 1420, 285, 28, '#cfc9ff', 'left', 700); text(G.diff.toUpperCase(), 1820, 285, 30, '#ffee00', 'right');
  text('Lives', 1420, 345, 28, '#cfc9ff', 'left', 700); text('3', 1820, 345, 30, '#fff', 'right');
  text('Stage', 1420, 405, 28, '#cfc9ff', 'left', 700); text('Random', 1820, 405, 30, '#fff', 'right');
  text('Joined', 1420, 465, 28, '#cfc9ff', 'left', 700); text(joined + ' human' + (joined === 1 ? '' : 's'), 1820, 465, 30, '#fff', 'right');
  // hold progress
  rr(g, 1420, 540, 400, 26, 13, 'rgba(255,255,255,.12)');
  if (G.lobbyHold > 0) rr(g, 1420, 540, Math.max(26, 400 * clamp(G.lobbyHold / 1, 0, 1)), 26, 13, '#ffee00');
  text('Hold your A button for 1 s to start', 1620, 610, 22, '#cfc9ff', 'center', 700);
  text('Empty seats become bots.', 1620, 650, 22, '#a9a1ff', 'center', 600);
  text('Up to 8 fighters on stage.', 1620, 685, 22, '#a9a1ff', 'center', 600);
  rr(g, 60, 940, 360, 70, 35, '#ffee00'); text('Hold A to start', 240, 986, 32, '#1a1640', 'center');
  text('Press your A key (shown under each seat) to join. P5-P8 are for phones. Esc = back.', 450, 985, 22, '#cfc9ff', 'left', 600);
}
function drawOver(){
  var st = G.stage; st.draw(g, W, H, G.stageT, st);
  g.fillStyle = 'rgba(14,10,40,.72)'; g.fillRect(0, 0, W, H);
  var w = G.winner;
  text('WINNER!', W / 2, 190, 120, '#fff', 'center');
  text(w ? w.name.toUpperCase() : 'DRAW', W / 2, 260, 48, w ? w.color : '#fff', 'center');
  if (w){
    var wf = decor(9, 1);
    wf.atk = null; wf.guard = false; wf.charging = false; wf.onGround = true; wf.vx = 0; wf.vy = 0; wf.skid = 0; wf.leanSm = 0; wf.stun = 0;
    wf.ledge = null; wf.heldBy = null; wf.holding = null; wf.jetting = false; wf.tumble = false; wf.anim = G.stageT || 0;
    var tp = visualPose(wf);
    var lift = 30 + Math.sin((G.stageT || 0) * 3.2) * 4;
    tp.h1[1] -= lift; tp.h2[1] -= lift; tp.e1[1] -= lift * 0.62; tp.e2[1] -= lift * 0.62; tp.hd[1] -= 3;
    drawStick({x: W / 2, y: 640, scale: 2.4, color: w.color, pose: tp, face: 1});
  }
  rr(g, W / 2 - 260, 640, 520, 26, 13, '#463c8c');
  // scoreboard
  var arr = G.fighters.slice().sort(function(a, b){ return (b.lives - a.lives) || (b.kos - a.kos); });
  if (w){ arr = arr.filter(function(f){ return f !== w; }); arr.unshift(w); }
  rr(g, 1300, 300, 540, 80 + arr.length * 62, 24, 'rgba(50,45,120,.9)');
  text('FINAL SCORE', 1330, 345, 22, '#cfc9ff');
  for (var i = 0; i < arr.length; i++){
    var f = arr[i], y = 400 + i * 62;
    g.fillStyle = f.color; g.beginPath(); g.arc(1350, y - 9, 12, 0, TAU); g.fill();
    text((i + 1) + '.  ' + f.name, 1380, y, 28, '#fff', 'left', 700);
    text(f.kos + ' KO' + (f.kos === 1 ? '' : 's') + '  ·  ' + Math.max(0, f.lives) + ' lives', 1810, y, 24, '#ffee00', 'right', 700);
  }
  var opts = ['REMATCH', G.mode === 'multi' ? 'BACK TO LOBBY' : 'MAIN MENU', 'BACK TO GAMES'];
  for (i = 0; i < 3; i++) button(90, 330 + i * 100, 440, 76, opts[i], G.overIdx === i);
  text('▲▼ choose · Enter / F = OK · Esc = menu', W / 2, 1020, 22, '#cfc9ff', 'center', 700);
  if (DEMO) text('DEMO: 8 bots, next round starts automatically', W / 2, 960, 24, '#ffee00', 'center', 700);
}

function render(alpha){
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#0d0a26'; g.fillRect(0, 0, cv.width, cv.height);
  g.setTransform(view.s, 0, 0, view.s, view.ox, view.oy);
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  if (G.scene === 'menu') drawMenu();
  else if (G.scene === 'lobby') drawLobby();
  else if (G.scene === 'play'){
    updateCamera(alpha);
    var zz = view.s * cam.z;
    // shake is a smooth decaying oscillation added on top of the camera, so it never jitters the base view
    var shx = 0, shy = 0;
    if (G.shake > 0){ shx = Math.sin(cam.shakeT * 62) * G.shake; shy = Math.sin(cam.shakeT * 47 + 1.3) * G.shake * 0.7; }
    g.setTransform(zz, 0, 0, zz, view.ox + (W / 2 - cam.x * cam.z + shx) * view.s, view.oy + (H / 2 - cam.y * cam.z + shy) * view.s);
    // backdrop so edges outside the world stay dark when... (camera is clamped, nothing outside shows)
    g.save(); drawPlay(alpha); g.restore();
    // HUD in screen space
    g.setTransform(view.s, 0, 0, view.s, view.ox, view.oy);
    drawHUD();
  }
  else if (G.scene === 'over') drawOver();
  // mute indicator
  if (Sound.muted && Sound.muted()){ text('MUTED', W - 40, H - 170, 18, '#a9a1ff', 'right', 700); }
}

/* ---------------- main loop ---------------- */
var last = performance.now(), acc = 0;
var frameDt = STEP;
var fps = {frames: 0, time: 0, value: 60, worst: 0, samples: []};
function frame(now){
  var dt = (now - last) / 1000;
  var gapMs = now - last;
  last = now;
  if (dt > 0.25) dt = 0.25;
  if (dt < 0) dt = 0;
  frameDt = dt > 0 ? dt : STEP;
  noteGap(gapMs);
  fps.frames++; fps.time += dt;
  if (dt > fps.worst) fps.worst = dt;
  if (fps.time >= 1){ fps.value = fps.frames / fps.time; fps.frames = 0; fps.time = 0; fps.worst = 0; }
  acc += dt;
  var n = 0;
  while (acc >= STEP && n < 5){ step(STEP); acc -= STEP; n++; }
  if (n >= 5) acc = 0;
  render(acc / STEP);
  requestAnimationFrame(frame);
}

/* ---------------- boot ---------------- */
if (SF.Stages && SF.Stages.warm) SF.Stages.warm(W, H);
if (DEMO){ setupDemo(); startRound(qs.stage != null ? +qs.stage : null); }
else { G.scene = 'menu'; if (Sound.setScene) Sound.setScene('menu'); }
if (document.fonts && document.fonts.load) document.fonts.load('800 40px Oxanium');
if (document.fonts && document.fonts.ready && document.fonts.ready.then){
  document.fonts.ready.then(function(){ labelCv = {}; hudSig = -1; });
}
requestAnimationFrame(frame);

var decorGuys = null;
function decor(i, face){
  var n, f;
  if (!decorGuys){
    decorGuys = [];
    for (n = 0; n < 10; n++){
      decorGuys.push({
        anim: 0, gait: Math.random(), face: 1, vx: 0, vy: 0, onGround: true,
        leanSm: 0, skid: 0, landAge: 9, landPow: 0, flipAge: -1, stun: 0,
        atk: null, guard: false, charging: false, holding: null, heldBy: null,
        ledge: null, state: 'idle', jetting: false, trail: 0, jumps: 0,
        tumble: false, chargeT: 0, combo: 0
      });
    }
  }
  f = decorGuys[i];
  f.face = face || 1;
  return f;
}

/* debug / test hooks */
SF.G = G;
SF.debug = {
  keys: KEYS,
  press: function(code){ held[code] = true; pressed[code] = true; anyKeyQueue.push(code); },
  release: function(code){ held[code] = false; released[code] = true; },
  fps: fps,
  startRound: startRound,
  spawnDrop: spawnDrop,
  ITEMS: ITEMS,
  gfx: function(){ return {level: gfx.level, scale: gfx.scale, weak: gfx.weak, floor: gfx.floor, gap: gfx.gapMs, med: gfx.med, parts: G.parts.length, canvas: [cv.width, cv.height]}; }
};
  /* Shell bridge (UD-9 site controller): lets the hub read the current scene. Read-only. */
  SF.shell = {scene: function(){ return G.scene; }};
})();
