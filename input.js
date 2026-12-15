/* Eyeball input layer. One entry per player SLOT, so multiplayer later is just "more slots".
   Key maps follow INPUT-NOTES.md (Pocket Arcade phone presets: P1 wasd, P2 arrows2, P3 ijkl, P4 numpad, P5 tfgh; P6-P8 proposed).
   Keys are matched by physical code (KeyA, ArrowLeft, Numpad4...) with e.key as a fallback for injected key events.
   Axis convention: +1 = "left" key (moves along the player's own side), -1 = "right" key. */
(function(){
'use strict';
var EB = window.EB = window.EB || {};
// Human slots. Agha's decision: max 5 humans for now (P1-P5, same as the phone app's presets).
// To allow P6-P8 later: raise MAX_HUMANS and edit the P6-P8 rows below (they are proposals, not live app keys).
var MAX_HUMANS = 5;
var KEYMAP = [
  {left:['KeyA'],      right:['KeyD'],      act:['Space']},    // P1  wasd
  {left:['ArrowLeft'], right:['ArrowRight'],act:['Enter']},    // P2  arrows2
  {left:['KeyJ'],      right:['KeyL'],      act:['KeyO']},     // P3  ijkl
  {left:['Numpad4'],   right:['Numpad6'],   act:['Numpad0']},  // P4  numpad
  {left:['KeyF'],      right:['KeyH'],      act:['KeyV']},     // P5  tfgh
  {left:['KeyZ'],      right:['KeyC'],      act:['KeyX']},     // P6  (proposed)
  {left:['KeyN'],      right:['KeyM'],      act:['KeyB']},     // P7  (proposed)
  {left:['KeyQ'],      right:['KeyE'],      act:['KeyR']}      // P8  (proposed)
];
// Solo draft: the one human (slot 0) may ALSO use arrows + Enter. Turned off when real multiplayer starts.
var SOLO_ALIAS = {left:['ArrowLeft'], right:['ArrowRight'], act:['Enter']};
var solo = true;
var held = {};
var touchDirs = {};      // pointerId -> +1 (left half) / -1 (right half)
var touchSeen = false;
var actionCbs = [];

function codeOf(e){
  var c = e.code;
  if (c && c !== 'Unidentified') return c;
  var kc = e.keyCode;   // injected Android key events can arrive with an empty code and key "Unidentified" for numpad keys
  if (kc >= 96 && kc <= 105) return 'Numpad' + (kc - 96);
  var k = e.key || '';
  if (k.length === 1){ if (k === ' ') return 'Space'; var u = k.toUpperCase(); if (u >= 'A' && u <= 'Z') return 'Key' + u; if (u >= '0' && u <= '9') return 'Digit' + u; }
  return k;   // ArrowLeft, Enter, Escape ...
}
function any(list){ for (var i = 0; i < list.length; i++) if (held[list[i]]) return true; return false; }
function maps(slot){ return KEYMAP[slot] || KEYMAP[0]; }

var keyCbs = [], keyUpCbs = [];
var Input = EB.Input = {
  MAX_HUMANS: MAX_HUMANS,
  /** {slot, role:'left'|'right'|'act'} for a key code, or null (only slots below MAX_HUMANS). */
  keyInfo: function(code){
    for (var s = 0; s < MAX_HUMANS; s++){ var m = KEYMAP[s];
      if (m.left.indexOf(code) >= 0) return {slot:s, role:'left'};
      if (m.right.indexOf(code) >= 0) return {slot:s, role:'right'};
      if (m.act.indexOf(code) >= 0) return {slot:s, role:'act'}; }
    return null;
  },
  onKey: function(cb){ keyCbs.push(cb); },
  onKeyUp: function(cb){ keyUpCbs.push(cb); },
  KEYMAP: KEYMAP,
  setSolo: function(v){ solo = !!v; },
  /** +1 / 0 / -1 for a player slot (keyboard, plus touch for slot 0). */
  axis: function(slot){
    var m = maps(slot), l = any(m.left), r = any(m.right);
    if (slot === 0){
      if (solo){ l = l || any(SOLO_ALIAS.left); r = r || any(SOLO_ALIAS.right); }
      for (var id in touchDirs){ if (touchDirs[id] > 0) l = true; else r = true; }
    }
    return (l ? 1 : 0) - (r ? 1 : 0);
  },
  isActionKey: function(code){
    if (solo && SOLO_ALIAS.act.indexOf(code) >= 0) return 0;
    for (var s = 0; s < MAX_HUMANS; s++) if (KEYMAP[s].act.indexOf(code) >= 0) return s;
    return -1;
  },
  isHeld: function(code){ return !!held[code]; },
  touchSeen: function(){ return touchSeen; },
  /** cb(slot, event) when an action key (Space / Enter / ...) goes down. */
  onAction: function(cb){ actionCbs.push(cb); },
  releaseAll: function(){ held = {}; touchDirs = {}; }
};

var PREVENT = {ArrowLeft:1, ArrowRight:1, ArrowUp:1, ArrowDown:1, Space:1};
window.addEventListener('keydown', function(e){
  var c = codeOf(e);
  if (PREVENT[c]) e.preventDefault();
  if (e.repeat){ return; }
  held[c] = true;
  var s = Input.isActionKey(c);
  if (s >= 0) for (var i = 0; i < actionCbs.length; i++) actionCbs[i](s, e);
  for (var j = 0; j < keyCbs.length; j++) keyCbs[j](c, e);
}, {passive:false});
window.addEventListener('keyup', function(e){ var c = codeOf(e); held[c] = false; for (var j = 0; j < keyUpCbs.length; j++) keyUpCbs[j](c, e); });
window.addEventListener('blur', function(){ Input.releaseAll(); });

// Touch: left half of the screen = "left", right half = "right" (only on the game canvas, only for touch/pen).
function bindTouch(el){
  function down(e){
    if (e.pointerType === 'mouse') return;
    touchSeen = true;
    touchDirs[e.pointerId] = (e.clientX < window.innerWidth / 2) ? 1 : -1;
    e.preventDefault();
  }
  function move(e){ if (touchDirs[e.pointerId] !== undefined) touchDirs[e.pointerId] = (e.clientX < window.innerWidth / 2) ? 1 : -1; }
  function up(e){ delete touchDirs[e.pointerId]; }
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', function(e){ e.preventDefault(); });
}
Input.bindTouch = bindTouch;

/** Controller for a human on slot s. Same interface as the bot: axis(player, game, dt) in [-1, 1]. */
EB.Human = function(slot){ this.slot = slot; this.speed = 560; this.isHuman = true; };
EB.Human.prototype.axis = function(){ return Input.axis(this.slot); };
})();
