/* =====================================================================
   EXPORT: frame-exact video, PNG frames, ZIP archives
   ===================================================================== */
const Exporter = (() => {
const tick = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
const toBlob = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('This browser could not create the PNG. Try 1080p.')), 'image/png'));

/* ---- ZIP writer: stores files uncompressed (PNG and video are already compressed) ---- */
const CRC = (() => { const T = Array.from({length: 8}, () => new Uint32Array(256)); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ c >>> 1 : c >>> 1; T[0][i] = c; } for (let i = 0; i < 256; i++) for (let k = 1; k < 8; k++) T[k][i] = T[0][T[k - 1][i] & 255] ^ T[k - 1][i] >>> 8;
  return u => { let c = ~0, i = 0; const n = u.length - 7; for (; i < n; i += 8) { c ^= u[i] | u[i + 1] << 8 | u[i + 2] << 16 | u[i + 3] << 24; c = T[7][c & 255] ^ T[6][c >>> 8 & 255] ^ T[5][c >>> 16 & 255] ^ T[4][c >>> 24] ^ T[3][u[i + 4]] ^ T[2][u[i + 5]] ^ T[1][u[i + 6]] ^ T[0][u[i + 7]]; } for (; i < u.length; i++) c = T[0][(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; }; })();
class Zip {
  constructor() { this.parts = []; this.dir = []; this.size = 0; this.count = 0; }
  async add(name, blob) {
    const crc = CRC(new Uint8Array(await blob.arrayBuffer())), n = new TextEncoder().encode(name), d = new Date(), tm = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, dt = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    const common = v => { v.setUint16(0, 20, true); v.setUint16(2, 0x800, true); v.setUint16(6, tm, true); v.setUint16(8, dt, true); v.setUint32(10, crc, true); v.setUint32(14, blob.size, true); v.setUint32(18, blob.size, true); v.setUint16(22, n.length, true); };
    const h = new Uint8Array(30 + n.length), hv = new DataView(h.buffer); hv.setUint32(0, 0x04034b50, true); common(new DataView(h.buffer, 4)); h.set(n, 30);
    const c = new Uint8Array(46 + n.length), cv = new DataView(c.buffer); cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); common(new DataView(c.buffer, 6)); cv.setUint32(42, this.size, true); c.set(n, 46);
    this.parts.push(h, blob); this.dir.push(c); this.size += h.length + blob.size; this.count++;
  }
  finish() { const cs = this.dir.reduce((a, c) => a + c.length, 0), e = new Uint8Array(22), v = new DataView(e.buffer); v.setUint32(0, 0x06054b50, true); v.setUint16(8, this.count, true); v.setUint16(10, this.count, true); v.setUint32(12, cs, true); v.setUint32(16, this.size, true); return new Blob([...this.parts, ...this.dir, e], {type: 'application/zip'}); }
}

/* ---- video ---- */
const bitrate = (w, h, fps, q) => Math.round(w * h * fps * .3 * q * (w * h > 4e6 ? .6 : 1));
async function codec(kind, w, h, fps, q) {
  if (typeof VideoEncoder === 'undefined') return null;
  const list = kind === 'mp4' ? ['avc1.640028', 'avc1.64002a', 'avc1.640033', 'avc1.640034', 'avc1.4d0033', 'avc1.42e033'] : ['vp09.00.40.08', 'vp09.00.51.08', 'vp8', 'av01.0.08M.08'];
  for (const c of list) for (const hw of ['no-preference', 'prefer-software']) { const conf = {codec: c, width: w, height: h, bitrate: bitrate(w, h, fps, q), framerate: fps, latencyMode: 'quality', hardwareAcceleration: hw}; if (c.startsWith('avc')) conf.avc = {format: 'avc'}; try { if ((await VideoEncoder.isConfigSupported(conf)).supported) return conf; } catch (e) {} }
  return null;
}
/* Renders frame f of the sequence at any size. Pages are printed once per cut and reused. */
function renderer(cfg, seq, asp, s) {
  const A = Engine.ASPECTS[asp]; s *= A.k || 1; const c = Engine.mk(A.w * s, A.h * s), pages = new Map(), page = i => { let p = pages.get(i); if (!p) { p = Engine.bake(seq.cards[i], asp, s, cfg); pages.set(i, p); for (const k of pages.keys()) if (k < i - 1 || k > i + 1) pages.delete(k); } return p; };
  return {canvas: c, draw(f) { const i = Engine.cardAt(seq, f), moving = i > 0 && f - seq.starts[i] < (seq.moves[i]?.land || 0), prev = moving ? page(i - 1) : null; Engine.compose(c.g, page(i), seq, f, s, asp, cfg, prev); return c; }};
}
async function video(kind, cfg, seq, asp, s, q, on, stop) {
  const R = renderer(cfg, seq, asp, s), {width: w, height: h} = R.canvas, fps = cfg.fps, conf = await codec(kind, w, h, fps, q);
  if (!conf) return kind === 'webm' && window.MediaRecorder && R.canvas.captureStream ? realtime(R, seq, fps, q, on, stop) : Promise.reject(new Error(`This browser cannot encode ${kind === 'mp4' ? 'MP4 (H.264)' : 'WebM'} at ${w} × ${h}. ${s > 1 ? 'Try the standard size, or' : 'Try'} ${kind === 'mp4' ? 'WebM' : 'MP4'}, or the PNG sequence.`));
  const M = kind === 'mp4' ? Mp4Muxer : WebMMuxer, target = new M.ArrayBufferTarget();
  const mux = new M.Muxer(kind === 'mp4' ? {target, video: {codec: 'avc', width: w, height: h, frameRate: fps}, fastStart: 'in-memory'} : {target, video: {codec: conf.codec.startsWith('vp09') ? 'V_VP9' : conf.codec === 'vp8' ? 'V_VP8' : 'V_AV1', width: w, height: h, frameRate: fps}});
  let err = null, got = 0; const enc = new VideoEncoder({output: (c, m) => { try { mux.addVideoChunk(c, m); got++; } catch (e) { err = e; } }, error: e => err = e}); enc.configure(conf);
  try {
    for (let f = 0; f < seq.total; f++) { if (stop()) throw new DOMException('Cancelled', 'AbortError'); if (err) throw err; R.draw(f); const fr = new VideoFrame(R.canvas, {timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps)}); enc.encode(fr, {keyFrame: f % fps === 0}); fr.close(); on((f + 1) / seq.total, f); do await tick(); while (enc.encodeQueueSize > 6 && !err); }
    await enc.flush(); if (err) throw err; mux.finalize(); return Object.assign(new Blob([target.buffer], {type: 'video/' + kind}), {dropped: seq.total - got});
  } finally { if (enc.state !== 'closed') enc.close(); }
}
/* Last resort for browsers without a frame-exact encoder: record in real time */
async function realtime(R, seq, fps, q, on, stop) {
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)); if (!type) throw new Error('This browser cannot create WebM. Try MP4 or the PNG sequence.');
  R.draw(0); const st = R.canvas.captureStream(fps), rec = new MediaRecorder(st, {mimeType: type, videoBitsPerSecond: bitrate(R.canvas.width, R.canvas.height, fps, q)}), parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data); const done = new Promise(r => rec.onstop = r); rec.start(); const t0 = performance.now();
  for (let f = 0; f < seq.total; f++) { if (stop()) { rec.stop(); throw new DOMException('Cancelled', 'AbortError'); } R.draw(f); on((f + 1) / seq.total, f); await new Promise(r => setTimeout(r, Math.max(0, t0 + (f + 1) * 1000 / fps - performance.now()))); }
  rec.stop(); await done; return new Blob(parts, {type: 'video/webm'});
}

/* ---- saving: the Claude viewer has its own save prompt; a standalone file uses the browser's ---- */
let dl; const platform = () => dl ||= (window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null));
async function save(name, data) {
  const d = await platform(); if (d) { await d.save({filename: name, data}); return true; }
  if (window.claude?.use) throw Object.assign(new Error('Saving is not available in this view. Open the artifact in claude.ai in a browser.'), {code: 'unavailable'});
  const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return true;
}
return {Zip, codec, bitrate, renderer, video, save, tick, toBlob, CRC};
})();
