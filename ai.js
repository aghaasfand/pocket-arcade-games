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
EB.Bot.prototype.think = function(pl, g){
  var P = this.P, b = g.ball, i = pl.si, L = g.len[i];
  if (L < 1) return 0.5;
  var half = EB.CFG.hitW / 2 / L, lo = Math.min(0.5, half), hi = 1 - lo;
  if (Math.random() < P.lapse) return this.tt;                    // momentary lapse of attention
  var rx = b.x - g.vx[i], ry = b.y - g.vy[i];
  var d  = rx * g.inx[i] + ry * g.iny[i];                          // distance in front of my side
  var vn = b.vx * g.inx[i] + b.vy * g.iny[i];                      // < 0 means heading to my side
  var target;
  if (b.show && !b.fly && vn < -20 && d > 0){
    var tm = d / -vn;
    target = ((rx + b.vx * tm) * g.tx[i] + (ry + b.vy * tm) * g.ty[i]) / L;   // where it will cross my side
    target += (Math.random() * 2 - 1) * P.err / L;                              // aiming error
  } else {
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
