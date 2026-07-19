/**
 * ============================================
 *  CAPTCHA SOLVER MODULE
 *  Handles automatic CAPTCHA recognition using
 *  Tesseract.js OCR with image preprocessing
 * ============================================
 */

const Tesseract = require('tesseract.js');
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const TEMP_DIR = path.join(__dirname, '..', 'temp');
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });

// ── Tesseract Worker Pool ──────────────────────────
let worker = null;

/**
 * Initialize the Tesseract OCR worker (loads model once).
 */
async function initWorker() {
    if (worker) return;
    console.log('  🧠 Initializing Tesseract OCR engine...');
    worker = await Tesseract.createWorker('eng', 1, {
        langPath: __dirname, // eng.traineddata lives alongside this file in backend/
        // logger: m => process.stdout.write(`\r  OCR: ${m.status} ${(m.progress * 100).toFixed(0)}%`)
    });
    // Configure for CAPTCHA-style text: single line, alphanumeric
    await worker.setParameters({
        tessedit_char_whitelist: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
    });
    console.log('  ✅ Tesseract OCR engine ready.');
}

/**
 * Terminate Tesseract worker (cleanup).
 */
async function terminateWorker() {
    if (worker) {
        await worker.terminate();
        worker = null;
    }
}

// ── Image Preprocessing Pipeline ──────────────────
/**
 * Preprocess the CAPTCHA image for better OCR accuracy.
 * Pipeline: resize → grayscale → normalize → threshold → invert → sharpen
 *
 * @param {Buffer} imageBuffer - Raw CAPTCHA image bytes
 * @param {number} attempt - Attempt number (varies preprocessing strategy)
 * @returns {Buffer} Preprocessed image buffer
 */
async function preprocessImage(imageBuffer, attempt = 0) {
    const strategies = [
        // Strategy 0: Aggressive threshold + negate (works best for dark text on noisy bg)
        async (buf) => {
            return sharp(buf)
                .resize({ width: 400, height: 100, fit: 'fill' })
                .grayscale()
                .normalize()
                .threshold(140)
                .negate()
                .sharpen({ sigma: 1 })
                .png()
                .toBuffer();
        },
        // Strategy 1: Lighter threshold, no negate
        async (buf) => {
            return sharp(buf)
                .resize({ width: 450, height: 110, fit: 'fill' })
                .grayscale()
                .normalize()
                .threshold(120)
                .sharpen({ sigma: 2 })
                .png()
                .toBuffer();
        },
        // Strategy 2: Heavy contrast boost
        async (buf) => {
            return sharp(buf)
                .resize({ width: 500, height: 120, fit: 'fill' })
                .grayscale()
                .linear(2.0, -128)  // contrast boost
                .threshold(160)
                .negate()
                .png()
                .toBuffer();
        },
        // Strategy 3: Median filter + threshold
        async (buf) => {
            return sharp(buf)
                .resize({ width: 400, height: 100, fit: 'fill' })
                .grayscale()
                .median(3)
                .normalize()
                .threshold(130)
                .negate()
                .sharpen({ sigma: 1.5 })
                .png()
                .toBuffer();
        },
    ];

    const strategyIndex = attempt % strategies.length;
    return strategies[strategyIndex](imageBuffer);
}

// ── OCR Recognition ───────────────────────────────
/**
 * Recognize text from a preprocessed image using Tesseract.
 *
 * @param {Buffer} imageBuffer - Preprocessed image buffer
 * @returns {string} Recognized text (cleaned)
 */
async function recognizeText(imageBuffer) {
    await initWorker();
    const { data: { text, confidence } } = await worker.recognize(imageBuffer);

    // Clean the recognized text
    let cleaned = text
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '')      // Remove all spaces
        .replace(/[^a-z0-9]/g, ''); // Keep only alphanumeric

    return { text: cleaned, confidence };
}

// ── Main CAPTCHA Solver ───────────────────────────
/**
 * Solve a CAPTCHA from raw image bytes.
 * Tries multiple preprocessing strategies for robustness.
 *
 * @param {Buffer} imageBuffer - Raw CAPTCHA screenshot bytes
 * @param {number} attempt - Which attempt number (0-indexed)
 * @returns {{ text: string, confidence: number }}
 */
async function solveCaptcha(imageBuffer, attempt = 0) {
    // Save raw image for debugging
    const rawPath = path.join(TEMP_DIR, `captcha_raw_${Date.now()}.png`);
    fs.writeFileSync(rawPath, imageBuffer);

    // Preprocess
    const processed = await preprocessImage(imageBuffer, attempt);

    // Save processed image for debugging
    const processedPath = path.join(TEMP_DIR, `captcha_processed_${Date.now()}.png`);
    fs.writeFileSync(processedPath, processed);

    // Recognize
    const result = await recognizeText(processed);

    return {
        text: result.text,
        confidence: result.confidence,
        rawPath,
        processedPath,
    };
}

// ── 2Captcha Integration (Optional) ──────────────
/**
 * Solve CAPTCHA using 2Captcha API service.
 * Requires a valid API key in .env
 *
 * @param {Buffer} imageBuffer - Raw CAPTCHA image bytes
 * @param {string} apiKey - 2Captcha API key
 * @returns {string} Solved CAPTCHA text
 */
async function solveCaptchaWith2Captcha(imageBuffer, apiKey) {
    // Dynamic import of node-fetch for the API call
    const base64Image = imageBuffer.toString('base64');

    // Step 1: Submit CAPTCHA
    const submitUrl = `http://2captcha.com/in.php?key=${apiKey}&method=base64&body=${encodeURIComponent(base64Image)}&json=1`;
    const submitRes = await fetch(submitUrl);
    const submitData = await submitRes.json();

    if (submitData.status !== 1) {
        throw new Error(`2Captcha submit failed: ${submitData.request}`);
    }

    const captchaId = submitData.request;

    // Step 2: Poll for result (max 60 seconds)
    for (let i = 0; i < 12; i++) {
        await new Promise(r => setTimeout(r, 5000));
        const resultUrl = `http://2captcha.com/res.php?key=${apiKey}&action=get&id=${captchaId}&json=1`;
        const resultRes = await fetch(resultUrl);
        const resultData = await resultRes.json();

        if (resultData.status === 1) {
            return resultData.request;
        }
        if (resultData.request !== 'CAPCHA_NOT_READY') {
            throw new Error(`2Captcha error: ${resultData.request}`);
        }
    }
    throw new Error('2Captcha timeout');
}

module.exports = {
    solveCaptcha,
    solveCaptchaWith2Captcha,
    initWorker,
    terminateWorker,
};
