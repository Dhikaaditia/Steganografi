/* app.js — Menghubungkan antarmuka dengan Stego dan Metrics. */
(function () {
  'use strict';

  const MAX_PIXELS = 25_000_000; // batas agar browser tidak kehabisan memori
  const $ = (id) => document.getElementById(id);
  const num = (n) => n.toLocaleString('id-ID');

  // Gambar yang sedang dimuat pada tiap slot unggah.
  const images = { encode: null, decode: null, compareA: null, compareB: null };
  const requests = { encode: 0, decode: 0, compareA: 0, compareB: 0 };
  let encoded = null; // { file, url, original }
  let encodeJob = 0;
  let comparison = null; // { a, b, width, height }

  function showStatus(id, type, message) {
    const el = $(id);
    el.className = `alert ${type}`;
    el.textContent = message;
    el.hidden = false;
  }
  const clearStatus = (id) => { $(id).hidden = true; };

  /* ---------- Navigasi ---------- */
  const tabs = [...document.querySelectorAll('.tab')];

  function openTab(name) {
    if (!tabs.some((t) => t.dataset.tab === name)) name = 'encode';
    tabs.forEach((t) => {
      const active = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(active));
      $(`panel-${t.dataset.tab}`).hidden = !active;
    });
    if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
  }
  tabs.forEach((t) => t.addEventListener('click', () => openTab(t.dataset.tab)));
  window.addEventListener('hashchange', () => openTab(location.hash.slice(1)));
  openTab(location.hash.slice(1));

  /* ---------- Membaca gambar ---------- */
  async function loadImage(file) {
    if (!/^image\/(png|jpeg|webp|bmp|gif|x-ms-bmp)$/.test(file.type)) {
      throw new Error('File harus berupa gambar PNG, JPG, WEBP, BMP, atau GIF.');
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { premultiplyAlpha: 'none' });
    } catch {
      throw new Error('Gambar tidak dapat dibaca. File mungkin rusak.');
    }
    const { width, height } = bitmap;
    if (width * height > MAX_PIXELS) {
      bitmap.close();
      throw new Error(`Gambar terlalu besar (${width} × ${height}). Maksimum 25 megapiksel.`);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { file, width, height, canvas, data: ctx.getImageData(0, 0, width, height).data };
  }

  function drawPixels(canvas, data, width, height) {
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  }

  const slotStatus = { encode: 'encode-status', decode: 'decode-status', compareA: 'compare-status', compareB: 'compare-status' };

  async function setImage(slot, file) {
    const request = ++requests[slot];
    const preview = $(`${slot}-preview`);

    // Buang hasil lama agar tidak tertukar dengan gambar baru.
    images[slot] = null;
    preview.hidden = true;
    clearStatus(slotStatus[slot]);
    if (slot === 'encode') { resetEncodeResult(); updateCapacity(); }
    if (slot === 'decode') resetDecodeResult();
    if (slot.startsWith('compare')) resetComparison();
    if (!file) return;

    try {
      const image = await loadImage(file);
      if (request !== requests[slot]) return; // sudah ada unggahan yang lebih baru
      images[slot] = image;

      const view = preview.querySelector('canvas');
      view.width = image.width;
      view.height = image.height;
      view.getContext('2d').drawImage(image.canvas, 0, 0);
      preview.querySelector('figcaption').textContent =
        `${file.name} • ${num(image.width)} × ${num(image.height)} px • ${num(Math.ceil(file.size / 1024))} KB`;
      preview.hidden = false;

      if (slot === 'encode') {
        image.capacity = Stego.capacityBytes(image.data);
        updateCapacity();
      }
      if (slot === 'decode' && file.type !== 'image/png') {
        showStatus('decode-status', 'warn', 'File ini bukan PNG. Pesan LSB biasanya rusak pada format lain.');
      }
    } catch (error) {
      if (request === requests[slot]) showStatus(slotStatus[slot], 'error', error.message);
    }
  }

  const inputs = { encode: 'encode-file', decode: 'decode-file', compareA: 'compare-file-a', compareB: 'compare-file-b' };
  Object.entries(inputs).forEach(([slot, id]) => {
    $(id).addEventListener('change', (e) => {
      setImage(slot, e.target.files[0]);
      e.target.value = ''; // supaya file yang sama bisa dipilih lagi
    });
  });

  document.querySelectorAll('.dropzone').forEach((zone) => {
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('drag');
      if (e.dataTransfer.files[0]) setImage(zone.dataset.slot, e.dataTransfer.files[0]);
    });
  });
  // Cegah browser membuka file yang dijatuhkan di luar area unggah.
  ['dragover', 'drop'].forEach((type) => window.addEventListener(type, (e) => e.preventDefault()));

  /* ---------- Encoding ---------- */
  function updateCapacity() {
    const image = images.encode;
    const used = new TextEncoder().encode($('encode-text').value).length;
    const box = document.querySelector('.capacity');
    if (!image) {
      box.classList.remove('over');
      $('capacity-bar').style.width = '0';
      $('capacity-info').textContent = 'Unggah gambar untuk melihat kapasitas.';
      return;
    }
    const over = used > image.capacity;
    box.classList.toggle('over', over);
    const percent = image.capacity ? (used / image.capacity) * 100 : used ? 100 : 0;
    $('capacity-bar').style.width = `${Math.min(100, percent)}%`;
    $('capacity-info').textContent =
      `Terpakai ${num(used)} dari ${num(image.capacity)} byte` +
      (over ? ' — kapasitas gambar tidak mencukupi!' : '');
  }

  function resetEncodeResult() {
    encodeJob++;
    if (encoded) URL.revokeObjectURL(encoded.url);
    encoded = null;
    $('encode-result').hidden = true;
    $('encode-empty').hidden = false;
  }

  $('encode-text').addEventListener('input', () => {
    resetEncodeResult();
    clearStatus('encode-status');
    updateCapacity();
  });

  const toBlob = (canvas) =>
    new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Gagal membuat file PNG.'))), 'image/png'));

  $('encode-btn').addEventListener('click', async () => {
    resetEncodeResult();
    const job = encodeJob;
    const source = images.encode;
    const message = $('encode-text').value;
    if (!source) return showStatus('encode-status', 'error', 'Gambar belum diunggah. Pilih gambar asli terlebih dahulu.');
    if (!message) return showStatus('encode-status', 'error', 'Teks masih kosong. Tulis pesan yang ingin disisipkan.');

    const button = $('encode-btn');
    button.disabled = true;
    showStatus('encode-status', 'info', 'Memproses…');
    try {
      const pixels = Stego.embed(source.data, message);
      const canvas = document.createElement('canvas');
      drawPixels(canvas, pixels, source.width, source.height);
      const blob = await toBlob(canvas);

      // Verifikasi: baca ulang file PNG jadi dan pastikan pesannya utuh.
      const name = `${source.file.name.replace(/\.[^.]+$/, '')}_stego.png`;
      const file = new File([blob], name, { type: 'image/png' });
      const check = await loadImage(file);
      let decoded = null;
      try { decoded = Stego.extract(check.data); } catch { /* ditangani di bawah */ }
      const expected = new TextDecoder().decode(new TextEncoder().encode(message));
      if (decoded !== expected) {
        throw new Error('Verifikasi gagal: browser mengubah piksel gambar (mis. proteksi anti-fingerprinting). Coba browser lain.');
      }
      if (job !== encodeJob) return; // gambar atau teks sudah diganti

      encoded = { file, url: URL.createObjectURL(blob), original: source.file };
      $('encode-output').src = encoded.url;
      $('encode-output-info').textContent = `${name} • ${num(Math.ceil(blob.size / 1024))} KB`;
      $('download-btn').href = encoded.url;
      $('download-btn').download = name;
      $('encode-empty').hidden = true;
      $('encode-result').hidden = false;
      showStatus('encode-status', 'success', 'Berhasil! Teks disisipkan dan sudah diverifikasi dapat di-decode kembali.');
    } catch (error) {
      if (job === encodeJob) {
        showStatus('encode-status', error.message.startsWith('Kapasitas') ? 'warn' : 'error', error.message);
      }
    } finally {
      button.disabled = false;
      if (job !== encodeJob) clearStatus('encode-status');
    }
  });

  $('to-decode-btn').addEventListener('click', () => {
    openTab('decode');
    setImage('decode', encoded.file);
    window.scrollTo(0, 0);
  });
  $('to-compare-btn').addEventListener('click', () => {
    openTab('compare');
    setImage('compareA', encoded.original);
    setImage('compareB', encoded.file);
    window.scrollTo(0, 0);
  });

  /* ---------- Decoding ---------- */
  function resetDecodeResult() {
    $('decode-output').value = '';
    $('copy-btn').disabled = true;
    $('copy-btn').textContent = 'Salin pesan';
  }

  $('decode-btn').addEventListener('click', () => {
    resetDecodeResult();
    if (!images.decode) return showStatus('decode-status', 'error', 'Gambar belum diunggah. Pilih gambar berisi pesan terlebih dahulu.');
    try {
      const message = Stego.extract(images.decode.data);
      $('decode-output').value = message;
      $('copy-btn').disabled = false;
      showStatus('decode-status', 'success', `Pesan berhasil diekstrak (${num([...message].length)} karakter).`);
    } catch (error) {
      showStatus('decode-status', 'error', error.message);
    }
  });

  $('copy-btn').addEventListener('click', async () => {
    const output = $('decode-output');
    try {
      await navigator.clipboard.writeText(output.value);
    } catch {
      output.select();
      document.execCommand('copy');
    }
    $('copy-btn').textContent = 'Tersalin ✓';
  });

  /* ---------- Image Comparison ---------- */
  function resetComparison() {
    comparison = null;
    $('compare-result').hidden = true;
  }

  $('compare-btn').addEventListener('click', () => {
    resetComparison();
    const a = images.compareA;
    const b = images.compareB;
    if (!a || !b) {
      const missing = !a && !b ? 'Kedua gambar' : !a ? 'Gambar 1 (asli)' : 'Gambar 2 (hasil encoding)';
      return showStatus('compare-status', 'error', `${missing} belum diunggah.`);
    }
    if (a.width !== b.width || a.height !== b.height) {
      return showStatus('compare-status', 'error',
        `Ukuran gambar harus sama. Gambar 1: ${a.width} × ${a.height}, gambar 2: ${b.width} × ${b.height}.`);
    }
    clearStatus('compare-status');

    const result = Metrics.compare(a.data, b.data);
    comparison = { a: a.data, b: b.data, width: a.width, height: a.height };

    // Dibulatkan ke bawah agar tidak tertulis 100% padahal ada piksel berbeda.
    const similarity = result.changedPixels === 0 ? '100' : (Math.floor(result.similarity * 10000) / 10000).toFixed(4);
    $('stat-mse').textContent = result.mse === 0 ? '0' : result.mse < 0.000001 ? result.mse.toExponential(3) : result.mse.toFixed(6);
    $('stat-psnr').textContent = result.psnr === Infinity ? '∞ dB' : `${result.psnr.toFixed(2)} dB`;
    $('stat-similarity').textContent = `${similarity}%`;
    $('stat-changed').textContent = num(result.changedPixels);
    $('stat-detail').textContent = `dari ${num(result.totalPixels)} piksel`;

    let summary;
    if (result.changedPixels === 0) summary = 'Kedua gambar identik pada tingkat piksel.';
    else if (result.psnr >= 40) summary = 'Perbedaan sangat kecil dan umumnya tidak terlihat oleh mata.';
    else if (result.psnr >= 30) summary = 'Perbedaan kecil, mungkin terlihat jika diamati dengan teliti.';
    else summary = 'Perbedaan cukup besar dan kemungkinan terlihat jelas.';
    $('compare-summary').textContent =
      `${summary} Selisih terbesar per kanal: ${result.maxDiff}; kanal warna berubah: ${num(result.changedChannels)}.`;

    $('compare-result').hidden = false;
    renderDiff();
  });

  function renderDiff() {
    if (!comparison) return;
    const { a, b, width, height } = comparison;
    const mode = $('diff-mode').value;
    const gain = Number($('diff-gain').value);
    const zoom = $('diff-zoom').checked;
    const canvas = $('diff-canvas');

    drawPixels(canvas, Metrics.diffMap(a, b, mode, gain), width, height);

    if (zoom) {
      // Potong pojok kiri-atas (tempat LSB mulai menyisipkan) lalu perbesar.
      const w = Math.min(width, 160);
      const h = Math.min(height, 100);
      const crop = canvas.getContext('2d').getImageData(0, 0, w, h);
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').putImageData(crop, 0, 0);
      canvas.style.width = `${w * 8}px`;
    } else {
      canvas.style.width = '';
    }
    canvas.classList.toggle('zoomed', zoom);

    $('gain-control').hidden = mode !== 'amplify';
    $('gain-value').textContent = `${gain}×`;
    $('diff-note').textContent =
      (mode === 'highlight'
        ? 'Kuning = piksel berbeda; abu-abu gelap = piksel sama.'
        : 'Hitam = sama; warna terang = selisih kanal yang diperkuat.') +
      ' LSB mengisi piksel mulai dari kiri-atas, jadi pesan pendek hanya tampak sebagai garis tipis di bagian atas.';
  }

  ['diff-mode', 'diff-gain', 'diff-zoom'].forEach((id) => $(id).addEventListener('input', renderDiff));
})();
