/* Card art for the landing page, drawn in canvas (no image files). */
(function(){
var c = document.getElementById('art'), g = c.getContext('2d'), W = c.width, H = c.height, TAU = Math.PI * 2;
g.fillStyle = '#282466'; g.fillRect(0, 0, W, H);
var cx = W / 2, cy = H / 2, R = 125, n = 6, rot = -0.2, i, j;
var cols = ['#ff2a2a','#1f3bff','#ffee00','#00a000','#00e5ff','#a0009f'], jit = [0, 0.05, -0.04, 0.03, -0.05, 0.04];
function vert(k){ var a = rot + k * TAU / n, r = R * (1 + jit[k % 6]); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }
function paddle(k){
  var A = vert(k), Bv = vert(k + 1), mx = (A[0] + Bv[0]) / 2, my = (A[1] + Bv[1]) / 2, dx = Bv[0] - A[0], dy = Bv[1] - A[1], L = Math.sqrt(dx * dx + dy * dy);
  var tx = dx / L, ty = dy / L, ox = ty, oy = -tx, w = k % 2 ? 78 : 62, h = 34, inw = 20;
  function P(u, v){ return [mx + tx * u + ox * v, my + ty * u + oy * v]; }
  var pts = k % 2 ? [P(-w / 2, -inw), P(w / 2, -inw), P(w * 0.06, h)] : [P(-w / 2, -inw), P(w / 2, -inw), P(w / 2 - 9, h), P(-w / 2 + 12, h)];
  g.fillStyle = cols[k]; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (j = 1; j < pts.length; j++) g.lineTo(pts[j][0], pts[j][1]); g.closePath(); g.fill();
  var p0 = P(-w * 0.25, h - 7), p1 = P(w * 0.2, h - 7), gr = g.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.strokeStyle = gr; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke();
  var e = [P(-12, h - (k % 2 ? 10 : 0)), P(12, h - (k % 2 ? 10 : 0))];
  for (j = 0; j < 2; j++){ g.fillStyle = '#fff'; g.beginPath(); g.arc(e[j][0], e[j][1], 6.5, 0, TAU); g.fill(); g.fillStyle = '#12102e'; g.beginPath(); g.arc(e[j][0] + 1.5, e[j][1] + 1, 3, 0, TAU); g.fill(); }
}
for (i = 0; i < n; i++) paddle(i);
g.fillStyle = '#463c8c'; g.beginPath(); for (i = 0; i < n; i++){ var v = vert(i); if (i) g.lineTo(v[0], v[1]); else g.moveTo(v[0], v[1]); } g.closePath(); g.fill();
// re-draw eyes above arena edge (eyes sit on the border)
for (i = 0; i < n; i++){ g.save(); g.beginPath(); g.rect(0, 0, 0, 0); g.restore(); }
g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + 18, cy - 10, 12, 0, TAU); g.fill();
g.fillStyle = '#12102e'; g.beginPath(); g.arc(cx + 22, cy - 8, 5.5, 0, TAU); g.fill();
})();

/* Stick Fight card art: night rooftop with coloured stick fighters (lines + circles). */
(function(){
var c = document.getElementById('artStick'); if (!c) return;
var g = c.getContext('2d'), W = c.width, H = c.height, i;
var sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#1b1848'); sky.addColorStop(1, '#3a2f7e'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
g.fillStyle = 'rgba(255,255,255,.55)'; for (i = 0; i < 30; i++) g.fillRect((i * 97) % W, (i * 53) % 200, 2, 2);
g.fillStyle = '#f4efff'; g.beginPath(); g.arc(540, 60, 26, 0, 7); g.fill(); g.fillStyle = '#2c2868'; g.beginPath(); g.arc(530, 53, 23, 0, 7); g.fill();
g.fillStyle = '#221e58'; var bx = -10; while (bx < W){ var w = 40 + (bx * 7) % 50, h = 70 + (bx * 13) % 90; g.fillRect(bx, 290 - h, w, H); bx += w + 10; }
g.fillStyle = '#463c8c'; g.fillRect(30, 290, 580, 70); g.fillStyle = '#6a5fc4'; g.fillRect(34, 290, 572, 5);
g.fillStyle = '#8f86e0'; g.fillRect(120, 200, 120, 8); g.fillRect(400, 190, 120, 8);
function stick(x, y, col, pose, face){
  g.save(); g.translate(x, y); g.scale(face, 1); g.lineCap = 'round';
  var P = {idle: [[16, -58], [-14, -58], [12, 0], [-12, 0]], kick: [[-16, -70], [-22, -56], [46, -50], [-10, 0]], guard: [[14, -84], [16, -66], [12, 0], [-14, 0]], hit: [[-22, -84], [-26, -64], [14, -4], [-18, 0]]}[pose];
  for (var pass = 0; pass < 2; pass++){
    g.globalAlpha = pass ? 1 : 0.22; g.strokeStyle = col; g.fillStyle = col; g.lineWidth = pass ? 7 : 13;
    function L(a, b){ g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    L([0, -84], [0, -46]);
    L([0, -84], pose === 'kick' ? [-4, -78] : [10, -64]); L(pose === 'kick' ? [-4, -78] : [10, -64], P[0]);
    L([0, -84], [-8, -66]); L([-8, -66], P[1]);
    L([0, -46], pose === 'kick' ? [26, -46] : [8, -24]); L(pose === 'kick' ? [26, -46] : [8, -24], P[2]);
    L([0, -46], [-8, -24]); L([-8, -24], P[3]);
    g.beginPath(); g.arc(pose === 'hit' ? -10 : 2, pose === 'hit' ? -92 : -97, pass ? 13 : 17, 0, 7); g.fill();
  }
  g.globalAlpha = 1; g.restore();
}
stick(150, 290, '#ff2a2a', 'kick', 1);
stick(225, 290, '#1f6bff', 'hit', -1);
stick(330, 290, '#ffee00', 'guard', -1);
stick(440, 290, '#2fd36b', 'idle', -1);
stick(520, 290, '#00e5ff', 'idle', -1);
g.strokeStyle = '#ffee00'; g.lineWidth = 5; g.lineCap = 'round';
for (i = 0; i < 8; i++){ var a = i * Math.PI / 4; g.beginPath(); g.moveTo(190 + Math.cos(a) * 12, 222 + Math.sin(a) * 12); g.lineTo(190 + Math.cos(a) * 26, 222 + Math.sin(a) * 26); g.stroke(); }
g.fillStyle = '#fff'; g.beginPath(); g.arc(190, 222, 8, 0, 7); g.fill();
})();
