import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';

let vite; let S;
before(async () => {
  globalThis.window ??= globalThis; globalThis.document ??= { visibilityState: 'visible' };
  vite = await createServer({ root: process.cwd(), server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
  await vite.ssrLoadModule('/web/globals.js').catch(() => {});
  window.Bentuk ??= await vite.ssrLoadModule('/web/lib/bentuk.js');
  S = (await vite.ssrLoadModule('/web/SuntingSoal.jsx')).default;
});
after(async () => { if (vite) await vite.close(); });
const q = { id: 's1', bentuk: 'pilgan', level: 'L2', pertanyaan: 'Apa hukumnya?', opsi: { A: 'wajib', B: 'sunah' }, kunci: 'A', pembahasan: 'x', hal: '12' };
const render = (p) => renderToString(React.createElement(S, { onSimpan: async () => true, onBatal() {}, ...p }));

test('form di tempat memuat isi soal; tombol kirim hanya bila diizinkan', () => {
  const html = render({ q, bisaKirim: true });
  for (const t of ['Apa hukumnya?', 'wajib', 'value="12"', 'kirim ke editor', 'L3 – HOTS']) assert.ok(html.includes(t), t);
  assert.ok(!render({ q }).includes('kirim ke editor'));
});
