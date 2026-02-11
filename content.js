// content.js

// --- CONFIGURATION ---
const STORAGE_PREFIX = "my-github-ext-v10-";
const GLOBAL_TOKEN_KEY = "my-github-token";
let currentRepo = "";

const DEFAULT_EXCLUDES = "node_modules, dist, build, .git, .png, .jpg, .jpeg, .gif, .svg, .pdf, .zip, .lock, .json, package-lock.json, yarn.lock, vendor, .min.js, .map, .sql, .db, .sqlite, .exe, .dll, .bin, .mp4, .mov, .ico";

// --- ENTRY POINT ---
function init() {
  const pathParts = window.location.pathname.split('/').filter(p => p);
  if (pathParts.length >= 2) {
    currentRepo = `${pathParts[0]}/${pathParts[1]}`;
    injectNavBar();
    if (document.querySelector('.BorderGrid') || document.querySelector('#readme')) {
      injectSidebar();
    }
  }
}

// --- STORAGE ---
function getSettings() {
  const data = localStorage.getItem(STORAGE_PREFIX + currentRepo + "-settings");
  return data ? JSON.parse(data) : { 
    excludes: DEFAULT_EXCLUDES, 
    startDate: "", 
    endDate: new Date().toISOString().split('T')[0],
    includeInitial: true 
  };
}

function saveSettings(s) { localStorage.setItem(STORAGE_PREFIX + currentRepo + "-settings", JSON.stringify(s)); }

function getStats() {
  const data = localStorage.getItem(STORAGE_PREFIX + currentRepo + "-stats");
  return data ? JSON.parse(data) : { totalLOC: 0, periodLOC: 0, chartData: [], lastRun: "Never" };
}

function saveStats(s) { 
  localStorage.setItem(STORAGE_PREFIX + currentRepo + "-stats", JSON.stringify(s)); 
  updateUI();
}

function getToken() { return localStorage.getItem(GLOBAL_TOKEN_KEY) || ""; }
function saveToken(t) { localStorage.setItem(GLOBAL_TOKEN_KEY, t); }

// --- API ENGINE ---
async function fetchWithAuth(url) {
  const token = getToken();
  const headers = { 'Accept': 'application/vnd.github.v3+json' };
  if (token) headers['Authorization'] = `token ${token}`;

  const response = await fetch(url, { headers });
  if (!response.ok) {
    if (response.status === 403) throw new Error("API Limit. Add Token.");
    if (response.status === 404) throw new Error("Repo not found (or private).");
    throw new Error(`API Error: ${response.status}`);
  }
  return response.json();
}

function isExcluded(filename, patterns) {
  const file = filename.toLowerCase();
  const list = patterns.split(',').map(p => p.trim().toLowerCase()).filter(p => p);
  return list.some(p => file.includes(p) || file.endsWith(p));
}

// --- ANALYSIS LOGIC ---
async function runAnalysis(settings) {
  const statusLog = document.getElementById('analysis-status');
  const log = (msg) => { if(statusLog) statusLog.textContent = msg; };
  
  try {
    log("Scanning files...");
    
    // 1. TOTAL LOC (Estimate based on current file tree)
    let treeData;
    try {
        treeData = await fetchWithAuth(`https://api.github.com/repos/${currentRepo}/git/trees/main?recursive=1`);
    } catch (e) {
        treeData = await fetchWithAuth(`https://api.github.com/repos/${currentRepo}/git/trees/master?recursive=1`);
    }

    let totalBytes = 0;
    if (treeData && treeData.tree) {
      treeData.tree.forEach(node => {
        if (node.type === 'blob' && !isExcluded(node.path, settings.excludes)) {
          totalBytes += node.size;
        }
      });
    }
    const totalLOC = Math.floor(totalBytes / 45); 

    // 2. PERIOD LOC
    let periodLOC = 0;
    
    if (settings.startDate && settings.endDate) {
      log("Fetching history...");

      // Find End Commit (State of repo at End Date)
      const endCommits = await fetchWithAuth(`https://api.github.com/repos/${currentRepo}/commits?until=${settings.endDate}&per_page=1`);
      const headSha = endCommits[0]?.sha;

      // Find Start Commit (State of repo at Start Date)
      const startCommits = await fetchWithAuth(`https://api.github.com/repos/${currentRepo}/commits?until=${settings.startDate}&per_page=1`);
      const baseSha = startCommits[0]?.sha;

      // CASE A: Start and End both exist (Standard Comparison)
      if (headSha && baseSha) {
          if (headSha !== baseSha) {
              log("Comparing commits...");
              const compareData = await fetchWithAuth(`https://api.github.com/repos/${currentRepo}/compare/${baseSha}...${headSha}`);
              if (compareData.files) {
                  compareData.files.forEach(file => {
                      if (!isExcluded(file.filename, settings.excludes)) periodLOC += file.additions;
                  });
              }
          }
          // Catch the initial commit if needed
          if (settings.includeInitial) {
              const fullBase = await fetchWithAuth(`https://api.github.com/repos/${currentRepo}/commits/${baseSha}`);
              if (fullBase.parents && fullBase.parents.length === 0) {
                  if (fullBase.files) {
                      fullBase.files.forEach(file => {
                          if (!isExcluded(file.filename, settings.excludes)) periodLOC += file.additions;
                      });
                  }
              }
          }
      } 
      // CASE B: End exists, but Start does NOT (Repo created AFTER Start Date)
      // This is the "Count Whole" scenario you asked for.
      else if (headSha && !baseSha) {
          log("Start date predates repo. Counting all.");
          // Since the repo didn't exist at Start Date, everything in it today was "Written" in this period.
          periodLOC = totalLOC; 
      }
    }

    // 3. GRAPH DATA
    log("Building graph...");
    let chartData = [];
    const frequency = await fetchWithAuth(`https://api.github.com/repos/${currentRepo}/stats/code_frequency`);
    
    if (Array.isArray(frequency)) {
        const startTs = new Date(settings.startDate).getTime() / 1000;
        const endTs = new Date(settings.endDate).getTime() / 1000;

        chartData = frequency
          .filter(week => {
             const weekTs = week[0];
             return weekTs >= (startTs - 604800) && weekTs <= (endTs + 604800);
          })
          .map(week => ({
             date: new Date(week[0] * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
             value: week[1]
          }));
    }

    saveStats({
      totalLOC: totalLOC,
      periodLOC: periodLOC,
      chartData: chartData,
      lastRun: new Date().toLocaleString()
    });

    log("Done!");
    updateUI();

  } catch (err) {
    console.error(err);
    log("Error: " + err.message);
  }
}

// --- GRAPH GENERATOR ---
function generateSVGChart(data) {
    if (!data || data.length === 0) return '<div class="text-center text-small p-3 color-fg-subtle">No activity in this range.</div>';

    const width = 280;
    const height = 80;
    const padding = 5;
    const maxVal = Math.max(...data.map(d => d.value), 10);
    
    const points = data.map((d, i) => {
        const x = (i / (data.length - 1 || 1)) * (width - 2*padding) + padding;
        const y = height - ((d.value / maxVal) * (height - 2*padding)) - padding;
        return {x, y};
    });

    let pathD = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
        pathD += ` L ${points[i].x} ${points[i].y}`;
    }

    const areaD = `${pathD} L ${width-padding} ${height} L ${padding} ${height} Z`;

    return `
      <svg width="100%" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
         <defs>
            <linearGradient id="grad1" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" style="stop-color:#2ea44f;stop-opacity:0.4" />
              <stop offset="100%" style="stop-color:#2ea44f;stop-opacity:0.0" />
            </linearGradient>
         </defs>
         <path d="${areaD}" fill="url(#grad1)" stroke="none" />
         <path d="${pathD}" fill="none" stroke="#2ea44f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <div class="d-flex flex-justify-between text-xs color-fg-subtle mt-1 px-1">
         <span>${data[0].date}</span>
         <span>${data[data.length-1].date}</span>
      </div>
    `;
}

// --- UI INJECTION ---
function injectSidebar() {
  const sectionId = 'my-loc-sidebar';
  if (document.getElementById(sectionId)) return;
  const headers = Array.from(document.querySelectorAll('.BorderGrid-cell h2, .BorderGrid-cell h3'));
  const languageHeader = headers.find(h => h.textContent.trim() === 'Languages');

  if (languageHeader) {
    const languagesRow = languageHeader.closest('.BorderGrid-row');
    if (languagesRow) {
      const newRow = document.createElement('div');
      newRow.id = sectionId;
      newRow.className = 'BorderGrid-row';
      newRow.innerHTML = `
        <div class="BorderGrid-cell">
          <h2 class="h4 mb-2">Code Statistics</h2>
          <div class="text-small text-muted">
            <div class="d-flex flex-justify-between">
               <span>Total Lines (Est):</span>
               <strong id="sidebar-total">...</strong>
            </div>
            <div class="d-flex flex-justify-between mt-1">
               <span>In Period:</span>
               <strong id="sidebar-period" class="text-green">...</strong>
            </div>
            <div class="mt-3" id="sidebar-graph-container" style="min-height:80px;"></div>
            <div class="text-xs color-fg-subtle mt-2 text-center" id="sidebar-dates">...</div>
          </div>
        </div>
      `;
      languagesRow.parentNode.insertBefore(newRow, languagesRow.nextSibling);
      updateUI();
    }
  }
}

function injectNavBar() {
  const tabId = 'my-loc-tab';
  if (document.getElementById(tabId)) return;
  const navContainer = document.querySelector('.UnderlineNav-body') || document.querySelector('nav[aria-label="Repository"] ul');
  if (!navContainer) return;
  const refTab = navContainer.querySelector('#settings-tab') || navContainer.lastElementChild;
  if (!refTab) return;
  const newTab = refTab.cloneNode(true);
  const link = newTab.tagName === 'A' ? newTab : newTab.querySelector('a');
  newTab.id = tabId; link.id = ''; link.href = '#loc-analyst'; link.innerHTML = '<span data-content="LOC Analyst">LOC Analyst</span>';
  link.classList.remove('selected'); link.setAttribute('aria-current', 'false');
  link.addEventListener('click', (e) => { e.preventDefault(); activateTab(link); });
  if (refTab.nextSibling) refTab.parentNode.insertBefore(newTab, refTab.nextSibling);
  else refTab.parentNode.appendChild(newTab);
  navContainer.querySelectorAll('a').forEach(t => { if(t !== link && !t.closest(`#${tabId}`)) { t.addEventListener('click', () => { link.classList.remove('selected'); link.setAttribute('aria-current', 'false'); document.querySelectorAll('.Layout-sidebar').forEach(s => s.style.display = ''); }); }});
}

function activateTab(link) {
  const navContainer = link.closest('.UnderlineNav-body') || link.closest('ul');
  navContainer.querySelectorAll('a').forEach(t => { t.classList.remove('selected'); t.setAttribute('aria-current', 'false'); });
  link.classList.add('selected'); link.setAttribute('aria-current', 'page');
  document.querySelectorAll('.Layout-sidebar').forEach(s => s.style.display = 'none');

  const mainContent = document.querySelector('.Layout-main') || document.querySelector('main');
  const settings = getSettings();
  const token = getToken();

  if (mainContent) {
    mainContent.innerHTML = `
      <div class="container-xl px-3 px-md-4 px-lg-5 mt-4">
        <div class="Box">
          <div class="Box-header"><h3 class="Box-title">Line of Code Analyst</h3></div>
          <div class="Box-body">
            <div class="flash flash-warn mb-3" ${token ? 'style="display:none"' : ''}><strong>Warning:</strong> Add Token.</div>
            <div class="form-group"><div class="form-group-header"><label>GitHub Token</label></div><div class="form-group-body"><input type="password" id="input-token" class="form-control width-full" value="${token}" placeholder="ghp_..."></div></div>
            <div class="Subhead mt-4"><div class="Subhead-heading">Configuration</div></div>
            <div class="form-group"><div class="form-group-header"><label>Exclude Files</label></div><div class="form-group-body"><input type="text" id="input-exclude" class="form-control width-full" value="${settings.excludes}"></div></div>
            <div class="d-flex flex-justify-between">
                <div class="form-group mr-2 width-full"><div class="form-group-header"><label>Start Date</label></div><div class="form-group-body"><input type="date" id="input-start" class="form-control width-full" value="${settings.startDate}"><p class="note" id="start-date-note"></p></div></div>
                <div class="form-group ml-2 width-full"><div class="form-group-header"><label>End Date</label></div><div class="form-group-body"><input type="date" id="input-end" class="form-control width-full" value="${settings.endDate}"></div></div>
            </div>
            <div class="form-checkbox"><label><input type="checkbox" id="input-include-initial" ${settings.includeInitial ? 'checked' : ''}> Include Initial Commit?</label></div>
            <div class="form-actions mt-3"><button class="btn btn-primary" id="btn-analyze">Analyze</button><span class="ml-2 text-small color-fg-subtle" id="analysis-status">Ready</span></div>
          </div>
          <div class="Box-footer"><strong>Results:</strong> <span id="tab-result-summary">Run analysis to see data.</span></div>
        </div>
      </div>
    `;

    if (!settings.startDate) {
        const startInput = document.getElementById('input-start');
        const startNote = document.getElementById('start-date-note');
        startNote.textContent = "Fetching date...";
        fetchWithAuth(`https://api.github.com/repos/${currentRepo}`).then(data => {
             if (data.created_at) { startInput.value = data.created_at.split('T')[0]; startNote.textContent = `Default: ${data.created_at.split('T')[0]}`; }
        }).catch(() => startNote.textContent = "Could not fetch date.");
    }

    document.getElementById('btn-analyze').addEventListener('click', () => {
        saveSettings({
            excludes: document.getElementById('input-exclude').value,
            startDate: document.getElementById('input-start').value,
            endDate: document.getElementById('input-end').value,
            includeInitial: document.getElementById('input-include-initial').checked
        });
        saveToken(document.getElementById('input-token').value);
        runAnalysis(getSettings());
    });
  }
}

function updateUI() {
  const stats = getStats();
  const settings = getSettings();
  const sbTotal = document.getElementById('sidebar-total');
  const sbPeriod = document.getElementById('sidebar-period');
  const sbDates = document.getElementById('sidebar-dates');
  const sbGraph = document.getElementById('sidebar-graph-container');

  if (sbTotal) sbTotal.textContent = stats.totalLOC.toLocaleString();
  if (sbPeriod) sbPeriod.textContent = "+" + stats.periodLOC.toLocaleString();
  if (sbDates) sbDates.textContent = settings.startDate ? `${settings.startDate} to ${settings.endDate}` : "Set dates in tab";
  if (sbGraph && stats.chartData) sbGraph.innerHTML = generateSVGChart(stats.chartData);

  const tabSummary = document.getElementById('tab-result-summary');
  if (tabSummary) tabSummary.innerHTML = `Total: <strong>${stats.totalLOC.toLocaleString()}</strong> | Period: <strong>${stats.periodLOC.toLocaleString()}</strong><br><span class="text-small text-muted">Updated: ${stats.lastRun}</span>`;
}

const observer = new MutationObserver(() => {
  if (!document.getElementById('my-loc-tab')) init();
  if (document.querySelector('.BorderGrid') && !document.getElementById('my-loc-sidebar')) injectSidebar();
});
observer.observe(document.body, { childList: true, subtree: true });

init();