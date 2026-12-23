(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const panel = byId('scan-product');
  const form = byId('scan-product-form');
  const labelPhoto = byId('scan-label-photo');
  const packPhoto = byId('scan-pack-photo');
  const photoPreview = byId('scan-preview');
  const read = byId('scan-read');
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
  const list = byId('saved-products-list');
  const empty = byId('saved-products-empty');
  const savedStatus = byId('saved-products-status');
  const cardTemplate = byId('saved-product-card');
  const saveButton = form.querySelector('button[type="submit"]');

  let previewURL;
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
    const file = packPhoto.files[0] || labelPhoto.files[0];
    previewURL = file ? URL.createObjectURL(file) : null;
    photoPreview.hidden = !previewURL;
    if (previewURL) photoPreview.src = previewURL;
    else photoPreview.removeAttribute('src');
  }

  labelPhoto.addEventListener('change', () => {
    read.disabled = !labelPhoto.files.length;
    ocrDetails.hidden = true;
    status.textContent = '';
    updatePhotoPreview();
  });
  packPhoto.addEventListener('change', updatePhotoPreview);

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
        amount: match[1] ? undefined : numeric(/^(?:kj|kcal|cal)$/i.test(match[3]) ? match[2].replace(/(?<=\d)[, ](?=\d{3}$)/, '') : match[2]),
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
    const file = labelPhoto.files[0];
    if (!file) return;
    read.disabled = labelPhoto.disabled = saveButton.disabled = true;
    status.textContent = 'Reading the label on this device…';
    let worker;
    try {
      const library = await loadOCR();
      worker = await library.createWorker('eng');
      const { data } = await worker.recognize(file);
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
      status.textContent = result.energy !== undefined
        ? 'Check the filled values against the label, then name and save the product.'
        : 'The energy columns could not be matched confidently. Enter the values from the label below.';
    } catch {
      status.textContent = 'The scanner could not read this photo. Try another photo or enter the label values.';
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      read.disabled = labelPhoto.disabled = saveButton.disabled = false;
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
      proteinPer100: protein.valueAsNumber, fatPer100: fat.valueAsNumber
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
    const file = packPhoto.files[0] || labelPhoto.files[0];
    saveButton.disabled = read.disabled = true;
    try {
      product.photo = await thumbnail(file);
      await productRequest('readwrite', store => store.add(product));
      form.reset();
      ocrDetails.hidden = true;
      status.textContent = '';
      byId('scan-serving-unit').textContent = basis.value;
      updatePhotoPreview();
      await renderProducts();
      savedStatus.textContent = 'Saved ' + product.name + '.';
      list.querySelector('summary')?.focus();
    } catch {
      status.textContent = 'Could not save this product. If the photo format is unsupported, try a JPEG or PNG.';
    } finally {
      saveButton.disabled = false;
      read.disabled = !labelPhoto.files.length;
    }
  });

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
        estimate.textContent = valid ? calorieTotal([entry]) + ' · ' + portionProtein(entry) : '';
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
