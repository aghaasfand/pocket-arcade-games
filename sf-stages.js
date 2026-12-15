/* Stick Fight stages: art (adapted from the approved mockups) + platform layout.
   World is 1920x1080 logical pixels. Platform: {x, y, w, oneWay, drift:{ax,ay,sx,sy,px,py}, deck:bool}
   x,y = top-left of the standing surface at rest. Moving platforms expose .cx/.cy each step. */
(function(){
'use strict';
var SF = window.SF = window.SF || {};
function rr(g, x, y, w, h, r, c){
  r = Math.min(r, w / 2, h / 2); g.fillStyle = c; g.beginPath(); g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath(); g.fill();
}
function sky(g, W, H, a, b){ var s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, a); s.addColorStop(1, b); g.fillStyle = s; g.fillRect(0, 0, W, H); }
function arrow(g, x1, y1, x2, y2, c){ g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 4; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); var a = Math.atan2(y2 - y1, x2 - x1); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - 14 * Math.cos(a - .4), y2 - 14 * Math.sin(a - .4)); g.lineTo(x2 - 14 * Math.cos(a + .4), y2 - 14 * Math.sin(a + .4)); g.closePath(); g.fill(); }

var stages = [];

/* ---- Rooftop ---- */
stages.push({
  id: 'rooftop', name: 'Rooftop', twist: 'Classic flat roof, thin platforms',
  plats: [
    {x: 250, y: 780, w: 1420, oneWay: false},
    {x: 470, y: 570, w: 320, oneWay: true},
    {x: 1130, y: 540, w: 320, oneWay: true}
  ],
  draw: function(g, W, H, t, st){
    sky(g, W, H, '#1b1848', '#3a2f7e');
    g.fillStyle = 'rgba(255,255,255,.55)'; for (var i = 0; i < 60; i++) g.fillRect((i * 283) % W, (i * 97) % 420, 3, 3);
    g.fillStyle = '#f4efff'; g.beginPath(); g.arc(1620, 150, 46, 0, 7); g.fill(); g.fillStyle = '#2c2868'; g.beginPath(); g.arc(1602, 138, 40, 0, 7); g.fill();
    g.fillStyle = '#221e58'; var bx = -20; while (bx < W){ var w = 80 + (bx * 7) % 110, h = 140 + (bx * 13) % 230; g.fillRect(bx, 800 - h, w, H);
      g.fillStyle = 'rgba(255,238,0,.22)'; for (var yy = 810 - h; yy < 770; yy += 34) for (var xx = bx + 14; xx < bx + w - 14; xx += 30) if (((xx + yy) / 2) % 3 < 1.6) g.fillRect(xx, yy, 12, 16);
      g.fillStyle = '#221e58'; bx += w + 18; }
    // main roof
    g.fillStyle = '#463c8c'; g.fillRect(250, 780, 1420, H - 780); g.fillStyle = '#6a5fc4'; g.fillRect(256, 780, 1408, 8);
    g.fillStyle = '#3a3478'; g.fillRect(300, 700, 90, 80); g.fillStyle = '#2c2860'; g.fillRect(290, 686, 110, 16);
    g.fillStyle = '#3a3478'; g.fillRect(1520, 726, 110, 54);
    var p1 = st.plats[1], p2 = st.plats[2];
    rr(g, p1.cx, p1.cy, p1.w, 16, 8, '#8f86e0'); rr(g, p2.cx, p2.cy, p2.w, 16, 8, '#8f86e0');
  }
});

/* ---- Floating Islands (drifting) ---- */
stages.push({
  id: 'islands', name: 'Floating Islands', twist: 'Islands drift around',
  plats: [
    {x: 230, y: 720, w: 520, oneWay: true, drift: {ax: 70, sx: 0.35, px: 0}},
    {x: 1170, y: 700, w: 520, oneWay: true, drift: {ax: 70, sx: 0.35, px: Math.PI}},
    {x: 710, y: 470, w: 500, oneWay: true, drift: {ay: 50, sy: 0.5, py: 0}},
    {x: 760, y: 880, w: 400, oneWay: true, drift: {ax: 90, sx: 0.28, px: 1.5}}
  ],
  draw: function(g, W, H, t, st){
    sky(g, W, H, '#3b7bd6', '#9fd3ff');
    g.fillStyle = 'rgba(255,255,255,.8)'; [[.12, .18], [.85, .14], [.5, .12], [.3, .36]].forEach(function(p){ g.beginPath(); g.ellipse(p[0] * W + Math.sin(t * 0.1 + p[0] * 9) * 30, p[1] * H, W * .07, H * .035, 0, 0, 7); g.fill(); });
    for (var i = 0; i < st.plats.length; i++){
      var p = st.plats[i], x = p.cx, y = p.cy, w = p.w;
      g.fillStyle = '#8a5a28'; g.beginPath(); g.moveTo(x, y + 10); g.lineTo(x + w, y + 10); g.lineTo(x + w * .72, y + 120); g.lineTo(x + w * .4, y + 160); g.lineTo(x + w * .22, y + 110); g.closePath(); g.fill();
      g.fillStyle = '#6d4520'; g.beginPath(); g.moveTo(x + w * .4, y + 160); g.lineTo(x + w * .72, y + 120); g.lineTo(x + w * .6, y + 90); g.closePath(); g.fill();
      g.fillStyle = '#4caf50'; g.beginPath(); g.ellipse(x + w / 2, y + 8, w / 2 + 6, 20, 0, 0, 7); g.fill();
      g.fillStyle = '#6fd36f'; g.fillRect(x + 6, y, w - 12, 6);
    }
  }
});

/* ---- Pirate Ship (rocking deck) ---- */
stages.push({
  id: 'pirate', name: 'Pirate Ship', twist: 'Deck rocks side to side',
  rock: {amp: 0.075, speed: 0.55, px: 960, py: 760},
  plats: [
    {x: 250, y: 760, w: 1420, oneWay: false, deck: true},
    {x: 420, y: 560, w: 300, oneWay: true, deck: true},
    {x: 1210, y: 560, w: 300, oneWay: true, deck: true}
  ],
  draw: function(g, W, H, t, st){
    sky(g, W, H, '#2a6fb5', '#8fd0f0');
    g.fillStyle = 'rgba(255,255,255,.85)'; [[.15, .17], [.62, .12], [.86, .24]].forEach(function(p){ g.beginPath(); g.ellipse(p[0] * W, p[1] * H, 130, 36, 0, 0, 7); g.ellipse(p[0] * W + 80, p[1] * H + 8, 90, 28, 0, 0, 7); g.fill(); });
    var a = st.angle, R = st.rock;
    // crow's nest + mast drawn in the rocking frame, behind fighters' upper area
    g.save(); g.translate(R.px, R.py); g.rotate(a);
    // hull
    g.fillStyle = '#8a5a28'; g.beginPath(); g.moveTo(-760, 0); g.lineTo(760, 0); g.lineTo(640, 250); g.lineTo(-640, 250); g.closePath(); g.fill();
    g.strokeStyle = '#6b431c'; g.lineWidth = 4; for (var k = 1; k < 4; k++){ g.beginPath(); g.moveTo(-750 + k * 8, k * 55); g.lineTo(750 - k * 8, k * 55); g.stroke(); }
    g.fillStyle = '#c98a45'; g.fillRect(-760, -14, 1520, 16);
    // mast and sail
    g.fillStyle = '#5a3a18'; g.fillRect(-14, -560, 28, 550);
    g.fillStyle = '#f4efe0'; g.beginPath(); g.moveTo(20, -540); g.quadraticCurveTo(250, -350, 20, -130); g.closePath(); g.fill();
    g.fillStyle = '#efe6cf'; g.beginPath(); g.moveTo(-20, -540); g.quadraticCurveTo(-220, -360, -20, -150); g.closePath(); g.fill();
    g.fillStyle = '#1a1640'; g.fillRect(14, -560, 90, 50);
    // crow's nest platforms (thin)
    g.fillStyle = '#a8703a'; g.fillRect(-545, -200, 305, 14); g.fillRect(250, -200, 305, 14);
    g.restore();
    // sea in front of hull bottom
    g.fillStyle = '#1f5fa0'; g.beginPath(); g.moveTo(0, 900); for (var x = 0; x <= W; x += 20) g.lineTo(x, 900 + Math.sin(x / 60 + t * 1.5) * 14); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 4; g.beginPath(); for (x = 0; x <= W; x += 20){ var y = 950 + Math.sin(x / 70 - t * 1.2) * 10; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
  }
});

SF.Stages = {
  list: stages,
  /** fresh copy with runtime fields */
  make: function(i){
    var s = stages[i], c = {id: s.id, name: s.name, twist: s.twist, draw: s.draw, rock: s.rock || null, angle: 0, pangle: 0, plats: []};
    for (var k = 0; k < s.plats.length; k++){
      var p = s.plats[k], q = {x: p.x, y: p.y, w: p.w, oneWay: p.oneWay, drift: p.drift || null, deck: !!p.deck, cx: p.x, cy: p.y, pcx: p.x, pcy: p.y, dx: 0, dy: 0, idx: k};
      c.plats.push(q);
    }
    return c;
  },
  update: function(st, t){
    var k, p;
    st.pangle = st.angle;
    if (st.rock) st.angle = Math.sin(t * st.rock.speed) * st.rock.amp;
    var ca = Math.cos(st.angle), sa = Math.sin(st.angle);
    for (k = 0; k < st.plats.length; k++){
      p = st.plats[k]; p.pcx = p.cx; p.pcy = p.cy;
      var nx = p.x, ny = p.y;
      if (p.drift){
        var d = p.drift;
        if (d.ax) nx += Math.sin(t * d.sx + (d.px || 0)) * d.ax;
        if (d.ay) ny += Math.sin(t * d.sy + (d.py || 0)) * d.ay;
      }
      if (p.deck && st.rock){
        // rotate the platform's left-top corner around the rock pivot
        var ox = p.x - st.rock.px, oy = p.y - st.rock.py;
        nx = st.rock.px + ox * ca - oy * sa; ny = st.rock.py + ox * sa + oy * ca;
      }
      p.cx = nx; p.cy = ny; p.dx = p.cx - p.pcx; p.dy = p.cy - p.pcy;
    }
  },
  /** surface height of platform p at world x (uses interpolated angle) */
  surfY: function(st, p, x, ang){
    if (p.deck && st.rock) return p.cy + (x - p.cx) * Math.tan(ang == null ? st.angle : ang);
    return p.cy;
  },
  rr: rr, arrow: arrow
};
})();
