/*
 * metrics.js — Perbandingan dua gambar berukuran sama (data RGBA).
 *
 *   MSE  = Σ (A − B)² / (lebar × tinggi × 3)       kanal R, G, B
 *   PSNR = 10 × log10(255² / MSE)                  satuan dB
 *   Kemiripan = piksel identik / total piksel × 100%
 */
(function (global) {
  'use strict';

  function compare(a, b) {
    if (a.length !== b.length) throw new Error('Ukuran data gambar berbeda.');

    const totalPixels = a.length / 4;
    let squared = 0;
    let changedPixels = 0;
    let changedChannels = 0;
    let maxDiff = 0;

    for (let p = 0; p < a.length; p += 4) {
      let changed = a[p + 3] !== b[p + 3];
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(a[p + c] - b[p + c]);
        if (d === 0) continue;
        changed = true;
        changedChannels++;
        squared += d * d;
        if (d > maxDiff) maxDiff = d;
      }
      if (changed) changedPixels++;
    }

    const mse = squared / (totalPixels * 3);
    return {
      mse,
      psnr: mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse),
      similarity: ((totalPixels - changedPixels) / totalPixels) * 100,
      totalPixels,
      changedPixels,
      changedChannels,
      maxDiff,
    };
  }

  /**
   * Membuat peta perbedaan.
   *   mode "highlight": gambar asli diredupkan, piksel berubah diberi warna kuning.
   *   mode "amplify"  : |A − B| × gain pada latar hitam.
   */
  function diffMap(a, b, mode, gain) {
    const out = new Uint8ClampedArray(a.length);
    for (let p = 0; p < a.length; p += 4) {
      const dr = Math.abs(a[p] - b[p]);
      const dg = Math.abs(a[p + 1] - b[p + 1]);
      const db = Math.abs(a[p + 2] - b[p + 2]);
      const changed = dr || dg || db || a[p + 3] !== b[p + 3];

      if (mode === 'amplify') {
        out[p] = dr * gain;
        out[p + 1] = dg * gain;
        out[p + 2] = db * gain;
      } else if (changed) {
        out[p] = 255;
        out[p + 1] = 214;
        out[p + 2] = 10;
      } else {
        const gray = (0.299 * a[p] + 0.587 * a[p + 1] + 0.114 * a[p + 2]) * 0.3;
        out[p] = out[p + 1] = out[p + 2] = gray;
      }
      out[p + 3] = 255;
    }
    return out;
  }

  global.Metrics = { compare, diffMap };
})(typeof window !== 'undefined' ? window : globalThis);
