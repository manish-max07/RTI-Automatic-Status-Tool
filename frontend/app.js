/**
 * ============================================
 *  RTI STATUS CHECKER — DASHBOARD FRONTEND
 *  Handles WebSocket for real-time progress,
 *  API calls, and UI rendering.
 * ============================================
 */

// ═══════════ STATE ═══════════════════════════
let ws = null;
let isRunning = false;
let results = [];
let reportFiles = {};
let jobStartTime = 0;
let elapsedTimer = null;
let totalToCheck = 0;
let emailMapMode = false; // Whether per-reg email mode is active

// ═══════════ DOM REFS ════════════════════════
const regInput      = document.getElementById('regInput');
const emailInput    = document.getElementById('emailInput');
const numCount      = document.getElementById('numCount');
const startBtn      = document.getElementById('startBtn');
const inputCard     = document.getElementById('inputCard');
const progressCard  = document.getElementById('progressCard');
const resultsCard   = document.getElementById('resultsCard');
const progressBadge = document.getElementById('progressBadge');
const currentReg    = document.getElementById('currentReg');
const captchaStatus = document.getElementById('captchaStatus');
const elapsedTime   = document.getElementById('elapsedTime');
const etaTime       = document.getElementById('etaTime');
const progressFill  = document.getElementById('progressFill');
const logBox        = document.getElementById('logBox');
const resultsList   = document.getElementById('resultsList');
const statsRow      = document.getElementById('statsRow');
const downloadBar   = document.getElementById('downloadBar');
const emailToggleBtn  = document.getElementById('emailToggleBtn');
const emailMapPanel   = document.getElementById('emailMapPanel');
const emailMapEntries = document.getElementById('emailMapEntries');

// ═══════════ COUNT UPDATER ═══════════════════
regInput.addEventListener('input', () => {
    const n = parseNums(regInput.value).length;
    numCount.textContent = n;
    numCount.style.transform = 'scale(1.15)';
    setTimeout(() => numCount.style.transform = 'scale(1)', 180);

    // If email map panel is open, refresh the entries
    if (emailMapMode) {
        refreshEmailMapEntries();
    }
});

function parseNums(text) {
    return text.split(/[\n,;]+/).map(s => s.trim()).filter(s => s.length > 0);
}

// ═══════════ EMAIL MAP FEATURE ═══════════════
function toggleEmailMode() {
    emailMapMode = !emailMapMode;

    if (emailMapMode) {
        emailMapPanel.style.display = 'block';
        emailToggleBtn.classList.add('active');
        emailToggleBtn.innerHTML = `
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
            Using per-registration emails
        `;
        refreshEmailMapEntries();
    } else {
        emailMapPanel.style.display = 'none';
        emailToggleBtn.classList.remove('active');
        emailToggleBtn.innerHTML = `
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M8 1v14M1 8h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
            Use different emails per registration
        `;
    }
}

function refreshEmailMapEntries() {
    const numbers = parseNums(regInput.value);
    if (numbers.length === 0) {
        emailMapEntries.innerHTML = '<p style="color:var(--slate-500);font-size:var(--fs-xs);">Enter registration numbers above to assign emails.</p>';
        return;
    }

    // Preserve existing email values
    const existingValues = {};
    emailMapEntries.querySelectorAll('.email-map-row').forEach(row => {
        const regNo = row.querySelector('.map-reg')?.textContent;
        const emailVal = row.querySelector('input')?.value;
        if (regNo && emailVal) existingValues[regNo] = emailVal;
    });

    emailMapEntries.innerHTML = '';
    numbers.forEach(regNo => {
        const row = document.createElement('div');
        row.className = 'email-map-row';
        row.innerHTML = `
            <div class="map-reg" title="${esc(regNo)}">${esc(regNo)}</div>
            <input type="email" placeholder="${emailInput.value || 'email@example.com'}" value="${existingValues[regNo] || ''}" data-reg="${esc(regNo)}">
        `;
        emailMapEntries.appendChild(row);
    });
}

/** Build the emailMap object from the UI entries */
function buildEmailMap() {
    const map = {};
    let hasAny = false;
    emailMapEntries.querySelectorAll('.email-map-row').forEach(row => {
        const regNo = row.querySelector('.map-reg')?.textContent;
        const emailVal = row.querySelector('input')?.value?.trim();
        if (regNo && emailVal && emailVal.includes('@')) {
            map[regNo] = emailVal;
            hasAny = true;
        }
    });
    return hasAny ? map : null;
}

// ═══════════ TOAST ═══════════════════════════
function toast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3200);
}

// ═══════════ WEBSOCKET ═══════════════════════
function connectWS() {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${protocol}://${location.host}`);

    ws.onopen = () => addLog('Connected to server', 'info');

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleWSMessage(data);
    };

    ws.onclose = () => {
        addLog('Disconnected from server', 'error');
        // Attempt reconnect
        setTimeout(connectWS, 3000);
    };

    ws.onerror = () => {};
}

function handleWSMessage(data) {
    switch (data.type) {
        case 'job_started':
            addLog(`Job started — ${data.total} applications`, 'success');
            break;

        case 'start_item':
            currentReg.textContent = data.registrationNo;
            progressBadge.textContent = `${data.index + 1} / ${data.total}`;
            progressFill.style.width = `${(data.index / data.total) * 100}%`;
            addLog(`▸ Processing: ${data.registrationNo}`, 'info');
            break;

        case 'solving_captcha':
            captchaStatus.innerHTML = `<span style="color:var(--cyan)">Solving (attempt ${data.attempt})...</span>`;
            addLog(`  🧩 CAPTCHA attempt ${data.attempt}`, 'captcha');
            break;

        case 'captcha_solved':
            captchaStatus.innerHTML = `<span style="color:var(--emerald)">✓ "${data.text}" (${data.confidence?.toFixed(0)}%)</span>`;
            addLog(`  ✓ CAPTCHA solved: "${data.text}" (${data.confidence?.toFixed(0)}%)`, 'success');
            break;

        case 'captcha_wrong':
            captchaStatus.innerHTML = `<span style="color:var(--rose)">✗ Wrong — retrying...</span>`;
            addLog(`  ✗ CAPTCHA wrong, retrying...`, 'warn');
            break;

        case 'captcha_failed':
            captchaStatus.innerHTML = `<span style="color:var(--rose)">✗ OCR failed: "${data.text}"</span>`;
            addLog(`  ✗ CAPTCHA OCR failed: "${data.text}"`, 'error');
            break;

        case 'submitting':
            captchaStatus.innerHTML = `<span style="color:var(--amber)">Submitting...</span>`;
            break;

        case 'extracting':
            captchaStatus.innerHTML = `<span style="color:var(--amber)">Extracting data...</span>`;
            break;

        case 'done_item': {
            const r = data.result;
            results.push(r);
            addResultItem(r);
            updateStats();

            progressBadge.textContent = `${data.index + 1} / ${data.total}`;
            progressFill.style.width = `${((data.index + 1) / data.total) * 100}%`;

            const statusColor = r.status === 'found' ? 'success' : 'error';
            addLog(`  ✅ Done: ${r.registrationNo} — ${r.status === 'found' ? 'Data found' : (r.error || r.status)}`, statusColor);

            // Update ETA
            updateETA(data.index + 1, data.total);
            break;
        }

        case 'job_complete':
            isRunning = false;
            clearInterval(elapsedTimer);
            progressFill.style.width = '100%';
            reportFiles = data.files || {};
            if (reportFiles.json || reportFiles.pdf) downloadBar.style.display = 'flex';
            addLog(`\n🎉 Job complete! ${data.succeeded} found, ${data.failed} failed, ${data.totalTime}`, 'success');
            toast(`Done! ${data.succeeded} found, ${data.failed} failed`, 'ok');
            startBtn.disabled = false;
            startBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><polygon points="5,3 15,9 5,15" fill="currentColor"/></svg> Start Bulk Check`;
            break;

        case 'job_error':
            isRunning = false;
            clearInterval(elapsedTimer);
            addLog(`❌ Job error: ${data.error}`, 'error');
            toast('Job failed: ' + data.error, 'err');
            startBtn.disabled = false;
            startBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><polygon points="5,3 15,9 5,15" fill="currentColor"/></svg> Start Bulk Check`;
            break;

        case 'stopped':
            isRunning = false;
            clearInterval(elapsedTimer);
            addLog('⏹ Job stopped by user', 'warn');
            toast('Job stopped', 'err');
            startBtn.disabled = false;
            startBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><polygon points="5,3 15,9 5,15" fill="currentColor"/></svg> Start Bulk Check`;
            break;
    }
}

// ═══════════ LOG ═════════════════════════════
function addLog(message, type = 'info') {
    const entry = document.createElement('div');
    entry.className = `log-entry log-${type}`;
    const ts = new Date().toLocaleTimeString();
    entry.textContent = `[${ts}] ${message}`;
    logBox.appendChild(entry);
    logBox.scrollTop = logBox.scrollHeight;
}

// ═══════════ ETA ═════════════════════════════
function updateETA(done, total) {
    if (done === 0) return;
    const elapsed = (Date.now() - jobStartTime) / 1000;
    const perItem = elapsed / done;
    const remaining = perItem * (total - done);
    etaTime.textContent = remaining > 60
        ? `~${(remaining / 60).toFixed(1)}m`
        : `~${remaining.toFixed(0)}s`;
}

function startElapsedTimer() {
    jobStartTime = Date.now();
    elapsedTimer = setInterval(() => {
        const s = Math.floor((Date.now() - jobStartTime) / 1000);
        const m = Math.floor(s / 60);
        elapsedTime.textContent = m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
    }, 1000);
}

// ═══════════ START JOB ═══════════════════════
async function startJob() {
    const numbers = parseNums(regInput.value);
    const email = emailInput.value.trim();

    if (numbers.length === 0) { toast('Enter at least one registration number', 'err'); return; }

    // Build emailMap if in per-registration mode
    const emailMap = emailMapMode ? buildEmailMap() : null;

    // Validate: either a default email or all entries in emailMap must be filled
    if (!emailMap && (!email || !email.includes('@'))) {
        toast('Enter a valid email', 'err');
        return;
    }

    // Connect WS if not connected
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        connectWS();
        await new Promise(r => setTimeout(r, 800));
    }

    // Reset UI
    results = [];
    reportFiles = {};
    resultsList.innerHTML = '';
    logBox.innerHTML = '';
    progressFill.style.width = '0%';
    currentReg.textContent = '—';
    captchaStatus.textContent = '—';
    etaTime.textContent = '—';
    downloadBar.style.display = 'none';
    totalToCheck = numbers.length;

    progressCard.style.display = 'block';
    resultsCard.style.display = 'block';
    progressBadge.textContent = `0 / ${numbers.length}`;

    startBtn.disabled = true;
    startBtn.innerHTML = `<span class="spin"></span> Running...`;
    isRunning = true;

    startElapsedTimer();

    // Scroll to progress
    progressCard.scrollIntoView({ behavior: 'smooth', block: 'center' });

    try {
        const body = { registrationNumbers: numbers, email };
        if (emailMap) body.emailMap = emailMap;

        const res = await fetch('/api/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });

        const data = await res.json();
        if (!res.ok) {
            toast(data.error || 'Failed to start', 'err');
            startBtn.disabled = false;
            startBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><polygon points="5,3 15,9 5,15" fill="currentColor"/></svg> Start Bulk Check`;
            isRunning = false;
            return;
        }
        addLog(data.message, 'info');
    } catch (err) {
        toast('Server connection error', 'err');
        startBtn.disabled = false;
        startBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" fill="none"><polygon points="5,3 15,9 5,15" fill="currentColor"/></svg> Start Bulk Check`;
        isRunning = false;
    }
}

// ═══════════ STOP JOB ════════════════════════
async function stopJob() {
    try {
        await fetch('/api/stop', { method: 'POST' });
    } catch (e) { /* ignore */ }
}

// ═══════════ RESULTS RENDERING ═══════════════
function addResultItem(r) {
    const item = document.createElement('div');
    item.className = 'result-item';

    const badgeClass = r.status === 'found' ? 'badge-ok' :
                       r.status === 'captcha_failed' ? 'badge-warn' : 'badge-err';
    const badgeText  = r.status === 'found' ? 'Found' :
                       r.status === 'captcha_failed' ? 'CAPTCHA Fail' : 'Error';

    // Build detail table
    let detailsHTML = '';
    if (r.details && Object.keys(r.details).length > 0) {
        detailsHTML = '<table class="detail-table">';
        for (const [k, v] of Object.entries(r.details)) {
            detailsHTML += `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`;
        }
        detailsHTML += '</table>';
    }

    let rawHTML = '';
    if (r.rawText) {
        rawHTML = `<details><summary style="cursor:pointer;color:var(--slate-500);font-size:var(--fs-xs);margin-top:var(--sp-3)">Show raw page text</summary><div class="raw-text-box">${esc(r.rawText)}</div></details>`;
    }

    item.innerHTML = `
        <div class="result-head" onclick="toggleResult(this)">
            <div class="result-left">
                <span class="result-reg">${esc(r.registrationNo)}</span>
                <span class="result-badge ${badgeClass}">${badgeText}</span>
                ${r.processingTime ? `<span style="font-size:var(--fs-xs);color:var(--slate-500)">${r.processingTime}</span>` : ''}
            </div>
            <svg class="result-arrow" width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M3.5 5.25L7 8.75 10.5 5.25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        </div>
        <div class="result-body">
            ${r.error ? `<p style="color:var(--rose);margin-bottom:var(--sp-3)">⚠ ${esc(r.error)}</p>` : ''}
            ${detailsHTML || '<p style="color:var(--slate-500)">No details extracted.</p>'}
            ${rawHTML}
        </div>
    `;

    resultsList.appendChild(item);
    resultsList.scrollTop = resultsList.scrollHeight;
}

function toggleResult(head) {
    const body = head.nextElementSibling;
    const arrow = head.querySelector('.result-arrow');
    body.classList.toggle('show');
    arrow.classList.toggle('open');
}

function updateStats() {
    const found  = results.filter(r => r.status === 'found').length;
    const errors = results.filter(r => r.status === 'error' || r.status === 'no_data').length;
    const captchaFails = results.filter(r => r.status === 'captcha_failed').length;

    statsRow.innerHTML = `
        ${found > 0  ? `<span class="stat-chip chip-ok">✓ ${found}</span>` : ''}
        ${errors > 0 ? `<span class="stat-chip chip-err">✗ ${errors}</span>` : ''}
        ${captchaFails > 0 ? `<span class="stat-chip chip-warn">⚡ ${captchaFails}</span>` : ''}
    `;
}

// ═══════════ DOWNLOADS ═══════════════════════
async function downloadFile(type) {
    let url = reportFiles[type];

    if (!url) {
        // Generate on the fly
        try {
            toast('Generating reports...', 'info');
            const res = await fetch('/api/generate-report', { method: 'POST' });
            const data = await res.json();
            if (data.files) {
                reportFiles = data.files;
                url = data.files[type];
                downloadBar.style.display = 'flex';
            } else {
                toast(data.error || 'Report generation failed', 'err');
                return;
            }
        } catch (e) {
            toast('Failed to generate report', 'err');
            return;
        }
    }

    if (url) {
        // Use a hidden iframe — the server sends Content-Disposition: attachment
        // so the browser will download with the correct filename, not navigate away
        const iframe = document.createElement('iframe');
        iframe.style.display = 'none';
        iframe.src = url;
        document.body.appendChild(iframe);
        // Clean up iframe after a delay
        setTimeout(() => iframe.remove(), 30000);
        toast(`Downloading ${type.toUpperCase()} report...`, 'ok');
    }
}

// ═══════════ RESET ═══════════════════════════
function resetAll() {
    results = [];
    reportFiles = {};
    resultsList.innerHTML = '';
    statsRow.innerHTML = '';
    progressCard.style.display = 'none';
    resultsCard.style.display = 'none';
    downloadBar.style.display = 'none';
    progressFill.style.width = '0%';
    clearInterval(elapsedTimer);
    inputCard.scrollIntoView({ behavior: 'smooth' });
}

// ═══════════ UTIL ════════════════════════════
function esc(str) {
    if (!str) return '';
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
}

// ═══════════ INIT ════════════════════════════
connectWS();
