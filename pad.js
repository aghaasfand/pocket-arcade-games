/* pad.js - phone controller for Pocket Arcade Games (UD-9).
   Hub: TV remote (D-pad, OK, Back) or mouse (trackpad, tap = click, scroll strip), toggled on the phone.
   Games: the TV tells the phone which controller to show (eyeball = lr, stickfight = abc). ES5 syntax. */
(function(){
'use strict';
var qs = PALink.qs;
var room = PALink.normRoom(qs.room);
var $ = function(id){ return document.getElementById(id); };
var pid;
try { pid = localStorage.getItem('pag_pid'); } catch (e){}
if (!pid){ pid = PALink.rid(10); try { localStorage.setItem('pag_pid', pid); } catch (e){} }
var style = 'remote';
try { if (localStorage.getItem('pag_style') === 'mouse') style = 'mouse'; } catch (e){}
var game = 'hub', ctrl = 'remote', slot = -1, link = null, connected = false;

function vib(ms){ try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e){} }
function setStatus(s){
  var d = $('dot');
  if (s === 'connected'){ connected = true; d.className = 'dot on'; $('status').textContent = 'ROOM ' + room + ' · CONNECTED'; $('overlay').className = 'overlay'; }
  else { connected = false; d.className = 'dot' + (s === 'connecting' ? '' : ' off'); $('status').textContent = 'ROOM ' + room + ' · ' + (s === 'connecting' ? 'CONNECTING…' : 'RECONNECTING…');
    if (s === 'reconnecting'){ $('ovTitle').textContent = 'Reconnecting…'; $('ovText').textContent = 'Keep the TV on the Pocket Arcade Games page.'; $('overlay').className = 'overlay show'; } }
}
function applyMode(){
  var m = game === 'hub' ? style : ctrl;
  document.body.className = 'm-' + m + (game === 'hub' ? ' hub' : '');
  $('toRemote').className = 'tb' + (style === 'remote' ? ' on' : '');
  $('toMouse').className = 'tb' + (style === 'mouse' ? ' on' : '');
}
function setStyle(s){
  style = s; try { localStorage.setItem('pag_style', s); } catch (e){}
  if (link) link.send({t: 'style', s: s});
  applyMode(); vib(15);
}
$('toRemote').addEventListener('click', function(){ setStyle('remote'); });
$('toMouse').addEventListener('click', function(){ setStyle('mouse'); });

/* ---------- buttons ---------- */
var touchIds = {};   // touch identifier -> element
function btnOf(el){ while (el && el !== document.body){ if (el.getAttribute && el.getAttribute('data-b')) return el; el = el.parentNode; } return null; }
function press(el){ if (el.pressed) return; el.pressed = true; el.className += ' on'; var b = el.getAttribute('data-b'); if (link) link.send({t: 'btn', b: b, d: 1}); vib(12); }
function release(el){ if (!el.pressed) return; el.pressed = false; el.className = el.className.replace(/ on\b/, ''); var b = el.getAttribute('data-b'); if (link) link.send({t: 'btn', b: b, d: 0}); }
function releaseAll(){ var els = document.querySelectorAll('[data-b]'), i; for (i = 0; i < els.length; i++) release(els[i]); }

function onStart(e){
  if (e.changedTouches){
    for (var i = 0; i < e.changedTouches.length; i++){ var t = e.changedTouches[i], el = btnOf(document.elementFromPoint(t.clientX, t.clientY)); if (el){ touchIds[t.identifier] = el; press(el); } }
    if (btnOf(e.target)) e.preventDefault();
  } else { var m = btnOf(e.target); if (m){ press(m); mouseEl = m; e.preventDefault(); } }
}
function onEnd(e){
  if (e.changedTouches){
    for (var i = 0; i < e.changedTouches.length; i++){ var t = e.changedTouches[i], el = touchIds[t.identifier]; if (el){ delete touchIds[t.identifier];
      // keep held if another finger is still on the same button
      var still = false, k; for (k in touchIds) if (touchIds[k] === el) still = true;
      if (!still) release(el); } }
  } else if (mouseEl){ release(mouseEl); mouseEl = null; }
}
function onMove(e){
  if (!e.changedTouches) return;
  for (var i = 0; i < e.changedTouches.length; i++){
    var t = e.changedTouches[i], el = touchIds[t.identifier]; if (!el) continue;
    var over = btnOf(document.elementFromPoint(t.clientX, t.clientY));
    if (over !== el){   // slid off: release; sliding onto another button presses it (rolling thumbs)
      delete touchIds[t.identifier];
      var still = false, k; for (k in touchIds) if (touchIds[k] === el) still = true;
      if (!still) release(el);
      if (over){ touchIds[t.identifier] = over; press(over); }
    }
  }
}
var mouseEl = null;
document.addEventListener('touchstart', onStart, {passive: false});
document.addEventListener('touchend', onEnd, {passive: false});
document.addEventListener('touchcancel', onEnd, {passive: false});
document.addEventListener('touchmove', onMove, {passive: false});
document.addEventListener('mousedown', onStart);
document.addEventListener('mouseup', onEnd);
$('menuBtn').addEventListener('click', function(){ if (link) link.send({t: 'btn', b: 'menu', d: 1}); vib(20); });
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', function(){ if (document.hidden) releaseAll(); });
document.addEventListener('contextmenu', function(e){ e.preventDefault(); });

/* ---------- mouse trackpad ---------- */
var track = $('track'), scrollEl = $('scroll');
var tp = null;   // active trackpad touch {id, x, y, sx, sy, t0, moved}
var pend = {dx: 0, dy: 0}, flushT = null;
function flushMove(){ flushT = null; if ((pend.dx || pend.dy) && link){ link.send({t: 'mv', dx: Math.round(pend.dx * 10) / 10, dy: Math.round(pend.dy * 10) / 10}); } pend.dx = 0; pend.dy = 0; }
function queueMove(dx, dy){ pend.dx += dx; pend.dy += dy; if (!flushT) flushT = setTimeout(flushMove, 25); }
function accel(d){ var a = Math.abs(d); return d * (1.1 + Math.min(a, 30) * 0.08); }
function findTouch(list, id){ for (var i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i]; return null; }
track.addEventListener('touchstart', function(e){
  e.preventDefault();
  if (tp) return;
  var t = e.changedTouches[0];
  tp = {id: t.identifier, x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t0: new Date().getTime(), moved: 0};
  track.className = 'track on';
}, {passive: false});
track.addEventListener('touchmove', function(e){
  e.preventDefault(); if (!tp) return;
  var t = findTouch(e.changedTouches, tp.id) || findTouch(e.touches, tp.id); if (!t) return;
  var dx = t.clientX - tp.x, dy = t.clientY - tp.y; tp.x = t.clientX; tp.y = t.clientY;
  tp.moved += Math.abs(dx) + Math.abs(dy);
  queueMove(accel(dx), accel(dy));
}, {passive: false});
function trackEnd(e){
  if (!tp) return;
  var t = findTouch(e.changedTouches, tp.id); if (!t) return;
  e.preventDefault();
  flushMove();
  if (e.type === 'touchend' && tp.moved < 12 && new Date().getTime() - tp.t0 < 300 && link){ link.send({t: 'click'}); vib(12); }
  tp = null; track.className = 'track';
}
track.addEventListener('touchend', trackEnd, {passive: false});
track.addEventListener('touchcancel', trackEnd, {passive: false});
// desktop mouse on the pad page (testing / laptop)
var mdown = null;
track.addEventListener('mousedown', function(e){ mdown = {x: e.clientX, y: e.clientY, moved: 0, t0: new Date().getTime()}; });
track.addEventListener('mousemove', function(e){ if (!mdown) return; var dx = e.clientX - mdown.x, dy = e.clientY - mdown.y; mdown.x = e.clientX; mdown.y = e.clientY; mdown.moved += Math.abs(dx) + Math.abs(dy); queueMove(accel(dx), accel(dy)); });
track.addEventListener('mouseup', function(e){ if (mdown && mdown.moved < 6 && link) link.send({t: 'click'}); mdown = null; });
$('clickL').addEventListener('touchstart', function(e){ e.preventDefault(); this.className = 'clickL on'; if (link) link.send({t: 'click'}); vib(12); }, {passive: false});
$('clickL').addEventListener('touchend', function(e){ e.preventDefault(); this.className = 'clickL'; }, {passive: false});
$('clickL').addEventListener('click', function(e){ if (e.detail && link && !('ontouchstart' in window)) link.send({t: 'click'}); });

var sp = null, spPend = 0, spT = null;
function flushScroll(){ spT = null; if (spPend && link) link.send({t: 'scroll', dy: Math.round(spPend)}); spPend = 0; }
scrollEl.addEventListener('touchstart', function(e){ e.preventDefault(); var t = e.changedTouches[0]; sp = {id: t.identifier, y: t.clientY}; scrollEl.className = 'scroll on'; }, {passive: false});
scrollEl.addEventListener('touchmove', function(e){
  e.preventDefault(); if (!sp) return;
  var t = findTouch(e.changedTouches, sp.id); if (!t) return;
  spPend += (sp.y - t.clientY) * 2.2; sp.y = t.clientY;   // finger up = scroll down
  if (!spT) spT = setTimeout(flushScroll, 30);
}, {passive: false});
scrollEl.addEventListener('touchend', function(e){ e.preventDefault(); sp = null; scrollEl.className = 'scroll'; flushScroll(); }, {passive: false});

/* ---------- link ---------- */
function onMsg(m){
  if (m.t === 'state'){
    var changed = m.game !== game;
    game = m.game || 'hub'; ctrl = m.ctrl && game !== 'hub' ? m.ctrl : ctrl;
    if (m.style && game === 'hub'){ /* TV echoes our style; phone is the owner of its toggle */ }
    slot = m.slot;
    if (changed) releaseAll();
    $('av').textContent = String(slot + 1);
    $('meName').textContent = 'Player ' + (slot + 1);
    $('me').style.background = m.color || '#ff2a2a';
    $('av').style.color = m.color || '#ff2a2a';
    $('hostTag').style.display = m.host ? '' : 'none';
    applyMode();
    if (changed) vib(30);
  } else if (m.t === 'full'){
    $('ovTitle').textContent = 'Room is full'; $('ovText').textContent = 'This room already has 8 phones.'; $('overlay').className = 'overlay show';
  }
}
function boot(){
  applyMode();
  if (!room){
    $('ovTitle').textContent = 'No room code'; $('ovText').textContent = 'Scan the QR code on the TV to join.'; $('ovLink').style.display = 'inline-block';
    $('overlay').className = 'overlay show'; $('status').textContent = 'NO ROOM'; return;
  }
  link = PALink.join(room, {
    pid: pid,
    onstate: function(s){ setStatus(s); },
    onopen: function(l){ link.send({t: 'hello', style: style}); link.send({t: 'style', s: style}); link.send({t: 'sync'}); $('status').textContent = 'ROOM ' + room + ' · CONNECTED'; },
    onmsg: onMsg,
    onnohost: function(){ if (!connected){ $('ovTitle').textContent = 'Looking for room ' + room + '…'; $('ovText').textContent = 'Open the Pocket Arcade Games page on the TV or PC. It shows this room code.'; $('overlay').className = 'overlay show'; } }
  });
  window.PAPad = {state: function(){ return {room: room, pid: pid, game: game, ctrl: ctrl, style: style, slot: slot, connected: connected, link: link.link()}; }, setStyle: setStyle};
}
boot();
})();
