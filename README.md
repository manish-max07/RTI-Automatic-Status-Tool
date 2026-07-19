# 🔍 RTI Status Checker

**Automated Bulk RTI Application Status Lookup Tool**  
*For Delhi RTI Online Portal (rtionline.delhi.gov.in)*

---

## 📋 Overview

This tool automates the process of checking multiple RTI (Right to Information) application statuses on the official Delhi RTI Online portal. It includes:

- **Automatic CAPTCHA Solving** using Tesseract.js OCR (no human intervention)
- **Browser Automation** via Puppeteer (headless or headed mode)
- **Web Dashboard** with real-time progress & live log
- **CLI Mode** with progress bars & colored output
- **Report Generation** in JSON, CSV, and Excel formats

> 🎓 *This project was developed as part of an approved educational initiative for demonstrating intelligent automation on government portals.*

---

## 🛠️ Tech Stack

| Component | Technology |
|---|---|
| Browser Automation | Puppeteer |
| CAPTCHA Solving | Tesseract.js + Sharp (image preprocessing) |
| Web Server | Express.js |
| Real-time Updates | WebSocket (ws) |
| Report Generation | ExcelJS |
| CLI Interface | chalk, cli-progress |
| Configuration | dotenv |

---

## 📁 Project Structure

```
RTI-Tool/
├── package.json
├── .env.example           # Configuration template (copy to .env)
├── .gitignore
├── README.md
│
├── backend/               # All server-side / Node.js code
│   ├── server.js          # Express + WebSocket server
│   ├── scraper.js         # Puppeteer browser automation
│   ├── captcha-solver.js  # Tesseract OCR CAPTCHA solver
│   ├── report-generator.js# JSON / CSV / Excel / PDF reports
│   ├── cli.js             # Command-line interface
│   └── eng.traineddata    # Tesseract English language model
│
├── frontend/              # Web dashboard (served at localhost:3000)
│   ├── index.html
│   ├── styles.css
│   └── app.js
│
├── docs/                  # Documentation
│   └── DOCUMENTATION.md
│
├── tests/                 # Debug / test files
│   ├── test-selectors.js
│   └── page.html
│
├── results/               # Generated reports — gitignored (auto-created)
├── temp/                  # CAPTCHA debug images — gitignored (auto-created)
└── logs/                  # Log files — gitignored (auto-created)
```

---

## 🚀 Setup & Installation

### Prerequisites
- **Node.js** v18 or higher
- **npm** (comes with Node.js)
- Internet connection (to download Chromium and access RTI portal)

### Install

```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/rti-status-checker.git
cd rti-status-checker

# Install all dependencies (includes Puppeteer + Chromium)
npm install

# Set up configuration
cp .env.example .env
# Edit .env with your preferred settings
```

This will automatically download ~170MB Chromium browser needed by Puppeteer.

---

## ▶️ Usage

### Option 1: Web Dashboard (Recommended)

```bash
npm start
```

Then open **http://localhost:3000** in your browser.

1. Paste your RTI Registration Numbers (one per line)
2. Enter your Email ID
3. Click **"Start Bulk Check"**
4. Watch real-time progress, CAPTCHA solving, and results
5. Download reports in JSON/CSV/Excel

### Option 2: Command-Line Interface

```bash
# Comma-separated numbers
node backend/cli.js --numbers "DRTIE/R/2024/50001,DRTIE/R/2024/50002" --email "your@email.com"

# From a text file (one number per line)
node backend/cli.js --file input.txt --email "your@email.com"
```

---

## ⚙️ Configuration (.env)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Web server port |
| `HEADLESS` | `true` | Set `false` to see browser window |
| `CAPTCHA_METHOD` | `tesseract` | `tesseract` (free, local) or `2captcha` (paid API) |
| `CAPTCHA_MAX_RETRIES` | `3` | CAPTCHA solve attempts per request |
| `DELAY_BETWEEN_REQUESTS` | `2000` | Delay between each RTI check (ms) |
| `DELAY_AFTER_SUBMIT` | `3000` | Wait time after form submit (ms) |
| `PAGE_TIMEOUT` | `30000` | Max page load timeout (ms) |
| `TWO_CAPTCHA_API_KEY` | — | Only needed if CAPTCHA_METHOD=2captcha |
| `RESULTS_DIR` | `./results` | Output directory for reports |

### Debug Mode (See Browser)

```bash
# Edit .env
HEADLESS=false
```

---

## 🧠 How CAPTCHA Solving Works

1. **Screenshot** — Puppeteer takes a screenshot of just the CAPTCHA image element
2. **Preprocessing** — Sharp applies one of 4 image processing strategies:
   - Grayscale → Normalize → Threshold → Negate → Sharpen
   - Grayscale → Normalize → Light Threshold → Sharpen
   - Grayscale → Heavy Contrast Boost → Threshold → Negate
   - Grayscale → Median Filter (noise removal) → Threshold → Negate → Sharpen
3. **OCR** — Tesseract.js recognizes the processed image as single-line alphanumeric text
4. **Retry** — If CAPTCHA is wrong, a fresh CAPTCHA is loaded and a different preprocessing strategy is tried
5. **Fallback** — After all retries fail, the entry is logged as `captcha_failed` and processing continues

---

## 📊 Output Formats

### JSON (`results/rti_status_YYYY-MM-DD.json`)
```json
[
  {
    "registrationNo": "DRTIE/R/2024/50001",
    "status": "found",
    "details": {
      "Applicant Name": "John Doe",
      "Date of Filing": "15-03-2024",
      "Current Status": "Request Disposed of",
      "PIO Name": "..."
    }
  }
]
```

### CSV & Excel
Both contain flattened, tabular data with all detail fields as columns. Excel files include:
- Color-coded headers
- Status highlighting (green = disposed, amber = pending, red = error)
- Auto-filters
- Frozen header row

---

## 🔧 Troubleshooting

| Issue | Solution |
|---|---|
| CAPTCHA always fails | Try `HEADLESS=false` to see what CAPTCHA looks like. Check `temp/` folder for debug images. |
| Page timeout | Increase `PAGE_TIMEOUT` in `.env`. Check internet connection. |
| Certificate errors | Already handled — Puppeteer ignores cert errors by default. |
| Chromium not found | Run `npx puppeteer browsers install chrome` |
| Port in use | Change `PORT` in `.env` |

---

## 📝 Notes

- The tool introduces delays between requests to be respectful to the government server
- CAPTCHA solving accuracy depends on CAPTCHA complexity; Tesseract.js works best with simple text CAPTCHAs
- For higher accuracy, consider using 2Captcha API (set `CAPTCHA_METHOD=2captcha` and provide API key)
- All results are auto-saved to `results/progress.json` during processing for crash recovery

---

## 📄 License

ISC — For educational and personal use only.
