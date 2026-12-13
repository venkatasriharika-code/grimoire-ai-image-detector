(() => {
  const output = document.createElement('section');
  output.className = 'dataset-checker-output';
  output.id = 'datasetCheckerOutput';
  output.setAttribute('aria-live', 'polite');
  const actions = document.querySelector('.leak-actions');
  if (!actions) return;
  actions.insertAdjacentElement('afterend', output);

  const status = document.getElementById('leakOutput');
  const runButton = document.getElementById('runLeak');
  const exampleButton = document.getElementById('exampleLeak');
  const groups = {real: [], ai: []};
  if (runButton) runButton.textContent = 'Check file-property leakage';
  if (exampleButton) exampleButton.textContent = 'Try the example dataset';
  const MAX_PER_CLASS = 500;
  const MIN_PER_CLASS = 20;
  const FOLDS = 5;
  const SEED = 20261213;
  const inputs = [...document.querySelectorAll('.zone-input')];
  const classByInput = new Map(inputs.map(input => [input, input.closest('.zone')?.querySelector('h3')?.textContent.trim().toLowerCase() === 'ai' ? 'ai' : 'real']));
  let lastResult = null;
  let selectionToken = {real: 0, ai: 0};

  const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const median = values => {
    const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
  };
  const formatNumber = value => Number(value).toLocaleString(undefined, {maximumFractionDigits: 1});
  const setStatus = text => { if (status) status.textContent = text; };

  async function detectFormat(file) {
    const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'JPEG';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'PNG';
    if (String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP') return 'WebP';
    if (String.fromCharCode(...bytes.slice(0,3)) === 'GIF') return 'GIF';
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'BMP';
    const mime = (file.type || '').toLowerCase();
    const fromMime = {'image/jpeg':'JPEG','image/png':'PNG','image/webp':'WebP','image/gif':'GIF','image/bmp':'BMP'}[mime];
    if (fromMime) return fromMime;
    const ext = file.name.split('.').pop()?.toUpperCase();
    return ext && /^[A-Z0-9]{2,8}$/.test(ext) ? ext : 'Other';
  }

  async function readDimensions(file) {
    if ('createImageBitmap' in window) {
      const bitmap = await createImageBitmap(file);
      const dims = {width: bitmap.width, height: bitmap.height};
      bitmap.close?.();
      return dims;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return {width: image.naturalWidth, height: image.naturalHeight};
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function readMetadata(file, label, generator = '') {
    const row = {label, generator, name:file.name, size:file.size, format:'Other', width:null, height:null, readable:false};
    try { row.format = await detectFormat(file); } catch {}
    try {
      const dimensions = await readDimensions(file);
      row.width = dimensions.width;
      row.height = dimensions.height;
      row.readable = dimensions.width > 0 && dimensions.height > 0;
    } catch {}
    return row;
  }

  async function mapLimit(items, limit, worker, onProgress) {
    const results = new Array(items.length);
    let cursor = 0;
    let complete = 0;
    const workers = Array.from({length:Math.min(limit, items.length)}, async () => {
      while (true) {
        const index = cursor++;
        if (index >= items.length) break;
        try { results[index] = await worker(items[index], index); }
        catch { results[index] = null; }
        complete++;
        onProgress?.(complete, items.length);
      }
    });
    await Promise.all(workers);
    return results;
  }

  function histCount(rows, kind, min, max) {
    return rows.filter(row => {
      const value = kind === 'size' ? row.size / 1024 : row.width && row.height ? Math.max(row.width, row.height) : null;
      return value !== null && value >= min && (max === Infinity ? true : value < max);
    }).length;
  }

  function histogramHTML(title, bins, field) {
    const maxCount = Math.max(1, ...bins.flatMap(bin => [histCount(groups.real, field, bin.min, bin.max), histCount(groups.ai, field, bin.min, bin.max)]));
    return `<section class="dataset-chart-panel"><h3>${title}</h3>${bins.map(bin => {
      const real = histCount(groups.real, field, bin.min, bin.max);
      const ai = histCount(groups.ai, field, bin.min, bin.max);
      return `<div class="dataset-hist-row"><strong>${bin.label}</strong><div class="dataset-hist-values"><span class="dataset-hist-line"><i class="real" style="width:${real / maxCount * 100}%"></i></span><small>Real ${real}</small></div><div class="dataset-hist-values"><span class="dataset-hist-line"><i class="ai" style="width:${ai / maxCount * 100}%"></i></span><small>AI ${ai}</small></div></div>`;
    }).join('')}</section>`;
  }

  function groupSummaryHTML(name, rows) {
    const formats = new Map();
    rows.forEach(row => formats.set(row.format, (formats.get(row.format) || 0) + 1));
    const medianSize = median(rows.map(row => row.size / 1024));
    const readable = rows.filter(row => row.readable);
    const medianWidth = median(readable.map(row => row.width));
    const medianHeight = median(readable.map(row => row.height));
    const unreadable = rows.length - readable.length;
    const formatHTML = [...formats.entries()].sort((a,b) => a[0].localeCompare(b[0])).map(([format,count]) => `<span class="dataset-format-chip">${escapeHTML(format)} <b>${count}</b></span>`).join('') || '<span class="dataset-format-chip">No files</span>';
    return `<article class="dataset-summary-card"><span class="dataset-kicker">${name.toUpperCase()} FILES</span><strong class="dataset-count">${rows.length}</strong><p>Median size: ${medianSize === null ? '—' : `${formatNumber(medianSize)} KB`}</p><p>Median dimensions: ${medianWidth === null ? '—' : `${formatNumber(medianWidth)} × ${formatNumber(medianHeight)} px`}</p><p>Unreadable dimensions: ${unreadable}</p><div class="dataset-format-list">${formatHTML}</div></article>`;
  }

  function renderSummaries() {
    const hasRows = groups.real.length || groups.ai.length;
    output.classList.toggle('has-data', Boolean(hasRows));
    if (!hasRows) {
      output.replaceChildren();
      return;
    }
    const intro = `<p class="dataset-local-note">Metadata only · read in this browser · no image pixels sent or used by the screen.</p>`;
    const cards = `<div class="dataset-summary-grid">${groupSummaryHTML('Real',groups.real)}${groupSummaryHTML('AI',groups.ai)}</div>`;
    const charts = `${histogramHTML('File-size distribution',[{label:'Under 100 KB',min:0,max:100},{label:'100–249 KB',min:100,max:250},{label:'250–499 KB',min:250,max:500},{label:'500 KB+',min:500,max:Infinity}],'size')}${histogramHTML('Longest-side dimensions',[{label:'Up to 512 px',min:0,max:513},{label:'513–1024 px',min:513,max:1025},{label:'1025–2048 px',min:1025,max:2049},{label:'Over 2048 px',min:2049,max:Infinity}],'dimensions')}`;
    output.innerHTML = `${intro}${cards}<div class="dataset-chart-grid">${charts}</div><div class="dataset-result-slot"></div>`;
    if (lastResult) renderResult(lastResult);
  }

  async function loadManualSelection(input, label) {
    const token = ++selectionToken[label];
    const files = [...input.files].slice(0, MAX_PER_CLASS);
    groups[label] = [];
    lastResult = null;
    const countNode = input.closest('.zone')?.querySelector('.zone-count');
    if (!files.length) {
      if (countNode) countNode.textContent = '0 files';
      setStatus('Choose images in both trays to compare their file properties.');
      renderSummaries();
      return;
    }
    const extra = input.files.length > MAX_PER_CLASS ? ` · first ${MAX_PER_CLASS} used` : '';
    if (countNode) countNode.textContent = `Reading ${files.length} files…`;
    setStatus(`Reading ${label === 'ai' ? 'AI' : 'Real'} file properties in your browser…`);
    let read = 0;
    const rows = await mapLimit(files, 10, file => readMetadata(file, label === 'ai' ? 1 : 0), done => {
      read = done;
      if (countNode) countNode.textContent = `Reading ${done}/${files.length}…`;
    });
    if (token !== selectionToken[label]) return;
    groups[label] = rows.filter(Boolean);
    const unreadable = groups[label].filter(row => !row.readable).length;
    if (countNode) countNode.textContent = `${groups[label].length} files${unreadable ? ` · ${unreadable} dimensions unreadable` : ''}${extra}`;
    setStatus(`${label === 'ai' ? 'AI' : 'Real'} files read: ${read}. Select the other class, then run the screen.`);
    renderSummaries();
  }

  function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildFolds(rows, count, seed) {
    const random = seededRandom(seed);
    const folds = Array.from({length:count}, () => []);
    for (const label of [0,1]) {
      const indices = rows.map((row,index) => row.label === label ? index : -1).filter(index => index >= 0);
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [indices[i],indices[j]] = [indices[j],indices[i]];
      }
      indices.forEach((index, position) => folds[position % count].push(index));
    }
    return folds;
  }

  function makeFeatures(rows) {
    const formats = [...new Set(rows.map(row => row.format))].sort();
    const names = ['log file size','width','height',...formats.map(format => `format=${format}`)];
    return {names, rows:rows.map(row => ({...row, x:[Math.log1p(row.size / 1024),row.width,row.height,...formats.map(format => row.format === format ? 1 : 0)]}))};
  }

  function fitStump(rows, featureCount) {
    const totalReal = rows.filter(row => row.label === 0).length;
    const totalAI = rows.length - totalReal;
    if (!totalReal || !totalAI) return {feature:-1, threshold:0, leftLabel:totalAI > totalReal ? 1 : 0, fallback:true};
    let best = {score:-1, feature:-1, threshold:0, leftLabel:totalAI > totalReal ? 1 : 0, fallback:true};
    for (let feature = 0; feature < featureCount; feature++) {
      const sorted = rows.map(row => ({value:row.x[feature],label:row.label})).sort((a,b) => a.value-b.value);
      let leftReal = 0, leftAI = 0;
      for (let i = 0; i < sorted.length - 1; i++) {
        if (sorted[i].label === 0) leftReal++; else leftAI++;
        if (sorted[i].value === sorted[i+1].value) continue;
        const threshold = (sorted[i].value + sorted[i+1].value) / 2;
        for (const leftLabel of [0,1]) {
          const rightReal = totalReal - leftReal;
          const rightAI = totalAI - leftAI;
          const correctReal = leftLabel === 0 ? leftReal : rightReal;
          const correctAI = leftLabel === 1 ? leftAI : rightAI;
          const score = 0.5 * (correctReal / totalReal + correctAI / totalAI);
          if (score > best.score + 1e-12) best = {score,feature,threshold,leftLabel,fallback:false};
        }
      }
    }
    return best;
  }

  function predictStump(model, row) {
    if (model.fallback) return model.leftLabel;
    return row.x[model.feature] <= model.threshold ? model.leftLabel : 1 - model.leftLabel;
  }

  function runCrossValidation(allRows) {
    const rows = allRows.filter(row => row.readable);
    if (rows.filter(row => row.label === 0).length < MIN_PER_CLASS || rows.filter(row => row.label === 1).length < MIN_PER_CLASS) {
      return {error:`Need at least ${MIN_PER_CLASS} readable images in each tray.`,rows};
    }
    const encoded = makeFeatures(rows);
    const folds = buildFolds(encoded.rows,FOLDS,SEED);
    const predictions = new Array(encoded.rows.length);
    folds.forEach(testIndices => {
      const testSet = new Set(testIndices);
      const trainRows = encoded.rows.filter((row,index) => !testSet.has(index));
      const model = fitStump(trainRows,encoded.names.length);
      testIndices.forEach(index => { predictions[index] = predictStump(model,encoded.rows[index]); });
    });
    let correct = 0, realSeen = 0, realCorrect = 0, aiSeen = 0, aiCorrect = 0;
    const matrix = {realAsReal:0,realAsAI:0,aiAsReal:0,aiAsAI:0};
    encoded.rows.forEach((row,index) => {
      const pred = predictions[index];
      if (pred === row.label) correct++;
      if (row.label === 0) { realSeen++; if (pred === 0) realCorrect++; matrix[pred === 0 ? 'realAsReal' : 'realAsAI']++; }
      else { aiSeen++; if (pred === 1) aiCorrect++; matrix[pred === 1 ? 'aiAsAI' : 'aiAsReal']++; }
    });
    return {
      rows:encoded.rows,
      accuracy:correct/encoded.rows.length,
      balancedAccuracy:0.5*(realCorrect/realSeen+aiCorrect/aiSeen),
      realRecall:realCorrect/realSeen,
      aiRecall:aiCorrect/aiSeen,
      nReal:realSeen,nAI:aiSeen,
      matrix,
      total:encoded.rows.length,
      skipped:allRows.length-encoded.rows.length,
      mode:'metadata-only decision stump',
    };
  }

  function interpretationFor(score) {
    return score < 0.60
      ? 'Metadata did not separate these labels well in this sample.'
      : score <= 0.90
        ? 'Some labels can be inferred from file properties in this sample.'
        : 'File properties strongly separate these labels in this sample. Investigate possible format, size, or dimension shortcuts.';
  }

  function summaryFor(rows) {
    const readable = rows.filter(row => row.readable);
    const formats = {};
    rows.forEach(row => { formats[row.format] = (formats[row.format] || 0) + 1; });
    const round = value => value === null ? null : Math.round(value * 10) / 10;
    return {
      selected_files: rows.length,
      readable_dimensions: readable.length,
      unreadable_dimensions: rows.length - readable.length,
      format_counts: formats,
      median_file_size_kb: round(median(rows.map(row => row.size / 1024))),
      median_width_px: round(median(readable.map(row => row.width))),
      median_height_px: round(median(readable.map(row => row.height))),
    };
  }

  function warningsFor(result) {
    const warnings = [];
    if (result.nReal + result.nAI < 50) warnings.push('Fewer than 50 readable images total; treat this quick screen as especially unstable.');
    if (Math.max(result.nReal,result.nAI) / Math.min(result.nReal,result.nAI) > 1.5) warnings.push('The classes are unbalanced; accuracy can be misleading.');
    if (result.skipped) warnings.push(`${result.skipped} files with unreadable dimensions were excluded from cross-validation.`);
    return warnings;
  }

  function downloadAuditReport(result) {
    const report = {
      project: 'Grimoire dataset audit',
      generated_at: new Date().toISOString(),
      source: result.source,
      method: {
        type: 'Metadata-only decision stump',
        features: ['file format', 'file size', 'image width', 'image height'],
        validation: "Stratified 5-fold cross-validation. Each fold is predicted once while thresholds are selected using only that fold's training portion.",
        threshold_selection_metric: 'Balanced accuracy on the training portion of each fold',
        fixed_seed: SEED,
        image_pixels_used: false,
        uploads: false,
      },
      dataset_summary: {
        real: summaryFor(groups.real),
        ai: summaryFor(groups.ai),
      },
      cross_validation: {
        accuracy: result.accuracy,
        balanced_accuracy: result.balancedAccuracy,
        real_class_recall: result.realRecall,
        ai_class_recall: result.aiRecall,
        counts: {real: result.nReal, ai: result.nAI},
        confusion_counts: {
          real_predicted_real: result.matrix.realAsReal,
          real_predicted_ai: result.matrix.realAsAI,
          ai_predicted_real: result.matrix.aiAsReal,
          ai_predicted_ai: result.matrix.aiAsAI,
        },
        skipped_unreadable_dimensions: result.skipped,
        folds: FOLDS,
        seed: SEED,
        interpretation: interpretationFor(result.accuracy),
        warnings: warningsFor(result),
      },
      caveats: [
        'This checks whether file properties alone predict the supplied folder labels; it is not an image detector or a quality score for the full dataset.',
        'A high result can reveal a metadata shortcut in this sample, but does not prove why the shortcut exists or that the dataset is otherwise invalid.',
        'Small or unrepresentative samples can give unstable results.',
      ],
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `grimoire-dataset-audit-${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderResult(result) {
    const slot = output.querySelector('.dataset-result-slot');
    if (!slot) return;
    if (result.error) {
      slot.innerHTML = `<article class="dataset-result"><h3>Screen not run</h3><p>${escapeHTML(result.error)}</p></article>`;
      return;
    }
    const score = result.accuracy;
    const interpretation = interpretationFor(score);
    const warnings = warningsFor(result);
    const warningHTML = warnings.length ? `<ul class="dataset-warnings">${warnings.map(warning => `<li>${escapeHTML(warning)}</li>`).join('')}</ul>` : '';
    slot.innerHTML = `<article class="dataset-result"><div class="dataset-result-head"><div><span class="dataset-kicker">5-FOLD · FIXED SEED ${SEED}</span><h3>Metadata-only separation</h3></div><strong class="dataset-accuracy">${(score*100).toFixed(1)}%</strong></div><p class="dataset-interpretation">${interpretation}</p><div class="dataset-metrics"><span>Accuracy <b>${(score*100).toFixed(1)}%</b></span><span>Balanced accuracy <b>${(result.balancedAccuracy*100).toFixed(1)}%</b></span><span>Real-class recall <b>${(result.realRecall*100).toFixed(1)}%</b></span><span>AI-class recall <b>${(result.aiRecall*100).toFixed(1)}%</b></span><span>Counts <b>Real ${result.nReal} · AI ${result.nAI}</b></span></div><div class="dataset-confusion"><span>Held-out predictions</span><b>Real → Real ${result.matrix.realAsReal}</b><b>Real → AI ${result.matrix.realAsAI}</b><b>AI → Real ${result.matrix.aiAsReal}</b><b>AI → AI ${result.matrix.aiAsAI}</b></div>${warningHTML}<button type="button" class="dataset-download" id="downloadDatasetAudit">Download dataset audit report</button><p class="dataset-caveat">This is a quick screen using only format, file size, width, and height. The decision stump is fit within each training fold; it does not inspect image content or test an image detector. A high score shows a metadata shortcut in this sample, not that the whole dataset is invalid.</p></article>`;
    slot.querySelector('#downloadDatasetAudit')?.addEventListener('click', () => downloadAuditReport(result));
  }

  function runScreen(sourceLabel = '') {
    lastResult = null;
    const rows = [...groups.real,...groups.ai];
    const readableReal = groups.real.filter(row => row.readable).length;
    const readableAI = groups.ai.filter(row => row.readable).length;
    if (readableReal < MIN_PER_CLASS || readableAI < MIN_PER_CLASS) {
      lastResult = {error:`Add at least ${MIN_PER_CLASS} readable images to each tray. Current readable counts: Real ${readableReal}, AI ${readableAI}.`};
      if (output.classList.contains('has-data')) renderResult(lastResult);
      setStatus(lastResult.error);
      return;
    }
    const result = runCrossValidation(rows);
    result.source = sourceLabel || 'User-provided dataset';
    lastResult = result;
    renderSummaries();
    renderResult(result);
    if (result.error) setStatus(result.error);
    else setStatus(`${sourceLabel ? `${sourceLabel} · ` : ''}Screen complete: ${result.total} readable files, held out once across five folds.`);
  }

  inputs.forEach(input => {
    const label = classByInput.get(input);
    input.addEventListener('change', () => { loadManualSelection(input,label); });
  });
  // app-v2.js installs placeholder onclick handlers before this file loads.
  // Replace them so the visible controls always execute the real local audit.
  if (runButton) runButton.onclick = () => runScreen();

  async function tryPackagedExample() {
    if (!exampleButton) return;
    exampleButton.disabled = true;
    if (runButton) runButton.disabled = true;
    groups.real = [];
    groups.ai = [];
    lastResult = null;
    output.innerHTML = '<div class="dataset-loading"><strong>Loading the sample into this browser…</strong><progress max="200" value="0"></progress><span>0 / 200 images</span></div>';
    output.classList.add('has-data');
    const progress = output.querySelector('progress');
    const progressLabel = output.querySelector('span');
    setStatus('Loading the packaged Tiny-GenImage sample directly into your browser. Nothing is uploaded.');
    try {
      const response = await fetch('dataset-example-manifest.json');
      if (!response.ok) throw new Error(`Sample manifest returned ${response.status}.`);
      const manifest = await response.json();
      if (manifest.images?.length !== 200) throw new Error('The packaged sample does not contain exactly 200 labelled images.');
      let done = 0;
      const loaded = await mapLimit(manifest.images,10,async item => {
        const imageResponse = await fetch(item.url);
        if (!imageResponse.ok) throw new Error(`Could not load ${item.url}.`);
        const blob = await imageResponse.blob();
        const name = item.url.split('/').pop();
        const file = new File([blob],name,{type:blob.type || ''});
        return await readMetadata(file,item.label,item.generator);
      },count => {
        done = count;
        if (progress) progress.value = count;
        if (progressLabel) progressLabel.textContent = `${count} / 200 images`;
      });
      if (loaded.some(row => !row)) throw new Error('One or more sample files could not be read. Please try again.');
      groups.real = loaded.filter(row => row.label === 0);
      groups.ai = loaded.filter(row => row.label === 1);
      if (groups.real.length !== 100 || groups.ai.length !== 100) throw new Error(`Sample class counts were unexpected: Real ${groups.real.length}, AI ${groups.ai.length}.`);
      inputs.forEach(input => {
        const label = classByInput.get(input);
        const countNode = input.closest('.zone')?.querySelector('.zone-count');
        if (countNode) countNode.textContent = `${groups[label].length} sample files`;
      });
      renderSummaries();
      runScreen('Tiny-GenImage example');
    } catch (error) {
      output.innerHTML = `<article class="dataset-result"><h3>Example could not load</h3><p>${escapeHTML(error.message || 'Please use your own files.')}</p></article>`;
      output.classList.add('has-data');
      setStatus('The sample did not load; no result was generated.');
    } finally {
      exampleButton.disabled = false;
      if (runButton) runButton.disabled = false;
    }
  }

  if (exampleButton) exampleButton.onclick = tryPackagedExample;
})();
