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
