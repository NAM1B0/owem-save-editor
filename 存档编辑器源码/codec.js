/* OWEM1 codec. Numeric edits are written to the original JSON token stream. */
const ArchiveCodec = (() => {
  'use strict';
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const gzipHeader = Uint8Array.of(31, 139, 8, 0, 0, 0, 0, 0, 0, 19);
  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let n = 0; n < 8; n++) i = i & 1 ? (i >>> 1) ^ 0xedb88320 : i >>> 1;
    return i >>> 0;
  });
  function crc32(bytes) {
    let c = 0xffffffff;
    for (const byte of bytes) c = (c >>> 8) ^ crcTable[(c ^ byte) & 255];
    return (c ^ 0xffffffff) >>> 0;
  }
  function joinBytes(parts) {
    const all = new Uint8Array(parts.reduce((n, bytes) => n + bytes.length, 0));
    let pos = 0;
    for (const bytes of parts) {
      all.set(bytes, pos);
      pos += bytes.length;
    }
    return all;
  }
  function toBase64(bytes) {
    const pieces = [];
    for (let i = 0; i < bytes.length; i += 24576) {
      pieces.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
    }
    return pieces.join('');
  }
  function pack(json) {
    const raw = encoder.encode(json);
    const tail = new Uint8Array(8);
    const view = new DataView(tail.buffer);
    view.setUint32(0, crc32(raw), true);
    view.setUint32(4, raw.length, true);
    const body = pako.deflateRaw(raw, { level: 5, windowBits: 15, memLevel: 8, strategy: 0 });
    return 'OWEM1.' + toBase64(joinBytes([gzipHeader, body, tail]));
  }
  function unpack(text) {
    const code = text.replace(/\s/g, '');
    if (!code.startsWith('OWEM1.')) throw new Error('请粘贴以 OWEM1. 开头的完整存档码。');
    let raw;
    try {
      const gz = Uint8Array.from(atob(code.slice(6)), (c) => c.charCodeAt(0));
      if (gz.length < 18 || gz[0] !== 31 || gz[1] !== 139 || gz[2] !== 8) throw Error();
      raw = pako.ungzip(gz);
      const trailer = new DataView(gz.buffer, gz.byteOffset + gz.length - 8, 8);
      if (!raw || trailer.getUint32(4, true) !== raw.length || trailer.getUint32(0, true) !== crc32(raw))
        throw Error();
    } catch {
      throw new Error('存档码不完整或校验失败，请重新复制全文。');
    }
    let json;
    try {
      json = new SourceJSON(decoder.decode(raw));
    } catch {
      throw new Error('解压后的存档数据无法读取，请检查原始存档。');
    }
    return json;
  }
  function stringEnd(s, i) {
    for (i++; i < s.length; i++) {
      if (s[i] === '\\') i++;
      else if (s[i] === '"') return i + 1;
    }
    throw new Error('字符串不完整');
  }
  function space(s, i) {
    while (i < s.length && (s[i] === ' ' || s[i] === '\n' || s[i] === '\r' || s[i] === '\t')) i++;
    return i;
  }
  function valueEnd(s, i) {
    if (s[i] === '"') return stringEnd(s, i);
    if (s[i] === '{' || s[i] === '[') {
      let depth = 1;
      for (i++; i < s.length; i++) {
        const ch = s[i];
        if (ch === '"') i = stringEnd(s, i) - 1;
        else if (ch === '[' || ch === '{') depth++;
        else if ((ch === ']' || ch === '}') && --depth === 0) return i + 1;
      }
      throw new Error('容器不完整');
    }
    while (i < s.length && !/[\s,\]}]/.test(s[i])) i++;
    return i;
  }
  function arrayTokens(raw) {
    const result = [];
    let i = space(raw, 0);
    if (raw[i] !== '[') return result;
    i = space(raw, i + 1);
    while (raw[i] !== ']') {
      const end = valueEnd(raw, i);
      result.push(raw.slice(i, end));
      i = space(raw, end);
      if (raw[i] === ',') i = space(raw, i + 1);
    }
    return result;
  }
  const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
  const pathKey = (p) => JSON.stringify(p);
  class SourceJSON {
    constructor(text) {
      this.data = JSON.parse(text);
      this.text = text;
      const start = space(text, 0);
      this.root = { start, end: valueEnd(text, start) };
      this.indices = new Map();
      this.edits = new Map();
    }
    members(span) {
      if (!span || this.text[span.start] !== '{') return null;
      if (this.indices.has(span.start)) return this.indices.get(span.start);
      const s = this.text,
        members = new Map();
      let i = space(s, span.start + 1);
      while (s[i] !== '}') {
        const keyStart = i,
          keyEnd = stringEnd(s, i);
        const key = JSON.parse(s.slice(i, keyEnd));
        i = space(s, space(s, keyEnd) + 1);
        const end = valueEnd(s, i);
        members.set(key, { start: i, end, keyStart });
        i = space(s, end);
        if (s[i] === ',') i = space(s, i + 1);
      }
      this.indices.set(span.start, members);
      return members;
    }
    span(path) {
      let node = this.root;
      for (const key of path) {
        node = this.members(node)?.get(key);
        if (!node) return null;
      }
      return node;
    }
    original(path) {
      const span = this.span(path);
      return span ? this.text.slice(span.start, span.end) : undefined;
    }
    raw(path) {
      const entry = this.edits.get(pathKey(path));
      return entry && !entry.order ? entry.raw : this.original(path);
    }
    // Store key order independently of numeric edits. An object replacement
    // would mask its edited children and reformat untouched decimal tokens.
    reorder(path, order) {
      const original = [...(this.members(this.span(path))?.keys() || [])];
      if (order.every((key, i) => key === original[i])) this.reset(path);
      else this.edits.set(pathKey(path), {path, order: [...order]});
    }
    put(path, raw) {
      const key = pathKey(path);
      if (this.original(path) === raw) this.edits.delete(key);
      else this.edits.set(key, { path, raw });
    }
    reset(path) {
      this.edits.delete(pathKey(path));
    }
    serialize() {
      if (!this.edits.size) return this.text;
      const tree = { children: new Map() };
      for (const edit of this.edits.values()) {
        let branch = tree;
        for (const key of edit.path) {
          if (!branch.children.has(key)) branch.children.set(key, { children: new Map() });
          branch = branch.children.get(key);
        }
        if (edit.order) branch.order = edit.order;
        else {
          branch.leaf = true;
          branch.raw = edit.raw;
        }
      }
      const render = (branch, span) => {
        if (branch.leaf) return branch.raw;
        const members = this.members(span) || new Map();
        const changed = new Map();
        for (const [key, child] of branch.children) changed.set(key, render(child, members.get(key)));
        const restructure =
          branch.order ||
          !span ||
          this.text[span.start] !== '{' ||
          [...changed].some(([k, v]) => !members.has(k) || v === undefined);
        if (!restructure) {
          let cursor = span.start;
          const parts = [];
          for (const [key, sub] of members) {
            if (!changed.has(key)) continue;
            parts.push(this.text.slice(cursor, sub.start), changed.get(key));
            cursor = sub.end;
          }
          parts.push(this.text.slice(cursor, span.end));
          return parts.join('');
        }
        const parts = new Map();
        for (const [key, sub] of members) {
          if (!changed.has(key)) parts.set(key, this.text.slice(sub.keyStart, sub.end));
          else if (changed.get(key) !== undefined)
            parts.set(key, this.text.slice(sub.keyStart, sub.start) + changed.get(key));
        }
        for (const [key, val] of changed) {
          if (!members.has(key) && val !== undefined) parts.set(key, JSON.stringify(key) + ':' + val);
        }
        const keys = branch.order ? new Set([...branch.order, ...parts.keys()]) : parts.keys();
        return '{' + [...keys].filter(k => parts.has(k)).map(k => parts.get(k)).join(',') + '}';
      };
      return (
        this.text.slice(0, this.root.start) + render(tree, this.root) + this.text.slice(this.root.end)
      );
    }
  }
  // Keep Word's text contiguous for copying. Multiple runs avoid long individual text nodes.
  // ZIP entries are stored using the same raw DEFLATE implementation used by the save codec.
  function zip(files) {
    const local = [],
      central = [];
    let offset = 0;
    for (const [name, content] of Object.entries(files)) {
      const filename = encoder.encode(name),
        plain = encoder.encode(content),
        compressed = pako.deflateRaw(plain, { level: 5 });
      const checksum = crc32(plain);
      const h = new Uint8Array(30),
        v = new DataView(h.buffer);
      v.setUint32(0, 0x04034b50, true);
      v.setUint16(4, 20, true);
      v.setUint16(8, 8, true);
      v.setUint16(12, 33, true);
      v.setUint32(14, checksum, true);
      v.setUint32(18, compressed.length, true);
      v.setUint32(22, plain.length, true);
      v.setUint16(26, filename.length, true);
      const ch = new Uint8Array(46),
        cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      ch.set(h.subarray(4, 28), 6);
      cv.setUint32(42, offset, true);
      central.push(ch, filename);
      local.push(h, filename, compressed);
      offset += h.length + filename.length + compressed.length;
    }
    const index = joinBytes(central),
      end = new Uint8Array(22),
      v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, central.length / 2, true);
    v.setUint16(10, central.length / 2, true);
    v.setUint32(12, index.length, true);
    v.setUint32(16, offset, true);
    return joinBytes([...local, index, end]);
  }
  function docx(code) {
    if (!/^OWEM1\.[A-Za-z0-9+/]+=*$/.test(code)) throw Error('请先导出有效的存档码。');
    const runs = [];
    for (let i = 0; i < code.length; i += 1500) {
      runs.push('<w:r><w:rPr><w:noProof/></w:rPr><w:t>' + code.slice(i, i + 1500) + '</w:t></w:r>');
    }
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return zip({
      '[Content_Types].xml':
        xml +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels':
        xml +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml':
        xml +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:wordWrap w:val="1"/></w:pPr>' +
        runs.join('') +
        '</w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr></w:body></w:document>'
    });
  }
  function txt(code) {
    const bytes = new Uint8Array(2 + code.length * 2);
    bytes.set([255, 254]);
    for (let i = 0; i < code.length; i++) bytes[2 + i * 2] = code.charCodeAt(i);
    return bytes;
  }
  return { pack, unpack, docx, txt, SourceJSON, arrayTokens, own };
})();
