/* Eyeball - first playable draft (single human vs bots). Plain canvas 2D, no dependencies.
   World units: arena radius ~380, centred on (0,0), drawn through one scale transform. */
(function(){
'use strict';
var EB = window.EB = window.EB || {};
var TAU = Math.PI * 2, STEP = 1 / 120;
var CFG = EB.CFG = {R0:380, Rbase:250, Rstep:26, hitW:130, ballR:19, eyeR:13, base:430, hitAdd:20, maxSpeed:1150, creep:16, rot:0.14, stoneT:0.85, shatterT:0.7, detachT:0.42, burstD:150, disT:0.8};
var COLORS = ['#ff2a2a','#1f3bff','#ffee00','#00a000','#00e5ff','#a0009f','#ff8a1f','#ff4fa3'];
var DARKTXT = [0,0,1,0,1,0,1,0];
var SHAPES = ['box','tri','box','tri','tri','box','tri','box'];
var NAMES = ['Sara','Ali','Zara','Bilal','Hina','Omar','Noor','Hamza'];
var JIT = [0, 0.04, -0.03, 0.02, -0.05, 0.03, -0.02, 0.04];       // lopsided arena
function hook(n, g, pl){ var h = EB.hooks; if (h && h[n]) h[n](g, pl); }
var JAG = [1, 0.7, 0.95, 0.65, 0.85];
function lerp(a, b, f){ return a + (b - a) * f; }
function clamp(v, a, b){ return v < a ? a : (v > b ? b : v); }

/* ---------- piece shapes (local coords: u along the side, v outward from the side line) ---------- */
var PIECES = {};
(function(){
  var h = 80, inw = 48, er = CFG.eyeR;
  var w = 150, sk = 27, et = ((-w / 2 + sk) + (w / 2 - 0.4 * sk)) / 2, sep = er * 1.45;
  PIECES.box = {w:w, h:h, inw:inw, pts:[[-w/2,-inw],[w/2,-inw],[w/2-0.4*sk,h],[-w/2+sk,h]], e2:[[et-sep,h],[et+sep,h]]};
  var tw = 200, ap = [tw * 0.06, h], b1 = [-tw/2, -inw], b2 = [tw/2, -inw];
  PIECES.tri = {w:tw, h:h, inw:inw, pts:[b1, b2, ap],
    e2:[[lerp(b1[0],ap[0],0.55), lerp(b1[1],ap[1],0.55)], [lerp(b2[0],ap[0],0.55), lerp(b2[1],ap[1],0.55)]]};
})();

/* ---------- DOM + canvas ---------- */
var qs = new URLSearchParams(location.search);
var DEMO = qs.get('demo') === '1';
var timeScale = clamp(parseFloat(qs.get('speed')) || 1, 1, 10);
var canvas = document.getElementById('c');
var ctx = canvas.getContext('2d', {alpha:false});
var $ = function(id){ return document.getElementById(id); };
var menuEl = $('menu'), overEl = $('over');
EB.Input.bindTouch(canvas);

var prefs = {bots:3, diff:'normal', mode:'solo', seats:4};
try { var sp = JSON.parse(localStorage.getItem('eyeball-prefs') || '{}'); if (sp.bots >= 1 && sp.bots <= 7) prefs.bots = sp.bots; if (EB.DIFF[sp.diff]) prefs.diff = sp.diff; if (sp.mode === 'multi') prefs.mode = 'multi'; if (sp.seats >= 2 && sp.seats <= 8) prefs.seats = sp.seats; } catch (e) {}
if (qs.get('bots')) prefs.bots = clamp(parseInt(qs.get('bots'), 10) || prefs.bots, 1, 7);
if (EB.DIFF[qs.get('diff')]) prefs.diff = qs.get('diff');
function savePrefs(){ try { localStorage.setItem('eyeball-prefs', JSON.stringify(prefs)); } catch (e) {} }

/* ---------- layout ---------- */
var W = 0, H = 0, dpr = 1, s = 1, sBase = 1, cx = 0, cy = 0, ui = {u:1, cols:4, rows:2, chipW:100, chipH:40, gap:8, hudH:80};
var sprites = {};
var ZREF = CFG.R0 * 1.05 + 55;
var FILL = 0.975;                                   // v4: outer bound = the full short side (measured paddle tips ~98%)
function Rfor(n, box){ return box ? 300 : Math.min(CFG.R0, CFG.Rbase + (Math.max(3, n) - 3) * CFG.Rstep); }
function layout(){
  var g = EB.game, n = g ? g.players.length : 8, i;
  var u = ui.u = clamp(Math.min(W / 1280, H / 720), 0.75, 1.6);
  var m = Math.min(W, H);
  sBase = s = m * FILL / (2 * ZREF);             // arena + paddles fill ~FILL of the short side (v4: nearly full height)
  cx = W / 2; cy = H / 2;
  var chH = ui.chipH = 36 * u, gap = ui.gap = 8 * u, chips = ui.chips = [];
  var freeX = (W - m * FILL) / 2;
  ui.toastY = 12 * u; ui.hintY = H - 10 * u;
  document.body.className = (freeX >= 112 * u) ? '' : 'portrait';
  if (freeX >= 112 * u){                                   // landscape: two columns left and right of the arena
    var cw = Math.min(190 * u, freeX - 14 * u), per = Math.ceil(n / 2);
    for (i = 0; i < n; i++){
      var col = i < per ? 0 : 1, idx = col ? i - per : i, cnt = col ? n - per : per;
      chips.push({x: col ? W - cw - 8 * u : 8 * u, y: H / 2 - (cnt * (chH + gap) - gap) / 2 + idx * (chH + gap), w: cw, h: chH});
    }
  } else {                                                 // portrait: rows above and below the arena
    var half = Math.ceil(n / 2), cols = Math.max(1, Math.floor((W - 16 * u) / (100 * u + gap))), rowsTop = 0;
    for (i = 0; i < n; i++){
      var top = i < half, k = top ? i : i - half, cn = top ? half : n - half, cc = Math.min(cn, cols), rr = Math.floor(k / cc), inRow = Math.min(cc, cn - rr * cc);
      var w2 = Math.min(190 * u, (W - 16 * u - gap * (cc - 1)) / cc), x0 = (W - (inRow * w2 + (inRow - 1) * gap)) / 2 + (k % cc) * (w2 + gap);
      var rowsHere = Math.ceil(cn / cc);
      var y0 = top ? 8 * u + rr * (chH + gap) : H - 8 * u - chH - (rowsHere - 1 - rr) * (chH + gap);
      chips.push({x: x0, y: y0, w: w2, h: chH});
      if (top) rowsTop = Math.max(rowsTop, rowsHere);
    }
    ui.toastY = 8 * u + rowsTop * (chH + gap) + 2 * u;
    ui.hintY = H - 8 * u - Math.ceil((n - half) / cols) * (chH + gap) - 4 * u;
  }
}
function buildSprite(shape, color, scale){
  var P = PIECES[shape], pad = 6;
  var ox = P.w / 2 + pad, oy = P.inw + pad, uw = P.w + pad * 2, uh = P.inw + P.h + pad * 2;
  var c = document.createElement('canvas'); c.width = Math.ceil(uw * scale); c.height = Math.ceil(uh * scale);
  var g = c.getContext('2d'); g.setTransform(scale, 0, 0, scale, ox * scale, oy * scale);
  var pts = P.pts, i;
  function path(){ g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
  path(); g.fillStyle = color; g.fill();
  g.save(); path(); g.clip();
  var gr = g.createLinearGradient(0, -P.inw, 0, P.h);              // darker at the base, lighter at the outer edge
  gr.addColorStop(0, 'rgba(0,0,0,0.25)'); gr.addColorStop(0.55, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.30)');
  g.fillStyle = gr; g.fillRect(-P.w, -P.inw - 2, P.w * 2, P.inw + P.h + 4);
  // glossy streak
  g.lineCap = 'round'; g.lineWidth = 6;
  var sg = g.createLinearGradient(-P.w / 2, 0, P.w / 2, 0);
  sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.25, 'rgba(255,255,255,0.55)'); sg.addColorStop(0.75, 'rgba(255,255,255,0.2)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.strokeStyle = sg; g.beginPath();
  if (shape === 'box'){ g.moveTo(-P.w / 2 + 40, P.h - 14); g.lineTo(P.w / 2 - 24, P.h - 14); }
  else { g.moveTo(-P.w * 0.23, 0); g.lineTo(P.w * 0.02, P.h - 22); }
  g.stroke();
  g.restore();
  path(); g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.stroke();
  return {c:c, ox:ox, oy:oy, uw:c.width / scale, uh:c.height / scale};
}
var stoneSprites = {}, CRACKS = {};
function rng(seed){ var a = seed; return function(){ a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; }; }
function buildStone(shape, scale){
  var spr = buildSprite(shape, '#8b8b97', scale), P = PIECES[shape], g = spr.c.getContext('2d'), pts = P.pts, i, r = rng(shape === 'box' ? 7 : 19);
  g.setTransform(scale, 0, 0, scale, spr.ox * scale, spr.oy * scale);
  g.save(); g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.clip();
  for (i = 0; i < 16; i++){ g.fillStyle = r() < 0.5 ? 'rgba(40,40,55,0.13)' : 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc((r() - 0.5) * P.w, -P.inw + r() * (P.h + P.inw), 6 + r() * 8, 0, TAU); g.fill(); }
  for (i = 0; i < 190; i++){ g.fillStyle = r() < 0.5 ? 'rgba(60,60,75,0.55)' : 'rgba(205,205,220,0.5)'; g.beginPath(); g.arc((r() - 0.5) * P.w, -P.inw + r() * (P.h + P.inw), 0.8 + r() * 1.9, 0, TAU); g.fill(); }
  g.restore();
  return spr;
}
function genCracks(shape){
  var r = rng(shape === 'box' ? 11 : 23), P = PIECES[shape], out = [], i, j, k;
  for (i = 0; i < 7; i++){
    var x = (r() - 0.5) * P.w * 0.3, y = P.h * 0.25 + (r() - 0.5) * 20, a = (i / 7) * TAU + r() * 0.6, c = [x, y], n = 5 + Math.floor(r() * 3);
    for (j = 0; j < n; j++){ a += (r() - 0.5) * 1.1; x += Math.cos(a) * (16 + r() * 14); y += Math.sin(a) * (16 + r() * 14); c.push(x, y); }
    out.push({p:c, d:i * 0.07});
    if (r() < 0.8){ var b = 2 + Math.floor(r() * 2), bx = c[b * 2], by = c[b * 2 + 1], ba = a + (r() < 0.5 ? 1 : -1) * (0.7 + r() * 0.5), bc = [bx, by];
      for (k = 0; k < 3; k++){ ba += (r() - 0.5) * 0.9; bx += Math.cos(ba) * (12 + r() * 10); by += Math.sin(ba) * (12 + r() * 10); bc.push(bx, by); }
      out.push({p:bc, d:i * 0.07 + 0.22}); }
  }
  return out;
}
function drawCracks(shape, p){
  var P = PIECES[shape], pts = P.pts, C = CRACKS[shape], i, j;
  ctx.save(); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]); ctx.closePath(); ctx.clip();
  ctx.strokeStyle = '#1f1f28'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
  for (i = 0; i < C.length; i++){
    var c = C[i].p, n = c.length / 2, q = (p - C[i].d) / (1 - C[i].d); if (q <= 0) continue; if (q > 1) q = 1;
    var reach = q * (n - 1), full = Math.floor(reach);
    ctx.moveTo(c[0], c[1]);
    for (j = 1; j <= full && j < n; j++) ctx.lineTo(c[j * 2], c[j * 2 + 1]);
    if (full < n - 1){ var f = reach - full; ctx.lineTo(c[full * 2] + (c[full * 2 + 2] - c[full * 2]) * f, c[full * 2 + 1] + (c[full * 2 + 3] - c[full * 2 + 1]) * f); }
  }
  ctx.stroke(); ctx.restore();
}
CRACKS.box = genCracks('box'); CRACKS.tri = genCracks('tri');
function buildSprites(){
  sprites = {}; stoneSprites = {}; var sc = dpr * sBase * 1.45;
  for (var i = 0; i < 8; i++) sprites[i] = buildSprite(SHAPES[i], COLORS[i], sc);
  stoneSprites.box = buildStone('box', sc); stoneSprites.tri = buildStone('tri', sc);
}
function resize(){
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  var w = window.innerWidth, h = window.innerHeight;
  W = w; H = h;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  layout(); buildSprites();
}

/* ---------- match setup ---------- */
function newMatch(o){
  var seats = o.seats;
  if (!seats){ seats = []; for (var q = 0; q < o.total; q++) seats.push({slot:q, human:(q === 0 && !!o.human)}); }
  var total = seats.length, i;
  var g = {T:0, state:'count', cd:2.4, endT:0, rot:0, R:0, speed:CFG.base, players:[], sides:[], order:[], alive:total,
    toast:null, winner:null, attract:!!o.attract, human:!o.multi && seats.some(function(x){ return x.human; }), multi:!!o.multi, overAt:0, miss:null, box:total === 2, burstT:-9, parts:[],
    ball:{x:0, y:0, vx:0, vy:0, fly:false, flyT:0, out:false, outT:0, show:false, r:CFG.ballR, tr:new Float32Array(16), tp:0, tt:0, bl:{start:-9, next:4}},
    vx:new Float32Array(10), vy:new Float32Array(10), tx:new Float32Array(10), ty:new Float32Array(10),
    inx:new Float32Array(10), iny:new Float32Array(10), len:new Float32Array(10)};
  for (i = 0; i < total; i++){
    var sl = seats[i].slot, human = !!seats[i].human;
    var ctl = human ? new EB.Human(sl) : new EB.Bot(o.diff);
    g.players.push({slot:sl, name:human ? (o.multi ? 'P' + (sl + 1) : 'You') : NAMES[sl], color:COLORS[sl], shape:SHAPES[sl], eyes:2, out:false, stone:0, stoneT:0, shT:0, jx:0, jxv:0, jk:0, jkv:0, jy:0, jyv:0, t:0.5, hurt:0, fade:1, sc:1,
      si:i, place:0, ctl:ctl, speed:ctl.speed, human:human,
      bl:[{start:-9, next:0.6 + Math.random() * 3.5}, {start:-9, next:0.6 + Math.random() * 3.5}],
      px:0, py:0, tx:1, ty:0, ox:0, oy:-1});
  }
  function side(p, k){ var j = total === 2 ? 0 : JIT[k % 8]; return {pl:p, phi:0, tgt:0, jit:j, jt:j, col:false, flash:0, hp:0, dis:0, dd:0}; }
  if (total === 2){ g.sides = [side(g.players[0], 0), side(null, 1), side(g.players[1], 2), side(null, 3)]; }
  else for (i = 0; i < total; i++) g.sides.push(side(g.players[i], i));
  g.rot = Math.PI / 2 - Math.PI / g.sides.length;
  g.R = Rfor(g.sides.length, g.box);
  for (i = 0; i < 96; i++) g.parts.push({on:0, k:0, x:0, y:0, vx:0, vy:0, l:0, ml:1, s:1, c:'#fff', a:0, va:0});
  geom(g, 0, true);
  return g;
}

/* ---------- geometry (arena shrinks smoothly when a side is removed) ---------- */
function geom(g, dt, snap){
  var S = g.sides, n = S.length, i, j, k = 0, active = 0;
  for (i = 0; i < n; i++) if (!S[i].col) active++;
  for (i = 0; i < n; i++) if (!S[i].col){ S[i].tgt = k * TAU / active; k++; }
  for (i = n - 1; i >= 0; i--) if (S[i].col){
    var nt = TAU; for (j = i + 1; j < n; j++) if (!S[j].col){ nt = S[j].tgt; break; }
    S[i].tgt = nt;
  }
  var f = Math.min(1, dt * 3.5);
  for (i = 0; i < n; i++){
    var sd = S[i]; sd.jit += (sd.jt - sd.jit) * (snap ? 1 : f);
    if (snap) sd.phi = sd.tgt; else { sd.phi += (sd.tgt - sd.phi) * f; if (Math.abs(sd.tgt - sd.phi) < (sd.col ? 0.012 : 0.0015)) sd.phi = sd.tgt; }
  }
  for (i = n - 1; i >= 0; i--) if (S[i].col){ var nph = (i + 1 < S.length) ? S[i + 1].phi : S[0].phi + TAU; if (nph - S[i].phi < 0.012){ if (S[i].pl) S[i].pl.fade = 0; S.splice(i, 1); } }   // gone once its two corners have met   // finished collapsing
  n = S.length;
  g.R += (Rfor(active, g.box) - g.R) * (snap ? 1 : Math.min(1, dt * 3));
  var a, r;
  for (i = 0; i < n; i++){
    a = S[i].phi + g.rot; r = g.R * (1 + S[i].jit);
    g.vx[i] = Math.cos(a) * r; g.vy[i] = Math.sin(a) * r;
    if (S[i].pl) S[i].pl.si = i;
  }
  for (i = 0; i < n; i++){
    j = (i + 1) % n;
    var dx = g.vx[j] - g.vx[i], dy = g.vy[j] - g.vy[i], L = Math.sqrt(dx * dx + dy * dy);
    g.len[i] = L;
    if (L > 0.001){ g.tx[i] = dx / L; g.ty[i] = dy / L; } else { g.tx[i] = 1; g.ty[i] = 0; }
    g.inx[i] = -g.ty[i]; g.iny[i] = g.tx[i];
  }
  // paddle frames
  for (i = 0; i < g.players.length; i++){
    var pl = g.players[i], si = pl.si, L2;
    if (!pl.out || pl.fade > 0){
      L2 = g.len[si];
      var tmin = Math.min(0.5, CFG.hitW / 2 / Math.max(L2, 1));
      pl.t = clamp(pl.t, tmin, 1 - tmin);
      pl.px = g.vx[si] + (g.vx[(si + 1) % n] - g.vx[si]) * pl.t;
      pl.py = g.vy[si] + (g.vy[(si + 1) % n] - g.vy[si]) * pl.t;
      pl.tx = g.tx[si]; pl.ty = g.ty[si]; pl.ox = -g.inx[si]; pl.oy = -g.iny[si];
    }
  }
}
var spotOut = {x:0, y:0};
function spot(pl, u, v){            // a point on the (jelly-deformed) shape: eyes ride the wobbling border
  var k = pl.sc, uu = u * (1 + pl.jx) + v * pl.jk, vv = v * (1 + pl.jy);
  spotOut.x = pl.px + (pl.tx * uu + pl.ox * vv) * k; spotOut.y = pl.py + (pl.ty * uu + pl.oy * vv) * k; return spotOut;
}
function jelly(pl, vn, dt){         // three damped springs: stretch along the side, lean (shear), squash across; driven by motion, kicked by hits
  vn = clamp(vn, -1.3, 1.3); var av = Math.abs(vn);
  pl.jxv += (-170 * (pl.jx - 0.11 * av) - 7.5 * pl.jxv) * dt; pl.jx = clamp(pl.jx + pl.jxv * dt, -0.35, 0.4);
  pl.jkv += (-170 * (pl.jk + 0.22 * vn) - 7.0 * pl.jkv) * dt; pl.jk = clamp(pl.jk + pl.jkv * dt, -0.5, 0.5);
  pl.jyv += (-170 * (pl.jy + 0.06 * av) - 7.5 * pl.jyv) * dt; pl.jy = clamp(pl.jy + pl.jyv * dt, -0.35, 0.35);
}

/* ---------- game logic ---------- */
function launchCenter(g){
  var b = g.ball, a = Math.random() * TAU;
  b.x = 0; b.y = 0; g.speed = CFG.base; b.vx = Math.cos(a) * g.speed; b.vy = Math.sin(a) * g.speed;
  b.fly = false; b.out = false; b.show = true; resetTrail(b);
}
function resetTrail(b){ for (var i = 0; i < 8; i++){ b.tr[i * 2] = b.x; b.tr[i * 2 + 1] = b.y; } }

/* ---------- particles ---------- */
function spawn(g, k, x, y, vx, vy, life, size, c, va){
  var P = g.parts;
  for (var i = 0; i < P.length; i++){ var p = P[i]; if (!p.on){ p.on = 1; p.k = k; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.l = life; p.ml = life; p.s = size; p.c = c; p.a = Math.random() * TAU; p.va = va || 0; return p; } }
  return null;
}
function updateParts(g, dt){
  var P = g.parts;
  for (var i = 0; i < P.length; i++){
    var p = P[i]; if (!p.on) continue;
    p.l -= dt; if (p.l <= 0){ p.on = 0; continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
    if (p.k === 1) p.vy += 760 * dt;
    else if (p.k === 0){ var dr = 1 - 2.2 * dt; p.vx *= dr; p.vy *= dr; }
  }
}
function drawParts(g){
  var P = g.parts, i, j, p, f;
  for (i = 0; i < P.length; i++){
    p = P[i]; if (!p.on) continue; f = p.l / p.ml;
    if (p.k === 0){ ctx.globalAlpha = f; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (0.4 + 0.6 * f), 0, TAU); ctx.fill(); }
    else if (p.k === 1){
      ctx.globalAlpha = Math.min(1, p.l / 0.3); ctx.fillStyle = p.c; ctx.beginPath();
      for (j = 0; j < 5; j++){ var aa = p.a + j * 1.2566, rr = p.s * JAG[j]; if (j) ctx.lineTo(p.x + Math.cos(aa) * rr, p.y + Math.sin(aa) * rr); else ctx.moveTo(p.x + Math.cos(aa) * rr, p.y + Math.sin(aa) * rr); }
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(30,30,42,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    } else { ctx.globalAlpha = f; ctx.strokeStyle = p.c; ctx.lineWidth = 2 + 4 * f; ctx.beginPath(); ctx.arc(p.x, p.y, p.s + (1 - f) * 56, 0, TAU); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
}

/* ---------- a miss: ball flies off-stage and bursts -> the player's eye detaches -> it rolls in as the new ball ---------- */
function startMiss(g, pl){
  var b = g.ball;
  b.out = true; b.outT = 0;
  g.miss = {pl:pl, ph:0, t:0, idx:0};
  g.lastLossT = g.T;
  hook('onLoss', g, pl);
}
function burst(g){
  var b = g.ball, pl = g.miss.pl, i, a, sp;
  for (i = 0; i < 18; i++){ a = Math.random() * TAU; sp = 120 + Math.random() * 360; spawn(g, 0, b.x, b.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.45 + Math.random() * 0.4, 3 + Math.random() * 4.5, i % 5 === 0 ? '#12102e' : '#ffffff', 0); }
  for (i = 0; i < 7; i++){ a = Math.random() * TAU; sp = 80 + Math.random() * 260; spawn(g, 0, b.x, b.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.4 + Math.random() * 0.3, 4 + Math.random() * 3, pl.color, 0); }
  spawn(g, 2, b.x, b.y, 0, 0, 0.5, 16, '#ffffff', 0); spawn(g, 2, b.x, b.y, 0, 0, 0.38, 8, pl.color, 0);
  b.show = false; b.out = false; g.miss.ph = 1; g.miss.t = 0; g.burstT = g.T;
  hook('onBurst', g, pl);
}
function detachLift(q){ return 36 * q * q * (3 - 2 * q); }
function missStep(g, dt){
  var m = g.miss, pl = m.pl, b = g.ball;
  m.t += dt;
  if (m.ph === 1){
    if (m.t >= 0.2){                                              // the eye comes loose: one eye leaves the body
      m.idx = pl.eyes === 2 ? 1 : 0; pl.eyes--; pl.hurt = 0.45; m.ph = 2; m.t = 0;
      g.toast = {text:pl.name + (pl.eyes > 0 ? ' lost an eye!' : ' is out!'), color:pl.color, t:1.8};
      if (pl.eyes <= 0) eliminate(g, pl);
      hook('onDetach', g, pl);
    }
  } else if (m.ph === 2 && m.t >= CFG.detachT){                   // it rolls into the arena as the new ball (serve: speed resets)
    var e = PIECES[pl.shape].e2[m.idx], p = spot(pl, e[0], e[1] + detachLift(1));
    b.x = p.x; b.y = p.y;
    var a = Math.atan2(-b.y, -b.x) + (Math.random() - 0.5) * 0.7;
    g.speed = CFG.base; b.vx = Math.cos(a) * g.speed; b.vy = Math.sin(a) * g.speed;
    b.fly = true; b.flyT = 0; b.out = false; b.show = true; resetTrail(b);
    spawn(g, 2, b.x, b.y, 0, 0, 0.35, 10, pl.color, 0);
    g.miss = null;
    hook('onLaunch', g, pl);
  }
}

/* ---------- elimination: stone -> shatter -> side goes away -> arena shrinks (2 left = box) ---------- */
function eliminate(g, pl){
  pl.out = true; pl.jx = pl.jk = pl.jy = pl.jxv = pl.jkv = pl.jyv = 0; pl.place = g.alive; g.alive--; g.order.push(pl); pl.stone = 1; pl.stoneT = 0; pl.disT = 0;
  if (g.alive === 1){
    for (var i = 0; i < g.players.length; i++) if (!g.players[i].out) g.winner = g.players[i];
    g.winner.place = 1; g.state = 'ending'; g.endT = 2.7;
  }
  hook('onOut', g, pl);
}
var STONES = ['#8d8d99', '#74747f', '#a4a4b0', '#62626d'];
function shatter(g, pl){
  var P = PIECES[pl.shape], i, u, v, x, y, a, sp;
  for (i = 0; i < 15; i++){
    u = (Math.random() - 0.5) * P.w * 0.6; v = -4 + Math.random() * P.h * 0.8;
    x = pl.px + pl.tx * u + pl.ox * v; y = pl.py + pl.ty * u + pl.oy * v;
    sp = 80 + Math.random() * 300;
    spawn(g, 1, x, y, pl.ox * sp + pl.tx * (Math.random() - 0.5) * 340, pl.oy * sp + pl.ty * (Math.random() - 0.5) * 340 - 80, 0.9 + Math.random() * 0.6, 7 + Math.random() * 10, STONES[i & 3], (Math.random() - 0.5) * 14);
  }
  for (i = 0; i < 9; i++){ a = Math.random() * TAU; sp = 40 + Math.random() * 140; u = (Math.random() - 0.5) * P.w * 0.5; v = Math.random() * P.h * 0.6;
    spawn(g, 0, pl.px + pl.tx * u + pl.ox * v, pl.py + pl.ty * u + pl.oy * v, Math.cos(a) * sp, Math.sin(a) * sp, 0.5 + Math.random() * 0.4, 6 + Math.random() * 6, '#b9b9c6', 0); }
  spawn(g, 2, pl.px + pl.ox * 30, pl.py + pl.oy * 30, 0, 0, 0.45, 20, '#b9b9c6', 0);
  pl.stone = 2; pl.shT = 0; pl.fade = 0;
  hook('onShatter', g, pl);
}
function dissolveStep(g, pl, dt){                                 // the wall crumbles away from its two ends toward the middle
  var sd = g.sides[pl.si]; if (!sd || sd.pl !== pl) return;
  var q = Math.min(1, pl.disT / CFG.disT); sd.dis = q;
  if (Math.random() < dt * 80){
    var i = pl.si, j = (i + 1) % g.sides.length, t = Math.random() < 0.5 ? q * 0.5 : 1 - q * 0.5, L = g.len[i];
    var x = g.vx[i] + g.tx[i] * L * t, y = g.vy[i] + g.ty[i] * L * t, sp = 30 + Math.random() * 90;
    spawn(g, 1, x, y, -g.inx[i] * sp + g.tx[i] * (Math.random() - 0.5) * 70, -g.iny[i] * sp + g.ty[i] * (Math.random() - 0.5) * 70, 0.6 + Math.random() * 0.5, 4 + Math.random() * 5, STONES[(Math.random() * 4) | 0], (Math.random() - 0.5) * 12);
  }
}
function removeSide(g, pl){
  pl.stone = 4;
  var active = 0, i; for (i = 0; i < g.sides.length; i++) if (!g.sides[i].col) active++;
  if (g.alive > 2 && active > 3 && !g.box && g.sides[pl.si] && g.sides[pl.si].pl === pl) g.sides[pl.si].col = true;   // side goes away, arena shrinks
}
function mkWall(phi){ return {pl:null, phi:phi, tgt:0, jit:0, jt:0, col:false, flash:0, hp:0, dis:0, dd:0}; }
function toBox(g){                                                // 2 left: square stage, players on opposite sides, two solid walls
  var S = g.sides, n = S.length, i, a = -1, bi = -1;
  for (i = 0; i < n; i++){ var pl = S[i].pl; if (!S[i].col && pl && !pl.out){ if (a < 0) a = i; else bi = i; } }
  if (a < 0 || bi < 0) return;
  var qSide = S[bi], p0 = S[a].phi, R = [];
  for (i = 0; i < n; i++){ var sd = S[(a + i) % n]; var ph = sd.phi - p0; if (ph < 0) ph += TAU; sd.phi = ph; R.push(sd); }
  g.rot += p0;
  var qi = R.indexOf(qSide), keepA = -1, keepB = -1, j;
  for (j = 1; j < qi; j++) if (!R[j].col){ if (keepA < 0) keepA = j; else R[j].col = true; }
  for (j = qi + 1; j < R.length; j++) if (!R[j].col){ if (keepB < 0) keepB = j; else R[j].col = true; }
  if (keepB < 0) R.push(mkWall(TAU));
  if (keepA < 0) R.splice(qi, 0, mkWall(R[qi].phi));
  for (j = 0; j < R.length; j++){ R[j].jt = 0; if (R[j].dis > 0) R[j].dd = -1; }
  g.sides = R; g.box = true;
  hook('onBox', g, null);
}

function reflect(b, nx, ny, vn){ b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
function ballStep(g, dt){
  var b = g.ball, S = g.sides, n = S.length, i;
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.tt += dt; if (b.tt > 0.03){ b.tt = 0; b.tp = (b.tp + 1) & 7; b.tr[b.tp * 2] = b.x; b.tr[b.tp * 2 + 1] = b.y; }
  if (b.out){                                                      // the missed ball keeps flying past the side, off the stage
    b.outT += dt;
    var mp = g.miss.pl, msi = mp.si;
    var dd = (b.x - g.vx[msi]) * g.inx[msi] + (b.y - g.vy[msi]) * g.iny[msi];
    if (dd < -CFG.burstD || b.outT > 1.2) burst(g);
    return;
  }
  if (b.fly){                                                      // a freshly lost eye flies in; no collisions until it is inside
    b.flyT += dt; var inside = true;
    for (i = 0; i < n; i++){ if (S[i].col) continue; if ((b.x - g.vx[i]) * g.inx[i] + (b.y - g.vy[i]) * g.iny[i] < b.r + 4){ inside = false; break; } }
    if (inside || b.flyT > 1.5) b.fly = false;
    return;
  }
  var canMiss = g.state === 'play' && !g.miss;
  for (i = 0; i < n; i++){
    if (S[i].col) continue;
    var L = g.len[i]; if (L < 5) continue;
    var rx = b.x - g.vx[i], ry = b.y - g.vy[i];
    var d = rx * g.inx[i] + ry * g.iny[i];
    if (d >= b.r) continue;
    var pr = rx * g.tx[i] + ry * g.ty[i];
    var vn = b.vx * g.inx[i] + b.vy * g.iny[i];
    var pl = S[i].pl;
    if (pl && !pl.out && canMiss){
      var off = pr - pl.t * L, half = CFG.hitW / 2 + b.r * 0.5;
      if (off > -half && off < half){
        if (vn < 0){
          var hn = off / half, A = hn * 0.8, ca = Math.cos(A), sa = Math.sin(A);
          reflect(b, g.inx[i], g.iny[i], vn);
          var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
          var dx = b.vx / sp * 0.5 + (g.inx[i] * ca + g.tx[i] * sa) * 0.5, dy = b.vy / sp * 0.5 + (g.iny[i] * ca + g.ty[i] * sa) * 0.5;
          var c = dx * g.inx[i] + dy * g.iny[i];
          if (c < 0.35){ dx += (0.35 - c) * g.inx[i]; dy += (0.35 - c) * g.iny[i]; }
          var dl = Math.sqrt(dx * dx + dy * dy); dx /= dl; dy /= dl;
          g.speed = Math.min(CFG.maxSpeed, g.speed + CFG.hitAdd);
          pl.jyv -= 2.4; pl.jxv += 1.5; pl.jkv += hn * 2.2;                // jelly squish on impact
          hook('onPaddle', g, pl);
          b.vx = dx * g.speed; b.vy = dy * g.speed;
          b.x += g.inx[i] * (b.r - d); b.y += g.iny[i] * (b.r - d);
        }
        continue;
      }
      if (pr > -b.r && pr < L + b.r && d < -b.r * 1.3){ startMiss(g, pl); return; }
      continue;
    }
    if (vn < 0 && pr > -b.r * 0.5 && pr < L + b.r * 0.5){            // wall (or a side that is already out)
      reflect(b, g.inx[i], g.iny[i], vn); S[i].flash = 1; S[i].hp = pr; hook('onWall', g, null);
      b.x += g.inx[i] * (b.r - d); b.y += g.iny[i] * (b.r - d);
    }
  }
  if (b.x * b.x + b.y * b.y > g.R * g.R * 2.6){ launchCenter(g); }   // safety net: ball escaped through a corner
}

function updateBlink(pl, T){
  for (var i = 0; i < 2; i++){
    var e = pl.bl[i];
    if (T >= e.next){
      e.start = T; e.next = T + 1.8 + Math.random() * 3.8;
      if (Math.random() < 0.65){ var o = pl.bl[1 - i]; if (o.start < T - 0.3){ o.start = T + Math.random() * 0.06; o.next = Math.max(o.next, T + 1.8); } }
    }
  }
}
function blinkAmt(e, T){ var d = T - e.start; return (d >= 0 && d < 0.17) ? Math.sin(Math.PI * d / 0.17) : 0; }

function step(g, dt){
  g.T += dt;
  var i, pl, pend = 0;
  g.rot += CFG.rot * (1 + (8 - g.alive) * 0.06) * dt;
  geom(g, dt, false);
  for (i = 0; i < g.players.length; i++){
    pl = g.players[i];
    if (pl.hurt > 0) pl.hurt -= dt;
    if (pl.out){
      if (pl.stone === 1){ pl.stoneT += dt; if (pl.stoneT >= CFG.stoneT) shatter(g, pl); }
      else if (pl.stone === 2){ pl.shT += dt; if (pl.shT >= CFG.shatterT){ pl.stone = 3; pl.disT = 0; hook('onDissolve', g, pl); } }
      else if (pl.stone === 3){ pl.disT += dt; dissolveStep(g, pl, dt); if (pl.disT >= CFG.disT) removeSide(g, pl); }
      if (pl.stone < 4) pend++;
    } else {
      var L = g.len[pl.si], vel = 0;
      if (L > 1){
        var tm = Math.min(0.5, CFG.hitW / 2 / L), t0 = pl.t;
        pl.t = clamp(pl.t + pl.ctl.axis(pl, g, dt) * pl.speed * dt / L, tm, 1 - tm);
        vel = (pl.t - t0) * L / dt;
      }
      jelly(pl, vel / 520, dt);
    }
    pl.sc = (pl.out ? pl.fade : 1) * (1 + (pl.hurt > 0 ? 0.14 * Math.sin(Math.PI * pl.hurt / 0.45) : 0));
    updateBlink(pl, g.T);
  }
  for (i = 0; i < g.sides.length; i++){ var sdd = g.sides[i]; if (sdd.flash > 0) sdd.flash -= dt * 3.2; if (sdd.dd < 0){ sdd.dis -= dt * 1.6; if (sdd.dis <= 0){ sdd.dis = 0; sdd.dd = 0; } } }
  if (g.alive === 2 && !g.box && pend === 0) toBox(g);
  updateParts(g, dt);
  if (g.toast){ g.toast.t -= dt; if (g.toast.t <= 0) g.toast = null; }
  if (g.miss) missStep(g, dt);
  var b = g.ball;
  if (g.state === 'count'){
    g.cd -= dt;
    if (g.cd <= 0){ g.state = 'play'; launchCenter(g); }
  } else if (b.show){
    if (g.state === 'play' && !g.miss) g.speed = Math.min(CFG.maxSpeed, g.speed + CFG.creep * dt);   // keeps speeding up until the next miss
    var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
    if (Math.abs(sp - g.speed) > 1 && !b.fly && !b.out){ b.vx *= g.speed / sp; b.vy *= g.speed / sp; }
    ballStep(g, dt);
  }
  if (g.state === 'ending'){ g.endT -= dt; if (g.endT <= 0){ g.state = 'over'; g.overAt = g.T; onOver(g); } }
}

/* ---------- drawing ---------- */
function eye(x, y, r, look, cl){
  var ry = r * (1 - cl * 0.92);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x, y, r, ry, 0, 0, TAU); ctx.fill();
  var pr = r * 0.47, px = x + Math.cos(look) * r * 0.3, py = y + Math.sin(look) * r * 0.3 * (1 - cl * 0.6);
  ctx.fillStyle = '#12102e'; ctx.beginPath(); ctx.ellipse(px, py, pr, Math.min(pr, ry * 0.95), 0, 0, TAU); ctx.fill();
  if (cl < 0.5){ ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(px - pr * 0.3, py - pr * 0.35, pr * 0.26, 0, TAU); ctx.fill(); }
}
function pill(x, y, w, h, r){ ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

function render(g, menuMode){
  s = sBase * Math.min(1.45, ZREF / (g.R * 1.05 + 55));
  var i, pl, k = dpr, m = dpr * s;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = '#282466'; ctx.fillRect(0, 0, W, H);
  // world transform
  var wa = m, we = k * cx, wf = k * cy;
  // paddles (behind the arena, peeking out)
  for (i = 0; i < g.players.length; i++){
    pl = g.players[i];
    if (pl.fade <= 0.01) continue;
    var spr = sprites[pl.slot], sc = pl.sc, stP = pl.stone === 1 ? pl.stoneT / CFG.stoneT : 0, shk = 0;
    if (stP > 0.7) shk = Math.sin(g.T * 90) * (stP - 0.7) * 9;
    ctx.globalAlpha = 1;
    ctx.setTransform(wa * pl.tx * sc * (1 + pl.jx), wa * pl.ty * sc * (1 + pl.jx), wa * sc * (pl.tx * pl.jk + pl.ox * (1 + pl.jy)), wa * sc * (pl.ty * pl.jk + pl.oy * (1 + pl.jy)), wa * (pl.px + pl.tx * shk) + we, wa * (pl.py + pl.ty * shk) + wf);
    ctx.drawImage(spr.c, -spr.ox, -spr.oy, spr.uw, spr.uh);
    if (stP > 0){
      var ss = stoneSprites[pl.shape];
      ctx.globalAlpha = Math.min(1, stP * 1.7); ctx.drawImage(ss.c, -ss.ox, -ss.oy, ss.uw, ss.uh); ctx.globalAlpha = 1;
      if (stP > 0.12) drawCracks(pl.shape, Math.min(1, (stP - 0.12) / 0.8));
    }
    if (pl.hurt > 0){ ctx.globalAlpha = 0.55 * pl.hurt / 0.45; ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(spr.c, -spr.ox, -spr.oy, spr.uw, spr.uh); ctx.globalCompositeOperation = 'source-over'; }
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(wa, 0, 0, wa, we, wf);
  // arena
  var n = g.sides.length;
  ctx.fillStyle = '#463c8c'; ctx.beginPath(); ctx.moveTo(g.vx[0], g.vy[0]);
  for (i = 1; i < n; i++) ctx.lineTo(g.vx[i], g.vy[i]);
  ctx.closePath(); ctx.fill();
  // faint rotation hint on the arena floor
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (var q2 = 0; q2 < 2; q2++){
    var ha0 = q2 * Math.PI + 0.35, ha1 = ha0 + 0.95, hrr = g.R * 0.5;
    ctx.beginPath(); ctx.arc(0, 0, hrr, ha0, ha1); ctx.stroke();
    var hx = Math.cos(ha1) * hrr, hy = Math.sin(ha1) * hrr, ht = [-Math.sin(ha1), Math.cos(ha1)], hn = [Math.cos(ha1), Math.sin(ha1)];
    ctx.beginPath(); ctx.moveTo(hx + ht[0] * 20 - hn[0] * 0, hy + ht[1] * 20); ctx.lineTo(hx - hn[0] * 16, hy - hn[1] * 16); ctx.moveTo(hx + ht[0] * 20, hy + ht[1] * 20); ctx.lineTo(hx + hn[0] * 16, hy + hn[1] * 16); ctx.stroke();
  }
  // solid walls: pale rim + hit flash
  ctx.lineCap = 'round';
  for (i = 0; i < n; i++){
    var sd = g.sides[i]; if (sd.col) continue;
    var jn = (i + 1) % n, isWall = !sd.pl || (sd.pl.out && sd.pl.stone >= 2);
    if (isWall && sd.dis < 0.98){
      var d0 = sd.dis * 0.5, d1 = 1 - d0, ax = g.vx[i], ay = g.vy[i], bx = g.vx[jn] - ax, by = g.vy[jn] - ay;
      ctx.strokeStyle = 'rgba(200,190,255,' + (0.5 * (1 - sd.dis * 0.5)).toFixed(2) + ')'; ctx.lineWidth = 7 * (1 - 0.6 * sd.dis);
      ctx.beginPath(); ctx.moveTo(ax + bx * d0, ay + by * d0); ctx.lineTo(ax + bx * d1, ay + by * d1); ctx.stroke();
    }
    if (sd.flash > 0){
      var h0 = clamp(sd.hp - 70, 0, g.len[i]), h1 = clamp(sd.hp + 70, 0, g.len[i]);
      ctx.globalAlpha = Math.min(1, sd.flash); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 11;
      ctx.beginPath(); ctx.moveTo(g.vx[i] + g.tx[i] * h0, g.vy[i] + g.ty[i] * h0); ctx.lineTo(g.vx[i] + g.tx[i] * h1, g.vy[i] + g.ty[i] * h1); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  // corners of a vanishing side glow while they slide together
  for (i = 0; i < n; i++){
    if (!g.sides[i].col) continue;
    var cj = (i + 1) % n, cl = Math.min(1, g.len[i] / 120);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.5 * cl).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(g.vx[i], g.vy[i], 5 + 4 * cl, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(g.vx[cj], g.vy[cj], 5 + 4 * cl, 0, TAU); ctx.fill();
  }
  // eyes on the edge of every shape
  var b = g.ball, lx = b.show ? b.x : 0, ly = b.show ? b.y : 0, er = CFG.eyeR;
  for (i = 0; i < g.players.length; i++){
    pl = g.players[i];
    if (pl.fade <= 0.35 || pl.eyes <= 0) continue;
    var E = PIECES[pl.shape].e2;
    for (var j = 0; j < pl.eyes; j++){
      var p = spot(pl, E[j][0], E[j][1]);
      eye(p.x, p.y, er * pl.sc, Math.atan2(ly - p.y, lx - p.x), blinkAmt(pl.bl[j], g.T));
    }
  }
  // the lost eye comes loose from the border and swells into the new ball
  if (g.miss && g.miss.ph === 2){
    var dm = g.miss, dp = dm.pl, dq = Math.min(1, dm.t / CFG.detachT), de = PIECES[dp.shape].e2[dm.idx];
    var dpos = spot(dp, de[0], de[1] + detachLift(dq));
    var wob = Math.sin(g.T * 70) * 2.2 * (1 - dq);
    eye(dpos.x + dp.tx * wob, dpos.y + dp.ty * wob, er + (CFG.ballR - er) * dq * dq + 3 * Math.sin(Math.PI * dq), Math.atan2(-dpos.y, -dpos.x), 0);
  }
  // burst where the eye popped out
  if (g.pop){
    var pp = g.pop, pk = pp.t / 0.5;
    ctx.globalAlpha = 1 - pk; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5 * (1 - pk) + 1; ctx.beginPath(); ctx.arc(pp.x, pp.y, 14 + pk * 60, 0, TAU); ctx.stroke();
    ctx.strokeStyle = pp.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(pp.x, pp.y, 8 + pk * 38, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
  // ball = an eyeball
  if (b.show && g.state !== 'over'){
    for (i = 1; i < 8; i++){
      var ti = (b.tp - i) & 7;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.20 - i * 0.022).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(b.tr[ti * 2], b.tr[ti * 2 + 1], b.r * (1 - i * 0.07), 0, TAU); ctx.fill();
    }
    if (b.fly){ ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 6 + 10 * Math.max(0, 0.4 - b.flyT), 0, TAU); ctx.stroke(); }
    if (g.T >= b.bl.next){ b.bl.start = g.T; b.bl.next = g.T + 3 + Math.random() * 5; }
    eye(b.x, b.y, b.r, Math.atan2(b.vy, b.vx), blinkAmt(b.bl, g.T));
  } else if (g.state === 'count'){
    var pulse = 1 + 0.08 * Math.sin(g.T * 8);
    eye(0, 0, CFG.ballR * pulse, g.T * 2, blinkAmt(b.bl, g.T));
  }
  drawParts(g);
  // screen space
  ctx.setTransform(k, 0, 0, k, 0, 0);
  var u = ui.u;
  // name tags inside the arena, next to each human's paddle
  ctx.font = '800 ' + (13 * u).toFixed(1) + 'px Oxanium, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (i = 0; i < g.players.length; i++){
    pl = g.players[i];
    if (!pl.human || pl.out) continue;
    var tx = cx + (pl.px - pl.ox * 64) * s, ty = cy + (pl.py - pl.oy * 64) * s, lab = g.multi ? pl.name : 'YOU';
    var tw = ctx.measureText(lab).width + 14 * u;
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; pill(tx - tw / 2, ty - 10 * u, tw, 20 * u, 10 * u); ctx.fill();
    ctx.fillStyle = '#282466'; ctx.fillText(lab, tx, ty + 1);
  }
  // countdown
  if (g.state === 'count' && !menuMode){
    var num = Math.ceil(g.cd / 0.8), fr = (g.cd / 0.8) % 1 || 1;
    ctx.font = '800 ' + (150 * u).toFixed(0) + 'px Oxanium, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.55 * fr).toFixed(2) + ')';
    if (num >= 1 && num <= 3) ctx.fillText(String(num), cx, cy - 150 * s - 10);
  }
  // toast
  if (g.toast && !menuMode){
    ctx.font = '800 ' + (20 * u).toFixed(1) + 'px Oxanium, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var ttw = ctx.measureText(g.toast.text).width + 36 * u, th = 38 * u, tyy = ui.toastY;
    ctx.globalAlpha = Math.min(1, g.toast.t * 2.5);
    ctx.fillStyle = 'rgba(20,16,60,0.85)'; pill(W / 2 - ttw / 2, tyy, ttw, th, th / 2); ctx.fill();
    ctx.fillStyle = g.toast.color; ctx.beginPath(); ctx.arc(W / 2 - ttw / 2 + 18 * u, tyy + th / 2, 6 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(g.toast.text, W / 2 + 8 * u, tyy + th / 2 + 1);
    ctx.globalAlpha = 1;
  }
  // touch hint
  if (EB.Input.touchSeen() === false && !menuMode && 'ontouchstart' in window && g.human && g.T < 8){
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = '700 ' + (14 * u) + 'px Oxanium, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('touch left / right half of the screen to move', W / 2, ui.hintY);
  }
  // player chips (beside the arena, never over it)
  var nP = g.players.length;
  ctx.font = '800 ' + (16 * u).toFixed(1) + 'px Oxanium, sans-serif'; ctx.textBaseline = 'middle';
  for (i = 0; i < nP; i++){
    pl = g.players[i]; var cr = ui.chips[i]; if (!cr) continue;
    var ch = cr.h;
    ctx.globalAlpha = pl.out ? 0.3 : 1;
    ctx.fillStyle = pl.color; pill(cr.x, cr.y, cr.w, ch, ch / 2); ctx.fill();
    if (pl.human){ ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * u; ctx.stroke(); }
    ctx.fillStyle = DARKTXT[pl.slot] ? '#1a1640' : '#fff'; ctx.textAlign = 'left';
    ctx.fillText(pl.name, cr.x + ch * 0.5, cr.y + ch / 2 + 1);
    for (var e = 0; e < 2; e++){
      var ex = cr.x + cr.w - ch * 0.5 - (1 - e) * ch * 0.5 - ch * 0.05, ey = cr.y + ch / 2;
      ctx.beginPath(); ctx.arc(ex, ey, ch * 0.19, 0, TAU);
      if (e < pl.eyes){ ctx.fillStyle = '#fff'; ctx.fill(); ctx.fillStyle = '#12102e'; ctx.beginPath(); ctx.arc(ex, ey, ch * 0.09, 0, TAU); ctx.fill(); }
      else { ctx.strokeStyle = DARKTXT[pl.slot] ? 'rgba(26,22,64,0.5)' : 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.stroke(); }
    }
  }
  ctx.globalAlpha = 1;
}

/* ---------- screens / flow ---------- */
var game = null, mode = 'menu', attractRestartAt = 0, overAt = 0, lastMulti = false;
var lobbyEl = $('lobby'), MAXH = EB.Input.MAX_HUMANS, joined = [], pressT = [], holdShown = [], slotEls = [];
function setClass(el, cls, on){ if (on) el.classList.add(cls); else el.classList.remove(cls); }
function show(el, on){ setClass(el, 'hide', !on); }
function attract(){ game = EB.game = newMatch({total:6, human:false, diff:'normal', attract:true}); layout(); buildSprites(); }
function showMenu(){
  mode = 'menu'; EB.Input.releaseAll(); EB.Input.setSolo(true);
  show(menuEl, true); show(lobbyEl, false); show(overEl, false); setClass(canvas, 'dim', true); show($('menuBtn'), false);
  attract(); syncMenu();
}
function showLobby(){
  mode = 'lobby'; EB.Input.releaseAll(); EB.Input.setSolo(false); resetLR();
  show(menuEl, false); show(lobbyEl, true); show(overEl, false); setClass(canvas, 'dim', true); show($('menuBtn'), false);
  if (!game || !game.attract) attract();
  renderLobby();
}
function humanList(){ var a = []; for (var i = 0; i < MAXH; i++) if (joined[i]) a.push(i); return a; }
function seatList(humans, total){
  var seats = [], i, sl;
  for (i = 0; i < humans.length; i++) seats.push({slot:humans[i], human:true});
  for (sl = 0; sl < 8 && seats.length < total; sl++) if (humans.indexOf(sl) < 0) seats.push({slot:sl, human:false});
  seats.sort(function(a, b){ return a.slot - b.slot; });
  return seats;
}
function playStart(g, multi){
  lastMulti = multi; mode = 'play'; EB.Input.releaseAll();
  game = EB.game = g;
  show(menuEl, false); show(lobbyEl, false); show(overEl, false); setClass(canvas, 'dim', false); show($('menuBtn'), true);
  layout(); buildSprites();
}
function startSolo(){
  var seats = [{slot:0, human:!DEMO}], i;
  for (i = 1; i <= prefs.bots; i++) seats.push({slot:i, human:false});
  EB.Input.setSolo(true);
  playStart(newMatch({seats:seats, diff:prefs.diff}), false);
}
function startMulti(){
  var hs = humanList(); if (!hs.length) return;
  var total = Math.max(2, prefs.seats, hs.length);
  EB.Input.setSolo(false);
  playStart(newMatch({seats:seatList(hs, total), diff:prefs.diff, multi:true}), true);
}
function onOver(g){
  if (g.attract){ attractRestartAt = g.T + 2.5; return; }
  mode = 'over'; overAt = performance.now();
  var list = $('overList'); list.innerHTML = '';
  var rows = [g.winner].concat(g.order.slice().reverse()), i;
  for (i = 0; i < rows.length; i++){
    var p = rows[i], li = document.createElement('li');
    li.innerHTML = '<span class="pl">' + (i + 1) + (i === 0 ? 'st' : (i === 1 ? 'nd' : (i === 2 ? 'rd' : 'th'))) + '</span><span class="dot" style="background:' + p.color + '"></span><span class="nm">' + p.name + (p.human && g.multi ? ' (human)' : '') + '</span>';
    list.appendChild(li);
  }
  var w = g.winner;
  $('overTitle').textContent = g.multi ? w.name.toUpperCase() + ' WINS' : (w.human ? 'YOU WIN!' : w.name.toUpperCase() + ' WINS');
  $('overTitle').style.color = w.color;
  $('overSub').textContent = g.multi ? (w.human ? 'Last eye standing!' : 'The bots took it.') : (w.human ? 'Last eye standing.' : (g.human ? 'Better luck next time.' : 'Bots only match.'));
  $('againBtn').textContent = g.multi ? 'BACK TO LOBBY' : 'PLAY AGAIN';
  $('overHelp').innerHTML = g.multi ? 'Any joined player: <b>&larr;</b> / <b>&rarr;</b> or action button = back to the lobby (same players kept)' : '<b>&larr;</b> / <b>&rarr;</b>, Space or Enter = play again';
  show(overEl, true);
}
function overAgain(){ if (lastMulti) showLobby(); else startSolo(); }

/* menu */
function syncMenu(){
  $('botsVal').textContent = prefs.bots; $('seatsVal').textContent = prefs.seats;
  var bs = document.querySelectorAll('.diff button'), i;
  for (i = 0; i < bs.length; i++) setClass(bs[i], 'on', bs[i].getAttribute('data-diff') === prefs.diff);
  setClass($('modeSolo'), 'on', prefs.mode === 'solo'); setClass($('modeMulti'), 'on', prefs.mode === 'multi');
  show($('rowBots'), prefs.mode === 'solo'); show($('helpSolo'), prefs.mode === 'solo'); show($('helpMulti'), prefs.mode === 'multi');
  $('startBtn').textContent = prefs.mode === 'solo' ? 'PLAY' : 'OPEN LOBBY';
  if (mode === 'lobby') renderLobby();
}
function setBots(v){ prefs.bots = clamp(v, 1, 7); savePrefs(); syncMenu(); }
function setDiff(d){ if (EB.DIFF[d]){ prefs.diff = d; savePrefs(); syncMenu(); } }
function setMode(m){ prefs.mode = m; savePrefs(); syncMenu(); }
function setSeats(v){ prefs.seats = clamp(v, Math.max(2, humanList().length), 8); savePrefs(); syncMenu(); }
function primary(){ if (prefs.mode === 'solo') startSolo(); else showLobby(); }
$('botsDown').onclick = function(){ setBots(prefs.bots - 1); };
$('botsUp').onclick = function(){ setBots(prefs.bots + 1); };
$('seatsDown').onclick = function(){ setSeats(prefs.seats - 1); };
$('seatsUp').onclick = function(){ setSeats(prefs.seats + 1); };
var dbs = document.querySelectorAll('.diff button');
for (var di = 0; di < dbs.length; di++) dbs[di].onclick = function(){ setDiff(this.getAttribute('data-diff')); };
$('modeSolo').onclick = function(){ setMode('solo'); };
$('modeMulti').onclick = function(){ setMode('multi'); };
$('startBtn').onclick = primary;
$('lobbyStart').onclick = startMulti;
$('againBtn').onclick = overAgain;
$('menuBtn').onclick = function(){ if (lastMulti) showLobby(); else showMenu(); };

/* lobby */
function keyLabel(c){
  var m = {ArrowLeft:'\u2190', ArrowRight:'\u2192', Space:'Space', Enter:'Enter', Numpad0:'Num 0', Numpad4:'Num 4', Numpad6:'Num 6'};
  if (m[c]) return m[c];
  return c.replace('Key', '').replace('Digit', '');
}
(function buildSlots(){
  var box = $('slots'), K = EB.Input.KEYMAP;
  for (var i = 0; i < MAXH; i++){
    joined.push(false); pressT.push(null); holdShown.push(0);
    var el = document.createElement('div'); el.className = 'slot'; el.setAttribute('data-s', i);
    el.innerHTML = '<div class="sn">P' + (i + 1) + '</div><div class="ss"></div><div class="sk">' + keyLabel(K[i].left[0]) + ' / ' + keyLabel(K[i].right[0]) + ' join<br>hold both = start</div><div class="hold"><i></i></div>';
    el.onclick = (function(n){ return function(){ if (joined[n]) leave(n); else join(n); }; })(i);
    box.appendChild(el); slotEls.push(el);
  }
})();
function join(sl){ if (joined[sl]) return; joined[sl] = true; pressT[sl] = null; if (prefs.seats < humanList().length) prefs.seats = humanList().length; renderLobby(); hook('onJoin', game, sl); }
function leave(sl){ if (!joined[sl]) return; joined[sl] = false; pressT[sl] = null; renderLobby(); }
function renderLobby(){
  var K = EB.Input.KEYMAP, n = 0, i;
  for (i = 0; i < MAXH; i++){
    var el = slotEls[i], on = joined[i]; if (on) n++;
    setClass(el, 'on', on);
    el.style.background = on ? COLORS[i] : ''; el.style.color = on ? (DARKTXT[i] ? '#1a1640' : '#fff') : '';
    el.querySelector('.ss').textContent = on ? '\u2713 Ready' : 'Press ' + keyLabel(K[i].left[0]) + ' or ' + keyLabel(K[i].right[0]);
  }
  var seats = Math.max(2, prefs.seats, n);
  $('seatsVal').textContent = seats;
  $('lobbyCount').textContent = n + (n === 1 ? ' human' : ' humans') + ' + ' + (seats - n) + (seats - n === 1 ? ' bot' : ' bots');
  $('lobbyStart').disabled = n < 1;
}
var lr = [];
for (var li = 0; li < MAXH; li++) lr.push({l:null, r:null, joinHeld:false, bothAt:null, leftAt:null});
var menuBothAt = null;
function slotHeld(sl, role){ var m = EB.Input.KEYMAP[sl], list = m[role]; for (var i = 0; i < list.length; i++) if (EB.Input.isHeld(list[i])) return true; return false; }
function anyBoth(){ for (var i = 0; i < MAXH; i++) if (slotHeld(i, 'left') && slotHeld(i, 'right')) return true; return false; }
function resetLR(){ for (var i = 0; i < MAXH; i++){ lr[i].l = lr[i].r = null; lr[i].bothAt = lr[i].leftAt = null; lr[i].joinHeld = false; } menuBothAt = null; }
function lobbyTick(){
  var now = performance.now();
  for (var i = 0; i < MAXH; i++){
    var prog = 0, st = lr[i];
    if (joined[i] && pressT[i] !== null && EB.Input.isHeld(EB.Input.KEYMAP[i].act[0])){
      prog = (now - pressT[i]) / 1000;
      if (prog >= 1){ pressT[i] = null; startMulti(); return; }
    }
    // left/right-only: hold BOTH for 1 s = start; hold LEFT alone for 2 s = leave
    if (joined[i]){
      var L = slotHeld(i, 'left'), R = slotHeld(i, 'right');
      if (L && R){ st.leftAt = null; if (st.bothAt === null) st.bothAt = now; var pb = (now - st.bothAt) / 1000; prog = Math.max(prog, pb); if (pb >= 1){ resetLR(); startMulti(); return; } }
      else { st.bothAt = null;
        if (L && !st.joinHeld){ if (st.leftAt === null) st.leftAt = now; var pl2 = (now - st.leftAt) / 2000; prog = Math.max(prog, pl2); if (pl2 >= 1){ st.leftAt = null; st.joinHeld = true; leave(i); } }
        else st.leftAt = null; }
    }
    if (Math.abs(prog - holdShown[i]) > 0.02 || (prog === 0 && holdShown[i] !== 0)){ holdShown[i] = prog; slotEls[i].querySelector('.hold i').style.width = (prog * 100).toFixed(0) + '%'; }
  }
}
function menuTick(){
  if (mode !== 'menu'){ menuBothAt = null; return; }
  if (anyBoth()){ if (menuBothAt === null) menuBothAt = performance.now(); else if (performance.now() - menuBothAt > 1000){ menuBothAt = null; showLobby(); } }
  else menuBothAt = null;
}
EB.Input.onKey(function(code){
  var now = performance.now(), info;
  if (mode === 'menu'){ if (EB.Input.isActionKey(code) === 0) primary(); return; }
  if (mode === 'over'){
    if (now - overAt < 700) return;
    info = EB.Input.keyInfo(code);
    if (lastMulti){
      if (info && joined[info.slot] && (info.role === 'act' || info.role === 'left' || info.role === 'right')) showLobby();
    } else if (EB.Input.isActionKey(code) === 0 || (info && info.role !== 'act')) startSolo();
    return;
  }
  if (mode === 'lobby'){
    info = EB.Input.keyInfo(code); if (!info) return;
    var st = lr[info.slot];
    if (info.role === 'left' || info.role === 'right'){
      if (info.role === 'left') st.l = now; else st.r = now;
      if (!joined[info.slot]){ join(info.slot); st.joinHeld = true; }
    } else if (info.role === 'act'){ if (!joined[info.slot]) join(info.slot); else pressT[info.slot] = now; }
  }
});
EB.Input.onKeyUp(function(code){
  if (mode !== 'lobby') return;
  var info = EB.Input.keyInfo(code);
  if (!info) return;
  var st = lr[info.slot];
  if (info.role === 'act' && pressT[info.slot] !== null){
    if (performance.now() - pressT[info.slot] < 600) leave(info.slot);
    pressT[info.slot] = null;
  }
  if (info.role === 'left' || info.role === 'right'){
    if (info.role === 'left') st.l = null; else st.r = null;
    if (st.l === null && st.r === null) st.joinHeld = false;
  }
});
window.addEventListener('keydown', function(e){
  var k = e.code || e.key;
  if (k === 'Escape' || k === 'Backspace'){
    if (mode === 'menu' || mode === 'over') location.href = 'index.html'; else if (mode === 'lobby') showMenu(); else if (lastMulti) showLobby(); else showMenu();
    e.preventDefault(); return;
  }
  var ds = ['easy', 'normal', 'hard'], ix = ds.indexOf(prefs.diff);
  if (mode === 'menu'){
    if (k === 'Tab'){ setMode(prefs.mode === 'solo' ? 'multi' : 'solo'); e.preventDefault(); }
    else if (prefs.mode === 'solo' && k === 'ArrowUp') setBots(prefs.bots + 1);
    else if (prefs.mode === 'solo' && k === 'ArrowDown') setBots(prefs.bots - 1);
    else if (k === 'ArrowLeft' || k === 'ArrowRight') setDiff(ds[clamp(ix + (k === 'ArrowRight' ? 1 : -1), 0, 2)]);
    else if (prefs.mode === 'solo' && k.indexOf('Digit') === 0){ var d = parseInt(k.charAt(5), 10); if (d >= 1 && d <= 7) setBots(d); }
  } else if (mode === 'lobby'){
    if (k === 'ArrowUp') setSeats(prefs.seats + 1); else if (k === 'ArrowDown') setSeats(prefs.seats - 1);
    else if (k === 'PageUp' || k === 'PageDown') setDiff(ds[clamp(ix + (k === 'PageDown' ? 1 : -1), 0, 2)]);
    else if (k.indexOf('Digit') === 0){ var d2 = parseInt(k.charAt(5), 10); if (d2 >= 2 && d2 <= 8) setSeats(d2); }
  }
});

/* ---------- main loop ---------- */
var last = 0, acc = 0;
EB.perf = {frames:0, ms:0};
EB.hooks = {};
(function(){ var S = EB.Sound; if (!S) return; function live(g){ return g && !g.attract; }
  EB.hooks.onWall = function(g){ if (live(g)) S.wall(g.speed); };
  EB.hooks.onPaddle = function(g){ if (live(g)) S.paddle(g.speed); };
  EB.hooks.onBurst = function(g){ if (live(g)) S.miss(); };
  EB.hooks.onShatter = function(g){ if (live(g)){ S.crash(); if (S.duck) S.duck(); } };
  EB.hooks.onDissolve = function(g){ if (live(g)) S.crumble(); };
  EB.hooks.onJoin = function(){ S.join(); };
})();
EB.paused = false;
EB.getState = function(){ return game ? game.state : 'none'; };
function frame(t){
  requestAnimationFrame(frame);
  var dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (!(dt > 0)) return;
  var t0 = performance.now();
  if (!EB.paused){
    acc += dt * timeScale;
    var guard = 0;
    while (acc >= STEP && guard++ < 120){ step(game, STEP); acc -= STEP; }
    if (acc > STEP * 4) acc = 0;
  }
  if ((mode === 'menu' || mode === 'lobby') && game.state === 'over' && game.T >= attractRestartAt) attract();
  if (mode === 'lobby') lobbyTick();
  menuTick();
  render(game, mode === 'menu' || mode === 'lobby');
  if (EB.Sound && EB.Sound.setScene) EB.Sound.setScene(mode === 'play' ? (game.state === 'ending' ? 'over' : 'play') : mode, game.alive);
  EB.perf.frames++; EB.perf.ms += performance.now() - t0;
}
window.addEventListener('resize', resize);
resize();
EB.layout = function(){ return {s:s, cx:cx, cy:cy, W:W, H:H, ext:ZREF, chips:ui.chips}; };
if (DEMO){ setBots(prefs.bots); startSolo(); } else showMenu();
requestAnimationFrame(frame);
})();
