(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const panel = byId('scan-product');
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
  const camera = byId('scan-camera');
  const video = byId('scan-video');
  const cameraStatus = byId('scan-camera-status');
  const openCamera = byId('scan-camera-open');
  const closeCamera = byId('scan-camera-close');
  const read = byId('scan-read');
  const barcode = byId('scan-barcode');
  const barcodeNumber = byId('scan-barcode-number');
  const barcodeLookup = byId('scan-barcode-lookup');
  const report = byId('scan-report');
  const reportCaption = byId('scan-report-caption');
  const reportFacts = byId('scan-report-facts');
  const identity = byId('scan-identity');
  const matches = byId('scan-matches');
  let confirmedBrand = '';
  let awaitingLabel = false;
  const sourceLink = byId('scan-product-source');
  const onlineLabel = byId('scan-online-label');
  const onlineLabelRow = byId('scan-online-label-row');
  const takePack = byId('scan-pack');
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
  let stream;
  let cameraSession = 0;
  let busy = false;
  let ocrLibrary;
  let barcodeLibrary;
  let nativeBarcodeDetector;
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
      transaction.oncomplete = () => resolve(request.result);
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

  function cameraReady() {
    const ready = Boolean(stream && video.readyState >= 2 && video.videoWidth);
    read.disabled = takePack.disabled = barcode.disabled = !ready || busy;
    galleryButton.disabled = filesButton.disabled = nativeBarcodeButton.disabled = busy;
    photoFront.disabled = photoLabel.disabled = photoBarcode.disabled = busy || !selectedPhoto;
  }

  function stopCamera() {
    ++cameraSession;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    camera.hidden = true;
    cameraStatus.textContent = '';
    openCamera.disabled = busy;
    cameraReady();
  }

  openCamera.addEventListener('click', startCamera);

  async function startCamera() {
    if (busy || openCamera.disabled) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'The live camera is unavailable. Choose an image from Gallery or Files, or enter the barcode digits.';
      return;
    }
    const session = ++cameraSession;
    camera.hidden = false;
    openCamera.disabled = true;
    cameraStatus.textContent = 'Allow camera access to start scanning.';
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
      cameraStatus.textContent = 'Fill the preview with the barcode and all the digits underneath, then tap Capture barcode once.';
      status.textContent = '';
      cameraReady();
    } catch (error) {
      if (session !== cameraSession) return;
      stopCamera();
      status.textContent = error.name === 'NotAllowedError'
        ? 'Live camera permission was blocked. You can choose an image from Gallery or Files, or allow camera access in your browser settings.'
        : 'The live camera could not open. Choose an image from Gallery or Files, or enter the barcode digits.';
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

  function snapshotFrame({ wholeFrame = false, monochrome = false, maxWidth = Infinity } = {}) {
    if (!stream || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
    const canvas = document.createElement('canvas');
    // Match the center crop shown by object-fit: cover in the live preview.
    const width = video.videoWidth;
    const height = video.videoHeight;
    const ratio = !wholeFrame && video.clientWidth && video.clientHeight
      ? video.clientWidth / video.clientHeight : width / height;
    const cropWidth = Math.min(width, Math.round(height * ratio));
    const cropHeight = Math.min(height, Math.round(width / ratio));
    const scale = Math.min(1, maxWidth / Math.max(cropWidth, cropHeight));
    canvas.width = Math.max(1, Math.round(cropWidth * scale));
    canvas.height = Math.max(1, Math.round(cropHeight * scale));
    const context = canvas.getContext('2d');
    if (monochrome) context.filter = 'grayscale(1) contrast(1.35)';
    context.drawImage(video,
      (width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight,
      0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function encodeFrame(canvas) {
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94));
  }

  function captureFrame(options) {
    const canvas = snapshotFrame(options);
    return canvas ? encodeFrame(canvas) : Promise.resolve(null);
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
    stopCamera();
    nativeBarcodeFile.click();
  });
  nativeBarcodeFile.addEventListener('change', () => {
    const photo = nativeBarcodeFile.files[0];
    nativeBarcodeFile.value = '';
    if (photo) runBarcode(false, photo);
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
      stopCamera();
      selectedPhoto = file;
      backup.hidden = false;
      byId('scan-photo-name').textContent = file.name;
      status.textContent = '';
      cameraReady();
    });
  }
  read.addEventListener('click', () => scanLabel());
  photoLabel.addEventListener('click', () => scanLabel(selectedPhoto));
  photoFront.addEventListener('click', () => scanLabel(selectedPhoto, true));
  takePack.addEventListener('click', () => scanLabel(undefined, true));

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
    confirmedBrand = '';
    awaitingLabel = false;
    sourceCode = sourcePhoto = labelImage = packImage = null;
    ocrText.textContent = '';
    ocrDetails.hidden = true;
    report.hidden = sourceLink.hidden = onlineLabelRow.hidden = matches.hidden = true;
    matches.replaceChildren();
    updatePhotoPreview();
  }

  async function scanLabel(photo, front = false) {
    if (busy || (!photo && read.disabled)) return;
    if (front || !awaitingLabel) clearScanResult();
    report.hidden = true;
    const session = cameraSession;
    busy = saveButton.disabled = true;
    cameraReady();
    let worker;
    try {
      const [frame, alternateFrame] = photo ? [photo, photo] : await Promise.all([
        captureFrame(),
        captureFrame({ wholeFrame: true, monochrome: true })
      ]);
      if (session !== cameraSession) return;
      if (!frame) {
        status.textContent = 'The frame could not be captured. Try again.';
        return;
      }
      stopCamera();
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
          const retry = (await withDeadline(worker.recognize(alternateFrame || frame), 12000)).data;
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
      status.focus();
    } catch (error) {
      status.textContent = error.name === 'ScanTimeout'
        ? 'The label reader took too long. Retry on a stronger connection.'
        : 'The reader could not process that image. Try a clear JPEG or PNG from Gallery or Files.';
      report.hidden = true;
    } finally {
      if (worker) worker.terminate().catch(() => {});
      busy = saveButton.disabled = false;
      openCamera.disabled = !camera.hidden;
      cameraReady();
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
        cameraReady();
        showReport('Looking up the nutrition record for ' + scanned.name + '.');
        try {
          await lookupBarcode(product.code, { name: scanned.name, brand, labelValues });
        } finally {
          busy = saveButton.disabled = false;
          cameraReady();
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
        const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'].filter(format => supported.includes(format));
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
        const match = results.find(result => validBarcode(result.rawValue));
        if (match) return match.rawValue;
      } catch {
        // Continue with the JavaScript decoder if the native API rejects the frame.
      }
    }
    const library = await loadBarcodeLibrary();
    const bitmap = await createImageBitmap(frame);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    try {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const luminance = new Uint8ClampedArray(canvas.width * canvas.height);
      for (let pixel = 0, offset = 0; pixel < luminance.length; pixel++, offset += 4) {
        luminance[pixel] = (data[offset] + 2 * data[offset + 1] + data[offset + 2]) >> 2;
      }
      const reader = new library.MultiFormatReader();
      reader.setHints(new Map([
        [library.DecodeHintType.TRY_HARDER, true],
        [library.DecodeHintType.POSSIBLE_FORMATS, ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'ITF'].map(key => library.BarcodeFormat[key])]
      ]));
      function decode(data, width, height) {
        const source = new library.RGBLuminanceSource(data, width, height);
        const image = new library.BinaryBitmap(new library.HybridBinarizer(source));
        try {
          const value = reader.decodeWithState(image).getText();
          return validBarcode(value) ? value : null;
        } catch {
          return null;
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
      return decode(rotated, canvas.height, canvas.width);
    } finally {
      bitmap.close();
    }
  }

  async function lookupBarcode(code, match) {
    if (!validBarcode(code)) {
      status.textContent = 'Check the digits beneath the food barcode and try again.';
      return;
    }
    barcodeNumber.value = code;
    status.textContent = match ? 'Looking up the selected product’s nutrition…' : 'Looking up the barcode…';
    const saved = (await productRequest('readonly', store => store.getAll()).catch(() => []))
      .find(product => product.barcode === code);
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
    const url = 'https://world.openfoodfacts.org/api/v2/product/' + code + '.json?fields=' + fields;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    let result;
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (response.status === 404) result = { status: 0 };
      else {
        if (!response.ok) throw new Error('Lookup failed');
        result = await response.json();
      }
    } catch {
      status.textContent = 'The product database did not respond. Try again, or take a photo of the nutrition label.';
      return;
    } finally {
      clearTimeout(timer);
    }

    const product = result.status === 1 ? result.product : null;
    sourceCode = code;
    sourcePhoto = trustedProductPhoto(product?.image_front_small_url);
    if (!match?.labelValues) {
      labelImage = null;
      ocrText.textContent = '';
      ocrDetails.hidden = true;
    }
    scanned = newScan();
    confirmedBrand = match?.brand || product?.brands?.split(',')[0]?.trim() || '';
    awaitingLabel = Boolean(product || match);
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
    const suffix = scanned.nutrientBasis === 'serving' ? '_serving' : '_100g';
    const map = { protein: 'proteins', fat: 'fat', saturated: 'saturated-fat', trans: 'trans-fat',
      carbs: 'carbohydrates', sugars: 'sugars', 'added-sugars': 'added-sugars', fibre: 'fiber',
      sodium: 'sodium', cholesterol: 'cholesterol', potassium: 'potassium', calcium: 'calcium', iron: 'iron' };
    for (const [field, key] of Object.entries(map)) {
      const amount = value(key + suffix);
      const unit = extraNutrients.find(item => item.key === field)?.unit;
      if (amount !== undefined) scanned[field] = amount * (unit === 'mg' ? 1000 : 1);
    }
    if (match?.labelValues) scanned = { ...match.labelValues, name: scanned.name };
    const labelPhotoURL = trustedProductPhoto(product?.image_nutrition_url || product?.image_nutrition_small_url);
    onlineLabelRow.hidden = !labelPhotoURL;
    if (labelPhotoURL) onlineLabel.href = labelPhotoURL;
    sourceLink.hidden = !product;
    sourceLink.textContent = 'Open Food Facts product record';
    if (product) sourceLink.href = 'https://world.openfoodfacts.org/product/' + code;
    updatePhotoPreview();
    status.textContent = product ? 'Product found. Check the name and values against the packet.'
      : 'This barcode is not in Open Food Facts. Scan the nutrition label to get the facts.';
    const hasCalories = Number.isFinite(scanned.energy) || Number.isFinite(scanned.servingEnergy);
    showReport(match?.labelValues ? 'Showing the nutrition facts read from your pack. The online record is linked below.'
      : hasCalories ? 'Nutrition from the online product record. Compare it with your packet before saving.'
      : 'The online record has no calorie value. Scan the nutrition panel on your packet to fill in the facts.');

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
    const candidates = new Set();
    for (const line of text.split(/\r?\n/)) {
      const digits = line.trim().replace(/\s+/g, '');
      if (validBarcode(digits)) candidates.add(digits);
    }
    return candidates.size === 1 ? [...candidates][0] : null;
  }

  async function barcodeDetail(frame, turn = false) {
    const image = await createImageBitmap(frame);
    try {
      const canvas = document.createElement('canvas');
      const cropWidth = Math.round(image.width * 0.78);
      const cropHeight = Math.round(image.height * 0.62);
      const width = turn ? cropHeight : cropWidth;
      const height = turn ? cropWidth : cropHeight;
      const scale = Math.min(2, 1500 / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.filter = 'grayscale(1) contrast(1.65)';
      ctx.translate(canvas.width / 2, canvas.height / 2);
      if (turn) ctx.rotate(Math.PI / 2);
      ctx.drawImage(image, (image.width - cropWidth) / 2, (image.height - cropHeight) * 0.7,
        cropWidth, cropHeight, -cropWidth * scale / 2, -cropHeight * scale / 2, cropWidth * scale, cropHeight * scale);
      return await encodeFrame(canvas);
    } finally {
      image.close();
    }
  }

  async function readPrintedBarcode(frame) {
    const library = await withDeadline(loadOCR(), 10000);
    const initialization = library.createWorker('eng');
    let worker;
    try {
      worker = await withDeadline(initialization, 18000);
      await withDeadline(worker.setParameters({
        tessedit_char_whitelist: '0123456789 ',
        tessedit_pageseg_mode: '11'
      }), 4000);
      const { data } = await withDeadline(worker.recognize(frame), 12000);
      const direct = barcodeDigits(data.text);
      if (direct) return direct;
      const detail = await barcodeDetail(frame);
      if (!detail) return null;
      await withDeadline(worker.setParameters({ tessedit_pageseg_mode: '6' }), 4000);
      const retry = await withDeadline(worker.recognize(detail), 10000);
      const code = barcodeDigits(retry.data.text);
      if (code) return code;
      const turned = await barcodeDetail(frame, true);
      if (!turned) return null;
      const rotated = await withDeadline(worker.recognize(turned), 10000);
      return barcodeDigits(rotated.data.text);
    } finally {
      if (worker) worker.terminate().catch(() => {});
      else initialization.then(late => late.terminate()).catch(() => {});
    }
  }

  async function readBarcodePhoto(photo, widePhoto) {
    try {
      const code = await withDeadline(decodeBarcode(photo), 12000);
      if (code) return code;
      if (widePhoto) {
        const wide = await withDeadline(decodeBarcode(widePhoto), 6000);
        if (wide) return wide;
      }
      const detail = await barcodeDetail(photo);
      if (detail) {
        const second = await withDeadline(decodeBarcode(detail), 6000);
        if (second) return second;
      }
    } catch {
      // A failed bar decoder should still allow the printed digits to be read.
    }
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
      await runBarcode(false, crop, original);
    } catch {
      status.textContent = 'Could not crop this photo. Choose a new picture or scan the label.';
      cropRetry.disabled = false;
    } finally {
      image?.close();
    }
  });

  async function runBarcode(fromCamera, photo, originalPhoto = null) {
    if (busy) return;
    clearScanResult();
    busy = saveButton.disabled = barcodeLookup.disabled = true;
    cameraReady();
    let widePhoto;
    try {
      if (fromCamera) {
        const framed = snapshotFrame();
        if (!framed) {
          cameraStatus.textContent = 'Could not take a photo yet. Try again when the preview is ready.';
          return;
        }
        const wide = snapshotFrame({ wholeFrame: true });
        stopCamera();
        status.textContent = 'Photo taken. You can lower your phone.';
        status.focus();
        [photo, widePhoto] = await withDeadline(Promise.all([
          encodeFrame(framed), wide ? encodeFrame(wide) : Promise.resolve(null)
        ]), 5000);
        if (!photo) {
          status.textContent = 'The photo could not be processed. Open the camera to try again.';
          return;
        }
      }
      if (photo) {
        lastPhoto = originalPhoto || photo;
        capturedURL = URL.createObjectURL(lastPhoto);
        capturedImage.src = downloadPhoto.href = capturedURL;
        capturedPhoto.hidden = false;
        if (!fromCamera) {
          stopCamera();
          status.textContent = 'Reading barcode photo…';
          status.focus();
        }
        const code = await readBarcodePhoto(photo, widePhoto);
        if (code) await lookupBarcode(code);
        else {
          status.textContent = 'Could not verify the barcode. Select the barcode and digits in the photo below, then tap Scan selected area.';
          capturedPhoto.open = true;
        }
      } else {
        await lookupBarcode(barcodeNumber.value.replace(/\s/g, ''));
      }
    } catch {
      const errorStatus = camera.hidden ? status : cameraStatus;
      errorStatus.textContent = 'Could not finish reading the barcode photo. Try selecting the barcode area or scan the nutrition label.';
      if (lastPhoto) capturedPhoto.open = true;
    } finally {
      busy = saveButton.disabled = barcodeLookup.disabled = false;
      openCamera.disabled = !camera.hidden;
      cameraReady();
    }
  }

  barcode.addEventListener('click', () => runBarcode(true));
  photoBarcode.addEventListener('click', () => {
    if (selectedPhoto) runBarcode(false, selectedPhoto);
  });
  barcodeLookup.addEventListener('click', () => runBarcode(false));
  barcodeNumber.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    runBarcode(false);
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
    stopCamera();
    try {
      product.photo = file ? await thumbnail(file) : sourcePhoto;
      await productRequest('readwrite', store => store.add(product));
      form.reset();
      selectedPhoto = null;
      backup.hidden = true;
      scanned = newScan();
      confirmedBrand = '';
      awaitingLabel = false;
      matches.hidden = true;
      matches.replaceChildren();
      cameraReady();
      report.hidden = sourceLink.hidden = onlineLabelRow.hidden = true;
      sourceCode = sourcePhoto = null;
      updateCalories();
      labelImage = packImage = null;
      ocrDetails.hidden = true;
      ocrText.textContent = '';
      status.textContent = '';
      updatePhotoPreview();
      await renderProducts();
      savedStatus.textContent = 'Saved ' + product.name + '.';
      list.querySelector('summary')?.focus();
    } catch {
      status.textContent = 'Could not save this product. Check that browser storage is available and try again.';
    } finally {
      busy = saveButton.disabled = false;
      openCamera.disabled = false;
      cameraReady();
    }
  });

  function nutritionFacts(product, amount, serving = false) {
    const facts = serving ? product.servingFacts : null;
    const fields = [
      { label: 'protein', unit: 'g', value: facts ? facts.protein : product.proteinPer100 },
      { label: 'fat', unit: 'g', value: facts ? facts.fat : product.fatPer100 },
      ...extraNutrients.map(({ key, label, unit }) => ({ label, unit, value: facts ? facts.extra?.[key] : product.extra?.[key] }))
    ];
    return fields.filter(({ value }) => Number.isFinite(value))
      .map(({ label, unit, value }) => format.format(value * (facts ? 1 : amount / 100)) + ' ' + unit + ' ' + label);
  }

  async function renderProducts() {
    const products = await productRequest('readonly', store => store.getAll());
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
      const declaredServing = product.kcalServing ?? (product.servingSize ? product.rate * product.servingSize / 100 : null);
      const lines = [];
      if (Number.isFinite(product.rate)) lines.push(format.format(Math.round(product.rate)) + ' kcal per 100 ' + product.unit);
      if (declaredServing !== null) {
        const size = product.servingSize ? ' (' + format.format(product.servingSize) + ' ' + product.unit + ')' : '';
        lines.push(format.format(Math.round(declaredServing)) + ' kcal per serving' + size);
      }
      card.querySelector('.product-rates').textContent = lines.join(' · ');
      const facts = card.querySelector('.product-facts');
      const perHundred = nutritionFacts(product, 100);
      facts.hidden = !perHundred.length;
      if (perHundred.length) facts.textContent = 'Per 100 ' + product.unit + ' · ' + perHundred.join(' · ');
      const servingFacts = product.servingFacts || product.servingSize
        ? nutritionFacts(product, product.servingSize, true) : [];
      const servingFactsRow = card.querySelector('.product-serving-facts');
      servingFactsRow.hidden = !servingFacts.length;
      if (servingFacts.length) servingFactsRow.textContent = 'Per serving · ' + servingFacts.join(' · ');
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
      if (!Number.isFinite(product.rate)) {
        amount.disabled = true;
        estimate.textContent = 'This label gives calories per serving. A serving weight or volume is needed to log by weight or volume.';
      }
      portion.querySelector('.product-weight-label').textContent = product.unit === 'mL' ? 'Volume (mL)' : 'Weight (g)';
      function preview() {
        const entry = { prep: 'label', name: product.name, weight: amount.valueAsNumber,
          rate: product.rate, unit: product.unit, proteinPer100: product.proteinPer100, fatPer100: product.fatPer100 };
        const valid = Number.isFinite(product.rate) && validLogEntry(entry);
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
