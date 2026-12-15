/* ===========================================================
   极简 ZIP（仅 store 模式，无压缩）打包 / 解包
   用途：教师端把已上传的本地音频打包成一个 .zip 分发给其他机器
   音频本身已是压缩格式，store 模式不会明显增大体积
   =========================================================== */
const Zip = (function () {
  let T = null;
  function crcTable() {
    if (T) return T;
    T = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      T[n] = c;
    }
    return T;
  }
  function crc32(u8) {
    const t = crcTable(); let c = -1;
    for (let i = 0; i < u8.length; i++) c = (c >>> 8) ^ t[(c ^ u8[i]) & 0xFF];
    return (c ^ -1) >>> 0;
  }
  function dosTime(d) {
    d = d || new Date();
    return { t: ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, d: (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF };
  }

  /* files: [{name, data: Uint8Array|ArrayBuffer}] → Blob */
  function make(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let off = 0;
    const tm = dosTime();
    files.forEach(function (f) {
      const name = enc.encode(f.name);
      const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
      const crc = crc32(data);
      const lh = new Uint8Array(30 + name.length);
      const v = new DataView(lh.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
      v.setUint16(8, 0, true); v.setUint16(10, tm.t, true); v.setUint16(12, tm.d, true);
      v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true);
      v.setUint16(26, name.length, true); v.setUint16(28, 0, true);
      lh.set(name, 30);
      parts.push(lh, data);

      const ch = new Uint8Array(46 + name.length);
      const c = new DataView(ch.buffer);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, tm.t, true); c.setUint16(14, tm.d, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint16(30, 0, true); c.setUint16(32, 0, true);
      c.setUint16(34, 0, true); c.setUint16(36, 0, true); c.setUint32(38, 0, true);
      c.setUint32(42, off, true);
      ch.set(name, 46);
      central.push(ch);

      off += lh.length + data.length;
    });
    const cdSize = central.reduce(function (s, x) { return s + x.length; }, 0);
    const eocd = new Uint8Array(22);
    const e = new DataView(eocd.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(4, 0, true); e.setUint16(6, 0, true);
    e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cdSize, true); e.setUint32(16, off, true); e.setUint16(20, 0, true);
    return new Blob(parts.concat(central, [eocd]), { type: 'application/zip' });
  }

  /* ArrayBuffer → [{name, data: Uint8Array}] */
  function read(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let eo = -1;
    for (let i = u8.length - 22; i >= 0 && i > u8.length - 66000; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
    }
    if (eo < 0) throw new Error('不是有效的 zip 文件');
    const n = dv.getUint16(eo + 10, true), cdOff = dv.getUint32(eo + 16, true);
    const dec = new TextDecoder();
    const out = []; let p = cdOff;
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true), sz = dv.getUint32(p + 24, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      const lnl = dv.getUint16(lho + 26, true), lel = dv.getUint16(lho + 28, true);
      const start = lho + 30 + lnl + lel;
      out.push({ name: name, data: u8.slice(start, start + sz) });
      p += 46 + nl + el + cl;
    }
    return out;
  }
  return { make: make, read: read, crc32: crc32 };
})();
