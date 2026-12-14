/* Eyeball bots: look where the ball will arrive on their own side, with a reaction delay, aiming error and a speed limit. */
(function(){
'use strict';
var EB = window.EB = window.EB || {};
var DIFF = {
  easy:   {react:0.45, err:100, spd:300, lapse:0.18},
  normal: {react:0.26, err:62, spd:430, lapse:0.09},
  hard:   {react:0.15, err:44, spd:500, lapse:0.06}
};
EB.DIFF = DIFF;
EB.Bot = function(diff){
  this.P = DIFF[diff] || DIFF.normal;
  this.speed = this.P.spd;
  this.next = 0.15 + Math.random() * this.P.react;
  this.tt = 0.5;
  this.isHuman = false;
};
/* Follow the ball through bounces off solid walls; this.pc: 0 = no idea, 1 = it will reach my side at this.pv (units), 2 = another player's side comes first */
EB.Bot.prototype.predict = function(pl, g){
  var b = g.ball, x = b.x, y = b.y, vx = b.vx, vy = b.vy, S = g.sides, n = S.length, me = pl.si, k, i;
  this.pc = 0;
  for (k = 0; k < 5; k++){
    var best = 1e9, bi = -1, bpr = 0;
    for (i = 0; i < n; i++){
      if (S[i].col) continue;
      var rx = x - g.vx[i], ry = y - g.vy[i], d = rx * g.inx[i] + ry * g.iny[i], vn = vx * g.inx[i] + vy * g.iny[i];
      if (vn >= -1e-3 || d < -2) continue;
      var t = d / -vn, pr = (rx + vx * t) * g.tx[i] + (ry + vy * t) * g.ty[i];
      if (pr < -10 || pr > g.len[i] + 10) continue;
      if (t < best){ best = t; bi = i; bpr = pr; }
    }
    if (bi < 0) return;
    if (bi === me){ this.pc = 1; this.pv = bpr; return; }
    var sd = S[bi];
    if (sd.pl && !sd.pl.out){ this.pc = 2; return; }
    x = g.vx[bi] + g.tx[bi] * bpr; y = g.vy[bi] + g.ty[bi] * bpr;
    var vn2 = vx * g.inx[bi] + vy * g.iny[bi]; vx -= 2 * vn2 * g.inx[bi]; vy -= 2 * vn2 * g.iny[bi];
  }
};
EB.Bot.prototype.think = function(pl, g){
  var P = this.P, b = g.ball, i = pl.si, L = g.len[i];
  if (L < 1) return 0.5;
  var half = EB.CFG.hitW / 2 / L, lo = Math.min(0.5, half), hi = 1 - lo;
  if (Math.random() < P.lapse) return this.tt;                    // momentary lapse of attention
  var rx = b.x - g.vx[i], ry = b.y - g.vy[i];
  var d  = rx * g.inx[i] + ry * g.iny[i];                          // distance in front of my side
  var vn = b.vx * g.inx[i] + b.vy * g.iny[i];                      // < 0 means heading to my side
  var target = -9;
  if (b.show && !b.fly && !b.out){
    this.predict(pl, g);
    if (this.pc === 1) target = this.pv / L + (Math.random() * 2 - 1) * P.err / L;
    else if (this.pc === 2 && vn < -20 && d > 0){
      var tm = d / -vn;
      target = ((rx + b.vx * tm) * g.tx[i] + (ry + b.vy * tm) * g.ty[i]) / L + (Math.random() * 2 - 1) * P.err / L;
    }
  }
  if (target === -9){
    var along = (rx * g.tx[i] + ry * g.ty[i]) / L;                              // otherwise drift gently toward the ball
    target = 0.5 + (along - 0.5) * 0.35;
  }
  return Math.max(lo, Math.min(hi, target));
};
EB.Bot.prototype.axis = function(pl, g){
  if (g.T >= this.next){
    this.next = g.T + this.P.react * (0.7 + Math.random() * 0.6);
    this.tt = this.think(pl, g);
  }
  var L = g.len[pl.si]; if (L < 1) return 0;
  var d = (this.tt - pl.t) * L;
  if (d > -8 && d < 8) return 0;
  var a = d / 40; return a > 1 ? 1 : (a < -1 ? -1 : a);
};
})();
