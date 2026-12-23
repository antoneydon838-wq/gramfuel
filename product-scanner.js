(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const panel = byId('scan-product');
  const form = byId('scan-product-form');
  const photoPreview = byId('scan-preview');
  const camera = byId('scan-camera');
  const video = byId('scan-video');
  const openCamera = byId('scan-camera-open');
  const closeCamera = byId('scan-camera-close');
  const read = byId('scan-read');
  const takePack = byId('scan-pack');
  const status = byId('scan-status');
  const ocrDetails = byId('scan-ocr-details');
  const ocrText = byId('scan-ocr-text');
  const name = byId('scan-name');
  const basis = byId('scan-basis');
  const energyUnit = byId('scan-energy-unit');
  const energy = byId('scan-energy');
  const servingEnergy = byId('scan-serving-energy');
  const servingSize = byId('scan-serving-size');
  const protein = byId('scan-protein');
  const fat = byId('scan-fat');
  const extraDetails = byId('scan-extra-details');
  const extraNutrients = [
    { key: 'saturated', label: 'saturated fat', unit: 'g', row: /^(?:[-–—•]\s*)?(?:fat\s*[,]?\s*)?saturated\b/i },
    { key: 'carbs', label: 'carbohydrate', unit: 'g', row: /^(?:total\s+|available\s+)?carbohydrates?\b/i },
    { key: 'sugars', label: 'sugars', unit: 'g', row: /^(?:[-–—•]\s*)?(?:total\s+)?sugars?\b/i },
    { key: 'fibre', label: 'fibre', unit: 'g', row: /^(?:dietary\s+|total\s+)?fib(?:re|er)\b/i },
    { key: 'sodium', label: 'sodium', unit: 'mg', row: /^sodium\b/i }
  ];
  const list = byId('saved-products-list');
  const empty = byId('saved-products-empty');
  const savedStatus = byId('saved-products-status');
  const cardTemplate = byId('saved-product-card');
  const saveButton = form.querySelector('button[type="submit"]');

  let previewURL;
  let labelImage;
  let packImage;
  let stream;
  let cameraSession = 0;
  let busy = false;
  let ocrLibrary;
  const database = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('Browser storage unavailable'));
    const request = indexedDB.open('gramfuel-products', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('products', { keyPath: 'id', autoIncrement: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Browser storage is blocked'));
  });

  async function productRequest(mode, action) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('products', mode);
      const request = action(transaction.objectStore('products'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || new Error('Product storage failed'));
    });
  }

  byId('scan-product-link').addEventListener('click', () => { panel.open = true; });
  basis.addEventListener('change', () => { byId('scan-serving-unit').textContent = basis.value; });

  function updatePhotoPreview() {
    if (previewURL) URL.revokeObjectURL(previewURL);
    const file = packImage || labelImage;
    previewURL = file ? URL.createObjectURL(file) : null;
    photoPreview.hidden = !previewURL;
    if (previewURL) photoPreview.src = previewURL;
    else photoPreview.removeAttribute('src');
  }

  function cameraReady() {
    const ready = Boolean(stream && video.readyState >= 2 && video.videoWidth);
    read.disabled = takePack.disabled = !ready || busy;
  }

  function stopCamera() {
    ++cameraSession;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    camera.hidden = true;
    openCamera.disabled = busy;
    cameraReady();
  }

  openCamera.addEventListener('click', startCamera);

  async function startCamera() {
    if (busy || openCamera.disabled) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'This browser cannot open the camera. You can enter the label values below.';
      return;
    }
    const session = ++cameraSession;
    camera.hidden = false;
    openCamera.disabled = true;
    status.textContent = 'Allow camera access to start scanning.';
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
      if (session !== cameraSession) {
        next.getTracks().forEach(track => track.stop());
        return;
      }
      stream = next;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (session !== cameraSession) return;
          stopCamera();
          status.textContent = 'The camera stopped. Reopen it to scan again.';
        });
      }
      video.srcObject = stream;
      await video.play();
      if (session !== cameraSession) return;
      status.textContent = 'Fit the nutrition panel in the preview, then tap Take label photo. To save a picture of the packet, tap Pack photo.';
      cameraReady();
    } catch (error) {
      if (session !== cameraSession) return;
      stopCamera();
      status.textContent = error.name === 'NotAllowedError'
        ? 'Camera access was blocked. Allow it in your browser settings, then tap Open camera again.'
        : 'The camera could not open. You can try again or enter the label values below.';
    }
  }

  video.addEventListener('loadeddata', cameraReady);
  video.addEventListener('playing', cameraReady);
  closeCamera.addEventListener('click', () => {
    stopCamera();
    status.textContent = 'Camera closed.';
    openCamera.focus();
  });
  panel.addEventListener('toggle', () => { if (!panel.open) stopCamera(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !camera.hidden) stopCamera(); });
  window.addEventListener('pagehide', stopCamera);

  function captureFrame() {
    if (!stream || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return Promise.resolve(null);
    const canvas = document.createElement('canvas');
    // Match the center crop shown by object-fit: cover in the live preview.
    const width = video.videoWidth;
    const height = video.videoHeight;
    const ratio = video.clientWidth && video.clientHeight ? video.clientWidth / video.clientHeight : width / height;
    canvas.width = Math.min(width, Math.round(height * ratio));
    canvas.height = Math.min(height, Math.round(width / ratio));
    canvas.getContext('2d').drawImage(video,
      (width - canvas.width) / 2, (height - canvas.height) / 2, canvas.width, canvas.height,
      0, 0, canvas.width, canvas.height);
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94));
  }

  takePack.addEventListener('click', async () => {
    const session = cameraSession;
    const image = await captureFrame();
    if (session !== cameraSession || busy) return;
    if (!image) {
      status.textContent = 'The frame could not be captured. Try again.';
      return;
    }
    packImage = image;
    updatePhotoPreview();
    status.textContent = 'Pack photo captured. Point at the nutrition panel and tap Take label photo.';
  });

  function numeric(text) {
    const value = Number(text.replace(',', '.'));
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  }

  // Only prefill columns when their headings and row values line up unambiguously.
  function readNutrition(text) {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const perHundred = /\bper\s*100\s*(ml|g)\b/i;
    const perServing = /\bper\s*(?:serve|serving)\b/i;
    const header = lines.find(line => perHundred.test(line) && perServing.test(line));
    const perIndex = header && header.search(perHundred) < header.search(perServing) ? 0 : 1;
    const unit = lines.map(line => line.match(perHundred)?.[1]?.toLowerCase()).find(Boolean);
    const size = lines.map(line => line.match(/\bserving\s*size\s*[:–-]?\s*(\d+(?:[.,]\d+)?)\s*(ml|g)\b/i)).find(Boolean);
    const out = { basis: unit === 'ml' ? 'mL' : unit };
    if (size && unit === size[2].toLowerCase()) out.servingSize = numeric(size[1]);
    if (!header) return out;

    function quantities(row, units) {
      const pattern = new RegExp('(<\\s*)?(\\d+(?:[.,]\\d+| \\d{3})?)\\s*(' + units + ')\\b', 'gi');
      return Array.from(row.matchAll(pattern), match => ({
        amount: match[1] ? undefined : numeric(/^(?:kj|kcal|cal|mg)$/i.test(match[3]) ? match[2].replace(/(?<=\d)[, ](?=\d{3}$)/, '') : match[2]),
        unit: /^(?:cal|kcal)$/i.test(match[3]) ? 'kcal' : match[3].toLowerCase()
      }));
    }

    function rowValues(match, units) {
      const row = lines.find(line => match.test(line));
      return row ? quantities(row, units) : [];
    }

    const energies = rowValues(/^energy\b/i, 'kj|kcal|cal');
    for (const key of ['kj', 'kcal']) {
      const pair = energies.filter(item => item.unit === key);
      if (pair.length !== 2) continue;
      out.energyUnit = key;
      out.energy = pair[perIndex].amount;
      out.servingEnergy = pair[1 - perIndex].amount;
      break;
    }

    for (const [key, title] of [['protein', /^protein\b/i], ['fat', /^(?:total\s+fat|fat\s*[,–-]?\s*total)\b/i]]) {
      const pair = rowValues(title, 'g');
      if (pair.length === 2 && pair[perIndex].amount <= 100) out[key] = pair[perIndex].amount;
    }
    for (const { key, row, unit } of extraNutrients) {
      const pair = rowValues(row, unit);
      if (pair.length !== 2) continue;
      const amount = pair[perIndex].amount;
      if (amount !== undefined && (unit === 'mg' || amount <= 100)) out[key] = amount;
    }
    return out;
  }

  function loadOCR() {
    if (!ocrLibrary) {
      ocrLibrary = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
        script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('Scanner failed to load'));
        script.onerror = () => { script.remove(); reject(new Error('Scanner download failed')); };
        document.head.append(script);
      }).catch(error => {
        ocrLibrary = null;
        throw error;
      });
    }
    return ocrLibrary;
  }

  read.addEventListener('click', async () => {
    if (read.disabled || busy) return;
    const session = cameraSession;
    busy = saveButton.disabled = true;
    cameraReady();
    let worker;
    try {
      const frame = await captureFrame();
      if (session !== cameraSession) return;
      if (!frame) {
        status.textContent = 'The frame could not be captured. Try again.';
        return;
      }
      labelImage = frame;
      updatePhotoPreview();
      stopCamera();
      ocrDetails.hidden = true;
      ocrText.textContent = '';
      status.textContent = 'Reading the label on this device…';
      const library = await loadOCR();
      worker = await library.createWorker('eng');
      const { data } = await worker.recognize(frame);
      ocrText.textContent = data.text.trim();
      ocrDetails.hidden = !ocrText.textContent;
      const result = readNutrition(data.text);
      if (result.basis) basis.value = result.basis;
      byId('scan-serving-unit').textContent = basis.value;
      if (result.energyUnit) energyUnit.value = result.energyUnit;
      for (const [field, value] of [[energy, result.energy], [servingEnergy, result.servingEnergy],
        [servingSize, result.servingSize], [protein, result.protein], [fat, result.fat]]) {
        field.value = value ?? '';
      }
      for (const { key } of extraNutrients) byId('scan-' + key).value = result[key] ?? '';
      extraDetails.open = extraNutrients.some(({ key }) => result[key] !== undefined);
      status.textContent = result.energy !== undefined
        ? 'Check the filled values against the label, then name and save the product.'
        : 'The energy columns could not be matched confidently. Enter the values from the label below.';
    } catch {
      status.textContent = 'The scanner could not read the label. Reopen the camera to try again or enter the values below.';
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      busy = saveButton.disabled = false;
      openCamera.disabled = !camera.hidden;
      cameraReady();
    }
  });

  async function thumbnail(file) {
    if (!file) return null;
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.8);
    } finally {
      bitmap.close();
    }
  }

  function readProductForm() {
    const factor = energyUnit.value === 'kj' ? 4.184 : 1;
    const kcalServing = servingEnergy.valueAsNumber / factor;
    const size = servingSize.valueAsNumber;
    const rate = energy.value !== '' ? energy.valueAsNumber / factor : kcalServing / size * 100;
    const product = {
      name: name.value.trim(), unit: basis.value, rate,
      kcalServing: Number.isFinite(kcalServing) ? kcalServing : null,
      servingSize: size > 0 ? size : null,
      proteinPer100: protein.valueAsNumber, fatPer100: fat.valueAsNumber,
      extra: Object.fromEntries(extraNutrients.flatMap(({ key }) => {
        const value = byId('scan-' + key).valueAsNumber;
        return Number.isFinite(value) ? [[key, value]] : [];
      })),
      transcript: ocrText.textContent.slice(0, 12000)
    };
    return product.name && Number.isFinite(rate) && rate >= 0 ? product : null;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saveButton.disabled) return;
    const product = readProductForm();
    if (!product) {
      status.textContent = 'Enter a product name and energy per 100, or enter both energy per serving and serving size.';
      return;
    }
    const file = packImage || labelImage;
    busy = saveButton.disabled = true;
    stopCamera();
    try {
      product.photo = await thumbnail(file);
      await productRequest('readwrite', store => store.add(product));
      form.reset();
      labelImage = packImage = null;
      ocrDetails.hidden = true;
      ocrText.textContent = '';
      extraDetails.open = false;
      status.textContent = '';
      byId('scan-serving-unit').textContent = basis.value;
      updatePhotoPreview();
      await renderProducts();
      savedStatus.textContent = 'Saved ' + product.name + '.';
      list.querySelector('summary')?.focus();
    } catch {
      status.textContent = 'Could not save this product. Check that browser storage is available and try again.';
    } finally {
      busy = saveButton.disabled = false;
      openCamera.disabled = false;
    }
  });

  function nutritionFacts(product, amount) {
    const fields = [
      { label: 'protein', unit: 'g', value: product.proteinPer100 },
      { label: 'fat', unit: 'g', value: product.fatPer100 },
      ...extraNutrients.map(({ key, label, unit }) => ({ label, unit, value: product.extra?.[key] }))
    ];
    return fields.filter(({ value }) => Number.isFinite(value))
      .map(({ label, unit, value }) => format.format(value * (amount / 100)) + ' ' + unit + ' ' + label);
  }

  async function renderProducts() {
    const products = await productRequest('readonly', store => store.getAll());
    list.replaceChildren();
    empty.hidden = Boolean(products.length);
    for (const product of products.reverse()) {
      const card = cardTemplate.content.firstElementChild.cloneNode(true);
      const summary = card.querySelector('summary');
      const image = summary.querySelector('img');
      if (product.photo) {
        image.src = product.photo;
        image.hidden = false;
      }
      summary.querySelector('span').textContent = product.name;
      const declaredServing = product.kcalServing ?? (product.servingSize ? product.rate * product.servingSize / 100 : null);
      const lines = [format.format(Math.round(product.rate)) + ' kcal per 100 ' + product.unit];
      if (declaredServing !== null) {
        const size = product.servingSize ? ' (' + format.format(product.servingSize) + ' ' + product.unit + ')' : '';
        lines.push(format.format(Math.round(declaredServing)) + ' kcal per serving' + size);
      }
      card.querySelector('.product-rates').textContent = lines.join(' · ');
      const facts = card.querySelector('.product-facts');
      const perHundred = nutritionFacts(product, 100);
      facts.hidden = !perHundred.length;
      if (perHundred.length) facts.textContent = 'Per 100 ' + product.unit + ' · ' + perHundred.join(' · ');
      const transcript = card.querySelector('.product-label-transcript');
      if (product.transcript) {
        transcript.hidden = false;
        transcript.querySelector('pre').textContent = product.transcript;
      }
      const portion = card.querySelector('form');
      const amount = portion.querySelector('input');
      const estimate = portion.querySelector('.product-estimate');
      const logButton = portion.querySelector('.primary');
      const remove = portion.querySelector('.remove');
      portion.querySelector('.product-weight-label').textContent = product.unit === 'mL' ? 'Volume (mL)' : 'Weight (g)';
      function preview() {
        const entry = { prep: 'label', name: product.name, weight: amount.valueAsNumber,
          rate: product.rate, unit: product.unit, proteinPer100: product.proteinPer100, fatPer100: product.fatPer100 };
        const valid = validLogEntry(entry);
        estimate.textContent = valid ? [calorieTotal([entry]), ...nutritionFacts(product, entry.weight)].join(' · ') : '';
        logButton.disabled = !valid;
        return valid ? entry : null;
      }
      amount.addEventListener('input', preview);
      portion.addEventListener('submit', event => {
        event.preventDefault();
        const entry = preview();
        if (!entry) return;
        addPortion(entry);
        savedStatus.textContent = 'Added ' + product.name + ' to today’s log.';
        amount.value = '';
        preview();
        amount.focus();
      });
      remove.setAttribute('aria-label', 'Remove product ' + product.name);
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try {
          await productRequest('readwrite', store => store.delete(product.id));
          await renderProducts();
          savedStatus.textContent = 'Removed ' + product.name + '.';
          (list.querySelector('summary') || byId('saved-products-title')).focus();
        } catch {
          remove.disabled = false;
          savedStatus.textContent = 'Could not remove this product.';
        }
      });
      list.append(card);
    }
  }
  renderProducts().catch(() => { savedStatus.textContent = 'Saved products are unavailable in this browser.'; });
})();
