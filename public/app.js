const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png']);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png)$/i;

const form = document.getElementById('diagnosis-form');
const dropzone = document.getElementById('dropzone');
const dropzoneEmpty = document.getElementById('dropzone-empty');
const fileInput = document.getElementById('file-input');
const previewWrapper = document.getElementById('preview-wrapper');
const imagePreview = document.getElementById('image-preview');
const fileMeta = document.getElementById('file-meta');
const fileNameEl = document.getElementById('file-name');
const fileSizeEl = document.getElementById('file-size');
const changePhotoBtn = document.getElementById('change-photo-btn');
const removePhotoBtn = document.getElementById('remove-photo-btn');
const plantNotesInput = document.getElementById('plant-notes');
const analyzeBtn = document.getElementById('analyze-btn');
const analyzeBtnLabel = document.getElementById('analyze-btn-label');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingStatus = document.getElementById('loading-status');
const errorBanner = document.getElementById('error-banner');
const errorMessageEl = document.getElementById('error-message');
const dismissErrorBtn = document.getElementById('dismiss-error-btn');
const emptyState = document.getElementById('empty-state');
const nonPlantState = document.getElementById('non-plant-state');
const nonPlantReason = document.getElementById('non-plant-reason');
const tryAnotherBtn = document.getElementById('try-another-btn');
const reportContainer = document.getElementById('report-container');
const plantCommonNameEl = document.getElementById('plant-common-name');
const plantScientificNameEl = document.getElementById('plant-scientific-name');
const healthStatusPill = document.getElementById('health-status-pill');
const idConfidencePill = document.getElementById('id-confidence-pill');
const plantIdNotesEl = document.getElementById('plant-id-notes');
const healthHeadlineEl = document.getElementById('health-headline');
const healthSummaryTextEl = document.getElementById('health-summary-text');
const symptomsCountEl = document.getElementById('symptoms-count');
const symptomsListEl = document.getElementById('symptoms-list');
const problemsCountEl = document.getElementById('problems-count');
const problemsListEl = document.getElementById('problems-list');
const careListEl = document.getElementById('care-list');
const preventionListEl = document.getElementById('prevention-list');
const reportDisclaimerEl = document.getElementById('report-disclaimer');
const copyReportBtn = document.getElementById('copy-report-btn');
const newAnalysisBtn = document.getElementById('new-analysis-btn');

document.getElementById('year').textContent = new Date().getFullYear();

let selectedFile = null;
let previewObjectUrl = null;
let lastDiagnosis = null;
let loadingInterval = null;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function showError(msg) { errorMessageEl.textContent = msg; errorBanner.classList.remove('hidden'); }
function hideError() { errorBanner.classList.add('hidden'); errorMessageEl.textContent = ''; }
function clearPreviewUrl() { if (previewObjectUrl) { URL.revokeObjectURL(previewObjectUrl); previewObjectUrl = null; } }

function handleSelectedFile(file) {
  hideError();
  if (!file) return;
  if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase()) || !ALLOWED_EXTENSIONS.test(file.name)) {
    showError('Please upload a JPG, JPEG, or PNG image.');
    fileInput.value = '';
    return;
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    showError('Image exceeds 10 MB limit.');
    fileInput.value = '';
    return;
  }
  selectedFile = file;
  clearPreviewUrl();
  previewObjectUrl = URL.createObjectURL(file);
  imagePreview.src = previewObjectUrl;
  dropzoneEmpty.classList.add('hidden');
  previewWrapper.classList.remove('hidden');
  dropzone.classList.add('has-image');
  fileNameEl.textContent = file.name;
  fileSizeEl.textContent = formatBytes(file.size);
  fileMeta.classList.remove('hidden');
  analyzeBtn.disabled = false;
}

function resetPhotoSelection() {
  selectedFile = null;
  clearPreviewUrl();
  fileInput.value = '';
  imagePreview.removeAttribute('src');
  previewWrapper.classList.add('hidden');
  dropzoneEmpty.classList.remove('hidden');
  dropzone.classList.remove('has-image');
  fileMeta.classList.add('hidden');
  analyzeBtn.disabled = true;
}

function resetAll() {
  resetPhotoSelection();
  plantNotesInput.value = '';
  hideError();
  lastDiagnosis = null;
  reportContainer.classList.add('hidden');
  nonPlantState.classList.add('hidden');
  emptyState.classList.remove('hidden');
}

function setLoading(isLoading) {
  const steps = ['Uploading photo…', 'Identifying plant…', 'Checking symptoms…', 'Preparing care plan…'];
  if (isLoading) {
    let i = 0;
    loadingStatus.textContent = steps[0];
    loadingOverlay.classList.remove('hidden');
    analyzeBtn.disabled = true;
    analyzeBtnLabel.textContent = 'Analyzing…';
    loadingInterval = window.setInterval(() => {
      i = Math.min(i + 1, steps.length - 1);
      loadingStatus.textContent = steps[i];
    }, 1800);
  } else {
    window.clearInterval(loadingInterval);
    loadingOverlay.classList.add('hidden');
    analyzeBtn.disabled = !selectedFile;
    analyzeBtnLabel.textContent = 'Analyze Plant Photo';
  }
}

function getStatusClass(s = '') {
  s = s.toLowerCase();
  if (s.includes('healthy')) return 'healthy';
  if (s.includes('urgent') || s.includes('critical')) return 'urgent';
  return 'warning';
}

function getSeverityClass(s = '') {
  s = s.toLowerCase();
  if (s.includes('high')) return 'high';
  if (s.includes('moderate')) return 'moderate';
  return 'low';
}

function getPriorityClass(p = '') {
  p = p.toLowerCase();
  if (p.includes('immediate')) return 'immediate';
  if (p.includes('soon')) return 'soon';
  return 'ongoing';
}

function renderDiagnosis(d) {
  lastDiagnosis = d;
  emptyState.classList.add('hidden');
  if (!d.isPlant) {
    reportContainer.classList.add('hidden');
    nonPlantReason.textContent = d.nonPlantReason || 'Please upload a plant photo.';
    nonPlantState.classList.remove('hidden');
    return;
  }
  nonPlantState.classList.add('hidden');
  const id = d.plantIdentification || {};
  const hs = d.healthSummary || {};
  plantCommonNameEl.textContent = id.commonName || 'Unidentified Plant';
  plantScientificNameEl.textContent = id.scientificName || '';
  idConfidencePill.textContent = `ID Confidence: ${id.confidence || 'Uncertain'}`;
  plantIdNotesEl.textContent = id.notes || '';
  healthStatusPill.textContent = hs.status || 'Uncertain';
  healthStatusPill.className = `status-pill ${getStatusClass(hs.status)}`;
  healthHeadlineEl.textContent = hs.headline || 'Summary';
  healthSummaryTextEl.textContent = hs.summary || '';

  const symptoms = d.visibleSymptoms || [];
  symptomsCountEl.textContent = `${symptoms.length} observed`;
  symptomsListEl.replaceChildren();
  symptoms.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'symptom-item';
    const left = document.createElement('div');
    const st = document.createElement('strong'); st.textContent = item.symptom;
    const ar = document.createElement('div'); ar.textContent = `Area: ${item.affectedArea}`;
    left.append(st, ar);
    const badge = document.createElement('span');
    badge.className = `severity-pill ${getSeverityClass(item.severity)}`;
    badge.textContent = item.severity;
    row.append(left, badge);
    symptomsListEl.appendChild(row);
  });

  const problems = d.possibleProblems || [];
  problemsCountEl.textContent = `${problems.length} identified`;
  problemsListEl.replaceChildren();
  problems.forEach((p) => {
    const card = document.createElement('div'); card.className = 'problem-item';
    const h = document.createElement('div'); h.className = 'problem-header';
    const t = document.createElement('strong'); t.textContent = p.problemName;
    const l = document.createElement('span'); l.className = 'likelihood-pill'; l.textContent = p.likelihood;
    h.append(t, l);
    const ex = document.createElement('p'); ex.textContent = p.explanation;
    const ul = document.createElement('ul');
    (p.causes || []).forEach((c) => { const li = document.createElement('li'); li.textContent = c; ul.appendChild(li); });
    card.append(h, ex, ul);
    problemsListEl.appendChild(card);
  });

  careListEl.replaceChildren();
  (d.careRecommendations || []).forEach((r) => {
    const item = document.createElement('div'); item.className = 'care-item';
    const meta = document.createElement('div'); meta.className = 'care-meta';
    const cat = document.createElement('strong'); cat.textContent = r.category;
    const pri = document.createElement('span'); pri.className = `priority-pill ${getPriorityClass(r.priority)}`; pri.textContent = r.priority;
    meta.append(cat, pri);
    const act = document.createElement('strong'); act.textContent = r.action;
    const det = document.createElement('p'); det.textContent = r.details;
    item.append(meta, act, det);
    careListEl.appendChild(item);
  });

  preventionListEl.replaceChildren();
  (d.preventionTips || []).forEach((tip) => {
    const li = document.createElement('li'); li.textContent = tip;
    preventionListEl.appendChild(li);
  });

  reportDisclaimerEl.textContent = d.disclaimer || '';
  reportContainer.classList.remove('hidden');
}

dropzone.addEventListener('click', () => { if (!selectedFile) fileInput.click(); });
dropzone.addEventListener('dragover', (e) => e.preventDefault());
dropzone.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer?.files?.[0]) handleSelectedFile(e.dataTransfer.files[0]); });
fileInput.addEventListener('change', (e) => { if (e.target.files?.[0]) handleSelectedFile(e.target.files[0]); });
changePhotoBtn.addEventListener('click', () => fileInput.click());
removePhotoBtn.addEventListener('click', resetPhotoSelection);
dismissErrorBtn.addEventListener('click', hideError);
tryAnotherBtn.addEventListener('click', () => { resetAll(); fileInput.click(); });
newAnalysisBtn.addEventListener('click', resetAll);

copyReportBtn.addEventListener('click', async () => {
  if (!lastDiagnosis) return;
  await navigator.clipboard.writeText(JSON.stringify(lastDiagnosis, null, 2));
  copyReportBtn.textContent = 'Copied!';
  setTimeout(() => (copyReportBtn.textContent = 'Copy Report'), 1500);
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideError();
  if (!selectedFile) return showError('Please upload a plant photo first.');
  const fd = new FormData();
  fd.append('plantImage', selectedFile);
  fd.append('notes', plantNotesInput.value.trim());
  setLoading(true);
  try {
    const res = await fetch('/api/analyze', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Analysis failed.');
    renderDiagnosis(data.diagnosis);
  } catch (err) {
    showError(err.message || 'Network error.');
  } finally {
    setLoading(false);
  }
});