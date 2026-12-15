/* Stick Fight sound (from Eyeball sound.js): generated with the Web Audio API (no audio files, no CDN).
   Unlocked on the first key / pointer input (autoplay policy). M = mute, saved in localStorage. */
(function(){
'use strict';
var EB = window.SF = window.SF || {};
var AC = window.AudioContext || window.webkitAudioContext;
var ctx = null, master = null, noiseBuf = null, active = 0, MAX_VOICES = 7;
var muted = false;
try { muted = localStorage.getItem('stickfight-muted') === '1'; } catch (e) {}
var VOL = 0.5;

function unlock(){
  if (!AC) return;
  try {
    if (!ctx){
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : VOL;
      var comp = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;   // keeps fast rallies from clipping
      if (comp){ master.connect(comp); comp.connect(ctx.destination); } else master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
  } catch (e) { ctx = null; }
}
['keydown', 'pointerdown', 'touchstart', 'mousedown'].forEach(function(ev){ window.addEventListener(ev, unlock, true); });

function ready(){ return ctx && !muted && ctx.state === 'running'; }
function voice(node, stopAt){
  active++;
  node.connect(master);
  node._end = function(){ active = Math.max(0, active - 1); };
  setTimeout(node._end, (stopAt + 0.1) * 1000);
}
function env(g, t, a, peak, dur){
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function tone(type, f0, f1, t, dur, peak, a){
  var o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, a || 0.005, peak, dur);
  o.connect(g); voice(g, dur); o.start(t); o.stop(t + dur + 0.02);
}
function noise(t, dur, peak, type, f0, f1, q){
  var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f0, t);
  if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  if (q) fl.Q.value = q;
  env(g, t, 0.004, peak, dur);
  s.connect(fl); fl.connect(g); voice(g, dur); s.start(t); s.stop(t + dur + 0.02);
}
function budget(cost){ return active + (cost || 1) <= MAX_VOICES; }

var S = SF.Sound = {
  muted: function(){ return muted; },
  unlock: unlock,
  setMuted: function(m){
    muted = !!m;
    try { localStorage.setItem('stickfight-muted', muted ? '1' : '0'); } catch (e) {}
    if (master) master.gain.setTargetAtTime(muted ? 0 : VOL, ctx.currentTime, 0.02);
    S.paint();
  },
  toggle: function(){ unlock(); S.setMuted(!muted); },
  /** wall bounce: short thud, slightly varied, pitch rises a little with ball speed */
  wall: function(speed){
    if (!ready() || !budget()) return;
    var t = ctx.currentTime, k = Math.max(0, Math.min(1, ((speed || 430) - 400) / 750)), v = 0.8 + Math.random() * 0.4;
    var f = (150 + 130 * k) * (0.94 + Math.random() * 0.12);
    tone('sine', f * 1.6, f * 0.7, t, 0.11, 0.55 * v);
    noise(t, 0.045, 0.18 * v, 'lowpass', 900 + 700 * k, 300);
  },
  /** paddle hit: punchy boing, distinct from the wall */
  paddle: function(speed){
    if (!ready() || !budget(2)) return;
    var t = ctx.currentTime, k = Math.max(0, Math.min(1, ((speed || 430) - 400) / 750));
    var f = 300 + 120 * k;
    tone('triangle', f * 0.8, f * 2.1, t, 0.16, 0.5, 0.004);
    tone('sine', f * 1.6, f * 3.4, t, 0.09, 0.22);
    noise(t, 0.03, 0.25, 'bandpass', 1800, 900, 1.2);
  },
  /** miss: descending "wah" / deflate, started when the ball flies off and bursts */
  miss: function(){
    if (!ready() || !budget(2)) return;
    var t = ctx.currentTime;
    var o = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.55);
    fl.type = 'lowpass'; fl.Q.value = 6; fl.frequency.setValueAtTime(1800, t); fl.frequency.exponentialRampToValueAtTime(260, t + 0.55);
    env(g, t, 0.02, 0.42, 0.6);
    o.connect(fl); fl.connect(g); voice(g, 0.6); o.start(t); o.stop(t + 0.65);
    noise(t + 0.02, 0.5, 0.16, 'bandpass', 1400, 200, 2);
  },
  burst: function(){
    if (!ready() || !budget()) return;
    noise(ctx.currentTime, 0.12, 0.3, 'highpass', 1200, 4000);
  },
  /** elimination: wall-breaking crash = noise burst + low rumble + crumble, at the shatter */
  crash: function(){
    if (!ready()) return;
    var t = ctx.currentTime;
    noise(t, 0.45, 0.6, 'lowpass', 3500, 250);
    tone('sine', 95, 38, t, 0.7, 0.7, 0.008);
    for (var i = 0; i < 5; i++) noise(t + 0.12 + i * 0.09 + Math.random() * 0.04, 0.07, 0.22, 'bandpass', 700 + Math.random() * 1600, 0, 3);
  },
  crumble: function(){
    if (!ready() || !budget()) return;
    var t = ctx.currentTime;
    noise(t, 0.5, 0.18, 'bandpass', 500, 200, 1.5);
  },
  join: function(){ if (!ready() || !budget()) return; var t = ctx.currentTime; tone('sine', 520, 780, t, 0.12, 0.3); },
  paint: function(){
    var b = document.getElementById('muteBtn'); if (!b) return;
    b.innerHTML = muted ? '&#128263;' : '&#128266;';
    b.setAttribute('aria-label', muted ? 'Unmute (M)' : 'Mute (M)');
    b.title = (muted ? 'Unmute' : 'Mute') + ' (M)';
    if (muted) b.classList.add('off'); else b.classList.remove('off');
  }
};
window.addEventListener('keydown', function(e){
  var c = e.code || e.key;
  if ((c === 'KeyM' || c === 'm' || c === 'M') && !e.repeat) S.toggle();
});
document.addEventListener('DOMContentLoaded', function(){});

/* ---------- background music: procedural arcade loop on a lookahead scheduler ---------- */
var musicBus = null, musicFilter = null, musicOn = true, musicTimer = null, nextNote = 0, step = 0, tempo = 90, scene = 'menu', musVol = 0.26;
try { musicOn = localStorage.getItem('stickfight-music') !== '0'; } catch (e) {}
var BPM_STEP = function(){ return 60 / tempo / 4; };          // 16th notes
// A minor-ish upbeat loop, 4 bars of 16 steps. Chords: Am F C G
var ROOTS = [41, 45, 38, 36];                                  // A2 F2 C3 G2
var CHORDS = [[53, 57, 60, 64], [57, 60, 64, 67], [50, 53, 57, 60], [48, 52, 55, 59]];
var ARP = [0, 1, 2, 1, 0, 2, 1, 2];
var LEAD = [76, 0, 72, 0, 74, 0, 72, 71, 72, 0, 69, 0, 71, 72, 74, 0];
function mf(n){ return 440 * Math.pow(2, (n - 69) / 12); }
function mvoice(type, f, t, dur, peak, dest){
  var o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}
function mnoise(t, dur, peak, type, f){
  var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.value = f;
  g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(musicBus); s.start(t); s.stop(t + dur + 0.02);
}
function pad(f, t, dur, peak){
  // soft pad: two detuned triangles with slow attack and long release
  for (var d = -1; d <= 1; d += 2){
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.detune.value = d * 6;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.35); g.gain.setValueAtTime(peak, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(musicFilter); o.start(t); o.stop(t + dur + 0.05);
  }
}
function pluck(f, t, peak){
  var o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
  o.connect(g); g.connect(musicFilter); o.start(t); o.stop(t + 0.6);
}
function scheduleStep(n, t){
  // calm loop, 90 BPM, 4 bars of 16 steps. Chords: Fmaj7 Am7 Dm7 Cmaj7
  var bar = (n >> 4) & 3, s16 = n & 15;
  var beat = BPM_STEP() * 16;
  if (s16 === 0){ var c = CHORDS[bar]; for (var i = 0; i < c.length; i++) pad(mf(c[i]), t, beat * 1.05, 0.045); }
  // mellow bass: root on beat 1, fifth on beat 3
  if (s16 === 0 || s16 === 8) mvoice('sine', mf(ROOTS[bar] + (s16 === 8 ? 7 : 0)), t, BPM_STEP() * 7, 0.16, musicFilter);
  // gentle plucked arpeggio on eighth notes
  if (s16 % 2 === 0) pluck(mf(CHORDS[bar][ARP[(s16 >> 1) % 8]] + 12), t, 0.035);
}
function musicLevel(){ return musicOn ? ((scene === 'play' || scene === 'over') ? musVol : musVol * 0.75) : 0; }
function scheduler(){
  if (!ctx || !musicBus) return;
  if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
  while (nextNote < ctx.currentTime + 0.12){ scheduleStep(step, nextNote); nextNote += BPM_STEP(); step = (step + 1) % 64; }
}
function startMusic(){
  if (!ctx || musicTimer) return;
  musicBus = ctx.createGain(); musicBus.gain.value = musicLevel();
  musicFilter = ctx.createBiquadFilter(); musicFilter.type = 'lowpass'; musicFilter.frequency.value = 2600;
  musicFilter.connect(musicBus); musicBus.connect(master);
  nextNote = ctx.currentTime + 0.06; step = 0;
  musicTimer = setInterval(scheduler, 25);
}
function applyMusic(){
  if (!musicBus) return;
  var t = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(t); musicBus.gain.setTargetAtTime(musicLevel(), t, 0.08);
  musicFilter.frequency.setTargetAtTime(2600, t, 0.15);
}
var unlockSfx = unlock;
unlock = function(){ unlockSfx(); startMusic(); };
// re-bind unlock listeners to the wrapped unlock: original listeners call the old closure, so hook start here
setInterval(function(){ if (ctx && !musicTimer) startMusic(); }, 400);

S.duck = function(){
  if (!musicBus || !ctx) return;
  var t = ctx.currentTime, lv = musicLevel();
  musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(lv * 0.25, t); musicBus.gain.setTargetAtTime(lv, t + 0.5, 0.35);
};
/** scene: 'menu' | 'lobby' (calm, filtered) or 'play' | 'over' (full mix); alive = players still in, tempo rises a little at 2 left */
S.setScene = function(sc, alive){
  var tp = 90;
  if (sc !== scene || tp !== tempo){ scene = sc; tempo = tp; applyMusic(); }
};
S.musicOn = function(){ return musicOn; };
S.toggleMusic = function(){ musicOn = !musicOn; try { localStorage.setItem('stickfight-music', musicOn ? '1' : '0'); } catch (e) {} applyMusic(); };
document.addEventListener('visibilitychange', function(){
  if (!ctx) return;
  if (document.hidden){ if (musicTimer){ clearInterval(musicTimer); musicTimer = null; } if (ctx.suspend) ctx.suspend(); }
  else if (ctx.resume){ var p = ctx.resume(); if (p && p.then) p.then(function(){ nextNote = ctx.currentTime + 0.06; startMusic(); }); else startMusic(); }
});
window.addEventListener('keydown', function(e){ var c = e.code || e.key; if ((c === 'KeyN' || c === 'n' || c === 'N') && !e.repeat) S.toggleMusic(); });
S.paint();
var mb = document.getElementById('muteBtn');
if (mb) mb.addEventListener('click', function(){ S.toggle(); mb.blur(); });
})();

/* ---------- Stick Fight effects ---------- */
(function(){
var S = SF.Sound, AC = window.AudioContext || window.webkitAudioContext;
// tiny synth helpers that use their own nodes on the shared destination (kept simple, few voices)
var c2 = null, out = null, nb = null;
function ensure(){
  if (c2) return true;
  if (!AC) return false;
  try {
    c2 = new AC(); out = c2.createGain(); out.gain.value = 0.55; out.connect(c2.destination);
    nb = c2.createBuffer(1, c2.sampleRate, c2.sampleRate);
    var d = nb.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { c2 = null; }
  return !!c2;
}
function ok(){ if (!ensure()) return false; if (c2.state === 'suspended' && c2.resume) c2.resume(); if (out) out.gain.value = S.muted() ? 0 : 0.55; return c2.state === 'running'; }
['keydown', 'pointerdown', 'mousedown', 'touchstart'].forEach(function(ev){ window.addEventListener(ev, function(){ ensure(); if (c2 && c2.state === 'suspended' && c2.resume) c2.resume(); }, true); });
function tone(type, f0, f1, dur, peak, delay){
  var t = c2.currentTime + (delay || 0), o = c2.createOscillator(), g = c2.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, peak, type, f0, f1, delay){
  var t = c2.currentTime + (delay || 0), s = c2.createBufferSource(), fl = c2.createBiquadFilter(), g = c2.createGain();
  s.buffer = nb; fl.type = type; fl.frequency.setValueAtTime(f0, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.02);
}
var last = {};
function throttle(name, ms){ var n = performance.now(); if (last[name] && n - last[name] < ms) return false; last[name] = n; return true; }
S.punch = function(strong){ if (!ok() || !throttle('p', 40)) return; noise(0.07, 0.35, 'bandpass', strong ? 900 : 1400, 400); tone('sine', strong ? 220 : 300, 90, 0.1, 0.45); };
S.kick = function(big){ if (!ok()) return; noise(big ? 0.18 : 0.1, 0.4, 'lowpass', big ? 1800 : 1200, 200); tone('sine', big ? 160 : 200, 50, big ? 0.3 : 0.16, 0.6); if (big) tone('sawtooth', 500, 120, 0.18, 0.15); };
S.whiff = function(){ if (!ok() || !throttle('w', 80)) return; noise(0.09, 0.12, 'bandpass', 2500, 700, 0); };
S.throwHit = function(){ if (!ok()) return; tone('square', 700, 180, 0.12, 0.25); noise(0.12, 0.35, 'bandpass', 1600, 300); };
S.weapon = function(){ if (!ok() || !throttle('wp', 50)) return; tone('triangle', 900, 300, 0.09, 0.3); noise(0.06, 0.25, 'highpass', 2000, 5000); };
S.shot = function(){ if (!ok()) return; noise(0.08, 0.4, 'highpass', 1500, 600); tone('square', 420, 90, 0.08, 0.2); };
S.boom = function(){ if (!ok()) return; noise(0.5, 0.6, 'lowpass', 2500, 120); tone('sine', 110, 35, 0.5, 0.6); };
S.koCrash = function(){ if (!ok()) return; noise(0.45, 0.6, 'lowpass', 3500, 200); tone('sine', 100, 35, 0.6, 0.7); for (var i = 0; i < 4; i++) noise(0.06, 0.2, 'bandpass', 800 + Math.random() * 1500, 0, 0.1 + i * 0.08); };
S.pickup = function(){ if (!ok()) return; tone('sine', 600, 900, 0.08, 0.3); tone('sine', 900, 1300, 0.1, 0.3, 0.07); };
S.poof = function(){ if (!ok() || !throttle('pf', 60)) return; noise(0.25, 0.28, 'bandpass', 900, 250); tone('sine', 500, 200, 0.2, 0.15); };
S.jump = function(){ if (!ok() || !throttle('j', 60)) return; tone('triangle', 320, 640, 0.12, 0.22); };
S.guard = function(){ if (!ok() || !throttle('g', 50)) return; tone('square', 1200, 800, 0.06, 0.18); };
S.grab = function(){ if (!ok()) return; noise(0.06, 0.25, 'bandpass', 700, 300); };
S.land = function(){ if (!ok() || !throttle('l', 70)) return; tone('sine', 140, 70, 0.07, 0.2); };
S.menuMove = function(){ if (!ok()) return; tone('square', 520, 520, 0.05, 0.12); };
S.menuOk = function(){ if (!ok()) return; tone('square', 660, 990, 0.12, 0.16); };
S.win = function(){ if (!ok()) return; var n = [523, 659, 784, 1047]; for (var i = 0; i < 4; i++) tone('triangle', n[i], n[i], 0.25, 0.3, i * 0.13); };
})();
