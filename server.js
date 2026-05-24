const express = require('express');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const app = express();
const PORT = 3000;
const DATA_FILE = path.join(__dirname, 'data.json');
const BACKUP_DIR = path.join(__dirname, 'backups');

app.use(express.json({ limit: '50mb' }));
app.use(express.static(__dirname));

if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

let storage = { marks: {}, max: {}, cols: {}, _uploadedData: null };
if (fs.existsSync(DATA_FILE)) {
  try { storage = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { console.error('Error reading data file:', e.message); }
}

function saveStorage() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(storage, null, 2));
}

// Load groups data from data.js (browser-compatible) or uploaded data
function loadGroupsData() {
  // First try uploaded data (persisted via admin panel)
  if (storage._uploadedData && storage._uploadedData.length > 0) {
    return storage._uploadedData;
  }
  // Then try data.js using vm sandbox
  const dataJsPath = path.join(__dirname, 'data.js');
  if (fs.existsSync(dataJsPath)) {
    try {
      const code = fs.readFileSync(dataJsPath, 'utf8');
      const sandbox = { window: {}, console: console };
      vm.createContext(sandbox);
      vm.runInContext(code, sandbox);
      return sandbox.window.DATA_GROUPS || [];
    } catch (e) {
      console.error('Error parsing data.js:', e.message);
    }
  }
  return [];
}

app.get('/api/data', (req, res) => {
  try {
    const data = loadGroupsData();
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// API: Get all marks/max/cols
app.get('/api/all', (req, res) => {
  res.json(storage);
});

// API: Save marks for a group
app.put('/api/marks/:idx', (req, res) => {
  const idx = req.params.idx;
  storage.marks[idx] = req.body.marks || {};
  saveStorage();
  res.json({ ok: true });
});

// API: Save max marks for a group
app.put('/api/max/:idx', (req, res) => {
  const idx = req.params.idx;
  storage.max[idx] = req.body.max || {};
  saveStorage();
  res.json({ ok: true });
});

// API: Save column labels for a group
app.put('/api/cols/:idx', (req, res) => {
  const idx = req.params.idx;
  storage.cols[idx] = req.body.cols || [];
  saveStorage();
  res.json({ ok: true });
});

// API: Upload replacement data (saved to data.js format for restart persistence)
app.post('/api/upload', (req, res) => {
  const data = req.body;
  if (!Array.isArray(data) || data.length === 0) {
    return res.status(400).json({ error: 'Invalid data. Expected a non-empty array.' });
  }
  // Persist uploaded data
  storage._uploadedData = data;
  saveStorage();
  res.json({ ok: true, count: data.length });
});

// API: Get uploaded data (fallback if no data.js present)
app.get('/api/uploaded-data', (req, res) => {
  res.json(storage._uploadedData || []);
});

// API: Download backup of all marks (format compatible with original localStorage)
app.get('/api/backup', (req, res) => {
  const backup = {};
  Object.keys(storage.marks).forEach(k => { backup['marks_' + k] = storage.marks[k]; });
  Object.keys(storage.max).forEach(k => { backup['max_' + k] = storage.max[k]; });
  Object.keys(storage.cols).forEach(k => { backup['cols_' + k] = storage.cols[k]; });
  res.json(backup);
});

// API: Restore marks from backup
app.post('/api/restore', (req, res) => {
  const data = req.body;
  let count = 0;
  Object.keys(data).forEach(key => {
    if (key.startsWith('marks_')) { storage.marks[key.replace('marks_', '')] = data[key]; count++; }
    else if (key.startsWith('max_')) { storage.max[key.replace('max_', '')] = data[key]; count++; }
    else if (key.startsWith('cols_')) { storage.cols[key.replace('cols_', '')] = data[key]; count++; }
  });
  saveStorage();
  res.json({ ok: true, count });
});

app.listen(PORT, () => {
  console.log(`Mark Register server running at http://localhost:${PORT}`);
});
