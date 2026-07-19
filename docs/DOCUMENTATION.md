# 📖 RTI Status Checker — Complete Project Documentation

> **Version**: 1.0.0  
> **Last Updated**: May 25, 2026  
> **Runtime**: Node.js (v18+)  
> **License**: ISC — Educational & personal use only

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Architecture & How It Works](#2-architecture--how-it-works)
3. [Technology Stack & Dependency Versions](#3-technology-stack--dependency-versions)
4. [Project File Structure](#4-project-file-structure)
5. [Environment Configuration (.env)](#5-environment-configuration-env)
6. [Backend — Detailed Code Walkthrough](#6-backend--detailed-code-walkthrough)
   - 6.1 [server.js — Express & WebSocket Server](#61-serverjs--express--websocket-server)
   - 6.2 [scraper.js — Puppeteer Automation Engine](#62-scraperjs--puppeteer-automation-engine)
   - 6.3 [captcha-solver.js — OCR & Image Processing](#63-captcha-solverjs--ocr--image-processing)
   - 6.4 [report-generator.js — Multi-Format Report Engine](#64-report-generatorjs--multi-format-report-engine)
   - 6.5 [cli.js — Command-Line Interface](#65-clijs--command-line-interface)
   - 6.6 [test-selectors.js — Selector Testing Utility](#66-test-selectorsjs--selector-testing-utility)
7. [Frontend — Detailed Code Walkthrough](#7-frontend--detailed-code-walkthrough)
   - 7.1 [index.html — Dashboard Layout](#71-indexhtml--dashboard-layout)
   - 7.2 [styles.css — Design System](#72-stylescss--design-system)
   - 7.3 [app.js — Frontend Application Logic](#73-appjs--frontend-application-logic)
8. [API Endpoints Reference](#8-api-endpoints-reference)
9. [WebSocket Protocol](#9-websocket-protocol)
10. [CAPTCHA Solving Pipeline — Deep Dive](#10-captcha-solving-pipeline--deep-dive)
11. [Data Flow: End-to-End Request Lifecycle](#11-data-flow-end-to-end-request-lifecycle)
12. [Report Output Formats](#12-report-output-formats)
13. [Target Website Analysis (page.html)](#13-target-website-analysis-pagehtml)
14. [Installation & Setup Guide](#14-installation--setup-guide)
15. [Troubleshooting & Common Issues](#15-troubleshooting--common-issues)
16. [Security Considerations](#16-security-considerations)

---

## 1. Project Overview

**RTI Status Checker** is a full-stack Node.js automation tool that bulk-checks the status of RTI (Right to Information) applications filed on the **Delhi Government's RTI Online Portal** (`rtionline.delhi.gov.in`).

### What It Does

1. Takes a list of RTI registration numbers (e.g., `DRTIE/R/2024/50001`) and an email address
2. Launches a Puppeteer-controlled Chromium browser
3. For **each** registration number:
   - Navigates to the RTI status page
   - Fills in the registration number and email
   - Automatically solves the CAPTCHA (using OCR or hidden field extraction)
   - Submits the form
   - Extracts the status details from the result page
4. Generates reports in **JSON, CSV, Excel (.xlsx), and PDF** formats
5. Provides **real-time progress** via WebSocket to a beautiful web dashboard

### Why It Exists

Manually checking dozens or hundreds of RTI application statuses one-by-one on the government portal is extremely tedious. Each check requires filling a form, solving a CAPTCHA, and recording the result. This tool automates the entire process.

---

## 2. Architecture & How It Works

```
┌──────────────────────────────────────────────────────────────────────┐
│                        USER INTERFACES                               │
│                                                                      │
│   ┌──────────────────────┐     ┌──────────────────────┐              │
│   │   Web Dashboard      │     │   CLI (Terminal)      │              │
│   │   (Browser @ :3000)  │     │   node cli.js         │              │
│   │                      │     │                       │              │
│   │  HTML + CSS + JS     │     │  chalk + cli-progress │              │
│   │  WebSocket Client    │     │                       │              │
│   └──────────┬───────────┘     └──────────┬────────────┘              │
│              │ ws://                       │ direct call              │
└──────────────┼────────────────────────────┼──────────────────────────┘
               │                            │
┌──────────────┼────────────────────────────┼──────────────────────────┐
│              ▼                            ▼                          │
│   ┌──────────────────────┐     ┌──────────────────────┐              │
│   │   server.js          │     │                       │              │
│   │   Express HTTP       │────▶│   scraper.js          │              │
│   │   + WebSocket (ws)   │     │   Puppeteer Engine    │              │
│   └──────────────────────┘     └──────────┬────────────┘              │
│              │                            │                          │
│              │                            ▼                          │
│   ┌──────────────────────┐     ┌──────────────────────┐              │
│   │  report-generator.js │     │  captcha-solver.js   │              │
│   │  JSON/CSV/XLSX/PDF   │     │  Tesseract.js OCR    │              │
│   │                      │     │  Sharp preprocessing  │              │
│   └──────────────────────┘     │  2Captcha fallback   │              │
│                                └──────────────────────┘              │
│                        NODE.JS BACKEND                               │
└──────────────────────────────────────────────────────────────────────┘
               │
               ▼
┌──────────────────────────────────────────────────────────────────────┐
│   rtionline.delhi.gov.in (Government RTI Portal)                     │
│   Puppeteer visits, fills forms, solves CAPTCHAs, extracts data      │
└──────────────────────────────────────────────────────────────────────┘
```

### Key Design Decisions

| Decision | Rationale |
|---|---|
| **Puppeteer (not Axios/fetch)** | The RTI portal uses JavaScript-rendered CAPTCHAs and form validation. A real browser is required. |
| **WebSocket (not HTTP polling)** | Real-time progress updates (CAPTCHA attempts, extraction status) need push, not poll. |
| **Multiple CAPTCHA strategies** | The CAPTCHA images vary in noise/contrast; cycling through preprocessing strategies improves success rates. |
| **Hidden field extraction first** | The Delhi portal recently exposed the CAPTCHA value in a hidden input field (`div_captcha_hidden`), making OCR unnecessary in most cases. OCR is a fallback. |
| **Delays between requests** | Deliberate delays (`DELAY_BETWEEN_REQUESTS`) prevent overloading the government server. |

---

## 3. Technology Stack & Dependency Versions

Every dependency used in this project, its exact version, and what it does:

### Runtime Dependencies (from `package.json`)

| Package | Version | Purpose | Details |
|---|---|---|---|
| **puppeteer** | `^24.40.0` | Browser automation | Controls a headless Chromium browser to navigate the RTI portal, fill forms, click buttons, take screenshots, and extract DOM content. Auto-downloads Chromium (~170MB). |
| **tesseract.js** | `^7.0.0` | Optical Character Recognition (OCR) | Runs the Tesseract OCR engine in JavaScript to read CAPTCHA text from images. Uses the `eng.traineddata` model file for English character recognition. |
| **sharp** | `^0.34.5` | Image processing | Preprocesses CAPTCHA images before OCR: resize, grayscale, threshold, negate, sharpen, median filter, contrast boost. Built on `libvips` for high performance. |
| **express** | `^5.2.1` | HTTP web server | Serves the web dashboard (`public/` folder), handles REST API endpoints (`/api/start`, `/api/stop`, `/api/results`, etc.), and serves file downloads. **Note: Uses Express v5** (not v4). |
| **ws** | `^8.20.0` | WebSocket server | Provides real-time bidirectional communication between the server and the web dashboard. Broadcasts progress events (CAPTCHA status, item completion, job completion) to all connected clients. |
| **exceljs** | `^4.4.0` | Excel file generation | Creates styled `.xlsx` workbooks with colored headers, alternating row colors, status-based cell coloring, auto-filters, and frozen header rows. |
| **pdfkit** | `^0.18.0` | PDF file generation | Creates professional PDF reports with a styled header, summary statistics boxes, color-coded entry bars, and paginated detail sections with page-numbered footers. |
| **dotenv** | `^17.4.1` | Environment variable loader | Reads the `.env` file and populates `process.env` with configuration values (port, delays, CAPTCHA settings, etc.). |
| **chalk** | `^4.1.2` | Terminal colors | Colors CLI output (green for success, red for errors, cyan for progress, etc.). **Version 4.x** is used because it supports CommonJS `require()`. Version 5+ is ESM-only. |
| **cli-progress** | `^3.12.0` | Terminal progress bar | Renders an animated progress bar in the CLI showing `█░░░░░ 33% | 2/6 | DRTIE/R/2024/50001 | ✓ Data found`. |

### Built-in Node.js Modules Used

| Module | Used In | Purpose |
|---|---|---|
| `http` | server.js | Creates the HTTP server that Express attaches to (needed for WebSocket upgrade) |
| `path` | Multiple files | Cross-platform file path construction (`path.join`, `path.basename`, `path.resolve`) |
| `fs` | Multiple files | File system operations: reading/writing JSON, creating directories, checking file existence |

### Other Important Files

| File | Size | Purpose |
|---|---|---|
| `eng.traineddata` | ~5.2 MB | Pre-trained Tesseract OCR model for English character recognition. Bundled locally so Tesseract.js doesn't need to download it at runtime. |
| `page.html` | ~12.5 KB | A saved copy of the actual Delhi RTI portal status page HTML. Used as a reference for understanding the form structure, CAPTCHA mechanism, and selectors. |

---

## 4. Project File Structure

```
RTI Tool/
│
├── .env                      # Environment variables / configuration
├── package.json              # Project metadata, dependencies, npm scripts
├── package-lock.json         # Exact dependency tree (lockfile)
│
├── server.js                 # [BACKEND] Express + WebSocket web server (268 lines)
├── scraper.js                # [BACKEND] Puppeteer automation engine (466 lines)
├── captcha-solver.js         # [BACKEND] CAPTCHA OCR + image processing (211 lines)
├── report-generator.js       # [BACKEND] JSON/CSV/Excel/PDF report creator (333 lines)
├── cli.js                    # [BACKEND] Command-line interface runner (215 lines)
├── test-selectors.js         # [UTILITY] Quick script to test CSS selectors on live site (27 lines)
│
├── eng.traineddata           # Tesseract OCR trained model (English)
├── page.html                 # Reference: Saved HTML of Delhi RTI status page
│
├── public/                   # [FRONTEND] Static web dashboard
│   ├── index.html            #   Dashboard HTML layout (183 lines)
│   ├── styles.css            #   Complete CSS design system (465 lines)
│   └── app.js                #   Frontend JavaScript logic (480 lines)
│
├── results/                  # [OUTPUT] Generated reports (auto-created)
│   ├── progress.json         #   Auto-saved progress during job execution
│   ├── rti_status_*.json     #   JSON format results
│   ├── rti_status_*.csv      #   CSV format results
│   ├── rti_status_*.xlsx     #   Excel format results
│   └── rti_status_*.pdf      #   PDF format results
│
├── temp/                     # [DEBUG] CAPTCHA images saved during processing
│   ├── captcha_raw_*.png     #   Original CAPTCHA screenshots
│   └── captcha_processed_*.png # Preprocessed CAPTCHA images
│
├── logs/                     # [DEBUG] Log files (currently empty/unused)
│
└── node_modules/             # Installed npm packages (auto-generated)
```

---

## 5. Environment Configuration (.env)

The `.env` file is the single configuration file for the entire application. It is loaded by `dotenv` at startup.

```env
# ============================================
# RTI Status Checker - Configuration
# ============================================

# Server
PORT=3000                          # HTTP server port

# Browser Settings
HEADLESS=false                     # true = invisible browser, false = visible browser window
                                   # Set to 'false' for debugging to watch the browser

# Delays (milliseconds)
DELAY_BETWEEN_REQUESTS=2000        # Wait time between processing each registration number
DELAY_AFTER_SUBMIT=3000            # Wait time after clicking "Show" button for page to load
PAGE_TIMEOUT=30000                 # Maximum time to wait for any page load (30 seconds)

# CAPTCHA Settings
CAPTCHA_MAX_RETRIES=3              # How many times to retry if CAPTCHA solving fails
CAPTCHA_METHOD=tesseract           # 'tesseract' (free, local OCR) or '2captcha' (paid API)

# 2Captcha API Key (only if CAPTCHA_METHOD=2captcha)
TWO_CAPTCHA_API_KEY=your_api_key_here

# Output
RESULTS_DIR=./results              # Where reports are saved
```

### How Each Variable Is Used

| Variable | Read By | Effect |
|---|---|---|
| `PORT` | `server.js` (line 251) | Sets the port Express listens on. Defaults to `3000`. |
| `HEADLESS` | `scraper.js` (line 17) | `process.env.HEADLESS !== 'false'` — any value except literally `"false"` means headless is ON. |
| `DELAY_BETWEEN_REQUESTS` | `scraper.js` (line 18) | `setTimeout` pause between each registration number in the loop. |
| `DELAY_AFTER_SUBMIT` | `scraper.js` (line 19) | `setTimeout` pause after clicking the "Show" submit button. |
| `PAGE_TIMEOUT` | `scraper.js` (line 20) | Puppeteer's `timeout` option for `page.goto()` and `browser.launch()`. |
| `CAPTCHA_MAX_RETRIES` | `scraper.js` (line 21) | The `for` loop in `checkSingleStatus` runs this many times. |
| `CAPTCHA_METHOD` | `scraper.js` (line 22) | Decides between local Tesseract OCR vs. 2Captcha API service. |
| `TWO_CAPTCHA_API_KEY` | `scraper.js` (line 23) | Passed to `solveCaptchaWith2Captcha()` for API authentication. |
| `RESULTS_DIR` | `report-generator.js` (line 14) | Directory where JSON/CSV/XLSX/PDF reports are saved. |

---

## 6. Backend — Detailed Code Walkthrough

### 6.1 `server.js` — Express & WebSocket Server

**File**: `server.js` (268 lines)  
**Purpose**: The main entry point. Starts the HTTP server, serves the web dashboard, handles API routes, manages WebSocket connections, and orchestrates background scraping jobs.

#### Imports & Setup (Lines 1–32)

```javascript
require('dotenv').config();           // Load .env variables
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');

const { checkMultipleStatus, closeBrowser, CONFIG } = require('./scraper');
const { generateAllReports, saveJSON } = require('./report-generator');
```

- `dotenv.config()` **must** be called before importing `scraper.js` because `scraper.js` reads `process.env` at the top level.
- Express is mounted on a raw `http.Server` (not `app.listen()`) so that `ws` can share the same server for WebSocket upgrades.

#### Static File Serving (Lines 24–32)

```javascript
app.use(express.static(path.join(__dirname, 'public'), {
    etag: false,
    lastModified: false,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
    }
}));
```

**Why disable caching?** During development, you want changes to `app.js`, `styles.css`, and `index.html` to reflect immediately without clearing browser cache. `etag: false` and `Cache-Control: no-store` ensure this.

#### Download Route (Lines 34–63)

```javascript
app.get('/api/download/:filename', (req, res) => { ... });
```

This is a **dedicated download endpoint** that:
1. Prevents **path traversal attacks** by using `path.basename(filename)` — stripping out any `../` attempts
2. Maps file extensions to correct **MIME types** (JSON, CSV, XLSX, PDF)
3. Uses `res.download()` which sets `Content-Disposition: attachment` so the browser downloads the file instead of trying to display it

**Why not just serve from `/results/` statically?** Because XLSX and PDF files served as static files can get rendered by the browser instead of downloaded. The explicit `res.download()` guarantees a download dialog.

#### WebSocket Setup (Lines 65–85)

```javascript
const wss = new WebSocket.Server({ server });
const clients = new Set();

wss.on('connection', (ws) => {
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
});

function broadcast(data) {
    const msg = JSON.stringify(data);
    for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(msg);
        }
    }
}
```

- `clients` is a `Set` of active WebSocket connections
- Every connected dashboard tab becomes a client
- `broadcast()` sends JSON to **all** connected clients simultaneously
- Dead connections are cleaned up on `close` and `error` events

#### State Management (Lines 87–91)

```javascript
let isRunning = false;       // Only one job can run at a time
let currentResults = [];     // Accumulates results during a job
let currentProgress = null;  // Current item being processed
```

**Important**: The server is **single-job** — only one bulk check can run at any time. The `POST /api/start` endpoint returns `409 Conflict` if a job is already running.

#### Background Job Runner (Lines 188–248)

The `runJob()` function is called **after** the HTTP response is sent (line 136: `runJob(cleanNumbers, email, emailMap || null)`). This is critical — the API responds immediately with "Started checking N numbers" while the actual scraping happens asynchronously in the background.

```javascript
async function runJob(numbers, email, emailMap) {
    // 1. Broadcast job_started
    // 2. Call checkMultipleStatus() with a progress callback
    // 3. The callback broadcasts each progress event via WebSocket
    // 4. Auto-save progress to results/progress.json
    // 5. On completion, generate all reports and broadcast job_complete
    // 6. On error, broadcast job_error
    // 7. Always close browser in finally block
}
```

The progress callback (lines 199–220) handles two key events:
- `start_item`: Updates `currentProgress` with the current registration number
- `done_item`: Pushes the result to `currentResults` and writes a progress file

---

### 6.2 `scraper.js` — Puppeteer Automation Engine

**File**: `scraper.js` (466 lines)  
**Purpose**: The core automation engine. Launches Chromium, navigates to the RTI portal, fills forms, solves CAPTCHAs, submits, and extracts results.

#### Target URL

```javascript
const TARGET_URL = 'https://rtionline.delhi.gov.in/request/status.php?lan=E';
```

This is the English-language version of the RTI status check page on the Delhi government portal.

#### Configuration Object (Lines 16–24)

```javascript
const CONFIG = {
    headless:          process.env.HEADLESS !== 'false',
    delayBetween:      parseInt(process.env.DELAY_BETWEEN_REQUESTS) || 2000,
    delayAfterSubmit:  parseInt(process.env.DELAY_AFTER_SUBMIT) || 3000,
    pageTimeout:       parseInt(process.env.PAGE_TIMEOUT) || 30000,
    captchaMaxRetries: parseInt(process.env.CAPTCHA_MAX_RETRIES) || 3,
    captchaMethod:     process.env.CAPTCHA_METHOD || 'tesseract',
    twoCaptchaKey:     process.env.TWO_CAPTCHA_API_KEY || '',
};
```

This object is created **once** at module load time and exported for use by `server.js` (to display config in the startup banner and `/api/config` endpoint).

#### Browser Management (Lines 26–61)

```javascript
let browser = null;  // Singleton browser instance

async function launchBrowser() {
    if (browser) return browser;  // Reuse if already running
    browser = await puppeteer.launch({
        headless: CONFIG.headless,
        args: [
            '--no-sandbox',               // Required for some Linux environments
            '--disable-setuid-sandbox',    // Security sandbox workaround
            '--disable-dev-shm-usage',     // Prevents /dev/shm overflow in Docker
            '--ignore-certificate-errors', // RTI site has SSL certificate issues!
            '--disable-web-security',      // Allows cross-origin requests
            '--window-size=1280,900',      // Fixed viewport size
        ],
        defaultViewport: { width: 1280, height: 900 },
        timeout: CONFIG.pageTimeout,
    });
    return browser;
}
```

**Key flags explained**:
- `--ignore-certificate-errors` is **essential** because `rtionline.delhi.gov.in` sometimes has expired or misconfigured SSL certificates
- `--no-sandbox` is needed in environments without proper sandboxing (Docker, CI)
- The browser is a **singleton** — one Chromium instance is shared across all registration number checks. Each check opens a **new tab** (`page = await b.newPage()`).

#### Form Interaction — `fillForm()` (Lines 63–88)

```javascript
async function fillForm(page, registrationNo, email) {
    await page.goto(TARGET_URL, { waitUntil: 'networkidle2', timeout: CONFIG.pageTimeout });
    await page.waitForSelector('input[name="registration_no"]', { timeout: 15000 });
    
    // Triple-click to select all existing text, then type over it
    await page.click('input[name="registration_no"]', { clickCount: 3 });
    await page.type('input[name="registration_no"]', registrationNo, { delay: 30 });
    
    await page.click('input[name="Email"]', { clickCount: 3 });
    await page.type('input[name="Email"]', email, { delay: 30 });
}
```

**Why `clickCount: 3`?** Triple-clicking selects all text in an input field. This ensures any previously entered text is replaced, which is important because the form is re-navigated for each CAPTCHA retry attempt.

**Why `delay: 30`?** Typing with a 30ms delay between keystrokes simulates human typing speed. Some government portals have JavaScript validators that trigger on `keyup` events and may not work with instant `page.evaluate()` value setting.

**Why `networkidle2`?** Waits until there are no more than 2 network connections for at least 500ms. This is important because the CAPTCHA is loaded via an AJAX call to `captcha.php` after page load.

#### CAPTCHA Solving — `solveCaptchaOnPage()` (Lines 90–159)

This is the most complex function in the scraper. It uses a **two-tier strategy**:

**Tier 1: Hidden Field Extraction (Preferred)**
```javascript
await page.waitForResponse(response => response.url().includes('captcha.php'), { timeout: 5000 });
await page.waitForSelector('input[name="div_captcha_hidden"]', { timeout: 8000 });
const hiddenCaptcha = await page.$('input[name="div_captcha_hidden"]');
captchaText = await page.evaluate(el => el.value, hiddenCaptcha);
confidence = 100;
```

The Delhi RTI portal has a **design flaw**: after the CAPTCHA is loaded via AJAX (`captcha.php`), the response includes a hidden input field `div_captcha_hidden` that contains the **plain-text CAPTCHA value**. The tool reads this value directly — no OCR needed! This gives 100% accuracy.

**Tier 2: Image OCR Fallback**
```javascript
const captchaElement = await page.$('img[src*="captcha"]');
const imageBuffer = await captchaElement.screenshot({ type: 'png' });

if (CONFIG.captchaMethod === '2captcha') {
    captchaText = await solveCaptchaWith2Captcha(imageBuffer, CONFIG.twoCaptchaKey);
} else {
    const result = await solveCaptcha(imageBuffer, attempt);
    captchaText = result.text;
}
```

If the hidden field isn't available (portal update, different page version), the tool:
1. Takes a **screenshot** of just the CAPTCHA image element
2. Sends it through the image preprocessing + OCR pipeline (see Section 10)

#### Result Extraction — `extractStatus()` (Lines 192–257)

This function runs **inside the browser context** via `page.evaluate()`:

```javascript
async function extractStatus(page) {
    return page.evaluate(() => {
        // 1. Check for error messages (red text, JavaScript alerts)
        // 2. Extract data from HTML tables (label-value pairs)
        // 3. Capture raw page text for debugging
    });
}
```

**Error detection** (Lines 210–231):
- Searches for `<font color="red">`, `<span style="color:red">`, `.error` elements
- Filters out static help text ("Data to be entered", "Field marked")
- Checks inline `<script>` tags for `alert()` calls (but filters out the static CAPTCHA validation function `chcekCapVal()`)

**Table extraction** (Lines 233–248):
- Iterates all `<table>` elements on the page
- For each row with 2+ cells, treats first cell as label and second as value
- Normalizes whitespace, strips trailing colons from labels
- Populates `result.details` as a key-value object

**Raw text capture** (Lines 250–253):
- Clones `document.body`
- Removes scripts, styles, nav, header, footer
- Captures up to 5000 characters for debugging

#### CAPTCHA Error Detection — `hasCaptchaError()` (Lines 259–272)

```javascript
async function hasCaptchaError(page) {
    const pageText = await page.evaluate(() => document.body.innerText.toLowerCase());
    return pageText.includes('verification code') ||
           pageText.includes('captcha') && pageText.includes('wrong') ||
           pageText.includes('invalid') && pageText.includes('code') ||
           pageText.includes('incorrect');
}
```

After submitting the form, this checks if the page body text contains CAPTCHA-related error messages. If so, the tool retries with a fresh CAPTCHA.

#### Single Registration Check — `checkSingleStatus()` (Lines 274–399)

The main control flow for checking one registration number:

```
for each CAPTCHA attempt (0 to MAX_RETRIES):
    1. fillForm() → navigate to page, enter reg number + email
    2. solveCaptchaOnPage() → solve CAPTCHA (hidden field or OCR)
    3. If CAPTCHA OCR failed → continue to next attempt
    4. submitForm() → click "Show" button, wait for response
    5. Check for alert dialogs → if CAPTCHA error, continue; if other error, return error
    6. hasCaptchaError() → if page shows CAPTCHA error text, continue
    7. extractStatus() → scrape status data from result page
    8. If error in extracted data → check if CAPTCHA error, else return error
    9. Return success result with details

If all attempts exhausted → return captcha_failed
```

**Alert dialog handling** (Lines 292–296):
```javascript
let alertMessage = '';
page.on('dialog', async (dialog) => {
    alertMessage = dialog.message();
    await dialog.accept();
});
```

JavaScript `alert()` dialogs would normally block Puppeteer. This handler auto-accepts them and captures the message for error checking.

#### Bulk Check — `checkMultipleStatus()` (Lines 402–457)

Processes an array of registration numbers sequentially:

```javascript
async function checkMultipleStatus(registrationNumbers, email, onProgress, emailMap) {
    await initWorker();  // Initialize Tesseract OCR (once)
    
    for (let i = 0; i < total; i++) {
        const regNo = registrationNumbers[i].trim();
        const useEmail = (emailMap && emailMap[regNo]) ? emailMap[regNo] : email;
        
        onProgress({ type: 'start_item', ... });
        const result = await checkSingleStatus(regNo, useEmail, ...);
        onProgress({ type: 'done_item', ... });
        
        // Delay between requests (respectful to government server)
        if (i < total - 1) {
            await new Promise(r => setTimeout(r, CONFIG.delayBetween));
        }
    }
}
```

**Email mapping**: If `emailMap` is provided, each registration number can use a different email address. This is useful when checking RTI applications filed by different people.

---

### 6.3 `captcha-solver.js` — OCR & Image Processing

**File**: `captcha-solver.js` (211 lines)  
**Purpose**: Image preprocessing pipeline and Tesseract.js OCR integration for CAPTCHA solving.

#### Tesseract Worker Initialization (Lines 17–45)

```javascript
let worker = null;  // Singleton OCR worker

async function initWorker() {
    if (worker) return;
    worker = await Tesseract.createWorker('eng', 1, { ... });
    await worker.setParameters({
        tessedit_char_whitelist: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
    });
}
```

**Key configuration**:
- `'eng'` — Use the English trained model (`eng.traineddata`)
- `tessedit_char_whitelist` — Only recognize alphanumeric characters (CAPTCHAs don't have special chars)
- `PSM.SINGLE_LINE` — Tell Tesseract the image contains a single line of text (not a paragraph)
- The worker is a **singleton** — initialized once and reused across all CAPTCHA solves

#### Image Preprocessing Strategies (Lines 47–109)

The tool uses **4 different preprocessing strategies**, cycling through them on each retry attempt:

**Strategy 0 — Aggressive threshold + negate** (Best for dark text on noisy background):
```
resize(400×100) → grayscale → normalize → threshold(140) → negate → sharpen(σ=1)
```

**Strategy 1 — Lighter threshold, no negate** (For lighter CAPTCHAs):
```
resize(450×110) → grayscale → normalize → threshold(120) → sharpen(σ=2)
```

**Strategy 2 — Heavy contrast boost** (For low-contrast CAPTCHAs):
```
resize(500×120) → grayscale → linear(2.0, -128) → threshold(160) → negate
```

**Strategy 3 — Median filter** (For noisy/dotted CAPTCHAs):
```
resize(400×100) → grayscale → median(3) → normalize → threshold(130) → negate → sharpen(σ=1.5)
```

The strategy is selected by `attempt % strategies.length`, so each retry uses a different approach.

**What each operation does**:
| Operation | Effect |
|---|---|
| `resize` | Enlarges the small CAPTCHA image for better OCR accuracy |
| `grayscale` | Converts to single-channel (removes color noise) |
| `normalize` | Stretches contrast to use full 0–255 range |
| `threshold(N)` | Converts to pure black & white — pixels below N become black, above become white |
| `negate` | Inverts colors (sometimes Tesseract reads white-on-black better) |
| `sharpen` | Enhances edges for clearer character boundaries |
| `linear(a, b)` | Applies `output = a * input + b` — used as a contrast boost |
| `median(N)` | Removes salt-and-pepper noise by replacing each pixel with the median of its NxN neighborhood |

#### OCR Recognition (Lines 111–130)

```javascript
async function recognizeText(imageBuffer) {
    const { data: { text, confidence } } = await worker.recognize(imageBuffer);
    let cleaned = text
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '')        // Remove spaces
        .replace(/[^a-z0-9]/g, ''); // Keep only alphanumeric
    return { text: cleaned, confidence };
}
```

The recognized text is aggressively cleaned — all spaces and special characters are stripped because CAPTCHAs are always continuous alphanumeric strings.

#### 2Captcha API Integration (Lines 164–203)

An optional paid alternative to local OCR:

```
1. Convert CAPTCHA image to base64
2. POST to http://2captcha.com/in.php with the image
3. Get a captcha ID back
4. Poll http://2captcha.com/res.php every 5 seconds (max 60 seconds)
5. Return the solved text
```

This is used when `CAPTCHA_METHOD=2captcha` in `.env`. It provides higher accuracy but costs money (~$2.99 per 1000 CAPTCHAs).

#### Debug Image Saving (Lines 141–151)

Every CAPTCHA image is saved to the `temp/` directory:
- `captcha_raw_<timestamp>.png` — Original screenshot from the browser
- `captcha_processed_<timestamp>.png` — After preprocessing

This allows you to inspect what the OCR was trying to read when debugging CAPTCHA failures.

---

### 6.4 `report-generator.js` — Multi-Format Report Engine

**File**: `report-generator.js` (333 lines)  
**Purpose**: Generates reports in 4 formats from the scraped RTI status data.

#### Result Flattening (Lines 32–47)

```javascript
function flattenResult(result) {
    const flat = {
        'Registration No': result.registrationNo || '',
        'Status': result.status || '',
        'Error': result.error || '',
    };
    // Flatten details: { "Applicant Name": "John", ... }
    if (result.details) {
        for (const [key, value] of Object.entries(result.details)) {
            flat[key] = value || '';
        }
    }
    return flat;
}
```

This converts nested result objects into flat key-value objects suitable for tables. Each detail field (Applicant Name, Date of Filing, Current Status, etc.) becomes a separate column.

#### JSON Export (Lines 49–59)

Simple `JSON.stringify()` with 2-space indentation. File is saved with a timestamp: `rti_status_2026-04-08-13-37-48.json`.

#### CSV Export (Lines 61–89)

```javascript
function saveCSV(results) {
    const flatResults = results.map(flattenResult);
    
    // Dynamically collect ALL unique headers from ALL results
    const headers = new Set();
    flatResults.forEach(r => Object.keys(r).forEach(k => headers.add(k)));
    
    // Build CSV with proper escaping
    const escapeCSV = (val) => `"${String(val || '').replace(/"/g, '""')}"`;
    
    // Write with BOM for Excel compatibility
    fs.writeFileSync(filePath, '\ufeff' + lines.join('\n'), 'utf-8');
}
```

**Key details**:
- Headers are **dynamic** — different RTI applications may return different detail fields
- CSV values are quoted and double-quote escaped
- The file starts with a **UTF-8 BOM** (`\ufeff`) so Microsoft Excel correctly recognizes it as UTF-8

#### Excel Export (Lines 91–179)

Creates a professionally styled `.xlsx` file using ExcelJS:

| Feature | Implementation |
|---|---|
| **Header styling** | Bold white text, indigo gradient fill (`#6366F1`), centered alignment |
| **Alternating row colors** | Even rows get a light purple tint (`#F8F8FF`) |
| **Status color-coding** | Green for "disposed/replied", amber for "pending", red for "error/fail" |
| **Column widths** | Auto-calculated: `max(18, headerLength + 4)` |
| **Frozen header** | The header row stays visible when scrolling |
| **Auto-filters** | Dropdown filters on every column |
| **Cell borders** | Light gray thin borders on all cells |

#### PDF Export (Lines 181–309)

Creates a styled PDF report using PDFKit:

**Header section** (lines 208–216):
- Full-width indigo banner (`#6366f1`)
- White "RTI Status Report" title in 24pt Helvetica-Bold
- Generation timestamp and total count

**Summary statistics** (lines 218–238):
- Three rounded boxes side-by-side: FOUND (green), FAILED (red), TOTAL (blue)
- Large numbers with small labels below

**Detail entries** (lines 243–289):
- Each RTI application gets a color-coded header bar (green if found, red if error)
- Registration number and status badge
- Key-value detail rows below
- Automatic page breaks when content exceeds page height

**Footer** (lines 292–302):
- Page numbers ("Page 1 of 3") centered at the bottom of every page
- Includes the source URL `rtionline.delhi.gov.in`

---

### 6.5 `cli.js` — Command-Line Interface

**File**: `cli.js` (215 lines)  
**Purpose**: Alternative to the web dashboard — runs the bulk status check directly in the terminal.

#### Argument Parsing (Lines 24–41)

Manual argument parsing (no external library like `yargs` or `commander`):

```bash
node cli.js --numbers "REG1,REG2,REG3" --email "your@email.com"
node cli.js -n "REG1,REG2" -e "email@example.com"
node cli.js --file input.txt --email "your@email.com"
node cli.js --help
```

| Flag | Short | Description |
|---|---|---|
| `--numbers` | `-n` | Comma-separated registration numbers |
| `--file` | `-f` | Path to a text file with one number per line |
| `--email` | `-e` | Email address used for RTI registration |
| `--help` | `-h` | Show help message |

#### Progress Bar (Lines 103–110)

Uses `cli-progress` to show an animated terminal progress bar:

```
███████░░░░░░░░░ | 42% | 5/12 | DRTIE/R/2024/50005 | CAPTCHA attempt 2
```

The progress bar updates on these events:
- `start_item` → "loading..."
- `solving_captcha` → "CAPTCHA attempt N"
- `captcha_solved` → 'CAPTCHA: "xxt1h5" (95%)'
- `captcha_wrong` → "CAPTCHA wrong, retrying..."
- `submitting` → "submitting..."
- `extracting` → "extracting..."
- `done_item` → "✓ Data found" or error message

#### Results Summary (Lines 170–203)

After all numbers are processed, the CLI prints:
1. A summary table (Total, Found, Failed, Time)
2. Each result with a ✓ or ✗ icon and its details
3. Automatically generates JSON, CSV, and Excel reports

---

### 6.6 `test-selectors.js` — Selector Testing Utility

**File**: `test-selectors.js` (27 lines)  
**Purpose**: A quick diagnostic script used during development to test CSS selectors on the live RTI portal.

```javascript
const puppeteer = require('puppeteer');
(async () => {
    const browser = await puppeteer.launch({...});
    const page = await browser.newPage();
    
    // Navigate to RTI status page
    // Fill in test registration number + email
    // Read the hidden CAPTCHA value
    // Type CAPTCHA and submit
    // Check if the page shows "captcha code does not match"
    
    await browser.close();
})();
```

This script was used to:
- Verify the correct CSS selectors for form fields
- Confirm that the hidden CAPTCHA value (`div_captcha_hidden`) works
- Test the submit button selector
- Check for CAPTCHA error detection

---

## 7. Frontend — Detailed Code Walkthrough

### 7.1 `index.html` — Dashboard Layout

**File**: `public/index.html` (183 lines)  
**Purpose**: The HTML structure of the web dashboard.

#### Key Sections

| Section | HTML ID | Purpose |
|---|---|---|
| Background Effects | `.bg-effects` | Animated gradient orbs and grid pattern |
| Header | `.app-header` | Logo, title, live indicator dot |
| Input Card | `#inputCard` | Registration number textarea, email input, application counter |
| Email Map Panel | `#emailMapPanel` | Per-registration email assignment (hidden by default) |
| Progress Card | `#progressCard` | Progress bar, CAPTCHA status, elapsed time, ETA, live log |
| Results Card | `#resultsCard` | Expandable result items with download buttons |
| Footer | `.footer` | Attribution and source link |

#### Typography

Uses **Google Fonts**:
- **Inter** (weights 300–900) — Primary UI font
- **JetBrains Mono** (weights 400–600) — Monospace font for registration numbers and log output

#### SVG Icons

All icons are **inline SVGs** — no icon library or font icons used. This eliminates external dependencies and allows CSS color control via `stroke="currentColor"`.

### 7.2 `styles.css` — Design System

**File**: `public/styles.css` (465 lines)  
**Purpose**: Complete design system implementing a **premium dark UI with glassmorphism effects**.

#### Design Tokens (CSS Custom Properties)

```css
:root {
    /* Color Palette */
    --bg:           #06070f;                        /* Near-black background */
    --bg-card:      rgba(13, 14, 30, 0.75);         /* Semi-transparent card bg */
    --indigo:       #6366f1;                        /* Primary brand color */
    --violet:       #8b5cf6;                        /* Secondary accent */
    --emerald:      #34d399;                        /* Success green */
    --rose:         #fb7185;                        /* Error/danger red */
    --amber:        #fbbf24;                        /* Warning yellow */
    --cyan:         #22d3ee;                        /* CAPTCHA status color */
    
    /* Typography */
    --ff:   'Inter', system-ui, sans-serif;          /* Primary font */
    --mono: 'JetBrains Mono', monospace;            /* Code/mono font */
    
    /* Spacing Scale (4px base) */
    --sp-1: 4px; --sp-2: 8px; ... --sp-12: 48px;
    
    /* Border Radius */
    --r-sm: 8px; --r-md: 12px; --r-lg: 16px; --r-xl: 20px;
    
    /* Transitions */
    --ease: cubic-bezier(0.4, 0, 0.2, 1);          /* Material-style easing */
    --t-fast: 120ms; --t-base: 220ms; --t-slow: 400ms;
}
```

#### Visual Effects

| Effect | CSS Technique | Purpose |
|---|---|---|
| **Glassmorphism** | `backdrop-filter: blur(24px)` on cards | Semi-transparent cards with frosted glass effect |
| **Animated orbs** | 3 `div.bg-orb` with `radial-gradient` + `@keyframes` | Floating colored background blobs (indigo, purple, cyan) |
| **Grid overlay** | `background-image: linear-gradient(...)` with `mask-image` | Subtle grid pattern fading from top |
| **Card entrance** | `@keyframes cardIn` | Cards fade-up on appearance |
| **Logo hover** | `@keyframes logoHover` | Logo gently bobs up and down |
| **Live dot pulse** | `@keyframes pulse` | Green dot pulses in the header |
| **Progress shimmer** | `@keyframes shimmer` | Progress bar gradient sweeps continuously |
| **Toast animations** | `@keyframes toastIn/toastOut` | Notifications slide up and fade out |

#### Responsive Design

```css
@media (max-width: 640px) {
    .form-double { grid-template-columns: 1fr; }
    .progress-info { grid-template-columns: 1fr; }
    .download-bar { flex-direction: column; }
}
```

On mobile (<640px):
- Two-column layouts collapse to single column
- Download buttons stack vertically
- Header stacks vertically
- Card padding reduces

### 7.3 `app.js` — Frontend Application Logic

**File**: `public/app.js` (480 lines)  
**Purpose**: Handles WebSocket communication, API calls, and UI rendering.

#### State Management (Lines 9–17)

```javascript
let ws = null;              // WebSocket connection
let isRunning = false;      // Is a job currently running?
let results = [];           // Array of completed results
let reportFiles = {};       // URLs to downloadable report files
let jobStartTime = 0;       // For elapsed time calculation
let elapsedTimer = null;    // setInterval ID for elapsed time display
let totalToCheck = 0;       // Total number of registrations in current job
let emailMapMode = false;   // Is per-registration email mode active?
```

#### WebSocket Connection (Lines 131–150)

```javascript
function connectWS() {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${protocol}://${location.host}`);
    
    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleWSMessage(data);
    };
    
    ws.onclose = () => {
        setTimeout(connectWS, 3000);  // Auto-reconnect after 3 seconds
    };
}
```

- Automatically detects HTTP vs HTTPS and uses `ws://` or `wss://` accordingly
- **Auto-reconnects** on disconnection with a 3-second delay
- Established immediately on page load (`connectWS()` called at line 479)

#### Email Map Feature (Lines 58–120)

The email map feature allows assigning different email addresses to different registration numbers:

1. **Toggle** (`toggleEmailMode()`) — Shows/hides the email mapping panel
2. **Refresh** (`refreshEmailMapEntries()`) — Creates a row for each registration number with an email input
3. **Build** (`buildEmailMap()`) — Collects all filled email inputs into a `{ regNo: email }` object
4. **Preservation** — When refreshing entries, existing email values are preserved

#### Start Job Flow (Lines 272–344)

```
1. Parse registration numbers from textarea
2. Validate email (or emailMap)
3. Connect WebSocket if not connected
4. Reset UI (clear results, logs, progress)
5. Show progress card and results card
6. Disable start button, show spinner
7. POST /api/start with { registrationNumbers, email, emailMap? }
8. If error → show toast, re-enable button
```

#### Download Mechanism (Lines 419–454)

```javascript
async function downloadFile(type) {
    let url = reportFiles[type];
    
    if (!url) {
        // Generate reports on-the-fly
        const res = await fetch('/api/generate-report', { method: 'POST' });
        const data = await res.json();
        reportFiles = data.files;
        url = data.files[type];
    }
    
    // Use hidden iframe to trigger download
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    setTimeout(() => iframe.remove(), 30000);
}
```

**Why an iframe instead of `window.open()` or `<a>` click?** The server responds with `Content-Disposition: attachment`, so the iframe approach:
- Doesn't open a new tab/window
- Doesn't navigate the current page away
- Works reliably across all browsers

#### XSS Prevention (Lines 470–476)

```javascript
function esc(str) {
    if (!str) return '';
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
}
```

All user-provided and server-provided strings are escaped before being inserted into HTML via `innerHTML`. This prevents Cross-Site Scripting (XSS) attacks from malicious data in RTI results.

---

## 8. API Endpoints Reference

| Method | Endpoint | Request Body | Response | Description |
|---|---|---|---|---|
| `GET` | `/api/status` | — | `{ running, progress, resultsCount }` | Check if a job is currently running |
| `POST` | `/api/start` | `{ registrationNumbers: string[], email: string, emailMap?: object }` | `{ message, total }` | Start a new bulk status check job |
| `POST` | `/api/stop` | — | `{ message }` | Stop the currently running job |
| `GET` | `/api/results` | — | `Array<Result>` | Get current results array |
| `POST` | `/api/generate-report` | — | `{ message, files: { json, csv, excel, pdf } }` | Generate reports from current results |
| `GET` | `/api/download/:filename` | — | File download | Download a report file |
| `GET` | `/api/config` | — | `{ headless, captchaMethod, ... }` | Get current configuration |

### Error Responses

| Status | When | Example |
|---|---|---|
| `400` | Invalid input | `{ error: "Please provide an array of registration numbers." }` |
| `404` | File not found | `{ error: "File not found." }` |
| `409` | Job already running | `{ error: "A job is already running." }` |
| `500` | Server error | `{ error: "Report generation failed: ..." }` |

---

## 9. WebSocket Protocol

The WebSocket connection is established at `ws://localhost:3000` (or `wss://` for HTTPS).

### Message Types (Server → Client)

All messages are JSON objects with a `type` field:

| Type | When | Additional Fields | Description |
|---|---|---|---|
| `job_started` | Job begins | `total`, `email` | Number of items to process, masked email |
| `start_item` | Before each item | `index`, `total`, `registrationNo` | Processing started for this registration |
| `solving_captcha` | During CAPTCHA | `attempt`, `index`, `total`, `registrationNo` | CAPTCHA solve attempt number |
| `captcha_solved` | CAPTCHA success | `text`, `confidence`, `attempt` | Recognized text and confidence % |
| `captcha_wrong` | CAPTCHA failed validation | `attempt`, `message` | Server rejected the CAPTCHA answer |
| `captcha_failed` | OCR failed | `text` | OCR couldn't read the image at all |
| `submitting` | Form submitted | — | Waiting for server response |
| `extracting` | Scraping result | — | Extracting data from result page |
| `done_item` | Item complete | `result`, `elapsed`, `index`, `total` | Full result object for this item |
| `job_complete` | All done | `total`, `succeeded`, `failed`, `totalTime`, `files` | Summary + download links |
| `job_error` | Fatal error | `error` | Error message |
| `stopped` | User stopped | `message` | Job was manually stopped |

---

## 10. CAPTCHA Solving Pipeline — Deep Dive

```
┌─────────────────────────────────────────────────────────────┐
│                    CAPTCHA ENCOUNTER                         │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
                  ┌────────────────┐
                  │  Wait for AJAX │  (captcha.php response)
                  │  response      │
                  └───────┬────────┘
                          │
                          ▼
              ┌───────────────────────┐
              │ Hidden field exists?  │  input[name="div_captcha_hidden"]
              └───────┬───────┬───────┘
                 YES  │       │  NO
                      ▼       ▼
            ┌──────────┐  ┌──────────────────────┐
            │ Read     │  │ Screenshot CAPTCHA   │
            │ value    │  │ img element          │
            │ directly │  └──────────┬───────────┘
            │          │             │
            │ conf=100%│             ▼
            └────┬─────┘  ┌──────────────────────┐
                 │        │ CAPTCHA_METHOD?       │
                 │        └───┬──────────┬────────┘
                 │     tesseract│      2captcha│
                 │            ▼              ▼
                 │  ┌──────────────┐  ┌──────────────┐
                 │  │ Preprocess   │  │ Send to      │
                 │  │ (4 strategies│  │ 2Captcha API │
                 │  │  cycling by  │  │ (poll result)│
                 │  │  attempt #)  │  └──────┬───────┘
                 │  └──────┬───────┘         │
                 │         ▼                 │
                 │  ┌──────────────┐         │
                 │  │ Tesseract    │         │
                 │  │ OCR          │         │
                 │  │ recognize()  │         │
                 │  └──────┬───────┘         │
                 │         ▼                 │
                 │  ┌──────────────┐         │
                 │  │ Clean text   │         │
                 │  │ lowercase    │         │
                 │  │ strip spaces │         │
                 │  └──────┬───────┘         │
                 │         │                 │
                 ▼         ▼                 ▼
            ┌────────────────────────────────────┐
            │ Length >= 3 characters?             │
            └────┬──────────────────────┬────────┘
                 │ YES                  │ NO
                 ▼                      ▼
            ┌──────────┐         ┌──────────────┐
            │ Type     │         │ Return       │
            │ into     │         │ solved=false │
            │ input    │         │ (retry)      │
            │ field    │         └──────────────┘
            └──────────┘
```

### Preprocessing Strategy Details

Each retry attempt uses a different strategy (attempt `n` uses strategy `n % 4`):

| Attempt | Strategy | Resize | Operations | Best For |
|---|---|---|---|---|
| 0 | Aggressive | 400×100 | gray → norm → thresh(140) → negate → sharpen(1) | Dark text, noisy background |
| 1 | Light | 450×110 | gray → norm → thresh(120) → sharpen(2) | Light, clear CAPTCHAs |
| 2 | Contrast | 500×120 | gray → linear(2.0, -128) → thresh(160) → negate | Low contrast, faded text |
| 3 | Median | 400×100 | gray → median(3) → norm → thresh(130) → negate → sharpen(1.5) | Dotted/speckled noise |

---

## 11. Data Flow: End-to-End Request Lifecycle

### Web Dashboard Flow

```
User enters data in browser
        │
        ▼
[Browser] POST /api/start
   { registrationNumbers: [...], email: "...", emailMap: {...} }
        │
        ▼
[server.js] Validates input, stores state
   Responds immediately: { message: "Started checking 5 numbers" }
   Calls runJob() asynchronously (non-blocking)
        │
        ▼
[server.js → scraper.js] checkMultipleStatus()
   Initializes Tesseract OCR worker
        │
        ▼
   FOR EACH registration number:
        │
        ├──▶ [scraper.js] checkSingleStatus(regNo, email)
        │         │
        │         ├──▶ launchBrowser() (singleton)
        │         ├──▶ page = browser.newPage()
        │         │
        │         │    FOR EACH CAPTCHA attempt:
        │         │         │
        │         │         ├──▶ fillForm(page, regNo, email)
        │         │         │         └── page.goto(TARGET_URL)
        │         │         │         └── type registration number
        │         │         │         └── type email
        │         │         │
        │         │         ├──▶ solveCaptchaOnPage(page, attempt)
        │         │         │         └── Try hidden field first
        │         │         │         └── Fallback: screenshot → preprocess → OCR
        │         │         │
        │         │         ├──▶ submitForm(page)
        │         │         │         └── Click "Show" button
        │         │         │         └── Wait for page load
        │         │         │
        │         │         ├──▶ Check for alerts, CAPTCHA errors
        │         │         │         └── If CAPTCHA wrong → continue (retry)
        │         │         │
        │         │         └──▶ extractStatus(page)
        │         │                   └── Parse tables
        │         │                   └── Return details
        │         │
        │         └──▶ page.close()
        │
        ├──▶ [server.js] broadcast(progress) via WebSocket
        │         │
        │         └──▶ [Browser app.js] handleWSMessage(data)
        │                   └── Update progress bar
        │                   └── Update CAPTCHA status
        │                   └── Add result card to DOM
        │                   └── Update ETA
        │
        ├──▶ [server.js] Save progress.json (auto-save)
        │
        └──▶ Delay CONFIG.delayBetween ms

   AFTER ALL NUMBERS:
        │
        ▼
[server.js → report-generator.js] generateAllReports(results)
   Generates: JSON, CSV, XLSX, PDF
        │
        ▼
[server.js] broadcast({ type: 'job_complete', files: {...} })
        │
        ▼
[Browser app.js] Shows download buttons
   User clicks → hidden iframe → /api/download/:filename → file download
```

---

## 12. Report Output Formats

All reports are saved in the `results/` directory with timestamped filenames.

### JSON (`rti_status_YYYY-MM-DD-HH-MM-SS.json`)

```json
[
  {
    "registrationNo": "DRTIE/R/2024/50001",
    "status": "found",
    "error": "",
    "details": {
      "Applicant Name": "Rajesh Kumar",
      "Date of Filing": "15-03-2024",
      "Current Status": "Request Disposed of",
      "PIO Name": "Sh. Anil Sharma",
      "Date Of Disposal": "10-04-2024"
    },
    "rawText": "...",
    "processingTime": "12.5s"
  }
]
```

### CSV (`rti_status_YYYY-MM-DD-HH-MM-SS.csv`)

```csv
"Registration No","Status","Error","Applicant Name","Date of Filing","Current Status",...
"DRTIE/R/2024/50001","found","","Rajesh Kumar","15-03-2024","Request Disposed of",...
```

- UTF-8 with BOM for Excel compatibility
- All values double-quoted
- Dynamic columns based on extracted detail fields

### Excel (`rti_status_YYYY-MM-DD-HH-MM-SS.xlsx`)

Professional styled workbook with:
- Indigo gradient header row with white bold text
- Alternating row colors (white / light purple)
- Status cells color-coded: green (disposed), amber (pending), red (error)
- Auto-filters on every column
- Frozen header row
- Thin gray borders

### PDF (`rti_status_YYYY-MM-DD-HH-MM-SS.pdf`)

A4 document with:
- Indigo banner header with title, date, and total count
- Three colored summary boxes (Found / Failed / Total)
- Color-coded entry headers (green or red bar per registration)
- Key-value detail rows
- Paginated with page numbers in footer

---

## 13. Target Website Analysis (`page.html`)

The `page.html` file is a saved copy of the actual Delhi RTI portal status page. Here's what the tool needs to interact with:

### Form Fields

| Field | Selector | Type | Purpose |
|---|---|---|---|
| Registration No | `input[name="registration_no"]` | text | RTI registration number (e.g., DRTIE/R/2024/50001) |
| Email | `input[name="Email"]` | password | Email used during RTI filing (hidden for privacy) |
| CAPTCHA Display | `input[name="div_captcha"]` | text (readonly) | Visual CAPTCHA display with distortion background |
| CAPTCHA Hidden | `input[name="div_captcha_hidden"]` | hidden | **Plain-text CAPTCHA value** (security flaw exploited by this tool) |
| CAPTCHA Input | `input[name="6_letters_code"]` | text | Where user enters CAPTCHA answer |
| Submit | `input[name="Submit"]` | submit | "Show" button to submit the form |

### CAPTCHA Mechanism

The portal loads its CAPTCHA via AJAX:

```javascript
// On page load:
window.onload = audioCaptcha;  // calls captcha.php

function audioCaptcha() {
    var req = getXMLHTTP();
    req.open("GET", "../captcha.php", true);
    // Response HTML is injected into #captcha div
    // It includes both the visual display AND the hidden field
}
```

The response from `captcha.php` includes:
```html
<input type="text" name="div_captcha" value="gqzde0" readonly>
<input type="hidden" name="div_captcha_hidden" value="gqzde0">
```

Both contain the same value — the hidden field is readable by JavaScript, making the CAPTCHA trivially solvable.

### Client-Side Validation

The portal has a client-side CAPTCHA check:
```javascript
function chcekCapVal() {
    if (document.getElementById('capVal').value != document.getElementById('6_letters_code').value) {
        alert("Captcha code does not match");
        return false;
    }
}
```

This is called `onblur` of the CAPTCHA input field. The tool bypasses this by reading the correct value directly from the hidden field.

---

## 14. Installation & Setup Guide

### Prerequisites

| Requirement | Minimum Version | Purpose |
|---|---|---|
| **Node.js** | v18.0.0+ | JavaScript runtime |
| **npm** | v8+ (comes with Node.js) | Package manager |
| **Internet** | Required | Access RTI portal + download Chromium |
| **Disk Space** | ~300 MB | Chromium (~170MB) + node_modules (~120MB) |
| **RAM** | 2 GB+ recommended | Chromium browser is memory-intensive |

### Installation Steps

```bash
# 1. Navigate to the project directory
cd "d:\RTI Tool"

# 2. Install all dependencies
npm install
# This downloads: puppeteer + Chromium, tesseract.js, sharp, express, etc.
# Takes 2-5 minutes depending on internet speed.

# 3. Configure environment (optional)
# Edit .env to customize settings

# 4. Start the web server
npm start
# Or: node server.js

# 5. Open the dashboard
# Navigate to http://localhost:3000 in your browser
```

### npm Scripts

| Command | Script | Description |
|---|---|---|
| `npm start` | `node server.js` | Start the web server |
| `npm run dev` | `node server.js` | Same as start (development) |
| `npm run cli` | `node cli.js` | Run CLI mode (needs additional arguments) |
| `npm test` | `echo "No tests yet"` | Placeholder (no tests implemented) |

---

## 15. Troubleshooting & Common Issues

### CAPTCHA Issues

| Problem | Cause | Solution |
|---|---|---|
| CAPTCHA always fails | OCR can't read the image | 1. Set `HEADLESS=false` to see the browser. 2. Check `temp/` folder for debug images. 3. Try `CAPTCHA_METHOD=2captcha` for higher accuracy. |
| "CAPTCHA input field not found" | Selector changed on portal | Check `page.html` reference and update selector in `scraper.js` line 151 |
| "No captcha image" | AJAX didn't load CAPTCHA | Increase wait time or check network |

### Browser Issues

| Problem | Cause | Solution |
|---|---|---|
| "Chromium not found" | Puppeteer didn't download Chromium | Run `npx puppeteer browsers install chrome` |
| Browser crashes | Insufficient memory | Close other applications, increase available RAM |
| Certificate errors | RTI portal SSL issues | Already handled by `--ignore-certificate-errors` flag |
| "Navigation timeout" | Slow internet or server | Increase `PAGE_TIMEOUT` in `.env` |

### Server Issues

| Problem | Cause | Solution |
|---|---|---|
| "Port in use" | Another process on port 3000 | Change `PORT` in `.env` or kill the other process |
| WebSocket disconnects | Browser tab inactive | Auto-reconnects after 3 seconds |
| "A job is already running" | Previous job didn't finish | Wait for it to complete or restart the server |

### Report Issues

| Problem | Cause | Solution |
|---|---|---|
| CSV looks broken in Excel | Missing BOM or encoding | File already includes BOM; open with "Import" → UTF-8 |
| PDF has overlapping text | Very long detail values | Known limitation; text wraps but layout may shift |
| Excel won't open | Corrupted file | Re-generate the report via `POST /api/generate-report` |

---

## 16. Security Considerations

| Area | Risk | Mitigation |
|---|---|---|
| **Path Traversal** | Malicious filenames in download URL | `path.basename()` strips directory components |
| **XSS** | Malicious data in RTI responses rendered in dashboard | `esc()` function escapes all dynamic content |
| **Email Exposure** | User emails visible in WebSocket broadcasts | Emails are masked: `ra***@gmail.com` |
| **Rate Limiting** | Overloading government server | `DELAY_BETWEEN_REQUESTS` enforces 2-second gaps |
| **SSL Issues** | MITM attacks possible | `--ignore-certificate-errors` is necessary but reduces security |
| **2Captcha Key** | API key exposure in `.env` | `.env` should be in `.gitignore` (not committed to version control) |
| **Single Job Lock** | Prevent concurrent abuse | `isRunning` flag prevents multiple simultaneous jobs |

---

> **End of Documentation**  
> *RTI Status Checker v1.0.0 — Built with Node.js, Puppeteer, Tesseract.js, Express, and WebSocket*
