/*
 * stego.js — Inti steganografi LSB (tanpa ketergantungan pada DOM).
 *
 * Format data yang disisipkan (big-endian):
 *   4 byte  penanda "SLAB"
 *   4 byte  panjang pesan (dalam byte UTF-8)
 *   4 byte  CRC-32 pesan (untuk mendeteksi data rusak)
 *   n byte  pesan (UTF-8)
 *
 * Bit disisipkan ke LSB kanal R, G, B secara berurutan dari kiri-atas.
 * Hanya piksel yang sepenuhnya buram (alpha = 255) yang dipakai, karena
 * browser dapat mengubah nilai warna piksel transparan saat disimpan.
 */
(function (global) {
  'use strict';

  const MAGIC = [0x53, 0x4c, 0x41, 0x42]; // "SLAB"
  const HEADER_BYTES = 12;

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (let k = 0; k < 8; k++) {
        crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function countOpaquePixels(data) {
    let n = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] === 255) n++;
    }
    return n;
  }

  /** Kapasitas maksimum pesan dalam byte (sudah dikurangi header). */
  function capacityBytes(data) {
    return Math.max(0, Math.floor((countOpaquePixels(data) * 3) / 8) - HEADER_BYTES);
  }

  /** Indeks kanal R/G/B dari piksel buram, secara berurutan. */
  function* channelIndexes(data) {
    for (let p = 0; p < data.length; p += 4) {
      if (data[p + 3] !== 255) continue;
      yield p;
      yield p + 1;
      yield p + 2;
    }
  }

  /** Mengembalikan salinan data piksel yang sudah berisi pesan. */
  function embed(data, message) {
    const payload = new TextEncoder().encode(message);
    const capacity = capacityBytes(data);
    if (payload.length > capacity) {
      throw new Error(
        `Kapasitas gambar tidak mencukupi: pesan ${payload.length} byte, kapasitas ${capacity} byte.`
      );
    }

    const packet = new Uint8Array(HEADER_BYTES + payload.length);
    const view = new DataView(packet.buffer);
    packet.set(MAGIC, 0);
    view.setUint32(4, payload.length);
    view.setUint32(8, crc32(payload));
    packet.set(payload, HEADER_BYTES);

    const output = new Uint8ClampedArray(data);
    const channels = channelIndexes(data);
    for (const byte of packet) {
      for (let bit = 7; bit >= 0; bit--) {
        const i = channels.next().value;
        output[i] = (output[i] & 0xfe) | ((byte >> bit) & 1);
      }
    }
    return output;
  }

  function readBytes(data, channels, count) {
    const bytes = new Uint8Array(count);
    for (let n = 0; n < count; n++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        byte = (byte << 1) | (data[channels.next().value] & 1);
      }
      bytes[n] = byte;
    }
    return bytes;
  }

  /** Mengekstrak pesan. Melempar Error bila tidak ada atau rusak. */
  function extract(data) {
    const notFound = 'Tidak ditemukan pesan StegoLab pada gambar ini.';
    const maxBytes = Math.floor((countOpaquePixels(data) * 3) / 8);
    if (maxBytes < HEADER_BYTES) throw new Error(notFound);

    const channels = channelIndexes(data);
    const header = readBytes(data, channels, HEADER_BYTES);
    if (!MAGIC.every((b, i) => header[i] === b)) throw new Error(notFound);

    const view = new DataView(header.buffer);
    const length = view.getUint32(4);
    const checksum = view.getUint32(8);
    const damaged = 'Data pesan rusak. Kemungkinan gambar sudah diubah, dikompresi, atau di-resize.';
    if (length > maxBytes - HEADER_BYTES) throw new Error(damaged);

    const payload = readBytes(data, channels, length);
    if (crc32(payload) !== checksum) throw new Error(damaged);
    return new TextDecoder().decode(payload);
  }

  global.Stego = { HEADER_BYTES, capacityBytes, embed, extract };
})(typeof window !== 'undefined' ? window : globalThis);
