/**
 * ============================================
 *  RTI STATUS CHECKER — WEB SERVER
 *  Express + WebSocket server providing a live
 *  dashboard for bulk RTI status checking.
 * ============================================
 */

require('dotenv').config();

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');

const { checkMultipleStatus, closeBrowser, CONFIG } = require('./scraper');
const { generateAllReports, saveJSON } = require('./report-generator');

// ── Express Setup ─────────────────────────────────
const app = express();
const server = http.createServer(app);

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, '..', 'frontend'), {
    etag: false,
    lastModified: false,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
    }
}));

// ── Explicit Download Route ──────────────────────
// Forces proper Content-Type and Content-Disposition so files download correctly
app.get('/api/download/:filename', (req, res) => {
    const filename = req.params.filename;
    // Prevent path traversal
    const safeName = path.basename(filename);
    const filePath = path.resolve(__dirname, '..', 'results', safeName);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'File not found.' });
    }

    // Determine MIME type from extension
    const ext = path.extname(safeName).toLowerCase();
    const mimeTypes = {
        '.json': 'application/json',
        '.csv': 'text/csv',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.pdf': 'application/pdf',
    };

    const contentType = mimeTypes[ext] || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    // Use res.download() — it properly sets Content-Disposition: attachment
    res.download(filePath, safeName, (err) => {
        if (err && !res.headersSent) {
            res.status(500).json({ error: 'Download failed.' });
        }
    });
});

// ── WebSocket Setup ───────────────────────────────
const wss = new WebSocket.Server({ server });
const clients = new Set();

wss.on('connection', (ws) => {
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
});

/**
 * Broadcast a message to all connected WebSocket clients.
 */
function broadcast(data) {
    const msg = JSON.stringify(data);
    for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(msg);
        }
    }
}

// ── State ─────────────────────────────────────────
let isRunning = false;
let currentResults = [];
let currentProgress = null;

// ── API Routes ────────────────────────────────────

/** GET /api/status — Check if a job is running */
app.get('/api/status', (req, res) => {
    res.json({
        running: isRunning,
        progress: currentProgress,
        resultsCount: currentResults.length,
    });
});

/** POST /api/start — Start bulk status checking */
app.post('/api/start', async (req, res) => {
    if (isRunning) {
        return res.status(409).json({ error: 'A job is already running.' });
    }

    const { registrationNumbers, email, emailMap } = req.body;

    if (!registrationNumbers || !Array.isArray(registrationNumbers) || registrationNumbers.length === 0) {
        return res.status(400).json({ error: 'Please provide an array of registration numbers.' });
    }
    // Validate email(s) — either a single email or a per-number emailMap
    if (!emailMap && (!email || !email.includes('@'))) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    // Filter out empty entries
    const cleanNumbers = registrationNumbers.map(n => n.trim()).filter(n => n.length > 0);
    if (cleanNumbers.length === 0) {
        return res.status(400).json({ error: 'No valid registration numbers provided.' });
    }

    isRunning = true;
    currentResults = [];
    currentProgress = { current: 0, total: cleanNumbers.length, startTime: Date.now() };

    // Respond immediately
    res.json({
        message: `Started checking ${cleanNumbers.length} registration number(s).`,
        total: cleanNumbers.length,
    });

    // Run the scraping in background, pass emailMap if present
    runJob(cleanNumbers, email, emailMap || null);
});

/** POST /api/stop — Stop the current job */
app.post('/api/stop', async (req, res) => {
    if (!isRunning) {
        return res.status(400).json({ error: 'No job is running.' });
    }
    isRunning = false;
    await closeBrowser();
    broadcast({ type: 'stopped', message: 'Job stopped by user.' });
    res.json({ message: 'Job stop requested.' });
});

/** GET /api/results — Get current results */
app.get('/api/results', (req, res) => {
    res.json(currentResults);
});

/** POST /api/generate-report — Generate and download reports */
app.post('/api/generate-report', async (req, res) => {
    if (currentResults.length === 0) {
        return res.status(400).json({ error: 'No results to generate report from.' });
    }

    try {
        const paths = await generateAllReports(currentResults);
        res.json({
            message: 'Reports generated successfully.',
            files: {
                json: '/api/download/' + path.basename(paths.json),
                csv: '/api/download/' + path.basename(paths.csv),
                excel: '/api/download/' + path.basename(paths.excel),
                pdf: '/api/download/' + path.basename(paths.pdf),
            },
        });
    } catch (err) {
        res.status(500).json({ error: 'Report generation failed: ' + err.message });
    }
});

/** GET /api/config — Get current configuration */
app.get('/api/config', (req, res) => {
    res.json({
        headless: CONFIG.headless,
        captchaMethod: CONFIG.captchaMethod,
        captchaMaxRetries: CONFIG.captchaMaxRetries,
        delayBetween: CONFIG.delayBetween,
        delayAfterSubmit: CONFIG.delayAfterSubmit,
    });
});

// ── Background Job Runner ─────────────────────────
async function runJob(numbers, email, emailMap) {
    const startTime = Date.now();

    broadcast({
        type: 'job_started',
        total: numbers.length,
        email: emailMap ? '(per-number emails)' : email.replace(/(.{2})(.*)(@.*)/, '$1***$3'),
    });

    try {
        const results = await checkMultipleStatus(numbers, email, (progress) => {
            // Update state
            if (progress.type === 'start_item') {
                currentProgress = {
                    current: progress.index + 1,
                    total: progress.total,
                    registrationNo: progress.registrationNo,
                    startTime,
                };
            }

            if (progress.type === 'done_item') {
                currentResults.push(progress.result);

                // Auto-save progress
                const progressPath = path.join(__dirname, '..', 'results', 'progress.json');
                fs.writeFileSync(progressPath, JSON.stringify(currentResults, null, 2));
            }

            // Broadcast to all connected clients
            broadcast(progress);
        }, emailMap);

        // Generate final reports
        const reportPaths = await generateAllReports(results);
        const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);

        broadcast({
            type: 'job_complete',
            total: results.length,
            succeeded: results.filter(r => r.status === 'found').length,
            failed: results.filter(r => r.status !== 'found').length,
            totalTime: `${totalTime}s`,
            files: {
                json: '/api/download/' + path.basename(reportPaths.json),
                csv: '/api/download/' + path.basename(reportPaths.csv),
                excel: '/api/download/' + path.basename(reportPaths.excel),
                pdf: '/api/download/' + path.basename(reportPaths.pdf),
            },
        });
    } catch (err) {
        broadcast({
            type: 'job_error',
            error: err.message,
        });
    } finally {
        isRunning = false;
        await closeBrowser();
    }
}

// ── Start Server ──────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log('');
    console.log('  ╔══════════════════════════════════════════════╗');
    console.log('  ║                                              ║');
    console.log('  ║   🔍  RTI STATUS CHECKER                    ║');
    console.log('  ║   Bulk RTI Application Status Lookup Tool    ║');
    console.log('  ║                                              ║');
    console.log(`  ║   🌐  http://localhost:${PORT}                  ║`);
    console.log('  ║                                              ║');
    console.log('  ║   CAPTCHA Method: ' + CONFIG.captchaMethod.padEnd(25) + '  ║');
    console.log('  ║   Max Retries:    ' + String(CONFIG.captchaMaxRetries).padEnd(25) + '  ║');
    console.log('  ║   Headless:       ' + String(CONFIG.headless).padEnd(25) + '  ║');
    console.log('  ║                                              ║');
    console.log('  ╚══════════════════════════════════════════════╝');
    console.log('');
});
