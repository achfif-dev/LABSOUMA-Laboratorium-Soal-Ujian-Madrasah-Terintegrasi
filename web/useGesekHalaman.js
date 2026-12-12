// Geser (swipe) halaman kitab di layar sentuh, seperti membuka lembaran: halaman ikut jari, dilepas cukup jauh (atau disentak cepat) = pindah.
// Hanya sentuhan: mouse di komputer tetap bisa memblok teks seperti biasa. Gulir menurun, blok teks, tombol, kolom isian,
// dan tabel yang bisa digulir mendatar tidak dianggap geser halaman. Arah mengikuti kitab (Arab: jari ke kanan = berikutnya).
// `areaRef` = pembungkus yang menerima sentuhan; yang digeser adalah elemen bertanda `data-gesek-isi` di dalamnya.
// Panggil `selesaiMuat()` setiap halaman baru selesai tampil: lembaran baru masuk dari sisi berlawanan.
import { useCallback, useEffect, useRef } from 'react';
import { arahGesek, kunciSumbu } from './lib/gesek.js';

const ABAIKAN = 'input,select,textarea,button,a,label,[role="slider"],[contenteditable="true"]';
const DURASI = 150; // ms

function bisaGulirMendatar(el, batas) {
  for (let n = el; n && n !== batas; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1) {
      const o = getComputedStyle(n).overflowX;
      if (o === 'auto' || o === 'scroll') return true;
    }
  }
  return false;
}
const adaBlok = () => { try { const s = window.getSelection(); return !!s && !s.isCollapsed && String(s).length > 0; } catch { return false; } };
const kurangGerak = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function useGesekHalaman({ areaRef, aktif, arab, bisaMaju, bisaMundur, geser }) {
  const p = useRef({});
  p.current = { aktif, arab, bisaMaju, bisaMundur, geser };
  const menunggu = useRef(0);   // arah keluar (-1/+1) bila lembaran baru sedang ditunggu
  const timer = useRef(null);
  const timerCadang = useRef(null);

  const isiEl = () => (areaRef.current ? areaRef.current.querySelector('[data-gesek-isi]') : null);
  const pulihkan = (el, anim) => {
    if (!el) return;
    el.style.transition = anim ? `transform ${DURASI}ms ease-out, opacity ${DURASI}ms ease-out` : 'none';
    el.style.transform = ''; el.style.opacity = '';
  };

  const selesaiMuat = useCallback(() => {
    if (!menunggu.current) return;
    clearTimeout(timerCadang.current);
    const el = isiEl(); const arah = menunggu.current; menunggu.current = 0;
    if (!el || kurangGerak()) { pulihkan(el, false); return; }
    const lebar = el.clientWidth || 300;
    el.style.transition = 'none'; el.style.transform = `translateX(${-arah * lebar * 0.35}px)`; el.style.opacity = '0';
    void el.offsetWidth; // paksa gambar ulang agar transisi masuk berjalan
    pulihkan(el, true);
  }, []);

  // Pasang pendengar sentuh ke `area`; mengembalikan fungsi pelepas.
  const pasang = (area) => {
    let s = null;
    const batal = (anim) => { if (s) pulihkan(s.el, anim); s = null; };

    const mulai = (e) => {
      if (!p.current.aktif || e.touches.length !== 1 || menunggu.current) { s = null; return; }
      const t = e.target;
      if (!(t instanceof Element) || t.closest(ABAIKAN) || bisaGulirMendatar(t, area) || adaBlok()) { s = null; return; }
      const el = isiEl(); if (!el) { s = null; return; }
      const c = e.touches[0];
      s = { x: c.clientX, y: c.clientY, t: Date.now(), sumbu: null, el, lebar: el.clientWidth || area.clientWidth || 300 };
    };
    const gerak = (e) => {
      if (!s) return;
      if (e.touches.length !== 1 || adaBlok()) { batal(true); return; }
      const c = e.touches[0]; const dx = c.clientX - s.x; const dy = c.clientY - s.y;
      if (!s.sumbu) s.sumbu = kunciSumbu(dx, dy);
      if (s.sumbu === 'y') { s = null; return; }
      if (s.sumbu !== 'x') return;
      const ke = dx > 0 ? 1 : -1;
      const arah = p.current.arab ? ke : -ke;
      const boleh = arah > 0 ? p.current.bisaMaju : p.current.bisaMundur;
      const geserPx = boleh ? dx * 0.8 : dx * 0.18; // di ujung kitab: tertahan seperti karet
      s.el.style.transition = 'none';
      s.el.style.transform = `translateX(${geserPx}px)`;
      s.el.style.opacity = String(1 - Math.min(0.45, Math.abs(dx) / s.lebar));
    };
    const lepas = (e) => {
      if (!s) return;
      const c = e.changedTouches && e.changedTouches[0];
      const dx = c ? c.clientX - s.x : 0; const dy = c ? c.clientY - s.y : 0;
      const { el, lebar } = s; const sumbu = s.sumbu; const durasi = Date.now() - s.t;
      s = null;
      if (sumbu !== 'x') { pulihkan(el, false); return; }
      const arah = arahGesek({ dx, dy, lebar, durasi, arab: p.current.arab });
      const boleh = arah > 0 ? p.current.bisaMaju : arah < 0 ? p.current.bisaMundur : false;
      if (!arah || !boleh) { pulihkan(el, true); return; }
      const ke = dx > 0 ? 1 : -1;
      if (kurangGerak()) { pulihkan(el, false); p.current.geser(arah); return; }
      menunggu.current = ke;
      el.style.transition = `transform ${DURASI}ms ease-in, opacity ${DURASI}ms ease-in`;
      el.style.transform = `translateX(${ke * lebar * 0.45}px)`; el.style.opacity = '0';
      clearTimeout(timer.current); clearTimeout(timerCadang.current);
      timer.current = setTimeout(() => p.current.geser(arah), DURASI);
      // Cadangan: halaman tidak berganti (gagal memuat / batal) = jangan biarkan teks tetap tak terlihat.
      timerCadang.current = setTimeout(() => { menunggu.current = 0; pulihkan(isiEl(), true); }, 1500);
    };
    area.addEventListener('touchstart', mulai, { passive: true });
    area.addEventListener('touchmove', gerak, { passive: true });
    area.addEventListener('touchend', lepas, { passive: true });
    const batalSentuh = () => batal(true);
    area.addEventListener('touchcancel', batalSentuh, { passive: true });
    return () => {
      area.removeEventListener('touchstart', mulai); area.removeEventListener('touchmove', gerak);
      area.removeEventListener('touchend', lepas); area.removeEventListener('touchcancel', batalSentuh);
    };
  };

  // Area isi kitab baru ada setelah kitab dipilih (sebelumnya layar pilih kitab), dan bisa dibuat ulang: cek tiap render, pasang ulang bila elemennya berganti.
  const terpasang = useRef(null);
  useEffect(() => {
    const area = areaRef.current;
    if (terpasang.current && terpasang.current.area === area) return;
    if (terpasang.current) { terpasang.current.lepas(); terpasang.current = null; }
    if (area) terpasang.current = { area, lepas: pasang(area) };
  });
  useEffect(() => () => {
    if (terpasang.current) terpasang.current.lepas();
    terpasang.current = null; clearTimeout(timer.current); clearTimeout(timerCadang.current);
  }, []);

  return { selesaiMuat };
}
