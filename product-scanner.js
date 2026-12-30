(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const panel = byId('scan-product');
  const deskMotion = byId('scan-desk-motion');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  deskMotion?.addEventListener('playing', () => deskMotion.toggleAttribute('data-playing', busy && !reduceMotion.matches));
  reduceMotion.addEventListener?.('change', updateDeskMotion);
  const form = byId('scan-product-form');
  const photoPreview = byId('scan-preview');
  const backup = byId('scan-photo-backup');
  const photoFile = byId('scan-photo-file');
  const localFile = byId('scan-local-file');
  const nativeBarcodeFile = byId('scan-native-barcode-file');
  const nativeBarcodeButton = byId('scan-native-barcode-open');
  const galleryButton = byId('scan-gallery-open');
  const filesButton = byId('scan-files-open');
  let selectedPhoto;
  const photoBarcode = byId('scan-photo-barcode');
  const photoLabel = byId('scan-photo-label');
  const photoFront = byId('scan-photo-front');
  const barcodeNumber = byId('scan-barcode-number');
  const barcodeLookup = byId('scan-barcode-lookup');
  const report = byId('scan-report');
  const reportCaption = byId('scan-report-caption');
  const reportFacts = byId('scan-report-facts');
  const agentAmount = byId('scan-agent-amount');
  const agentUnit = byId('scan-agent-unit');
  const agentKcal = byId('scan-agent-kcal');
  const agentProtein = byId('scan-agent-protein');
  const missingLabel = byId('scan-missing-label');
  const missingLabelFile = byId('scan-missing-label-file');
  const identity = byId('scan-identity');
  const matches = byId('scan-matches');
  let confirmedBrand = '';
  let awaitingLabel = false;
  const sourceLink = byId('scan-product-source');
  const onlineLabel = byId('scan-online-label');
  const onlineLabelRow = byId('scan-online-label-row');
  const status = byId('scan-status');
  const capturedPhoto = byId('scan-captured-photo');
  const capturedImage = byId('scan-captured-image');
  const downloadPhoto = byId('scan-download-photo');
  const cropPreview = byId('scan-crop-preview');
  const cropBox = byId('scan-crop-box');
  const cropRetry = byId('scan-crop-retry');
  let capturedURL;
  let lastPhoto;
  let cropStart;
  let cropSelection;
  const ocrDetails = byId('scan-ocr-details');
  const ocrText = byId('scan-ocr-text');
  const caloriePreview = byId('scan-calories');
  const newScan = (name = '') => ({ name, basis: 'g', energyUnit: 'kj', nutrientBasis: 'serving' });
  let scanned = newScan();
  const extraNutrients = [
    { key: 'saturated', label: 'saturated fat', unit: 'g', row: /^(?:[-–—•]\s*)?(?:fat\s*[,]?\s*)?saturated\b/i },
    { key: 'carbs', label: 'carbohydrate', unit: 'g', row: /^(?:total\s+|available\s+)?carbohydrates?\b/i },
    { key: 'sugars', label: 'sugars', unit: 'g', row: /^(?:[-–—•]\s*)?(?:total\s+)?sugars?\b/i },
    { key: 'fibre', label: 'fibre', unit: 'g', row: /^(?:dietary\s+|total\s+)?fib(?:re|er)\b/i },
    { key: 'trans', label: 'trans fat', unit: 'g', row: /^(?:[-–—•]\s*)?trans(?:\s+fat)?\b/i },
    { key: 'added-sugars', label: 'added sugars', unit: 'g', row: /^(?:[-–—•]\s*)?(?:includes?\s+)?(?:[\d.,]+\s*g\s+)?added\s+sugars\b/i },
    { key: 'cholesterol', label: 'cholesterol', unit: 'mg', row: /^cholesterol\b/i },
    { key: 'potassium', label: 'potassium', unit: 'mg', row: /^potassium\b/i },
    { key: 'calcium', label: 'calcium', unit: 'mg', row: /^calcium\b/i },
    { key: 'iron', label: 'iron', unit: 'mg', row: /^iron\b/i },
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
  let busy = false;
  let ocrLibrary;
  let barcodeLibrary;
  let nativeBarcodeDetector;
  let softwareBarcodeReader;
  let softwareMatrixReader;
  let sourceCode;
  let sourcePhoto;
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
      transaction.oncomplete = () => {
        if (mode === 'readwrite') document.dispatchEvent(new Event('gramfuel-data-changed'));
        resolve(request.result);
      };
      transaction.onabort = () => reject(transaction.error || new Error('Product storage failed'));
    });
  }

  byId('scan-product-link').addEventListener('click', () => { panel.open = true; });

  function updatePhotoPreview() {
    if (previewURL) URL.revokeObjectURL(previewURL);
    const file = packImage || labelImage;
    previewURL = file ? URL.createObjectURL(file) : null;
    const photo = previewURL || sourcePhoto;
    photoPreview.hidden = !photo;
    if (photo) photoPreview.src = photo;
    else photoPreview.removeAttribute('src');
  }

  function updateDeskMotion() {
    if (!deskMotion) return;
    if (busy && !reduceMotion.matches) {
      deskMotion.play().catch(() => {});
    } else {
      deskMotion.pause();
      deskMotion.removeAttribute('data-playing');
      if (deskMotion.readyState) deskMotion.currentTime = 0;
    }
  }

  function updateScannerControls() {
    galleryButton.disabled = filesButton.disabled = nativeBarcodeButton.disabled = busy;
    photoFront.disabled = photoLabel.disabled = photoBarcode.disabled = busy || !selectedPhoto;
    panel.toggleAttribute('data-scanning', busy);
    updateDeskMotion();
  }

  function encodeFrame(canvas) {
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94));
  }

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
    const hundredHeading = lines.findIndex(line => perHundred.test(line));
    const servingHeading = lines.findIndex(line => perServing.test(line));
    const hasHundred = hundredHeading >= 0;
    const hasServing = servingHeading >= 0;
    const adjacentHeadings = hasHundred && hasServing && Math.abs(hundredHeading - servingHeading) === 1
      && !/\d\s*(?:kj|kcal|mg)\b/i.test(lines[hundredHeading] + lines[servingHeading]);
    const dual = Boolean(header || adjacentHeadings);
    const perIndex = (header ? header.search(perHundred) < header.search(perServing) : hundredHeading < servingHeading) ? 0 : 1;
    const unit = lines[hundredHeading]?.match(perHundred)?.[1]?.toLowerCase();
    const size = lines.map(line => line.match(/\bserving\s*size\s*[:–-]?[^\n]{0,35}?(\d+(?:[.,]\d+)?)\s*(ml|g)\b/i)).find(Boolean);
    const sizeUnit = size?.[2].toLowerCase();
    const basis = unit || sizeUnit;
    const singleServing = !hasHundred && (hasServing || Boolean(size));
    const singleHundred = hasHundred && !hasServing;
    const out = { basis: basis === 'ml' ? 'mL' : basis, nutrientBasis: singleServing ? 'serving' : 'hundred' };
    if (size && basis === sizeUnit) out.servingSize = numeric(size[1]);
    if (!dual && !singleServing && !singleHundred) return out;

    function values(pair) {
      if (dual && pair.length === 2) return { hundred: pair[perIndex].amount, serving: pair[1 - perIndex].amount };
      if (pair.length === 1 && singleServing) return { serving: pair[0].amount };
      if (pair.length === 1 && singleHundred) return { hundred: pair[0].amount };
      return {};
    }

    function quantities(row, units) {
      const pattern = new RegExp('(<\\s*)?(\\d+(?:[.,]\\d+| \\d{3})?)\\s*(' + units + ')\\b', 'gi');
      return Array.from(row.matchAll(pattern), match => ({
        amount: match[1] ? undefined : numeric(/^(?:kj|kcal|cal|mg)$/i.test(match[3]) ? match[2].replace(/(?<=\d)[, ](?=\d{3}$)/, '') : match[2]),
        unit: /^(?:cal|kcal)$/i.test(match[3]) ? 'kcal' : match[3].toLowerCase()
      }));
    }

    function rowValues(match, units) {
      const row = lines.find(line => match.test(line));
      if (!row) return [];
      const normalized = units === 'kj|kcal|cal' ? row.replace(/(\d)\s*k[}\]]/gi, '$1 kJ') : row;
      const inline = quantities(normalized, units);
      if (inline.length) return inline;
      const explicitUnit = normalized.match(new RegExp('\\((' + units + ')\\)\\s+([\\d.,\\s<>]+)$', 'i'));
      if (!explicitUnit) return [];
      return (explicitUnit[2].match(/<?\s*\d+(?:[.,]\d+)?/g) || []).flatMap(number => quantities(number.trim() + explicitUnit[1], units));
    }

    const caloriesRow = lines.find(line => /^calories\s*[:]?\s*\d+(?:[.,]\d+)?\s*$/i.test(line));
    const energies = rowValues(/^energy\b/i, 'kj|kcal|cal');
    if (caloriesRow && singleServing) {
      energies.push({ unit: 'kcal', amount: numeric(caloriesRow.match(/\d+(?:[.,]\d+)?/)[0]) });
    }
    for (const key of ['kj', 'kcal']) {
      const pair = values(energies.filter(item => item.unit === key));
      if (pair.hundred === undefined && pair.serving === undefined) continue;
      out.energyUnit = key;
      out.energy = pair.hundred;
      out.servingEnergy = pair.serving;
      break;
    }

    const nutrients = [
      { key: 'protein', row: /^protein\b/i, unit: 'g' },
      { key: 'fat', row: /^(?:total\s+fat|fat(?:\s*[,–-]?\s*total)?)\b/i, unit: 'g' },
      ...extraNutrients
    ];
    for (const { key, row, unit } of nutrients) {
      const pair = values(rowValues(row, unit));
      const amount = pair[out.nutrientBasis];
      if (amount !== undefined && (unit === 'mg' || out.nutrientBasis === 'serving' || amount <= 100)) out[key] = amount;
    }
    return out;
  }

  const supplementaryNutrients = ['fat', ...extraNutrients.map(({ key }) => key)];

  function nutrientOnBasis(readValue, key, perServing, servingSize) {
    const direct = readValue(key + (perServing ? '_serving' : '_100g'));
    if (direct !== undefined || !(servingSize > 0)) return direct;
    const alternate = readValue(key + (perServing ? '_100g' : '_serving'));
    if (alternate === undefined) return undefined;
    return perServing ? alternate * servingSize / 100 : alternate * 100 / servingSize;
  }

  function missingCoreNutrition(record) {
    return ['protein', 'fat', 'carbs', 'sugars'].some(key => !Number.isFinite(record[key]));
  }

  function addMissingNutrition(target, source) {
    if (!source.basis || target.basis !== source.basis) return false;
    const targetServing = target.nutrientBasis === 'serving';
    const sourceServing = source.nutrientBasis === 'serving';
    if (targetServing && sourceServing &&
        (!(target.servingSize > 0) || target.servingSize !== source.servingSize)) return false;
    const size = sourceServing ? source.servingSize : target.servingSize;
    if (targetServing !== sourceServing && !(size > 0)) return false;
    const ratio = targetServing === sourceServing ? 1 : sourceServing ? 100 / size : size / 100;
    let enriched = false;
    for (const key of ['protein', ...supplementaryNutrients]) {
      if (Number.isFinite(target[key]) || !Number.isFinite(source[key])) continue;
      target[key] = source[key] * ratio;
      enriched = true;
    }
    return enriched;
  }

  async function fillFromOnlineNutritionLabel(url, record) {
    let enriched = false;
    let worker;
    let initialization;
    try {
      const library = await withDeadline(loadOCR(), 10000);
      initialization = library.createWorker('eng');
      worker = await withDeadline(initialization, 18000);
      const { data } = await withDeadline(worker.recognize(url), 14000);
      enriched = addMissingNutrition(record, readNutrition(data.text));
      if (!missingCoreNutrition(record)) return enriched;
      await withDeadline(worker.setParameters({ tessedit_pageseg_mode: '6' }), 4000);
      const retry = await withDeadline(worker.recognize(url), 10000);
      return addMissingNutrition(record, readNutrition(retry.data.text)) || enriched;
    } catch {
      return enriched;
    } finally {
      if (worker) worker.terminate().catch(() => {});
      else initialization?.then(late => late.terminate()).catch(() => {});
    }
  }

  function loadOCR() {
    if (!ocrLibrary) {
      ocrLibrary = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
        const timer = setTimeout(fail, 9500);
        function fail() {
          clearTimeout(timer);
          script.remove();
          reject(new Error('Scanner download failed'));
        }
        script.onload = () => {
          clearTimeout(timer);
          if (window.Tesseract) resolve(window.Tesseract);
          else fail();
        };
        script.onerror = fail;
        document.head.append(script);
      }).catch(error => {
        ocrLibrary = null;
        throw error;
      });
    }
    return ocrLibrary;
  }

  nativeBarcodeButton.addEventListener('click', () => {
    nativeBarcodeFile.click();
  });
  nativeBarcodeFile.addEventListener('change', () => {
    const photo = nativeBarcodeFile.files[0];
    nativeBarcodeFile.value = '';
    if (photo) runBarcode(photo);
  });
  galleryButton.addEventListener('click', () => photoFile.click());
  filesButton.addEventListener('click', () => localFile.click());
  for (const input of [photoFile, localFile]) {
    input.addEventListener('change', () => {
      const file = input.files[0];
      if (!file) return;
      input.value = '';
      if (!file.type.startsWith('image/') && !/\.(?:jpe?g|png|webp|heic|heif|avif)$/i.test(file.name)) {
        status.textContent = 'Choose an image file, such as a JPEG or PNG.';
        return;
      }
      selectedPhoto = file;
      backup.hidden = false;
      byId('scan-photo-name').textContent = file.name;
      status.textContent = '';
      updateScannerControls();
    });
  }
  const labelGallery = byId('scan-label-gallery');
  const labelCameraFile = byId('scan-label-camera-file');

  function showLabelFallback(show) {
    missingLabel.hidden = labelGallery.hidden = !show;
  }

  missingLabel.addEventListener('click', () => {
    if (!busy) labelCameraFile.click();
  });
  labelGallery.addEventListener('click', () => {
    if (!busy) missingLabelFile.click();
  });
  for (const input of [missingLabelFile, labelCameraFile]) {
    input.addEventListener('change', () => {
      const [file] = input.files;
      input.value = '';
      if (file) void scanLabel(file).finally(() => {
        if (awaitingLabel && report.hidden) {
          showReport('Try taking a sharper photo of the full nutrition panel.');
          showLabelFallback(true);
        }
      });
    });
  }
  photoLabel.addEventListener('click', () => scanLabel(selectedPhoto));
  photoFront.addEventListener('click', () => scanLabel(selectedPhoto, true));

  function clearScanResult() {
    if (capturedURL) {
      URL.revokeObjectURL(capturedURL);
      capturedURL = null;
      capturedImage.removeAttribute('src');
      downloadPhoto.removeAttribute('href');
    }
    capturedPhoto.hidden = true;
    capturedPhoto.open = false;
    lastPhoto = cropStart = cropSelection = null;
    cropBox.hidden = true;
    cropRetry.disabled = true;
    scanned = newScan();
    agentAmount.value = '100';
    confirmedBrand = '';
    awaitingLabel = false;
    sourceCode = sourcePhoto = labelImage = packImage = null;
    ocrText.textContent = '';
    ocrDetails.hidden = true;
    report.hidden = sourceLink.hidden = onlineLabelRow.hidden = matches.hidden = true;
    showLabelFallback(false);
    matches.replaceChildren();
    updatePhotoPreview();
  }

  async function scanLabel(photo, front = false) {
    if (busy || !photo) return;
    if (front || !awaitingLabel) clearScanResult();
    report.hidden = true;
    showLabelFallback(false);
    busy = saveButton.disabled = true;
    updateScannerControls();
    let worker;
    try {
      const frame = photo;
      matches.hidden = true;
      matches.replaceChildren();
      status.textContent = 'Reading the package on this device…';
      status.focus();
      const library = await withDeadline(loadOCR(), 10000);
      const initialization = library.createWorker('eng');
      try {
        worker = await withDeadline(initialization, 22000);
      } catch (error) {
        initialization.then(lateWorker => lateWorker.terminate()).catch(() => {});
        throw error;
      }
      let { data } = await withDeadline(worker.recognize(frame), 16000);
      let result = readNutrition(data.text);
      const hasEnergy = record => record.energy !== undefined || record.servingEnergy !== undefined;
      if ((!hasEnergy(result) && !front || !data.text.trim()) && worker.setParameters) {
        try {
          await worker.setParameters({ tessedit_pageseg_mode: '6' });
          const retry = (await withDeadline(worker.recognize(frame), 12000)).data;
          const alternate = readNutrition(retry.text);
          if (hasEnergy(alternate) || retry.text.trim().length > data.text.trim().length) {
            data = retry;
            result = alternate;
          }
        } catch {
          // Keep the first transcript when the alternate recognition mode fails.
        }
      }
      const text = data.text.trim();
      if (front) {
        packImage = frame;
        updatePhotoPreview();
        await identifyPack(text);
        status.focus();
        return;
      }
      labelImage = frame;
      updatePhotoPreview();
      ocrText.textContent = data.text.trim();
      ocrDetails.hidden = !ocrText.textContent;
      ocrDetails.open = !hasEnergy(result) && Boolean(ocrText.textContent);
      const readsFood = foodGroup(text);
      const matchedFood = foodGroup(scanned.name);
      if (readsFood && matchedFood && readsFood !== matchedFood) {
        clearScanResult();
        labelImage = frame;
        updatePhotoPreview();
        ocrText.textContent = text;
        ocrDetails.hidden = false;
      }
      scanned = { ...newScan(scanned.name), ...result, basis: result.basis || 'g' };
      if (hasEnergy(result)) awaitingLabel = false;
      updateCalories();
      status.textContent = hasEnergy(result)
        ? 'Label read.'
        : ocrText.textContent
          ? 'Some text was read, but the energy values could not be matched. Check the text below or retake the photo.'
          : 'No readable text was found. Fill the preview with the nutrition panel and retake the photo.';
      showReport(hasEnergy(result)
        ? 'I read these values from the label. Check the numbers before saving.'
        : 'I couldn’t confirm the calories. Check the recognized text or retake the photo.');
      showLabelFallback(!hasEnergy(result) && Boolean(sourceCode));
      if (hasEnergy(result) && missingCoreNutrition(result) && sourceCode) {
        await lookupBarcode(sourceCode, { labelValues: scanned, brand: confirmedBrand });
      } else if (!hasEnergy(result)) {
        status.textContent = 'Checking for a barcode to look up online…';
        const code = sourceCode || await withDeadline(decodeBarcode(frame), 6500).catch(() => null);
        if (code) {
          await lookupBarcode(code, { labelValues: scanned, fillMissingEnergy: true });
        } else {
          status.textContent = 'Calories unavailable. Scan the product barcode for an online match.';
        }
      }
      status.focus();
    } catch (error) {
      status.textContent = error.name === 'ScanTimeout'
        ? 'The label reader took too long. Retry on a stronger connection.'
        : 'The reader could not process that image. Try a clear JPEG or PNG from Gallery or Files.';
      report.hidden = true;
    } finally {
      if (worker) worker.terminate().catch(() => {});
      busy = saveButton.disabled = false;
      updateScannerControls();
    }
  }

  function packWeight(text) {
    const match = text.match(/\b(\d+(?:[.,]\d+)?)\s*(kg|cg|g)\b/i);
    if (!match) return null;
    const grams = numeric(match[1]);
    return grams === undefined ? null : grams * (match[2].toLowerCase() === 'kg' ? 1000 : 1);
  }

  function knownAustralianPack(text, grams) {
    const lines = text.split(/\r?\n/);
    const title = lines.find(line => /\bnutella\b/i.test(line) && /\bspread\b/i.test(line));
    const variant = /\b(?:biscuits?|b.ready|plant.based|snack|nutella\s*(?:&|and)\s*go)\b/i;
    if (foodGroup(text) && foodGroup(text) !== 'spread') return false;
    const titleWeight = title ? packWeight(title) : null;
    if (!title || (titleWeight ?? grams) !== 220 || variant.test(title)) return false;
    grams = 220;
    scanned = {
      ...newScan('Nutella Hazelnut Spread'), packGrams: grams, nutrientBasis: 'hundred',
      energy: 2228, servingEnergy: 332, servingSize: 15, protein: 6.3, fat: 30.9,
      saturated: 10.6, carbs: 57.5, sugars: 56.3, sodium: 42,
      declaredServingFacts: { protein: 0.9, fat: 4.6, extra: { saturated: 1.6, carbs: 8.6, sugars: 8.4, sodium: 6 } }
    };
    confirmedBrand = 'Ferrero';
    awaitingLabel = true;
    sourceCode = sourcePhoto = null;
    onlineLabelRow.hidden = true;
    sourceLink.hidden = false;
    sourceLink.textContent = 'Nutrition source: Nutella Australia';
    sourceLink.href = 'https://www.nutella.com/au/en/products/spread/nutella';
    status.textContent = 'Matched the Australian 220 g jar.';
    showReport('The jar contains 220 g. The manufacturer lists a 15 g serving.');
    return true;
  }

  function packQuery(text) {
    return text.split(/\r?\n/).map(line => line.replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|cg|g|ml|l)\b/gi, ' ').replace(/[^\p{L}\p{N} '&-]/gu, ' ').replace(/\s+/g, ' ').trim())
      .filter(line => /\p{L}{3}/u.test(line) && line.length >= 4 && line.length <= 48
        && !/\b(?:nutrition|ingredients|serving|allergen|store|www|made in|net weight|best before|organic|gluten free|description)\b/i.test(line))
      .slice(0, 3);
  }

  function foodGroup(text) {
    if (/\b(?:chicken|poultry|rspca)\b/i.test(text)) return 'poultry';
    if (/\b(?:beef|steak)\b/i.test(text)) return 'beef';
    if (/\b(?:pork|bacon)\b/i.test(text)) return 'pork';
    if (/\b(?:nutella|hazelnut spread)\b/i.test(text)) return 'spread';
    return null;
  }

  function matchesPack(item, terms, group) {
    if (!item.product_name || !item.brands || !validBarcode(item.code)) return false;
    const candidate = item.product_name + ' ' + item.brands;
    if (group && foodGroup(candidate) !== group) return false;
    const words = new Set(candidate.toLowerCase().match(/[a-z]{3,}/g) || []);
    const ignored = new Set(['the', 'and', 'with', 'fresh', 'australian', 'rspca', 'approved', 'original']);
    return terms.some(term => {
      const keys = (term.match(/[a-z]{3,}/g) || []).filter(word => !ignored.has(word));
      return keys.length && keys.filter(word => words.has(word)).length >= Math.ceil(keys.length * 0.6);
    });
  }

  async function identifyPack(text) {
    const grams = packWeight(text);
    if (knownAustralianPack(text, grams)) return;
    const group = foodGroup(text);
    const terms = [...new Set(packQuery(text).map(term => term.toLowerCase()))];
    if (group === 'poultry') terms.sort((left, right) => Number(/\bchicken\b/.test(right)) - Number(/\bchicken\b/.test(left)));
    if (!terms.length) {
      status.textContent = 'No usable product name was found. Try the front of the pack in brighter light.';
      showReport('A barcode can also identify the product.');
      return;
    }
    status.textContent = 'Looking for the product and brand…';
    let products = [];
    for (const term of terms.slice(0, 2)) {
      const params = new URLSearchParams({ search_terms: term, search_simple: '1', action: 'process',
        json: '1', page_size: '6', fields: 'product_name,brands,code,product_quantity,product_quantity_unit' });
      try {
        const response = await fetch('https://world.openfoodfacts.org/cgi/search.pl?' + params, { signal: AbortSignal.timeout(14000) });
        if (response.ok) products = (await response.json()).products || [];
        if (products.some(item => matchesPack(item, terms, group))) break;
      } catch {
        break;
      }
    }
    const candidates = products.filter(item => matchesPack(item, terms, group));
    const matchingSize = grams ? candidates.filter(item => item.product_quantity_unit === 'g' && Number(item.product_quantity) === grams) : [];
    for (const product of matchingSize.length ? matchingSize : candidates) {
      const row = document.createElement('li');
      const button = document.createElement('button');
      const brand = product.brands.split(',')[0].trim();
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = product.product_name + ' · ' + brand;
      button.addEventListener('click', async () => {
        if (busy) return;
        const labelValues = labelImage && (Number.isFinite(scanned.energy) || Number.isFinite(scanned.servingEnergy)) ? { ...scanned } : null;
        scanned.name = product.product_name.trim().slice(0, 120);
        confirmedBrand = brand;
        awaitingLabel = true;
        matches.hidden = true;
        sourceLink.hidden = onlineLabelRow.hidden = true;
        busy = saveButton.disabled = true;
        updateScannerControls();
        showReport('Looking up the nutrition record for ' + scanned.name + '.');
        try {
          await lookupBarcode(product.code, { name: scanned.name, brand, labelValues });
        } finally {
          busy = saveButton.disabled = false;
          updateScannerControls();
        }
      });
      row.append(button);
      matches.append(row);
    }
    matches.hidden = !matches.childElementCount;
    status.textContent = matches.hidden ? 'Scan the barcode or nutrition panel for this product’s facts.' : 'Select the name and brand that match your pack.';
    showReport((grams ? 'Read pack size: ' + format.format(grams) + ' g. ' : '') + 'Text on the pack: ' + terms.join(' · '));
  }

  function withDeadline(operation, delay) {
    let timer;
    const deadline = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        const error = new Error('Scan timed out');
        error.name = 'ScanTimeout';
        reject(error);
      }, delay);
    });
    return Promise.race([operation, deadline]).finally(() => clearTimeout(timer));
  }

  function validBarcode(value) {
    if (!/^(?:\d{8}|\d{12,14})$/.test(value)) return false;
    const digits = [...value].map(Number);
    const check = digits.pop();
    const sum = digits.reverse().reduce((total, digit, index) => total + digit * (index % 2 ? 1 : 3), 0);
    return (10 - sum % 10) % 10 === check;
  }

  function normalizeDecodedBarcode(value, isUpce) {
    if (isUpce) {
      if (!/^[01]\d{7}$/.test(value)) return null;
      const [system, a, b, c, d, e, last, check] = value;
      const manufacturer = last <= '2' ? a + b + last + '00'
        : last === '3' ? a + b + c + '00'
        : last === '4' ? a + b + c + d + '0' : a + b + c + d + e;
      const item = last <= '2' ? '00' + c + d + e
        : last === '3' ? '000' + d + e
        : last === '4' ? '0000' + e : '0000' + last;
      value = system + manufacturer + item + check;
    }
    return validBarcode(value) ? value : null;
  }

  function digitalLinkBarcode(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      const code = url.pathname.match(/(?:^|\/)01\/(\d{14})(?=\/|$)/)?.[1];
      if (!code || !validBarcode(code)) return null;
      return code.startsWith('000000') ? code.slice(-8) : code;
    } catch {
      return null;
    }
  }

  function barcodeAliases(code) {
    if (code.length === 8) return [code];
    const padded = code.padStart(14, '0');
    const variants = [code];
    for (const length of [13, 12, 14]) {
      const variant = padded.slice(-length);
      if (variant.padStart(14, '0') === padded && !variants.includes(variant)) {
        variants.push(variant);
      }
    }
    return variants;
  }

  function loadBarcodeLibrary() {
    if (!barcodeLibrary) {
      const path = '@zxing/library@0.21.3/umd/index.min.js';
      const load = url => new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const timer = setTimeout(fail, 6500);
        function fail() {
          clearTimeout(timer);
          script.remove();
          reject(new Error('Barcode reader unavailable'));
        }
        script.src = url;
        script.onload = () => {
          clearTimeout(timer);
          if (window.ZXing) resolve(window.ZXing);
          else fail();
        };
        script.onerror = fail;
        document.head.append(script);
      });
      barcodeLibrary = load('https://cdn.jsdelivr.net/npm/' + path)
        .catch(() => load('https://unpkg.com/' + path))
        .catch(error => { barcodeLibrary = null; throw error; });
    }
    return barcodeLibrary;
  }

  function getNativeBarcodeDetector() {
    if (!nativeBarcodeDetector && typeof BarcodeDetector === 'function') {
      nativeBarcodeDetector = BarcodeDetector.getSupportedFormats().then(supported => {
        const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'qr_code', 'data_matrix'].filter(format => supported.includes(format));
        return formats.length ? new BarcodeDetector({ formats }) : null;
      }).catch(() => null);
    }
    return nativeBarcodeDetector;
  }

  async function decodeBarcode(frame) {
    const detector = await getNativeBarcodeDetector();
    if (detector) {
      try {
        const results = await detector.detect(frame);
        let matrixCode = null;
        for (const result of results) {
          if (result.format === 'qr_code' || result.format === 'data_matrix') {
            matrixCode ||= digitalLinkBarcode(result.rawValue);
          } else {
            const code = normalizeDecodedBarcode(result.rawValue, result.format === 'upc_e');
            if (code) return code;
          }
        }
        if (matrixCode) return matrixCode;
      } catch {
        // Continue with the JavaScript decoder if the native API rejects the frame.
      }
    }
    const library = await loadBarcodeLibrary();
    const reuseCanvas = frame instanceof HTMLCanvasElement && Math.max(frame.width, frame.height) <= 1600;
    const bitmap = reuseCanvas ? null : await createImageBitmap(frame);
    try {
      const canvas = reuseCanvas ? frame : document.createElement('canvas');
      if (bitmap) {
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      }
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (bitmap) context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const luminance = new Uint8ClampedArray(canvas.width * canvas.height);
      for (let pixel = 0, offset = 0; pixel < luminance.length; pixel++, offset += 4) {
        luminance[pixel] = (data[offset] + 2 * data[offset + 1] + data[offset + 2]) >> 2;
      }
      if (!softwareBarcodeReader) {
        softwareBarcodeReader = new library.MultiFormatReader();
        softwareBarcodeReader.setHints(new Map([
          [library.DecodeHintType.TRY_HARDER, true],
          [library.DecodeHintType.POSSIBLE_FORMATS, ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'ITF'].map(key => library.BarcodeFormat[key])]
        ]));
      }
      function decode(data, width, height, inverted = false) {
        const source = new library.RGBLuminanceSource(data, width, height);
        const image = new library.BinaryBitmap(new library.HybridBinarizer(inverted ? source.invert() : source));
        try {
          const result = softwareBarcodeReader.decodeWithState(image);
          const code = normalizeDecodedBarcode(result.getText(), result.getBarcodeFormat() === library.BarcodeFormat.UPC_E);
          if (code) return code;
        } catch {
          // Try a GS1 matrix code when no valid retail barcode was read.
        } finally {
          softwareBarcodeReader.reset();
        }
        if (!softwareMatrixReader) {
          softwareMatrixReader = new library.MultiFormatReader();
          softwareMatrixReader.setHints(new Map([
            [library.DecodeHintType.POSSIBLE_FORMATS, [library.BarcodeFormat.QR_CODE, library.BarcodeFormat.DATA_MATRIX]]
          ]));
        }
        try {
          return digitalLinkBarcode(softwareMatrixReader.decodeWithState(image).getText());
        } catch {
          return null;
        } finally {
          softwareMatrixReader.reset();
        }
      }
      const horizontal = decode(luminance, canvas.width, canvas.height);
      if (horizontal) return horizontal;
      const rotated = new Uint8ClampedArray(luminance.length);
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          rotated[x * canvas.height + canvas.height - y - 1] = luminance[y * canvas.width + x];
        }
      }
      return decode(rotated, canvas.height, canvas.width)
        || decode(luminance, canvas.width, canvas.height, true)
        || decode(rotated, canvas.height, canvas.width, true);
    } finally {
      bitmap?.close();
    }
  }

  async function lookupBarcode(code, match) {
    if (!validBarcode(code)) {
      status.textContent = 'Check the digits beneath the food barcode and try again.';
      return;
    }
    barcodeNumber.value = code;
    status.textContent = match ? 'Looking up the selected product’s nutrition…' : 'Looking up the barcode…';
    const aliases = barcodeAliases(code);
    const saved = (await productRequest('readonly', store => store.getAll()).catch(() => []))
      .find(product => aliases.includes(product.barcode));
    if (saved && !match) {
      const card = list.querySelector('[data-product-id="' + saved.id + '"]');
      if (card) {
        card.open = true;
        card.querySelector('summary').focus();
        savedStatus.textContent = 'Already saved: ' + saved.name + '.';
        status.textContent = '';
        return;
      }
    }

    const fields = 'product_name,brands,nutriments,serving_size,image_front_small_url,image_nutrition_url,image_nutrition_small_url';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    let product = null;
    let lookupFailed = false;
    let matchedCode = code;
    try {
      for (const alias of aliases) {
        const url = 'https://world.openfoodfacts.org/api/v2/product/' + alias + '.json?fields=' + fields;
        const response = await fetch(url, { signal: controller.signal });
        if (response.status === 404) continue;
        if (!response.ok) throw new Error('Lookup failed');
        const result = await response.json();
        if (result.status === 1 && result.product) {
          product = result.product;
          matchedCode = alias;
          break;
        }
      }
    } catch {
      lookupFailed = true;
    } finally {
      clearTimeout(timer);
    }

    sourceCode = matchedCode;
    sourcePhoto = trustedProductPhoto(product?.image_front_small_url);
    if (!match?.labelValues) {
      labelImage = null;
      ocrText.textContent = '';
      ocrDetails.hidden = true;
    }
    scanned = newScan();
    confirmedBrand = match?.brand || product?.brands?.split(',')[0]?.trim() || '';
    awaitingLabel = true;
    matches.hidden = true;
    matches.replaceChildren();
    scanned.basis = 'g';
    scanned.nutrientBasis = 'hundred';
    scanned.energyUnit = 'kcal';
    scanned.name = (product?.product_name || match?.name || '').trim().slice(0, 120);
    const serving = product?.serving_size?.match(/(\d+(?:[.,]\d+)?)\s*(ml|g)\b/i);
    if (serving) {
      scanned.servingSize = numeric(serving[1]) ?? '';
      scanned.basis = serving[2].toLowerCase() === 'ml' ? 'mL' : 'g';
    }
    const facts = product?.nutriments || {};
    const value = key => typeof facts[key] === 'number' && Number.isFinite(facts[key]) && facts[key] >= 0 ? facts[key] : undefined;
    function energyInCalories(suffix) {
      const kcal = value('energy-kcal_' + suffix);
      const kj = value('energy-kj_' + suffix) ?? value('energy_' + suffix);
      return kcal ?? (kj === undefined ? undefined : kj / 4.184);
    }
    scanned.energy = energyInCalories('100g');
    scanned.servingEnergy = energyInCalories('serving');
    if (scanned.energy === undefined && scanned.servingEnergy !== undefined) scanned.nutrientBasis = 'serving';
    const perServing = scanned.nutrientBasis === 'serving';
    const map = { protein: 'proteins', fat: 'fat', saturated: 'saturated-fat', trans: 'trans-fat',
      carbs: 'carbohydrates', sugars: 'sugars', 'added-sugars': 'added-sugars', fibre: 'fiber',
      sodium: 'sodium', cholesterol: 'cholesterol', potassium: 'potassium', calcium: 'calcium', iron: 'iron' };
    for (const [field, key] of Object.entries(map)) {
      const amount = nutrientOnBasis(value, key, perServing, scanned.servingSize);
      const unit = extraNutrients.find(item => item.key === field)?.unit;
      if (amount !== undefined) scanned[field] = amount * (unit === 'mg' ? 1000 : 1);
    }
    const onlineRecord = scanned;
    const hasOnlineEnergy = Number.isFinite(onlineRecord.energy) || Number.isFinite(onlineRecord.servingEnergy);
    const useLabel = match?.labelValues && (!match.fillMissingEnergy || !hasOnlineEnergy);
    if (useLabel) {
      scanned = { ...match.labelValues, name: onlineRecord.name };
      addMissingNutrition(scanned, onlineRecord);
    }
    const labelPhotoURL = trustedProductPhoto(product?.image_nutrition_url)
      || trustedProductPhoto(product?.image_nutrition_small_url);
    let enrichedFromImage = false;
    if (labelPhotoURL && missingCoreNutrition(scanned)) {
      status.textContent = 'Reading the matching product’s online nutrition label…';
      showReport('Looking for more nutrition facts on the product’s label.');
      enrichedFromImage = await fillFromOnlineNutritionLabel(labelPhotoURL, scanned);
    }
    onlineLabelRow.hidden = !labelPhotoURL;
    if (labelPhotoURL) onlineLabel.href = labelPhotoURL;
    sourceLink.hidden = !product;
    sourceLink.textContent = 'Open Food Facts product record';
    if (product) sourceLink.href = 'https://world.openfoodfacts.org/product/' + matchedCode;
    updatePhotoPreview();
    const hasCalories = Number.isFinite(scanned.energy) || Number.isFinite(scanned.servingEnergy);
    if (!product && !match?.labelValues) {
      status.textContent = 'Barcode read: ' + code + '.';
      showReport(lookupFailed
        ? 'The product database did not respond. Scan the nutrition label to continue.'
        : 'Barcode read successfully. This product isn’t in the online database yet. Take a photo of the nutrition panel to read its calories and protein.');
      showLabelFallback(true);
      missingLabel.focus();
      return;
    }
    status.textContent = product ? 'Product found. Check the name and values against the packet.'
      : 'Nutrition label read for barcode ' + code + '.';
    showReport(enrichedFromImage ? 'Additional facts read from the online label. Compare them with your packet before saving.'
      : useLabel && hasCalories ? 'Showing the nutrition facts read from your pack.'
      : hasCalories ? 'Nutrition from the online product record. Compare it with your packet before saving.'
      : product ? 'The online record has no calorie value. Scan the nutrition panel on your packet to fill in the facts.'
      : 'No calorie value was found on the label or in Open Food Facts.');
    showLabelFallback(!hasCalories || missingCoreNutrition(scanned));

  }

  function trustedProductPhoto(url) {
    try {
      const image = new URL(url);
      return image.protocol === 'https:' && image.hostname === 'images.openfoodfacts.org' ? image.href : null;
    } catch {
      return null;
    }
  }

  function barcodeDigits(text) {
    const candidates = new Map();
    const lines = text.split(/\r?\n/).map(line => line.trim().replace(/[^\S\r\n]+/g, ''));
    function add(digits) {
      if (validBarcode(digits)) {
        const key = digits.length === 8 ? digits : digits.padStart(14, '0');
        if (!candidates.has(key)) candidates.set(key, digits);
      }
    }
    for (const line of lines) add(line);
    // OCR sometimes splits the printed groups of an EAN-13 or UPC-A across lines.
    const groupings = [[1, 12], [7, 6], [1, 6, 6], [1, 11], [11, 1],
      [6, 6], [1, 5, 6], [6, 5, 1], [1, 10, 1], [1, 5, 5, 1], [4, 4]];
    for (let index = 0; index < lines.length; index++) {
      for (const grouping of groupings) {
        const groups = lines.slice(index, index + grouping.length);
        if (groups.length === grouping.length &&
            groups.every((group, offset) => /^\d+$/.test(group) && group.length === grouping[offset])) {
          add(groups.join(''));
        }
      }
    }
    return candidates.size === 1 ? candidates.values().next().value : null;
  }

  function drawBarcodeDetail(image, degrees, verticalAnchor, horizontalAnchor = 0.5, zoom = 1) {
    const canvas = document.createElement('canvas');
    const cropWidth = Math.max(1, Math.round(image.width * 0.78 / zoom));
    const cropHeight = Math.max(1, Math.round(image.height * 0.62 / zoom));
    const radians = degrees * Math.PI / 180;
    const cosine = Math.abs(Math.cos(radians));
    const sine = Math.abs(Math.sin(radians));
    const width = cropWidth * cosine + cropHeight * sine;
    const height = cropWidth * sine + cropHeight * cosine;
    const scale = Math.min(2, 1500 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (degrees) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = 'grayscale(1) contrast(1.65)';
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(radians);
    ctx.drawImage(image, (image.width - cropWidth) * horizontalAnchor, (image.height - cropHeight) * verticalAnchor,
      cropWidth, cropHeight, -cropWidth * scale / 2, -cropHeight * scale / 2, cropWidth * scale, cropHeight * scale);
    return canvas;
  }

  async function readPrintedBarcode(frame) {
    const library = await withDeadline(loadOCR(), 10000);
    const initialization = library.createWorker('eng');
    let worker;
    let bitmap;
    try {
      worker = await withDeadline(initialization, 18000);
      await withDeadline(worker.setParameters({
        tessedit_char_whitelist: '0123456789 ',
        tessedit_pageseg_mode: '11'
      }), 4000);
      const { data } = await withDeadline(worker.recognize(frame), 12000);
      const direct = barcodeDigits(data.text);
      if (direct) return direct;
      bitmap = await createImageBitmap(frame);
      const detail = await encodeFrame(drawBarcodeDetail(bitmap, 0, 0.7));
      if (!detail) return null;
      await withDeadline(worker.setParameters({ tessedit_pageseg_mode: '6' }), 4000);
      const retry = await withDeadline(worker.recognize(detail), 10000);
      const code = barcodeDigits(retry.data.text);
      if (code) return code;
      const turned = await encodeFrame(drawBarcodeDetail(bitmap, 90, 0.7));
      if (!turned) return null;
      const rotated = await withDeadline(worker.recognize(turned), 10000);
      return barcodeDigits(rotated.data.text);
    } finally {
      bitmap?.close();
      if (worker) worker.terminate().catch(() => {});
      else initialization.then(late => late.terminate()).catch(() => {});
    }
  }

  async function decodeBarcodeDetails(photo, signal) {
    const image = await createImageBitmap(photo);
    try {
      // Reuse the original pixels without re-encoding each crop to JPEG.
      const anchors = [[0.5, 0.7, 0], [0.5, 0.5, 0, 1.65], [0.5, 0.5, -14], [0.5, 0.5, 14],
        [0, 1, 0], [1, 1, 0], [0, 0, 0], [1, 0, 0], [0.5, 0.35, 0]];
      for (const [horizontal, vertical, degrees, zoom] of anchors) {
        if (signal.aborted) break;
        const detail = drawBarcodeDetail(image, degrees, vertical, horizontal, zoom);
        const code = await decodeBarcode(detail);
        if (code && !signal.aborted) return code;
      }
      return null;
    } finally {
      image.close();
    }
  }

  async function readBarcodePhoto(photo) {
    const fullFrameCode = await withDeadline(decodeBarcode(photo), 12000).catch(() => null);
    if (fullFrameCode) return fullFrameCode;
    const controller = new AbortController();
    const detailCode = await withDeadline(decodeBarcodeDetails(photo, controller.signal), 6000)
      .catch(() => null).finally(() => controller.abort());
    if (detailCode) return detailCode;
    status.textContent = 'Reading the printed digits from your photo…';
    return readPrintedBarcode(photo);
  }

  function cropPoint(event) {
    const bounds = capturedImage.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
    };
  }

  cropPreview.addEventListener('pointerdown', event => {
    if (busy || !lastPhoto || !event.isPrimary || event.button !== 0) return;
    cropStart = cropPoint(event);
    cropSelection = null;
    cropRetry.disabled = true;
    cropBox.hidden = true;
    cropPreview.setPointerCapture(event.pointerId);
  });
  cropPreview.addEventListener('pointermove', event => {
    if (!cropStart || !event.isPrimary) return;
    const end = cropPoint(event);
    const x = Math.min(cropStart.x, end.x), y = Math.min(cropStart.y, end.y);
    const width = Math.abs(cropStart.x - end.x), height = Math.abs(cropStart.y - end.y);
    cropSelection = { x, y, width, height };
    Object.assign(cropBox.style, { left: (100 * x) + '%', top: (100 * y) + '%',
      width: (100 * width) + '%', height: (100 * height) + '%' });
    cropBox.hidden = false;
    cropRetry.disabled = width < 0.04 || height < 0.04;
  });
  for (const event of ['pointerup', 'pointercancel']) {
    cropPreview.addEventListener(event, () => { cropStart = null; });
  }
  cropRetry.addEventListener('click', async () => {
    if (busy || !lastPhoto || !cropSelection || cropRetry.disabled) return;
    const original = lastPhoto;
    const box = cropSelection;
    cropRetry.disabled = true;
    let image;
    try {
      image = await createImageBitmap(original);
      const width = image.width * box.width, height = image.height * box.height;
      const scale = Math.min(3, 1800 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, image.width * box.x, image.height * box.y, width, height, 0, 0, canvas.width, canvas.height);
      const crop = await encodeFrame(canvas);
      if (!crop) throw new Error('Could not crop image');
      await runBarcode(crop, original);
    } catch {
      status.textContent = 'Could not crop this photo. Choose a new picture or scan the label.';
      cropRetry.disabled = false;
    } finally {
      image?.close();
    }
  });

  async function runBarcode(photo, originalPhoto = null) {
    if (busy) return;
    clearScanResult();
    busy = saveButton.disabled = barcodeLookup.disabled = true;
    updateScannerControls();
    try {
      if (photo) {
        lastPhoto = originalPhoto || photo;
        capturedURL = URL.createObjectURL(lastPhoto);
        capturedImage.src = downloadPhoto.href = capturedURL;
        capturedPhoto.hidden = false;
        status.textContent = 'Reading barcode photo…';
        status.focus();
        const code = await readBarcodePhoto(photo);
        if (code) await lookupBarcode(code);
        else {
          status.textContent = 'Could not verify the barcode. Select the barcode and digits in the photo below, then tap Scan selected area.';
          capturedPhoto.open = true;
        }
      } else {
        await lookupBarcode(barcodeNumber.value.replace(/\s/g, ''));
      }
    } catch {
      status.textContent = 'Could not finish reading the barcode photo. Try selecting the barcode area or scan the nutrition label.';
      if (lastPhoto) capturedPhoto.open = true;
    } finally {
      busy = saveButton.disabled = barcodeLookup.disabled = false;
      updateScannerControls();
    }
  }

  photoBarcode.addEventListener('click', () => {
    if (selectedPhoto) runBarcode(selectedPhoto);
  });
  barcodeLookup.addEventListener('click', () => runBarcode());
  barcodeNumber.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    runBarcode();
  });

  function showReport(message) {
    report.hidden = false;
    reportCaption.textContent = message;
    identity.hidden = !scanned.name;
    identity.textContent = [scanned.name, confirmedBrand].filter(Boolean).join(' · ');
    updateCalories();
  }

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

  function energyValues() {
    const factor = scanned.energyUnit === 'kj' ? 4.184 : 1;
    const size = scanned.servingSize;
    const per100 = scanned.energy / factor;
    const serving = scanned.servingEnergy / factor;
    const rate = Number.isFinite(per100) ? per100 : size > 0 ? serving / size * 100 : NaN;
    const kcalServing = Number.isFinite(serving) ? serving : size > 0 ? per100 * size / 100 : NaN;
    return { rate, kcalServing, servingSize: size > 0 ? size : null };
  }

  function updateCalories() {
    const values = energyValues();
    const lines = [];
    if (Number.isFinite(values.kcalServing)) lines.push(format.format(Math.round(values.kcalServing)) + ' kcal per serving' + (values.servingSize ? ' (' + format.format(values.servingSize) + ' ' + scanned.basis + ')' : ''));
    if (Number.isFinite(values.rate)) lines.push(format.format(Math.round(values.rate)) + ' kcal per 100 ' + scanned.basis);
    caloriePreview.textContent = lines.join(' · ');
    const amount = agentAmount.valueAsNumber;
    const proteinRate = scanned.nutrientBasis === 'serving'
      ? scanned.protein * 100 / values.servingSize : scanned.protein;
    const validAmount = Number.isFinite(amount) && amount > 0;
    agentUnit.textContent = 'Portion (' + scanned.basis + ')';
    agentKcal.textContent = validAmount && Number.isFinite(values.rate)
      ? format.format(Math.round(values.rate * amount / 100)) + ' kcal' : 'Unavailable';
    agentProtein.textContent = validAmount && Number.isFinite(proteinRate)
      ? format.format(proteinRate * amount / 100) + ' g' : 'Unavailable';
    saveButton.hidden = !lines.length;
    reportFacts.replaceChildren();
    if (report.hidden) return;
    const facts = [
      { key: 'protein', label: 'Protein', unit: 'g' },
      { key: 'fat', label: 'Fat', unit: 'g' },
      ...extraNutrients
    ];
    for (const { key, label, unit } of facts) {
      const amount = scanned[key];
      if (!Number.isFinite(amount)) continue;
      const item = document.createElement('li');
      const nutrient = document.createElement('span');
      const value = document.createElement('strong');
      nutrient.textContent = label.charAt(0).toUpperCase() + label.slice(1);
      value.textContent = format.format(amount) + ' ' + unit
        + (scanned.nutrientBasis === 'serving' ? ' per serving' : ' per 100 ' + scanned.basis);
      const declared = scanned.declaredServingFacts?.[key] ?? scanned.declaredServingFacts?.extra?.[key];
      if (scanned.nutrientBasis !== 'serving' && (Number.isFinite(declared) || values.servingSize)) {
        const servingAmount = declared ?? amount * values.servingSize / 100;
        value.textContent = format.format(servingAmount) + ' ' + unit + ' per serving · ' + value.textContent;
      }
      item.append(nutrient, value);
      reportFacts.append(item);
    }
  }

  agentAmount.addEventListener('keydown', event => {
    if (event.key === 'Enter') event.preventDefault();
  });
  form.addEventListener('input', updateCalories);
  form.addEventListener('change', updateCalories);

  function scannedProduct() {
    const values = energyValues();
    const perServing = scanned.nutrientBasis === 'serving';
    const toPer100 = value => perServing ? values.servingSize ? value * 100 / values.servingSize : NaN : value;
    const extra = Object.fromEntries(extraNutrients.flatMap(({ key }) => {
      const value = scanned[key];
      return Number.isFinite(value) ? [[key, value]] : [];
    }));
    const product = {
      brand: confirmedBrand,
      name: scanned.name.trim() || (sourceCode ? 'Product ' + sourceCode : 'Scanned product'), unit: scanned.basis,
      rate: Number.isFinite(values.rate) ? values.rate : null,
      kcalServing: Number.isFinite(values.kcalServing) ? values.kcalServing : null,
      servingSize: values.servingSize,
      proteinPer100: toPer100(scanned.protein), fatPer100: toPer100(scanned.fat),
      extra: Object.fromEntries(Object.entries(extra).map(([key, value]) => [key, toPer100(value)])),
      servingFacts: scanned.declaredServingFacts || (perServing ? { protein: scanned.protein, fat: scanned.fat, extra } : null),
      packGrams: scanned.packGrams,
      transcript: ocrText.textContent.slice(0, 12000),
      barcode: sourceCode,
      source: sourceLink.hidden ? null : sourceLink.href
    };
    return product.name && (product.rate !== null || product.kcalServing !== null) ? product : null;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saveButton.disabled || saveButton.hidden || report.hidden) return;
    const product = scannedProduct();
    if (!product) {
      status.textContent = 'Scan a label with readable energy values before saving.';
      return;
    }
    const file = packImage || labelImage;
    busy = saveButton.disabled = true;
    try {
      product.photo = file ? await thumbnail(file) : sourcePhoto;
      const id = await productRequest('readwrite', store => store.add(product));
      form.reset();
      selectedPhoto = null;
      backup.hidden = true;
      scanned = newScan();
      confirmedBrand = '';
      awaitingLabel = false;
      matches.hidden = true;
      matches.replaceChildren();
      updateScannerControls();
      report.hidden = sourceLink.hidden = onlineLabelRow.hidden = true;
      sourceCode = sourcePhoto = null;
      updateCalories();
      labelImage = packImage = null;
      ocrDetails.hidden = true;
      ocrText.textContent = '';
      status.textContent = '';
      updatePhotoPreview();
      await renderProducts().catch(() => {
        savedStatus.textContent = 'Product saved. Reload to refresh your saved products.';
      });
      const card = list.querySelector('[data-product-id="' + id + '"]');
      if (card) {
        savedStatus.textContent = 'Saved ' + product.name + '.';
        card.open = true;
        card.querySelector('summary').focus();
      }
    } catch {
      status.textContent = 'Could not save this product. Check that browser storage is available and try again.';
    } finally {
      busy = saveButton.disabled = false;
      updateScannerControls();
    }
  });

  function savedNutrition(product, amount) {
    const byWeight = Number.isFinite(product.rate);
    const serving = byWeight ? null : product.servingFacts;
    const scale = byWeight ? amount / 100 : product.servingSize > 0 ? product.servingSize / 100 : NaN;
    const scaled = value => Number.isFinite(value) ? value * scale : NaN;
    const nutrients = [
      ['Calories', 'kcal', byWeight ? product.rate * scale : product.kcalServing],
      ['Protein', 'g', serving ? serving.protein : scaled(product.proteinPer100)],
      ['Carbs', 'g', serving ? serving.extra?.carbs : scaled(product.extra?.carbs)],
      ['Sugars', 'g', serving ? serving.extra?.sugars : scaled(product.extra?.sugars)],
      ['Fat', 'g', serving ? serving.fat : scaled(product.fatPer100)],
      ['Fibre', 'g', serving ? serving.extra?.fibre : scaled(product.extra?.fibre)]
    ];
    return nutrients.filter(([, , value]) => Number.isFinite(value));
  }

  const mealProductForm = byId('meal-prep-product-form');
  const mealProductSelect = byId('meal-prep-product');
  const mealProductAmount = byId('meal-prep-amount');
  const mealProductUnit = byId('meal-prep-amount-label');
  const mealProductAdd = byId('meal-prep-add-product');
  const mealProductStatus = byId('meal-prep-product-status');
  let mealProducts = [];

  function mealProductEntry(product, amount) {
    const byWeight = Number.isFinite(product.rate);
    return { prep: 'label', name: product.name, weight: amount,
      unit: byWeight ? product.unit : 'servings',
      rate: byWeight ? product.rate : product.kcalServing * 100,
      proteinPer100: byWeight ? product.proteinPer100 : product.servingFacts?.protein * 100 };
  }

  function updateMealProduct() {
    const product = mealProducts.find(item => String(item.id) === mealProductSelect.value);
    mealProductAmount.disabled = !product;
    mealProductUnit.textContent = product && !Number.isFinite(product.rate) ? 'Number of servings'
      : product?.unit === 'mL' ? 'Volume (mL)' : 'Weight (g)';
    const entry = product && mealProductEntry(product, mealProductAmount.valueAsNumber);
    mealProductAdd.disabled = !validLogEntry(entry);
    return mealProductAdd.disabled ? null : entry;
  }

  function renderMealProducts(products) {
    if (typeof updateSavedScanFoods === 'function') updateSavedScanFoods(products);
    if (!mealProductSelect) return;
    const selected = mealProductSelect.value;
    mealProducts = products.filter(product => Number.isFinite(product.rate) || Number.isFinite(product.kcalServing));
    mealProductSelect.replaceChildren(new Option(mealProducts.length ? 'Choose a saved product' : 'No saved products yet', ''));
    for (const product of mealProducts) {
      const name = [product.name, product.brand].filter(Boolean).join(' · ');
      mealProductSelect.add(new Option(name, String(product.id)));
    }
    if (mealProducts.some(product => String(product.id) === selected)) mealProductSelect.value = selected;
    else mealProductAmount.value = '';
    mealProductSelect.disabled = !mealProducts.length;
    mealProductStatus.textContent = mealProducts.length ? '' : 'Scan a product and save it to add it here.';
    updateMealProduct();
  }

  mealProductSelect?.addEventListener('change', () => {
    mealProductAmount.value = '';
    updateMealProduct();
  });
  mealProductAmount?.addEventListener('input', updateMealProduct);
  mealProductForm?.addEventListener('submit', event => {
    event.preventDefault();
    const entry = updateMealProduct();
    if (!entry) return;
    addRecipeIngredient(entry);
    mealProductAmount.value = '';
    updateMealProduct();
    mealProductAmount.focus();
  });

  function renderSavedProductInformation(card, product, unit, byWeight) {
    const details = card.querySelector('.saved-product-information');
    const list = details.querySelector('.saved-product-details');
    const serving = product.servingFacts;
    const summary = [];
    if (product.packGrams > 0) summary.push(['Pack weight', format.format(product.packGrams) + ' g']);
    if (product.servingSize > 0) summary.push(['Serving size', format.format(product.servingSize) + ' ' + unit]);
    if (byWeight) {
      const calories = product.kcalServing ?? (product.servingSize > 0 ? product.rate * product.servingSize / 100 : null);
      if (Number.isFinite(calories)) summary.push(['Calories per serving', format.format(Math.round(calories)) + ' kcal']);
    }
    if (product.barcode) summary.push(['Barcode', product.barcode]);
    for (const { key, label, unit: measure } of extraNutrients) {
      if (key === 'carbs' || key === 'sugars' || key === 'fibre') continue;
      const per100 = product.extra?.[key];
      const perServing = serving?.extra?.[key] ?? (product.servingSize > 0 && Number.isFinite(per100)
        ? per100 * product.servingSize / 100 : null);
      const values = [];
      if (Number.isFinite(per100)) values.push(format.format(per100) + ' ' + measure + ' per 100 ' + unit);
      if (Number.isFinite(perServing)) values.push(format.format(perServing) + ' ' + measure + ' per serving');
      if (values.length) summary.push([label[0].toUpperCase() + label.slice(1), values.join(' · ')]);
    }
    for (const [label, value] of summary) {
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = label;
      definition.textContent = value;
      list.append(term, definition);
    }
    list.hidden = summary.length === 0;
    const transcript = details.querySelector('.product-label-transcript');
    if (product.transcript) {
      transcript.hidden = false;
      transcript.querySelector('pre').textContent = product.transcript;
    }
    details.hidden = list.hidden && transcript.hidden && details.querySelector('.saved-product-source').hidden;
  }

  async function renderProducts() {
    const products = await productRequest('readonly', store => store.getAll());
    renderMealProducts(products);
    list.replaceChildren();
    empty.hidden = Boolean(products.length);
    for (const product of products.reverse()) {
      const card = cardTemplate.content.firstElementChild.cloneNode(true);
      card.dataset.productId = product.id;
      if (product.source === 'https://www.nutella.com/au/en/products/spread/nutella' || product.source && /^https:\/\/world\.openfoodfacts\.org\/product\/\d+$/.test(product.source)) {
        const link = card.querySelector('.saved-product-source');
        link.href = product.source;
        link.textContent = 'Nutrition source';
        link.hidden = false;
      }
      const summary = card.querySelector('summary');
      const image = summary.querySelector('img');
      if (product.photo) {
        image.src = product.photo;
        image.hidden = false;
      }
      summary.querySelector('span').textContent = [product.name, product.brand].filter(Boolean).join(' · ');
      const basis = card.querySelector('.product-nutrition-basis');
      const nutrition = card.querySelector('.saved-product-nutrition');
      const portion = card.querySelector('.product-portion');
      const amount = portion.querySelector('input');
      const logButton = portion.querySelector('.primary');
      const remove = card.querySelector('.remove');
      const byWeight = Number.isFinite(product.rate);
      const unit = product.unit === 'mL' ? 'mL' : 'g';
      renderSavedProductInformation(card, product, unit, byWeight);
      if (!byWeight) {
        amount.disabled = true;
        const note = portion.querySelector('.product-weight-note');
        note.hidden = false;
        note.textContent = 'A serving weight or volume is needed to log a measured portion.';
      }
      portion.querySelector('.product-weight-label').textContent = unit === 'mL' ? 'Volume (mL)' : 'Weight (g)';
      function preview() {
        const entry = { prep: 'label', name: product.name, weight: amount.valueAsNumber,
          rate: product.rate, unit: product.unit, proteinPer100: product.proteinPer100, fatPer100: product.fatPer100 };
        const valid = byWeight && validLogEntry(entry);
        const quantity = valid ? entry.weight : 100;
        const servingSize = product.servingSize ? ' (' + format.format(product.servingSize) + ' ' + unit + ')' : '';
        basis.textContent = byWeight
          ? (valid ? 'For ' : 'Per ') + format.format(quantity) + ' ' + unit
          : 'Per serving' + servingSize;
        nutrition.replaceChildren(...savedNutrition(product, quantity).map(([label, measure, value]) => {
          const item = document.createElement('div');
          const term = document.createElement('dt');
          const definition = document.createElement('dd');
          term.textContent = label;
          definition.textContent = format.format(measure === 'kcal' ? Math.round(value) : value) + ' ' + measure;
          item.append(term, definition);
          return item;
        }));
        logButton.disabled = !valid;
        return valid ? entry : null;
      }
      preview();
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
      const rename = card.querySelector('.product-rename');
      const renameForm = rename.querySelector('form');
      const nameInput = renameForm.querySelector('input');
      const saveName = renameForm.querySelector('button');
      nameInput.value = product.name;
      nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
      renameForm.addEventListener('submit', async event => {
        event.preventDefault();
        const name = nameInput.value.trim();
        if (!name) {
          nameInput.setCustomValidity('Enter a product name.');
          nameInput.reportValidity();
          return;
        }
        nameInput.disabled = saveName.disabled = true;
        try {
          const existing = await productRequest('readwrite', store => {
            const request = store.get(product.id);
            request.onsuccess = () => {
              if (request.result) store.put({ ...request.result, name });
            };
            return request;
          });
          if (!existing) {
            savedStatus.textContent = 'This product has already been removed.';
            return;
          }
          product.name = name;
          const mealProduct = mealProducts.find(item => item.id === product.id);
          if (mealProduct) {
            mealProduct.name = name;
            renderMealProducts(mealProducts);
          }
          nameInput.value = name;
          summary.querySelector('span').textContent = [name, product.brand].filter(Boolean).join(' · ');
          remove.setAttribute('aria-label', 'Remove product ' + name);
          rename.open = false;
          rename.querySelector('summary').focus();
          savedStatus.textContent = 'Saved name: ' + name + '.';
        } catch {
          savedStatus.textContent = 'Could not rename this product. Try again.';
        } finally {
          nameInput.disabled = saveName.disabled = false;
        }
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

  const backupPanel = byId('data-backup');
  if (backupPanel) {
    const download = byId('backup-download');
    const file = byId('backup-file');
    const restore = byId('backup-restore');
    const feedback = byId('backup-status');
    const displayKeys = ['gramfuel-display-hide-recent', 'gramfuel-display-hide-totals'];
    const keys = [...recoveryKeys, ...displayKeys];
    const defaultValue = key => key === goalsKey ? {} : displayKeys.includes(key) ? '0' : [];
    let pending = null;

    function setBackupBusy(busy) {
      download.disabled = file.disabled = restore.disabled = busy;
    }

    function checkedBackup(data) {
      const validPortions = portions => Array.isArray(portions) && portions.length > 0 && portions.every(validLogEntry);
      const validNamedItem = item => typeof item?.name === 'string' && item.name.trim() && validPortions(item.portions);
      if (data?.format !== 'gramfuel-backup' || data.version !== 1 || !data.settings || !Array.isArray(data.products)) {
        throw new Error('Invalid backup');
      }
      const values = data.settings;
      if (!Array.isArray(values[storageKey]) || !values[storageKey].every(validLogEntry)
        || !Array.isArray(values[mealStorageKey]) || !values[mealStorageKey].every(validNamedItem)
        || !Array.isArray(values[savedRecipesKey]) || !values[savedRecipesKey].every(item => item?.prep === 'recipe' && validLogEntry(item))
        || !Array.isArray(values[quickLogKey]) || !values[quickLogKey].every(item => validNamedItem(item) && typeof item.key === 'string')
        || !values[goalsKey] || typeof values[goalsKey] !== 'object' || Array.isArray(values[goalsKey])
        || !['kcal', 'protein'].every(key => values[goalsKey][key] == null || (Number.isSafeInteger(values[goalsKey][key]) && values[goalsKey][key] > 0))
        || !displayKeys.every(key => ['0', '1'].includes(values[key]))) {
        throw new Error('Invalid backup settings');
      }
      const ids = new Set();
      const products = data.products.map(product => {
        const hasRate = Number.isFinite(product?.rate) && product.rate >= 0;
        const hasServing = Number.isFinite(product?.kcalServing) && product.kcalServing >= 0;
        if (!Number.isSafeInteger(product?.id) || product.id < 1 || ids.has(product.id)
          || typeof product.name !== 'string' || !product.name.trim() || (!hasRate && !hasServing)
          || !['g', 'mL'].includes(product.unit)) throw new Error('Invalid saved product');
        ids.add(product.id);
        const source = typeof product.source === 'string'
          && (product.source === 'https://www.nutella.com/au/en/products/spread/nutella'
            || /^https:\/\/world\.openfoodfacts\.org\/product\/\d+$/.test(product.source)) ? product.source : null;
        const photo = typeof product.photo === 'string' && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(product.photo)
          ? product.photo : trustedProductPhoto(product.photo);
        return { ...product, source, photo };
      });
      return { values, products };
    }

    async function captureBackup() {
        const products = await productRequest('readonly', store => store.getAll());
        const settings = Object.fromEntries(keys.map(key => {
          const value = localStorage.getItem(key);
          return [key, value === null ? defaultValue(key) : displayKeys.includes(key) ? value : JSON.parse(value)];
        }));
        const payload = { format: 'gramfuel-backup', version: 1, settings, products };
        checkedBackup(payload);
        return payload;
    }

    download.addEventListener('click', async () => {
      setBackupBusy(true);
      try {
        const payload = await captureBackup();
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'gramfuel-backup-' + localDay() + '.json';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        feedback.textContent = 'Backup downloaded.';
      } catch {
        feedback.textContent = 'Could not download a complete backup. Check that browser storage is available.';
      } finally {
        setBackupBusy(false);
      }
    });

    file.addEventListener('change', async () => {
      pending = null;
      restore.hidden = true;
      feedback.textContent = '';
      const selected = file.files[0];
      if (!selected) return;
      setBackupBusy(true);
      try {
        pending = checkedBackup(JSON.parse(await selected.text()));
        feedback.textContent = 'Backup ready: ' + pending.values[storageKey].length + ' log entries, '
          + pending.values[mealStorageKey].length + ' saved meals, ' + pending.values[savedRecipesKey].length + ' recipes, '
          + pending.values[quickLogKey].length + ' Quick Log items and ' + pending.products.length
          + ' scanned products. Restoring replaces the data on this device, including goals and display settings.';
        restore.hidden = false;
      } catch {
        feedback.textContent = 'This file is invalid or uses an unsupported GramFuel backup version.';
      } finally {
        setBackupBusy(false);
      }
    });

    async function applyBackup(backup) {
      let previous;
      try {
        await database;
        previous = keys.map(key => [key, localStorage.getItem(key)]);
        for (const key of keys) {
          localStorage.setItem(key, displayKeys.includes(key) ? backup.values[key] : JSON.stringify(backup.values[key]));
        }
        await productRequest('readwrite', store => {
          const request = store.clear();
          for (const product of backup.products) store.put(product);
          return request;
        });
      } catch {
        if (previous) {
          for (const [key, value] of previous) {
            try {
              if (value === null) localStorage.removeItem(key);
              else localStorage.setItem(key, value);
            } catch {
              // Continue restoring the other local settings.
            }
          }
        }
        throw new Error('Restore failed');
      }
    }

    restore.addEventListener('click', async () => {
      if (!pending) return;
      setBackupBusy(true);
      try {
        await applyBackup(pending);
      } catch {
        feedback.textContent = 'Restore could not finish. Your backup file is still available.';
        setBackupBusy(false);
        return;
      }
      try {
        sessionStorage.setItem('gramfuel-backup-restored', '1');
      } catch {
        // Restore completed even if the confirmation cannot survive reload.
      }
      location.reload();
    });

    try {
      if (sessionStorage.getItem('gramfuel-backup-restored')) {
        sessionStorage.removeItem('gramfuel-backup-restored');
        backupPanel.open = true;
        feedback.textContent = 'Backup restored.';
      }
    } catch {
      // Backup confirmation is optional when session storage is blocked.
    }
    if (byId('account-sync')) {
      import('./account-sync.js?v=1')
        .then(module => module.setupAccountSync({ captureBackup, checkedBackup, applyBackup, localDay }))
        .catch(() => {
          byId('account-status').textContent = 'Account sync could not start. Check your connection and reload.';
        });
    }
  }
})();

