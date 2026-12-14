/* Eyeball - first playable draft (single human vs bots). Plain canvas 2D, no dependencies.
   World units: arena radius ~380, centred on (0,0), drawn through one scale transform. */
(function(){
'use strict';
var EB = window.EB = window.EB || {};
var TAU = Math.PI * 2, STEP = 1 / 120;
var CFG = EB.CFG = {R0:380, Rbase:250, Rstep:26, hitW:130, ballR:19, eyeR:13, base:420, hitAdd:24, maxSpeed:1300, creep:11, rot:0.14};
var COLORS = ['#ff2a2a','#1f3bff','#ffee00','#00a000','#00e5ff','#a0009f','#ff8a1f','#ff4fa3'];
var DARKTXT = [0,0,1,0,1,0,1,0];
var SHAPES = ['box','tri','box','tri','tri','box','tri','box'];
var NAMES = ['Sara','Ali','Zara','Bilal','Hina','Omar','Noor','Hamza'];
var JIT = [0, 0.04, -0.03, 0.02, -0.05, 0.03, -0.02, 0.04];       // lopsided arena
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

var prefs = {bots:3, diff:'normal'};
try { var sp = JSON.parse(localStorage.getItem('eyeball-prefs') || '{}'); if (sp.bots >= 1 && sp.bots <= 7) prefs.bots = sp.bots; if (EB.DIFF[sp.diff]) prefs.diff = sp.diff; } catch (e) {}
if (qs.get('bots')) prefs.bots = clamp(parseInt(qs.get('bots'), 10) || prefs.bots, 1, 7);
if (EB.DIFF[qs.get('diff')]) prefs.diff = qs.get('diff');
function savePrefs(){ try { localStorage.setItem('eyeball-prefs', JSON.stringify(prefs)); } catch (e) {} }

/* ---------- layout ---------- */
var W = 0, H = 0, dpr = 1, s = 1, cx = 0, cy = 0, ui = {u:1, cols:4, rows:2, chipW:100, chipH:40, gap:8, hudH:80};
var sprites = {};
function Rfor(n){ return Math.min(CFG.R0, CFG.Rbase + (Math.max(3, n) - 3) * CFG.Rstep); }
function layout(){
  var n = EB.game ? EB.game.players.length : 8;
  ui.u = clamp(Math.min(W / 1280, H / 720), 0.6, 1.6);
  ui.gap = 8 * ui.u; ui.chipH = 38 * ui.u;
  ui.cols = Math.min(n, Math.max(2, Math.floor((W - 16) / (130 * ui.u + ui.gap))));
  ui.rows = Math.ceil(n / ui.cols);
  ui.chipW = Math.min(200 * ui.u, (W - 16 * ui.u - ui.gap * (ui.cols - 1)) / ui.cols);
  ui.hudH = ui.rows * (ui.chipH + ui.gap) + ui.gap * 2;
  s = Math.min(W, H - ui.hudH) / 1030;
  cx = W / 2; cy = (H - ui.hudH) / 2 + 4;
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
function buildSprites(){
  sprites = {}; var sc = dpr * s;
  for (var i = 0; i < 8; i++) sprites[i] = buildSprite(SHAPES[i], COLORS[i], sc);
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
  var total = o.total, i;
  var g = {T:0, state:'count', cd:2.4, endT:0, rot:0, R:0, speed:CFG.base, players:[], sides:[], order:[], alive:total,
    toast:null, winner:null, attract:!!o.attract, human:!!o.human, overAt:0,
    ball:{x:0, y:0, vx:0, vy:0, fly:false, flyT:0, show:false, r:CFG.ballR, tr:new Float32Array(16), tp:0, tt:0, bl:{start:-9, next:4}},
    vx:new Float32Array(10), vy:new Float32Array(10), tx:new Float32Array(10), ty:new Float32Array(10),
    inx:new Float32Array(10), iny:new Float32Array(10), len:new Float32Array(10)};
  for (i = 0; i < total; i++){
    var human = (i === 0 && o.human);
    var ctl = human ? new EB.Human(0) : new EB.Bot(o.diff);
    g.players.push({slot:i, name:human ? 'You' : NAMES[i], color:COLORS[i], shape:SHAPES[i], eyes:2, out:false, t:0.5, hurt:0, fade:1, sc:1,
      si:i, place:0, ctl:ctl, speed:ctl.speed, human:human,
      bl:[{start:-9, next:0.6 + Math.random() * 3.5}, {start:-9, next:0.6 + Math.random() * 3.5}],
      px:0, py:0, tx:1, ty:0, ox:0, oy:-1});
  }
  function side(p, k){ return {pl:p, phi:0, tgt:0, jit:JIT[k % 8], col:false}; }
  if (total === 2){ g.sides = [side(g.players[0], 0), side(null, 1), side(g.players[1], 2), side(null, 3)]; }
  else for (i = 0; i < total; i++) g.sides.push(side(g.players[i], i));
  g.rot = Math.PI / 2 - Math.PI / g.sides.length;
  g.R = Rfor(g.sides.length);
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
  var f = Math.min(1, dt * 5);
  for (i = 0; i < n; i++){
    var sd = S[i];
    if (snap) sd.phi = sd.tgt; else { sd.phi += (sd.tgt - sd.phi) * f; if (Math.abs(sd.tgt - sd.phi) < 0.0015) sd.phi = sd.tgt; }
  }
  for (i = n - 1; i >= 0; i--) if (S[i].col && S[i].phi === S[i].tgt) S[i].pl.fade = 0, S.splice(i, 1);   // finished collapsing
  n = S.length;
  g.R += (Rfor(active) - g.R) * (snap ? 1 : Math.min(1, dt * 3));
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
function spot(pl, u, v){ var k = pl.sc; spotOut.x = pl.px + (pl.tx * u + pl.ox * v) * k; spotOut.y = pl.py + (pl.ty * u + pl.oy * v) * k; return spotOut; }

/* ---------- game logic ---------- */
function launchCenter(g){
  var b = g.ball, a = Math.random() * TAU;
  b.x = 0; b.y = 0; g.speed = CFG.base; b.vx = Math.cos(a) * g.speed; b.vy = Math.sin(a) * g.speed;
  b.fly = false; b.show = true; resetTrail(b);
}
function resetTrail(b){ for (var i = 0; i < 8; i++){ b.tr[i * 2] = b.x; b.tr[i * 2 + 1] = b.y; } }

function miss(g, pl){
  var P = PIECES[pl.shape], b = g.ball;
  var e = P.e2[pl.eyes === 2 ? 1 : 0];
  var p = spot(pl, e[0], e[1]);
  pl.eyes--; pl.hurt = 0.45;
  b.x = p.x; b.y = p.y;
  var a = Math.atan2(-b.y, -b.x) + (Math.random() - 0.5) * 0.7;
  g.speed = Math.max(CFG.base, g.speed * 0.75);
  b.vx = Math.cos(a) * g.speed; b.vy = Math.sin(a) * g.speed;
  b.fly = true; b.flyT = 0; resetTrail(b);
  g.toast = {text:pl.name + (pl.eyes > 0 ? ' lost an eye!' : ' is out!'), color:pl.color, t:1.8};
  g.lastLossT = g.T; g.pop = {x:b.x, y:b.y, c:pl.color, t:0};
  if (pl.eyes <= 0){
    pl.out = true; pl.outAt = g.T; pl.place = g.alive; g.alive--; g.order.push(pl);
    var active = 0; for (var i = 0; i < g.sides.length; i++) if (!g.sides[i].col) active++;
    if (active > 3) g.sides[pl.si].col = true;                      // side disappears, arena gets one side fewer
    if (g.alive === 1){
      for (i = 0; i < g.players.length; i++) if (!g.players[i].out) g.winner = g.players[i];
      g.winner.place = 1; g.state = 'ending'; g.endT = 1.6;
    }
  }
  if (EB.hooks && EB.hooks.onLoss) EB.hooks.onLoss(g, pl);
}

function reflect(b, nx, ny, vn){ b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
function ballStep(g, dt){
  var b = g.ball, S = g.sides, n = S.length, i;
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.tt += dt; if (b.tt > 0.03){ b.tt = 0; b.tp = (b.tp + 1) & 7; b.tr[b.tp * 2] = b.x; b.tr[b.tp * 2 + 1] = b.y; }
  if (b.fly){                                                      // a freshly lost eye flies in; no collisions until it is inside
    b.flyT += dt; var inside = true;
    for (i = 0; i < n; i++){ if (S[i].col) continue; if ((b.x - g.vx[i]) * g.inx[i] + (b.y - g.vy[i]) * g.iny[i] < b.r + 4){ inside = false; break; } }
    if (inside || b.flyT > 1.5) b.fly = false;
    return;
  }
  var canMiss = g.state === 'play';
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
          b.vx = dx * g.speed; b.vy = dy * g.speed;
          b.x += g.inx[i] * (b.r - d); b.y += g.iny[i] * (b.r - d);
        }
        continue;
      }
      if (pr > -b.r && pr < L + b.r && d < -b.r * 1.3){ miss(g, pl); return; }
      continue;
    }
    if (vn < 0 && pr > -b.r * 0.5 && pr < L + b.r * 0.5){            // wall (or a side that is already out)
      reflect(b, g.inx[i], g.iny[i], vn);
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
  var i, pl;
  g.rot += CFG.rot * (1 + (8 - g.alive) * 0.06) * dt;
  geom(g, dt, false);
  for (i = 0; i < g.players.length; i++){
    pl = g.players[i];
    if (pl.hurt > 0) pl.hurt -= dt;
    if (pl.out){ pl.fade = Math.max(0, pl.fade - dt * 1.6); }
    else {
      var L = g.len[pl.si];
      if (L > 1) pl.t += pl.ctl.axis(pl, g, dt) * pl.speed * dt / L;
    }
    pl.sc = (pl.out ? pl.fade : 1) * (1 + (pl.hurt > 0 ? 0.14 * Math.sin(Math.PI * pl.hurt / 0.45) : 0));
    updateBlink(pl, g.T);
  }
  if (g.pop){ g.pop.t += dt; if (g.pop.t > 0.5) g.pop = null; }
  if (g.toast){ g.toast.t -= dt; if (g.toast.t <= 0) g.toast = null; }
  var b = g.ball;
  if (g.state === 'count'){
    g.cd -= dt;
    if (g.cd <= 0){ g.state = 'play'; launchCenter(g); }
  } else if (b.show){
    if (g.state === 'play') g.speed = Math.min(CFG.maxSpeed, g.speed + CFG.creep * dt);
    var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
    if (Math.abs(sp - g.speed) > 1 && !b.fly){ b.vx *= g.speed / sp; b.vy *= g.speed / sp; }
    ballStep(g, dt);
    if (g.state === 'ending'){ g.endT -= dt; if (g.endT <= 0){ g.state = 'over'; g.overAt = g.T; onOver(g); } }
  }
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
  var i, pl, k = dpr, m = dpr * s;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = '#282466'; ctx.fillRect(0, 0, W, H);
  // rotation hint arcs
  var hr = (CFG.R0 + 125) * s;
  ctx.strokeStyle = 'rgba(160,150,255,0.28)'; ctx.lineWidth = Math.max(2, 5 * s); ctx.lineCap = 'round';
  for (var q = 0; q < 2; q++){
    var a0 = q * Math.PI + 0.5, a1 = a0 + 0.8;
    ctx.beginPath(); ctx.arc(cx, cy, hr, a0, a1); ctx.stroke();
    var hx = cx + Math.cos(a1) * hr, hy = cy + Math.sin(a1) * hr, tdx = -Math.sin(a1), tdy = Math.cos(a1), ar = 14 * s + 3;
    ctx.beginPath(); ctx.moveTo(hx + tdx * ar, hy + tdy * ar);
    ctx.lineTo(hx - tdx * ar * 0.2 + Math.cos(a1) * ar * 0.8, hy - tdy * ar * 0.2 + Math.sin(a1) * ar * 0.8);
    ctx.moveTo(hx + tdx * ar, hy + tdy * ar);
    ctx.lineTo(hx - tdx * ar * 0.2 - Math.cos(a1) * ar * 0.8, hy - tdy * ar * 0.2 - Math.sin(a1) * ar * 0.8); ctx.stroke();
  }
  // world transform
  var wa = m, we = k * cx, wf = k * cy;
  // paddles (behind the arena, peeking out)
  for (i = 0; i < g.players.length; i++){
    pl = g.players[i];
    if (pl.fade <= 0.01 || (pl.out && g.sides[pl.si] === undefined)) continue;
    var spr = sprites[pl.slot], sc = pl.sc;
    ctx.globalAlpha = pl.out ? pl.fade : 1;
    ctx.setTransform(wa * pl.tx * sc, wa * pl.ty * sc, wa * pl.ox * sc, wa * pl.oy * sc, wa * pl.px + we, wa * pl.py + wf);
    ctx.drawImage(spr.c, -spr.ox, -spr.oy, spr.uw, spr.uh);
    if (pl.hurt > 0){ ctx.globalAlpha = 0.55 * pl.hurt / 0.45; ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(spr.c, -spr.ox, -spr.oy, spr.uw, spr.uh); ctx.globalCompositeOperation = 'source-over'; }
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(wa, 0, 0, wa, we, wf);
  // arena
  var n = g.sides.length;
  ctx.fillStyle = '#463c8c'; ctx.beginPath(); ctx.moveTo(g.vx[0], g.vy[0]);
  for (i = 1; i < n; i++) ctx.lineTo(g.vx[i], g.vy[i]);
  ctx.closePath(); ctx.fill();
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
  // screen space
  ctx.setTransform(k, 0, 0, k, 0, 0);
  var u = ui.u;
  // YOU tag
  if (g.human){
    pl = g.players[0];
    if (!pl.out){
      var tx = cx + (pl.px + pl.ox * 140) * s, ty = cy + (pl.py + pl.oy * 140) * s;
      ctx.font = '800 ' + (13 * u).toFixed(1) + 'px Oxanium, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var tw = ctx.measureText('YOU').width + 14 * u;
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; pill(tx - tw / 2, ty - 10 * u, tw, 20 * u, 10 * u); ctx.fill();
      ctx.fillStyle = '#282466'; ctx.fillText('YOU', tx, ty + 1);
    }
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
    var ttw = ctx.measureText(g.toast.text).width + 36 * u, th = 38 * u, tyy = 14 * u;
    ctx.globalAlpha = Math.min(1, g.toast.t * 2.5);
    ctx.fillStyle = 'rgba(20,16,60,0.85)'; pill(W / 2 - ttw / 2, tyy, ttw, th, th / 2); ctx.fill();
    ctx.fillStyle = g.toast.color; ctx.beginPath(); ctx.arc(W / 2 - ttw / 2 + 18 * u, tyy + th / 2, 6 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(g.toast.text, W / 2 + 8 * u, tyy + th / 2 + 1);
    ctx.globalAlpha = 1;
  }
  // touch hint
  if (EB.Input.touchSeen() === false && !menuMode && 'ontouchstart' in window && g.human && g.T < 8){
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = '700 ' + (14 * u) + 'px Oxanium, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('touch left / right half of the screen to move', W / 2, H - ui.hudH - 8);
  }
  // player bar
  var nP = g.players.length, row, col;
  ctx.font = '800 ' + (16 * u).toFixed(1) + 'px Oxanium, sans-serif'; ctx.textBaseline = 'middle';
  var startX = (W - (ui.cols * ui.chipW + (ui.cols - 1) * ui.gap)) / 2;
  for (i = 0; i < nP; i++){
    pl = g.players[i]; row = Math.floor(i / ui.cols); col = i % ui.cols;
    var rowCount = (row === ui.rows - 1) ? nP - row * ui.cols : ui.cols;
    var rx0 = (W - (rowCount * ui.chipW + (rowCount - 1) * ui.gap)) / 2 + col * (ui.chipW + ui.gap);
    var ry0 = H - ui.hudH + ui.gap + row * (ui.chipH + ui.gap);
    ctx.globalAlpha = pl.out ? 0.3 : 1;
    ctx.fillStyle = pl.color; pill(rx0, ry0, ui.chipW, ui.chipH, ui.chipH / 2); ctx.fill();
    if (pl.human){ ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * u; ctx.stroke(); }
    ctx.fillStyle = DARKTXT[pl.slot] ? '#1a1640' : '#fff'; ctx.textAlign = 'left';
    ctx.fillText(pl.name, rx0 + ui.chipH * 0.5, ry0 + ui.chipH / 2 + 1);
    for (var e = 0; e < 2; e++){
      var ex = rx0 + ui.chipW - ui.chipH * 0.5 - (1 - e) * ui.chipH * 0.5 - ui.chipH * 0.05, ey = ry0 + ui.chipH / 2;
      ctx.beginPath(); ctx.arc(ex, ey, ui.chipH * 0.19, 0, TAU);
      if (e < pl.eyes){ ctx.fillStyle = '#fff'; ctx.fill(); ctx.fillStyle = '#12102e'; ctx.beginPath(); ctx.arc(ex, ey, ui.chipH * 0.09, 0, TAU); ctx.fill(); }
      else { ctx.strokeStyle = DARKTXT[pl.slot] ? 'rgba(26,22,64,0.5)' : 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.stroke(); }
    }
  }
  ctx.globalAlpha = 1;
}

/* ---------- screens / flow ---------- */
var game = null, mode = 'menu', demoPending = DEMO, attractRestartAt = 0;
function setClass(el, cls, on){ if (on) el.classList.add(cls); else el.classList.remove(cls); }
function showMenu(){
  mode = 'menu'; EB.Input.releaseAll();
  setClass(menuEl, 'hide', false); setClass(overEl, 'hide', true); setClass(canvas, 'dim', true); setClass($('menuBtn'), 'hide', true);
  game = EB.game = newMatch({total:6, human:false, diff:'normal', attract:true}); layout(); buildSprites();
  syncMenu();
}
function startMatch(){
  var human = !DEMO;
  mode = 'play'; EB.Input.releaseAll();
  game = EB.game = newMatch({total:prefs.bots + 1, human:human, diff:prefs.diff});
  setClass(menuEl, 'hide', true); setClass(overEl, 'hide', true); setClass(canvas, 'dim', false); setClass($('menuBtn'), 'hide', false);
  layout(); buildSprites();
}
function onOver(g){
  if (g.attract){ attractRestartAt = g.T + 2.5; return; }
  mode = 'over';
  var list = $('overList'); list.innerHTML = '';
  var rows = [g.winner].concat(g.order.slice().reverse()), i;
  for (i = 0; i < rows.length; i++){
    var p = rows[i], li = document.createElement('li');
    li.innerHTML = '<span class="pl">' + (i + 1) + (i === 0 ? 'st' : (i === 1 ? 'nd' : (i === 2 ? 'rd' : 'th'))) + '</span><span class="dot" style="background:' + p.color + '"></span><span class="nm">' + p.name + '</span>';
    list.appendChild(li);
  }
  var w = g.winner;
  $('overTitle').textContent = w.human ? 'YOU WIN!' : (g.human ? w.name.toUpperCase() + ' WINS' : w.name.toUpperCase() + ' WINS');
  $('overTitle').style.color = w.color;
  $('overSub').textContent = w.human ? 'Last eye standing.' : (g.human ? 'Better luck next time.' : 'Bots only match.');
  setClass(overEl, 'hide', false);
}
function syncMenu(){
  $('botsVal').textContent = prefs.bots;
  var bs = document.querySelectorAll('#diff button');
  for (var i = 0; i < bs.length; i++) setClass(bs[i], 'on', bs[i].getAttribute('data-diff') === prefs.diff);
}
function setBots(v){ prefs.bots = clamp(v, 1, 7); savePrefs(); syncMenu(); }
function setDiff(d){ if (EB.DIFF[d]){ prefs.diff = d; savePrefs(); syncMenu(); } }
$('botsDown').onclick = function(){ setBots(prefs.bots - 1); };
$('botsUp').onclick = function(){ setBots(prefs.bots + 1); };
var dbs = document.querySelectorAll('#diff button');
for (var di = 0; di < dbs.length; di++) dbs[di].onclick = function(){ setDiff(this.getAttribute('data-diff')); };
$('startBtn').onclick = startMatch;
$('againBtn').onclick = startMatch;
$('menuBtn').onclick = showMenu;

EB.Input.onAction(function(slot){
  if (slot !== 0) return;
  if (mode === 'menu' || mode === 'over') startMatch();
});
window.addEventListener('keydown', function(e){
  var k = e.code || e.key;
  if (k === 'Escape' || k === 'Backspace'){ if (mode === 'menu') location.href = 'index.html'; else if (mode === 'over') location.href = 'index.html'; else showMenu(); e.preventDefault(); return; }
  if (mode === 'menu'){
    if (k === 'ArrowUp') setBots(prefs.bots + 1);
    else if (k === 'ArrowDown') setBots(prefs.bots - 1);
    else if (k === 'ArrowLeft' || k === 'ArrowRight'){
      var ds = ['easy', 'normal', 'hard'], ix = ds.indexOf(prefs.diff) + (k === 'ArrowRight' ? 1 : -1); setDiff(ds[clamp(ix, 0, 2)]);
    } else if (k.indexOf('Digit') === 0){ var d = parseInt(k.charAt(5), 10); if (d >= 1 && d <= 7) setBots(d); }
  }
});

/* ---------- main loop ---------- */
var last = 0, acc = 0;
EB.perf = {frames:0, ms:0};
EB.hooks = {};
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
  if (mode === 'menu' && game.state === 'over' && game.T >= attractRestartAt){
    game = EB.game = newMatch({total:6, human:false, diff:'normal', attract:true}); layout(); buildSprites();
  }
  render(game, mode === 'menu');
  EB.perf.frames++; EB.perf.ms += performance.now() - t0;
}
window.addEventListener('resize', resize);
resize();
if (DEMO){ setBots(prefs.bots); startMatch(); } else showMenu();
requestAnimationFrame(frame);
})();
