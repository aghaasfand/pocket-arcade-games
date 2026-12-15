/* mqttlite.js - tiny MQTT 3.1.1 client over WebSocket (QoS 0 only), for the Pocket Arcade phone-controller fallback.
   ES5 syntax (Android TV WebView / Chrome 80 safe). Brokers: public HiveMQ / EMQX / Mosquitto over WSS. */
(function(root){
'use strict';
var DEFAULT_BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];

function utf8(str){
  var out = [], i, c;
  for (i = 0; i < str.length; i++){
    c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length){
      var c2 = str.charCodeAt(++i); c = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
function fromUtf8(bytes){
  var s = '', i = 0, c, n, k;
  while (i < bytes.length){
    c = bytes[i++];
    if (c < 0x80) s += String.fromCharCode(c);
    else if (c < 0xe0) s += String.fromCharCode(((c & 31) << 6) | (bytes[i++] & 63));
    else if (c < 0xf0) s += String.fromCharCode(((c & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
    else { n = ((c & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63); n -= 0x10000; s += String.fromCharCode(0xd800 + (n >> 10), 0xdc00 + (n & 1023)); }
  }
  return s;
}
function strBytes(s){ var b = utf8(s); return [(b.length >> 8) & 255, b.length & 255].concat(b); }
function remLen(n){ var out = []; do { var d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d); } while (n > 0); return out; }
function packet(first, body){ return new Uint8Array([first].concat(remLen(body.length), body)); }

function MqttLite(opts){
  opts = opts || {};
  this.brokers = opts.brokers && opts.brokers.length ? opts.brokers : DEFAULT_BROKERS;
  this.bi = 0;
  this.clientId = opts.clientId || ('pag' + Math.random().toString(16).slice(2, 12));
  this.ws = null; this.connected = false; this.closed = false;
  this.subs = {}; this.buf = []; this.pid = 1;
  this.pingTimer = null; this.retryTimer = null; this.connTimer = null;
  this.onconnect = null; this.onmessage = null; this.onclose = null;
  this.retries = 0;
}
MqttLite.prototype.connect = function(){
  var self = this;
  if (self.closed) return;
  var url = self.brokers[self.bi % self.brokers.length];
  var ws;
  try { ws = new WebSocket(url, ['mqtt']); } catch (e){ self.scheduleRetry(); return; }
  ws.binaryType = 'arraybuffer';
  self.ws = ws; self.buf = [];
  self.connTimer = setTimeout(function(){ if (!self.connected && self.ws === ws){ try { ws.close(); } catch (e){} } }, 6000);
  ws.onopen = function(){
    var body = strBytes('MQTT').concat([4, 2, 0, 30], strBytes(self.clientId));   // protocol level 4, clean session, keepalive 30s
    ws.send(packet(0x10, body));
  };
  ws.onmessage = function(ev){
    var d = ev.data, arr;
    if (typeof d === 'string') arr = utf8(d); else arr = new Uint8Array(d);
    for (var i = 0; i < arr.length; i++) self.buf.push(arr[i]);
    self.parse();
  };
  ws.onclose = function(){ self.onSockClose(ws); };
  ws.onerror = function(){ };
};
MqttLite.prototype.onSockClose = function(ws){
  if (this.ws !== ws) return;
  clearTimeout(this.connTimer);
  var was = this.connected;
  this.connected = false; this.ws = null;
  if (this.pingTimer){ clearInterval(this.pingTimer); this.pingTimer = null; }
  if (was && this.onclose) this.onclose();
  if (!this.closed){ this.bi++; this.scheduleRetry(); }
};
MqttLite.prototype.scheduleRetry = function(){
  var self = this;
  if (self.closed || self.retryTimer) return;
  var wait = Math.min(8000, 1000 + self.retries * 1000); self.retries++;
  self.retryTimer = setTimeout(function(){ self.retryTimer = null; self.connect(); }, wait);
};
MqttLite.prototype.parse = function(){
  var b = this.buf;
  while (b.length >= 2){
    var mult = 1, len = 0, i = 1, d;
    do { if (i >= b.length) return; d = b[i++]; len += (d & 127) * mult; mult *= 128; if (mult > 128 * 128 * 128) { b.length = 0; return; } } while (d & 128);
    if (b.length < i + len) return;
    var first = b[0], body = b.slice(i, i + len);
    b.splice(0, i + len);
    this.handle(first, body);
  }
};
MqttLite.prototype.handle = function(first, body){
  var type = first >> 4, self = this;
  if (type === 2){   // CONNACK
    clearTimeout(self.connTimer);
    if (body[1] !== 0){ try { self.ws.close(); } catch (e){} return; }
    self.connected = true; self.retries = 0;
    var t; for (t in self.subs) if (self.subs.hasOwnProperty(t)) self.sendSub(t);
    self.pingTimer = setInterval(function(){ self.sendRaw(new Uint8Array([0xc0, 0])); }, 20000);
    if (self.onconnect) self.onconnect();
  } else if (type === 3){   // PUBLISH (QoS 0 expected)
    var tl = (body[0] << 8) | body[1], topic = fromUtf8(body.slice(2, 2 + tl)), pos = 2 + tl;
    var qos = (first >> 1) & 3;
    if (qos > 0){ var id = (body[pos] << 8) | body[pos + 1]; pos += 2; if (qos === 1) self.sendRaw(new Uint8Array([0x40, 2, id >> 8, id & 255])); }
    var payload = fromUtf8(body.slice(pos));
    if (self.onmessage) self.onmessage(topic, payload);
  }
};
MqttLite.prototype.sendRaw = function(u8){ if (this.ws && this.ws.readyState === 1){ try { this.ws.send(u8); } catch (e){} } };
MqttLite.prototype.sendSub = function(topic){
  var id = this.pid++ & 0xffff || 1;
  this.sendRaw(packet(0x82, [id >> 8, id & 255].concat(strBytes(topic), [0])));
};
MqttLite.prototype.subscribe = function(topic){ this.subs[topic] = true; if (this.connected) this.sendSub(topic); };
MqttLite.prototype.publish = function(topic, payload){
  if (!this.connected) return false;
  this.sendRaw(packet(0x30, strBytes(topic).concat(utf8(String(payload)))));
  return true;
};
MqttLite.prototype.close = function(){
  this.closed = true;
  if (this.retryTimer){ clearTimeout(this.retryTimer); this.retryTimer = null; }
  if (this.pingTimer){ clearInterval(this.pingTimer); this.pingTimer = null; }
  if (this.ws){ try { if (this.connected) this.ws.send(new Uint8Array([0xe0, 0])); this.ws.close(); } catch (e){} }
  this.connected = false;
};
MqttLite.DEFAULT_BROKERS = DEFAULT_BROKERS;
root.MqttLite = MqttLite;
})(window);
