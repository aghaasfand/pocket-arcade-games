/* link.js - Pocket Arcade Games phone <-> TV link.
   Primary: PeerJS (WebRTC data channel) via the free 0.peerjs.com signalling server, PeerJS vendored in vendor/.
   Fallback: MQTT over WSS through public brokers (vendor/mqttlite.js) when the data channel does not open in time.
   TV side = host of a room code. Phone side = joins a room code. ES5 syntax (Chrome 80 / Android TV WebView safe).
   Test hooks: ?mqtt=<ws url> uses that broker; ?webrtc=0 skips PeerJS (forces the MQTT path). */
(function(){
'use strict';
var PREFIX = 'pagud9-';
var PEER_WAIT_MS = 5000;      // phone: give up on WebRTC after this and use MQTT
var MQTT_HOST_DELAY_MS = 2500; // TV: open the MQTT path if nobody needed it earlier
var qs = {};
(function(){ var s = (location.search.charAt(0) === '?' ? location.search.slice(1) : location.search).split('&'), i, kv;
  for (i = 0; i < s.length; i++){ if (!s[i]) continue; kv = s[i].split('='); qs[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' ')); } })();

function rid(n){ var a = 'abcdefghjkmnpqrstuvwxyz23456789', s = '', i; for (i = 0; i < n; i++) s += a.charAt(Math.floor(Math.random() * a.length)); return s; }
function normRoom(r){ return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
function brokers(){ return qs.mqtt ? [qs.mqtt] : null; }
function now(){ return new Date().getTime(); }

/* ---------------- TV (host) ---------------- */
function host(room, h){
  room = normRoom(room);
  var phones = {};          // pid -> {link:'rtc'|'mqtt', conn, slot, seen, gone}
  var peer = null, mqtt = null, mqttUp = false, closed = false, peerReady = false, hostTries = 0;
  var useRtc = qs.webrtc !== '0' && typeof Peer !== 'undefined';

  function send(pid, msg){
    var p = phones[pid]; if (!p) return false;
    try {
      if (p.link === 'rtc' && p.conn && p.conn.open){ p.conn.send(msg); return true; }
      if (mqttUp) return mqtt.publish(PREFIX + room.toLowerCase() + '/p/' + pid, JSON.stringify(msg));
    } catch (e){}
    return false;
  }
  function broadcast(msg){ for (var pid in phones) if (phones[pid] && !phones[pid].gone) send(pid, msg); }
  function startMqtt(){
    if (mqtt || typeof MqttLite === 'undefined') return;
    mqtt = new MqttLite({brokers: brokers(), clientId: PREFIX + 'tv-' + room.toLowerCase() + '-' + rid(5)});
    mqtt.onconnect = function(){ mqttUp = true; mqtt.subscribe(PREFIX + room.toLowerCase() + '/tv'); if (h.ontransport) h.ontransport(transport()); };
    mqtt.onclose = function(){ mqttUp = false; if (h.ontransport) h.ontransport(transport()); };
    mqtt.onmessage = function(topic, payload){
      var m; try { m = JSON.parse(payload); } catch (e){ return; }
      if (!m || !m.from) return;
      onPhoneMsg(m.from, m, 'mqtt', null);
    };
    mqtt.connect();
  }
  function transport(){ var n = 0, r = 0, k; for (k in phones) if (phones[k] && !phones[k].gone){ n++; if (phones[k].link === 'rtc') r++; } return {peerReady: peerReady, mqtt: mqttUp, phones: n, rtc: r}; }

  function onPhoneMsg(pid, m, link, conn){
    var p = phones[pid];
    if (m.t === 'bye'){ if (p && !p.gone){ p.gone = true; if (h.onleave) h.onleave(pid); } return; }
    if (!p){ p = phones[pid] = {link: link, conn: conn, seen: now(), gone: false}; if (h.onjoin) h.onjoin(pid, m); }
    else {
      var wasGone = p.gone;
      // a phone that reconnected over the other transport switches to the new one
      if (link === 'rtc' && conn && p.conn !== conn){ if (p.conn && p.conn !== conn){ try { p.conn.close(); } catch (e){} } p.conn = conn; }
      if (link === 'rtc' || p.link !== 'rtc' || !p.conn || !p.conn.open) p.link = link;
      p.gone = false; p.seen = now();
      if (wasGone && h.onjoin) h.onjoin(pid, m);
      else if (m.t === 'hello' && h.onhello) h.onhello(pid, m);
    }
    p.seen = now();
    if (m.t === 'hello'){ if (h.onhello && p.helloed) h.onhello(pid, m); p.helloed = true; return; }
    if (m.t === 'ping'){ send(pid, {t: 'pong', ts: m.ts}); return; }
    if (h.onmsg) h.onmsg(pid, m);
  }

  function startPeer(){
    if (!useRtc) return;
    try { peer = new Peer(PREFIX + room.toLowerCase(), {debug: 0}); } catch (e){ peer = null; return; }
    peer.on('open', function(){ peerReady = true; if (h.ontransport) h.ontransport(transport()); });
    peer.on('connection', function(conn){
      var pid = null;
      conn.on('data', function(d){ if (typeof d === 'string'){ try { d = JSON.parse(d); } catch (e){ return; } } if (!d || !d.from) return; pid = d.from; onPhoneMsg(d.from, d, 'rtc', conn); });
      conn.on('close', function(){
        if (pid && phones[pid] && phones[pid].conn === conn && phones[pid].link === 'rtc' && !phones[pid].gone){
          // give the phone a moment to come back (unlock / network blip) before freeing it
          var pp = phones[pid], id = pid;
          setTimeout(function(){ if (pp.conn === conn && !pp.gone && (!conn.open)){ pp.gone = true; if (h.onleave) h.onleave(id); } }, 8000);
        }
      });
      conn.on('error', function(){});
    });
    peer.on('disconnected', function(){ peerReady = false; if (!closed){ setTimeout(function(){ try { if (!closed && peer.disconnected) peer.reconnect(); } catch (e){} }, 1500); } });
    peer.on('error', function(e){
      var t = e && e.type;
      if (t === 'unavailable-id' && hostTries < 3){   // old session still registered: retry shortly
        hostTries++; try { peer.destroy(); } catch (x){}
        setTimeout(function(){ if (!closed) startPeer(); }, 2500);
      }
      peerReady = false;
    });
  }
  startPeer();
  setTimeout(startMqtt, useRtc ? MQTT_HOST_DELAY_MS : 0);

  // phones silent for a long time are treated as gone
  var sweep = setInterval(function(){
    var t = now();
    for (var pid in phones){ var p = phones[pid];
      if (p && !p.gone && t - p.seen > 45000){ p.gone = true; if (h.onleave) h.onleave(pid); } }
  }, 5000);

  return {
    room: room,
    send: send,
    broadcast: broadcast,
    startMqtt: startMqtt,
    isGone: function(pid){ return !phones[pid] || phones[pid].gone; },
    linkOf: function(pid){ return phones[pid] ? phones[pid].link : null; },
    drop: function(pid){ if (phones[pid]) phones[pid].gone = true; },
    transport: transport,
    close: function(){ closed = true; clearInterval(sweep); try { if (peer) peer.destroy(); } catch (e){} if (mqtt) mqtt.close(); }
  };
}

/* ---------------- phone (client) ---------------- */
function join(room, h){
  room = normRoom(room);
  var pid = h.pid;
  var peer = null, conn = null, mqtt = null, mqttUp = false, link = null, closed = false, everOpen = false;
  var useRtc = qs.webrtc !== '0' && typeof Peer !== 'undefined';
  var fallbackTimer = null, rtcTimer = null, pingTimer = null, lastPong = now(), retryT = null, connecting = false;
  var topicTv = PREFIX + room.toLowerCase() + '/tv', topicMe = PREFIX + room.toLowerCase() + '/p/' + pid;

  function state(s, extra){ if (h.onstate) h.onstate(s, link, extra); }
  function isOpen(){ return link === 'rtc' ? !!(conn && conn.open) : (link === 'mqtt' && mqttUp); }
  function send(msg){
    msg.from = pid;
    try {
      if (link === 'rtc' && conn && conn.open){ conn.send(msg); return true; }
      if (mqttUp){ mqtt.publish(topicTv, JSON.stringify(msg)); if (link !== 'mqtt'){ link = 'mqtt'; } return true; }
    } catch (e){}
    return false;
  }
  function opened(l){
    link = l; everOpen = true; lastPong = now(); connecting = false;
    clearTimeout(fallbackTimer); fallbackArmed = false;
    state('connected');
    if (h.onopen) h.onopen(l);
  }
  function lost(){
    if (closed) return;
    link = null; state(everOpen ? 'reconnecting' : 'connecting');
    scheduleReconnect(300);
  }

  function startMqtt(){
    if (typeof MqttLite === 'undefined') return;
    if (mqtt){ return; }
    mqtt = new MqttLite({brokers: brokers(), clientId: PREFIX + 'ph-' + rid(8)});
    mqtt.onconnect = function(){ mqttUp = true; mqtt.subscribe(topicMe); if (!isOpen() || link === 'mqtt') opened('mqtt'); };
    mqtt.onclose = function(){ mqttUp = false; if (link === 'mqtt') lost(); };
    mqtt.onmessage = function(topic, payload){ var m; try { m = JSON.parse(payload); } catch (e){ return; } if (link !== 'rtc') handleMsg(m); };
    mqtt.connect();
  }
  function handleMsg(m){
    if (!m) return;
    if (m.t === 'pong'){ lastPong = now(); return; }
    lastPong = now();
    if (h.onmsg) h.onmsg(m);
  }

  function connectRtc(){
    if (!useRtc || closed) return;
    connecting = true;
    if (!peer || peer.destroyed){
      try { peer = new Peer({debug: 0}); } catch (e){ peer = null; return; }
      peer.on('open', function(){ dialRtc(); });
      peer.on('error', function(e){
        var t = e && e.type;
        if (t === 'peer-unavailable'){ if (h.onnohost) h.onnohost(); }
        if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed'){ try { peer.destroy(); } catch (x){} }
      });
      peer.on('disconnected', function(){ try { if (!closed) peer.reconnect(); } catch (e){} });
    } else if (peer.open) dialRtc();
  }
  function dialRtc(){
    if (closed || !peer || !peer.open) return;
    try { if (conn) conn.close(); } catch (e){}
    var c = peer.connect(PREFIX + room.toLowerCase(), {reliable: true, serialization: 'json'});
    conn = c;
    if (!c) return;
    c.on('open', function(){ if (conn === c) opened('rtc'); });
    c.on('data', function(d){ if (conn !== c) return; if (typeof d === 'string'){ try { d = JSON.parse(d); } catch (e){ return; } } if (link === 'rtc') handleMsg(d); });
    c.on('close', function(){ if (conn === c && link === 'rtc') lost(); });
    c.on('error', function(){});
    clearTimeout(rtcTimer);
    rtcTimer = setTimeout(function(){ if (conn === c && !c.open && link !== 'mqtt'){ try { c.close(); } catch (e){} } }, PEER_WAIT_MS + 3000);
  }
  function scheduleReconnect(ms){
    if (closed || retryT) return;
    retryT = setTimeout(function(){ retryT = null; if (!closed && !isOpen()) reconnect(); }, ms || 1000);
  }
  function reconnect(){
    if (closed || isOpen()) return;
    state(everOpen ? 'reconnecting' : 'connecting');
    if (useRtc){ connectRtc(); armFallback(); }
    else startMqtt();
    if (mqtt && !mqttUp && mqtt.closed){ mqtt = null; }
  }
  var fallbackArmed = false;
  function armFallback(){
    if (fallbackArmed) return;   // heartbeat reconnects must not keep postponing the fallback
    fallbackArmed = true;
    fallbackTimer = setTimeout(function(){ if (!closed && !(link === 'rtc' && conn && conn.open)) startMqtt(); }, useRtc ? PEER_WAIT_MS : 0);
  }

  // heartbeat: detect dead links (e.g. phone was locked)
  pingTimer = setInterval(function(){
    if (closed) return;
    if (isOpen()){
      send({t: 'ping', ts: now()});
      if (now() - lastPong > 9000){ try { if (link === 'rtc' && conn) conn.close(); } catch (e){} var wasLink = link; link = null; if (wasLink === 'mqtt' && mqtt){ /* mqtt socket may be stale */ try { mqtt.close(); } catch (e2){} mqtt = null; mqttUp = false; } lost(); }
    } else scheduleReconnect(1500);
  }, 3000);

  function wake(){
    if (closed) return;
    if (isOpen()){ send({t: 'ping', ts: now()}); if (now() - lastPong > 6000){ lastPong = now() - 9500; } }
    else { if (retryT){ clearTimeout(retryT); retryT = null; } reconnect(); }
  }
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) wake(); });
  window.addEventListener('pageshow', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);

  state('connecting');
  reconnect();

  return {
    pid: pid,
    send: send,
    isOpen: isOpen,
    link: function(){ return link; },
    wake: wake,
    close: function(){ closed = true; clearInterval(pingTimer); try { send({t: 'bye'}); } catch (e){} try { if (conn) conn.close(); if (peer) peer.destroy(); } catch (e){} if (mqtt) mqtt.close(); }
  };
}

window.PALink = {host: host, join: join, rid: rid, normRoom: normRoom, qs: qs};
})();
