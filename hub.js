/* hub.js - Pocket Arcade Games hub / shell (UD-9 scan-to-join controller).
   The shell owns the phone connections. Games load in an iframe (#game), so phones stay connected across game switches.
   Phone input is turned into key events inside the game frame (same key paths as the keyboard), so keyboard play keeps working.
   ES5 syntax (Chrome 80 / Android TV WebView safe). */
(function(){
'use strict';
if (window.parent !== window){   // a game navigated back to the hub inside the frame: tell the shell
  try { window.parent.postMessage({pag: 'hub'}, '*'); } catch (e){}
  return;
}

var REGISTRY = {hub: ['remote', 'mouse'], eyeball: 'lr', stickfight: 'abc'};
var GAMES = {
  eyeball:    {url: 'eyeball/index.html',    flat: 'eyeball.html',    max: 5, name: 'EYEBALL'},
  stickfight: {url: 'stickfight/index.html', flat: 'stickfight.html', max: 8, name: 'STICK FIGHT'}
};
var FLAT = !document.getElementById('eyeball') || document.getElementById('eyeball').getAttribute('href').indexOf('/') < 0;
var COLORS = ['#ff2a2a', '#1f6bff', '#2fd36b', '#ffee00', '#00e5ff', '#ff4fa3', '#ff9f1a', '#a0009f'];
var MAX_PHONES = 8;
var qs = PALink.qs;

var $ = function(id){ return document.getElementById(id); };
var frame = $('game'), hubEl = $('hub'), cursorEl = $('cursor');
var cards = [ $('eyeball'), $('stickfight') ];
var focusIdx = 0;
var current = 'hub';          // hub | eyeball | stickfight
var phones = {};              // pid -> {pid, slot, name, style:'remote'|'mouse', seen}
var order = [];               // pids in join order
var host = null, room = '';

/* ---------- room code + QR ---------- */
function makeRoom(){
  var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ', s = '', i;
  try { var saved = sessionStorage.getItem('pag_room'); if (saved && saved.length === 4) return saved; } catch (e){}
  for (i = 0; i < 4; i++) s += a.charAt(Math.floor(Math.random() * a.length));
  try { sessionStorage.setItem('pag_room', s); } catch (e){}
  return s;
}
function joinUrl(){
  var base = location.href.split('#')[0].split('?')[0];
  base = base.replace(/index\.html$/, '');
  if (base.charAt(base.length - 1) !== '/') base = base.substring(0, base.lastIndexOf('/') + 1);
  var extra = '';
  if (qs.mqtt) extra += '&mqtt=' + encodeURIComponent(qs.mqtt);
  if (qs.webrtc === '0') extra += '&webrtc=0';
  return base + 'pad.html?room=' + room + extra;
}
function drawQr(){
  var url = joinUrl(), box = $('qr');
  try {
    var qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    box.innerHTML = qr.createImgTag(6, 8);
    var img = box.getElementsByTagName('img')[0]; if (img) img.alt = 'QR code: ' + url;
  } catch (e){ box.textContent = url; }
  var shown = url.replace(/^https?:\/\//, '').split('?')[0];
  $('joinurl').textContent = shown;
}

/* ---------- players ---------- */
function slotOf(pid){ return phones[pid] ? phones[pid].slot : -1; }
function usedSlots(){ var u = {}, i; for (i = 0; i < order.length; i++) u[phones[order[i]].slot] = true; return u; }
function allocSlot(){ var u = usedSlots(), s; for (s = 0; s < MAX_PHONES; s++) if (!u[s]) return s; return -1; }
function playerName(slot){ return 'P' + (slot + 1); }
function renderPlayers(){
  var el = $('players'), h = '', i, p, n = order.length;
  if (!n) h = '<div class="nopl">No phones yet. Scan the QR code to join.</div>';
  for (i = 0; i < n; i++){
    p = phones[order[i]];
    h += '<div class="pl"><div class="av" style="background:' + COLORS[p.slot % COLORS.length] + '">' + (p.slot + 1) + '</div>' + playerName(p.slot) +
         '<span class="lbl' + (i === 0 ? ' host' : '') + '">' + (i === 0 ? 'HOST &middot; ' : '') + (p.style === 'mouse' ? 'MOUSE' : 'REMOTE') + '</span></div>';
  }
  el.innerHTML = h;
  var st = $('status'), tr = host ? host.transport() : {mqtt: false, peerReady: false};
  st.innerHTML = '&#9679; Room ' + room + ' &middot; ' + n + (n === 1 ? ' phone' : ' phones') + ' connected' + (tr.peerReady ? '' : (tr.mqtt ? ' &middot; relay' : ''));
  st.className = 'status' + (n ? ' ok' : '');
}
function controllerFor(pid){
  if (current === 'hub') return phones[pid] && phones[pid].style === 'mouse' ? 'mouse' : 'remote';
  return REGISTRY[current];
}
function sendState(pid){
  var p = phones[pid]; if (!p) return;
  host.send(pid, {t: 'state', room: room, game: current, ctrl: controllerFor(pid), slot: p.slot, color: COLORS[p.slot % COLORS.length], host: order[0] === pid, style: p.style});
}
function broadcastState(){ var i; for (i = 0; i < order.length; i++) sendState(order[i]); }

/* ---------- hub focus ---------- */
function setFocus(i){
  if (i < 0) i = cards.length - 1; if (i >= cards.length) i = 0;
  focusIdx = i;
  for (var k = 0; k < cards.length; k++){ if (k === i) cards[k].className = 'card focus'; else cards[k].className = 'card'; }
}
function toast(t){ var el = $('toast'); el.textContent = t; el.className = 'show'; clearTimeout(toast.tid); toast.tid = setTimeout(function(){ el.className = ''; }, 2200); }

/* ---------- games in the frame ---------- */
function gameUrl(g){ return (FLAT ? GAMES[g].flat : GAMES[g].url) + '?shell=1'; }
function openGame(g){
  if (!GAMES[g] || current === g) return;
  releaseAllGameKeys();
  current = g;
  frame.src = gameUrl(g);
  document.body.className = 'ingame';
  hideCursor();
  broadcastState();
}
function goHub(){
  if (current === 'hub') return;
  releaseAllGameKeys();
  current = 'hub';
  frame.src = 'about:blank';
  document.body.className = 'inhub';
  try { window.focus(); } catch (e){}
  broadcastState();
  renderPlayers();
}
window.addEventListener('message', function(e){ if (e.data && e.data.pag === 'hub') goHub(); });
frame.addEventListener('load', function(){
  if (current === 'hub') return;
  try {
    var w = frame.contentWindow, pth = w.location.pathname;
    if (w.location.href === 'about:blank') return;
    // the game went "back to games" by navigating itself
    if (!/eyeball|stickfight/.test(pth)){ goHub(); return; }
    w.focus();
  } catch (e){}
});
for (var ci = 0; ci < cards.length; ci++) (function(k){
  cards[k].addEventListener('click', function(e){ e.preventDefault(); setFocus(k); openGame(cards[k].getAttribute('data-game')); });
  cards[k].addEventListener('mouseenter', function(){ setFocus(k); });
})(ci);

/* ---------- key injection into the game frame ---------- */
var KEYINFO = {
  ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40],
  Enter: ['Enter', 13], Space: [' ', 32], Escape: ['Escape', 27], Tab: ['Tab', 9],
  Semicolon: [';', 186], Quote: ["'", 222], Comma: [',', 188], Backslash: ['\\', 220], BracketLeft: ['[', 219], BracketRight: [']', 221],
  NumpadMultiply: ['*', 106], NumpadDecimal: ['.', 110], NumpadEnter: ['Enter', 13], NumpadDivide: ['/', 111]
};
function keyInfo(code){
  if (KEYINFO[code]) return KEYINFO[code];
  var m;
  if ((m = /^Key([A-Z])$/.exec(code))) return [m[1].toLowerCase(), m[1].charCodeAt(0)];
  if ((m = /^Digit([0-9])$/.exec(code))) return [m[1], 48 + (+m[1])];
  if ((m = /^Numpad([0-9])$/.exec(code))) return [m[1], 96 + (+m[1])];
  return [code, 0];
}
var gameHeld = {};   // code -> count of phones holding it
function dispatchKey(code, down){
  var w; try { w = frame.contentWindow; } catch (e){ return; }
  if (!w || current === 'hub') return;
  var ki = keyInfo(code), ev = null;
  try { ev = new w.KeyboardEvent(down ? 'keydown' : 'keyup', {key: ki[0], code: code, bubbles: true, cancelable: true}); } catch (e){ ev = null; }
  if (!ev || ev.code !== code){
    try {
      ev = w.document.createEvent('Event'); ev.initEvent(down ? 'keydown' : 'keyup', true, true);
      try { Object.defineProperty(ev, 'code', {value: code}); Object.defineProperty(ev, 'key', {value: ki[0]}); } catch (e2){}
    } catch (e3){ return; }
  }
  try { Object.defineProperty(ev, 'keyCode', {get: function(){ return ki[1]; }}); Object.defineProperty(ev, 'which', {get: function(){ return ki[1]; }}); } catch (e4){}
  w.document.dispatchEvent(ev);
}
function pressGame(code){ gameHeld[code] = (gameHeld[code] || 0) + 1; if (gameHeld[code] === 1) dispatchKey(code, true); }
function releaseGame(code){ if (!gameHeld[code]) return; gameHeld[code]--; if (gameHeld[code] === 0){ delete gameHeld[code]; dispatchKey(code, false); } }
function releaseAllGameKeys(){ for (var c in gameHeld) if (gameHeld[c]) dispatchKey(c, false); gameHeld = {}; for (var pid in heldBy) heldBy[pid] = {}; }

/* Which physical key a phone button maps to, per game and slot. */
var SF_KEYS = null;
function sfKeys(){
  try { var w = frame.contentWindow; if (w.SF) return null; } catch (e){}
  return null;
}
function eyeballMap(slot){
  try { var m = frame.contentWindow.EB.Input.KEYMAP[slot]; if (m) return {left: m.left[0], right: m.right[0]}; } catch (e){}
  return null;
}
function stickMap(slot){
  // same order as stickfight.js KEYS (P1..P8)
  var K = [
    {left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', a: 'KeyF', b: 'KeyG', c: 'KeyH'},
    {left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', a: 'Numpad1', b: 'Numpad2', c: 'Numpad3'},
    {left: 'KeyJ', right: 'KeyL', up: 'KeyI', down: 'Comma', a: 'KeyU', b: 'KeyO', c: 'KeyP'},
    {left: 'Numpad4', right: 'Numpad6', up: 'Numpad8', down: 'Numpad5', a: 'Numpad7', b: 'Numpad9', c: 'NumpadDivide'},
    {left: 'KeyC', right: 'KeyB', up: 'KeyT', down: 'KeyV', a: 'KeyE', b: 'KeyR', c: 'KeyQ'},
    {left: 'KeyZ', right: 'Digit1', up: 'KeyY', down: 'KeyX', a: 'Digit2', b: 'Digit3', c: 'Digit4'},
    {left: 'Digit7', right: 'Digit8', up: 'Digit5', down: 'Digit6', a: 'Digit9', b: 'Digit0', c: 'Semicolon'},
    {left: 'Backslash', right: 'NumpadMultiply', up: 'BracketLeft', down: 'BracketRight', a: 'Numpad0', b: 'NumpadDecimal', c: 'NumpadEnter'}
  ];
  return K[slot] || null;
}
function stickScene(){ try { return frame.contentWindow.SF.shell.scene(); } catch (e){ return 'play'; } }

var heldBy = {};   // pid -> {button: code}
function gameButton(pid, b, down){
  var slot = slotOf(pid), code = null;
  if (slot < 0) return;
  if (!heldBy[pid]) heldBy[pid] = {};
  if (current === 'eyeball'){
    if (slot >= GAMES.eyeball.max) return;
    var em = eyeballMap(slot); if (!em) return;
    if (b === 'left' || b === 'right') code = em[b];
  } else if (current === 'stickfight'){
    if (slot >= GAMES.stickfight.max) return;
    var scene = stickScene();
    if (scene === 'menu' || scene === 'over'){
      // menus: any phone drives the menu with arrows, A = OK, B = back
      if (b === 'up' || b === 'down' || b === 'left' || b === 'right') code = 'Arrow' + b.charAt(0).toUpperCase() + b.slice(1);
      else if (b === 'a') code = 'Enter';
      else if (b === 'b' && scene === 'over') code = 'Escape';
    } else {
      var sm = stickMap(slot); if (!sm) return;
      code = sm[b] || null;
    }
  }
  if (down){
    if (!code || heldBy[pid][b]) return;
    heldBy[pid][b] = code; pressGame(code);
  } else {
    var c = heldBy[pid][b]; if (!c) return;
    delete heldBy[pid][b]; releaseGame(c);
  }
}
function releasePhoneButtons(pid){
  var h = heldBy[pid]; if (!h) return;
  for (var b in h) if (h[b]) releaseGame(h[b]);
  heldBy[pid] = {};
}

/* ---------- mouse cursor (hub only) ---------- */
var mx = 0, my = 0, cursorShown = false, mouseDownPid = null;
function showCursor(pid){
  if (!cursorShown){ cursorShown = true; if (!mx && !my){ mx = window.innerWidth * 0.4; my = window.innerHeight * 0.5; } }
  cursorEl.className = 'show' + (mouseDownPid ? ' down' : '');
  cursorEl.style.left = mx + 'px'; cursorEl.style.top = my + 'px';
  var s = slotOf(pid); $('cursorTag').textContent = s >= 0 ? playerName(s) : '';
  $('cursorTag').style.background = s >= 0 ? COLORS[s % COLORS.length] : '#ffee00';
  $('cursorTag').style.color = (s === 3 || s === 4) ? '#1a1640' : '#fff';
}
function hideCursor(){ cursorShown = false; cursorEl.className = ''; }
function moveCursor(pid, dx, dy){
  if (current !== 'hub') return;
  mx = Math.max(0, Math.min(window.innerWidth - 2, mx + dx));
  my = Math.max(0, Math.min(window.innerHeight - 2, my + dy));
  showCursor(pid);
  var el = document.elementFromPoint(mx, my);
  while (el && el !== document.body){ for (var k = 0; k < cards.length; k++) if (cards[k] === el){ if (focusIdx !== k) setFocus(k); return; } el = el.parentNode; }
}
function targetAt(x, y){
  cursorEl.style.visibility = 'hidden';
  var el = document.elementFromPoint(x, y);
  cursorEl.style.visibility = '';
  return el;
}
function fireMouse(el, type, x, y){
  var ev;
  try { ev = new MouseEvent(type, {bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0}); }
  catch (e){ ev = document.createEvent('MouseEvents'); ev.initMouseEvent(type, true, true, window, 1, x, y, x, y, false, false, false, false, 0, null); }
  el.dispatchEvent(ev);
}
function clickCursor(pid){
  if (current !== 'hub') return;
  showCursor(pid);
  var el = targetAt(mx, my); if (!el) return;
  fireMouse(el, 'mousemove', mx, my); fireMouse(el, 'mousedown', mx, my); fireMouse(el, 'mouseup', mx, my);
  var a = el; while (a && a !== document.body && a.tagName !== 'A' && a.tagName !== 'BUTTON') a = a.parentNode;
  if (a && a !== document.body && a.click) a.click(); else if (el.click) el.click();
}
function scrollBy(dy){ if (current === 'hub') window.scrollBy(0, dy); }

/* ---------- phone input on the hub ---------- */
function hubButton(pid, b, down){
  if (!down) return;
  if (b === 'left' || b === 'up') setFocus(focusIdx - 1);
  else if (b === 'right' || b === 'down') setFocus(focusIdx + 1);
  else if (b === 'ok') openGame(cards[focusIdx].getAttribute('data-game'));
}

/* ---------- keyboard on the hub (TV remote / PC keyboard) ---------- */
window.addEventListener('keydown', function(e){
  if (current !== 'hub') return;
  var k = e.key || e.code;
  if (k === 'ArrowLeft' || k === 'ArrowUp'){ setFocus(focusIdx - 1); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'ArrowDown'){ setFocus(focusIdx + 1); e.preventDefault(); }
  else if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack' || k === 'GoBack'){ /* stay on the hub */ }
}, false);
// Enter / Space activate the focused card through the normal link behaviour; open it in the frame instead.
window.addEventListener('keydown', function(e){
  if (current !== 'hub') return;
  var k = e.key || e.code;
  if (k === 'Enter' || k === ' ' || k === 'Space'){ e.preventDefault(); openGame(cards[focusIdx].getAttribute('data-game')); }
});

/* ---------- link ---------- */
function removePhone(pid){
  var i = order.indexOf(pid);
  releasePhoneButtons(pid);
  if (i >= 0) order.splice(i, 1);
  delete phones[pid];
  renderPlayers(); updateCursorAfterChange();
}
function updateCursorAfterChange(){
  var any = false, i;
  for (i = 0; i < order.length; i++) if (phones[order[i]].style === 'mouse') any = true;
  if (!any || current !== 'hub') hideCursor();
}
function onJoin(pid){
  if (phones[pid]) return;
  var slot = allocSlot();
  if (slot < 0){ host.send(pid, {t: 'full'}); return; }
  phones[pid] = {pid: pid, slot: slot, style: 'remote'};
  order.push(pid);
  renderPlayers();
}
function onMsg(pid, m){
  var p = phones[pid]; if (!p) return;
  if (m.t === 'btn'){
    var b = String(m.b || ''), down = !!m.d;
    if (b === 'menu' || (b === 'back' && current !== 'hub')){ if (down) goHub(); return; }
    if (current === 'hub') hubButton(pid, b, down);
    else gameButton(pid, b, down);
  } else if (m.t === 'style'){
    if (m.s === 'mouse' || m.s === 'remote'){ p.style = m.s; renderPlayers(); sendState(pid); updateCursorAfterChange(); if (p.style === 'mouse' && current === 'hub') showCursor(pid); }
  } else if (m.t === 'mv'){
    if (p.style !== 'mouse') p.style = 'mouse';
    moveCursor(pid, (+m.dx || 0), (+m.dy || 0));
  } else if (m.t === 'md'){
    mouseDownPid = m.d ? pid : null; if (current === 'hub' && cursorShown) showCursor(pid);
  } else if (m.t === 'click'){
    clickCursor(pid);
  } else if (m.t === 'scroll'){
    scrollBy(+m.dy || 0);
  } else if (m.t === 'sync'){
    sendState(pid);
  }
}
function start(){
  room = PALink.normRoom(qs.room) || makeRoom();
  $('room').textContent = room;
  drawQr();
  host = PALink.host(room, {
    onjoin: function(pid){ onJoin(pid); sendState(pid); },
    onhello: function(pid, m){ if (!phones[pid]) onJoin(pid); sendState(pid); },
    onmsg: onMsg,
    onleave: function(pid){ if (phones[pid]){ host.drop(pid); removePhone(pid); } },
    ontransport: function(){ renderPlayers(); }
  });
  document.body.className = 'inhub';
  setFocus(0);
  renderPlayers();
  window.PAGHub = {room: function(){ return room; }, game: function(){ return current; }, phones: function(){ return order.map(function(id){ return {pid: id, slot: phones[id].slot, style: phones[id].style, link: host.linkOf(id)}; }); },
    openGame: openGame, goHub: goHub, cursor: function(){ return {x: mx, y: my, shown: cursorShown}; }, focus: function(){ return focusIdx; }, registry: REGISTRY, joinUrl: joinUrl};
}
start();
})();
