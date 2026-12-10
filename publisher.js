/* Standalone, dependency-free GitHub Pages export. ZIP uses the STORE method. */
(function () {
  'use strict';

  const FIXED_FILES = [
    'index.html', 'app.js', 'editor.js', 'editor.css', 'publisher.js',
    'README.md'
  ];
  // Pages intentionally excludes .github from its deployed artifact. Keep the
  // workflow here so export works again from the public Pages address.
  const PAGES_WORKFLOW = `name: Deploy SS-Ai to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: github-pages
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Configure Pages
        uses: actions/configure-pages@v5
      - name: Upload website
        uses: actions/upload-pages-artifact@v3
        with:
          path: .
      - name: Deploy
        id: deployment
        uses: actions/deploy-pages@v4
`;
  const UTF8 = new TextEncoder();
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC_TABLE[n] = c >>> 0;
  }

  function mediaPath(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    let path;
    try { path = decodeURIComponent(value.trim()); }
    catch (_) { throw new Error('媒体路径包含无效编码：' + value); }
    if (!path.startsWith('media/') || /[\\\u0000-\u001f\u007f:?#]/.test(path) ||
        path.split('/').some(part => !part || part === '.' || part === '..') ||
        /%[0-9a-f]{2}/i.test(path)) {
      throw new Error('媒体必须使用 media/ 下的相对路径，请重新上传该文件：' + value);
    }
    return path;
  }

  function collectMedia(content) {
    const paths = new Set();
    function add(value) {
      const path = mediaPath(value);
      if (path) paths.add(path);
    }
    function visit(value, key) {
      if (Array.isArray(value)) { value.forEach(item => visit(item, key)); return; }
      if (value && typeof value === 'object') {
        Object.entries(value).forEach(([name, item]) => visit(item, name));
        return;
      }
      if (typeof value !== 'string') return;
      if (key === 'src' || key === 'poster') { add(value); return; }
      if (value.startsWith('media/')) add(value);
      if (/<(?:img|video|source|audio)\b/i.test(value)) {
        const html = new DOMParser().parseFromString(value, 'text/html');
        html.querySelectorAll('img[src],video[src],source[src],audio[src],video[poster]').forEach(el => {
          if (el.hasAttribute('src')) add(el.getAttribute('src'));
          if (el.hasAttribute('poster')) add(el.getAttribute('poster'));
        });
      }
    }
    visit(content, '');
    return paths;
  }

  async function readSiteFile(path) {
    const url = new URL(path.split('/').map(encodeURIComponent).join('/'), document.baseURI);
    let response;
    try { response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' }); }
    catch (_) { throw new Error('无法读取 ' + path + '。请通过本地预览或网站地址打开页面后再导出。'); }
    if (!response.ok) throw new Error('导出未完成：缺少文件 ' + path + '（HTTP ' + response.status + '）。');
    return response.blob();
  }

  async function crc32(blob) {
    let crc = 0xffffffff;
    // Reading bounded slices keeps a large video from becoming one large ArrayBuffer.
    for (let offset = 0; offset < blob.size; offset += 1024 * 1024) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + 1024 * 1024).arrayBuffer());
      for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function record(size) {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    return { bytes, u16: (offset, value) => view.setUint16(offset, value, true), u32: (offset, value) => view.setUint32(offset, value, true) };
  }

  async function makeZip(entries) {
    if (entries.length > 65535) throw new Error('文件数量超过 ZIP 支持范围。');
    const now = new Date();
    const date = ((Math.max(now.getFullYear(), 1980) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const localParts = [], directoryParts = [];
    let offset = 0, directorySize = 0;
    for (const [name, blob] of entries) {
      const encoded = UTF8.encode(name);
      if (encoded.length > 65535 || blob.size > 0xffffffff || offset + blob.size + encoded.length + 30 > 0xffffffff) {
        throw new Error('发布包超过 4 GiB，请先压缩大视频或使用外部视频地址。');
      }
      const checksum = await crc32(blob);
      const header = record(30);
      header.u32(0, 0x04034b50); header.u16(4, 20); header.u16(6, 0x0800);
      header.u16(8, 0); header.u16(10, time); header.u16(12, date);
      header.u32(14, checksum); header.u32(18, blob.size); header.u32(22, blob.size); header.u16(26, encoded.length);
      localParts.push(header.bytes, encoded, blob);
      const directory = record(46);
      directory.u32(0, 0x02014b50); directory.u16(4, 20); directory.u16(6, 20); directory.u16(8, 0x0800);
      directory.u16(10, 0); directory.u16(12, time); directory.u16(14, date);
      directory.u32(16, checksum); directory.u32(20, blob.size); directory.u32(24, blob.size);
      directory.u16(28, encoded.length); directory.u32(42, offset);
      directoryParts.push(directory.bytes, encoded);
      directorySize += 46 + encoded.length;
      offset += 30 + encoded.length + blob.size;
    }
    if (offset + directorySize + 22 > 0xffffffff) throw new Error('发布包超过 4 GiB，请先压缩大视频。');
    const end = record(22);
    end.u32(0, 0x06054b50); end.u16(8, entries.length); end.u16(10, entries.length);
    end.u32(12, directorySize); end.u32(16, offset);
    return new Blob([...localParts, ...directoryParts, end.bytes], { type: 'application/zip' });
  }

  async function exportZip(content, assets) {
    if (!content || typeof content !== 'object') throw new Error('没有可导出的站点内容。');
    if (assets && !(assets instanceof Map)) throw new Error('上传媒体列表格式不正确。');
    const media = collectMedia(content);
    const uploads = new Map();
    if (assets) {
      for (const [name, blob] of assets) {
        const path = mediaPath(name);
        if (!(blob instanceof Blob)) throw new Error('上传文件无法读取：' + name);
        uploads.set(path, blob);
      }
    }
    // Fail before offering a download if any required file cannot be read.
    const entries = [];
    for (const path of FIXED_FILES) entries.push([path, await readSiteFile(path)]);
    entries.push(['.nojekyll', new Blob([])]);
    entries.push(['.github/workflows/pages.yml', new Blob([PAGES_WORKFLOW], { type: 'text/yaml;charset=utf-8' })]);
    const json = JSON.stringify(content, null, 2);
    entries.push(['content.js', new Blob(['window.SSAI_CONTENT = ', json.replace(/</g, '\\u003c'), ';\n'], { type: 'text/javascript;charset=utf-8' })]);
    entries.push(['content.json', new Blob([json, '\n'], { type: 'application/json;charset=utf-8' })]);
    for (const path of media) entries.push([path, uploads.get(path) || await readSiteFile(path)]);
    const archive = await makeZip(entries);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    const filename = 'SS-Ai-GitHub-Pages-' + stamp + '.zip';
    const href = URL.createObjectURL(archive);
    const link = document.createElement('a');
    link.href = href; link.download = filename; link.hidden = true;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    return { filename, files: entries.length, size: archive.size };
  }

  window.SitePublisher = Object.freeze({ exportZip });
})();
