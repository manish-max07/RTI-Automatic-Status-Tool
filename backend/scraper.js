/**
 * ============================================
 *  RTI SCRAPER MODULE
 *  Puppeteer-based automation for checking RTI
 *  application status on rtionline.delhi.gov.in
 * ============================================
 */

const puppeteer = require('puppeteer');
const path = require('path');
const { solveCaptcha, solveCaptchaWith2Captcha, initWorker, terminateWorker } = require('./captcha-solver');

const TARGET_URL = 'https://rtionline.delhi.gov.in/request/status.php?lan=E';

// ── Configuration ─────────────────────────────────
const CONFIG = {
    headless:            process.env.HEADLESS !== 'false',
    delayBetween:        parseInt(process.env.DELAY_BETWEEN_REQUESTS) || 2000,
    delayAfterSubmit:    parseInt(process.env.DELAY_AFTER_SUBMIT) || 3000,
    pageTimeout:         parseInt(process.env.PAGE_TIMEOUT) || 30000,
    captchaMaxRetries:   parseInt(process.env.CAPTCHA_MAX_RETRIES) || 3,
    captchaMethod:       process.env.CAPTCHA_METHOD || 'tesseract',
    twoCaptchaKey:       process.env.TWO_CAPTCHA_API_KEY || '',
};

// ── Browser Management ────────────────────────────
let browser = null;

/**
 * Launch the Puppeteer browser instance.
 */
async function launchBrowser() {
    if (browser) return browser;
    console.log(`  🌐 Launching browser (headless: ${CONFIG.headless})...`);
    browser = await puppeteer.launch({
        headless: CONFIG.headless,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--ignore-certificate-errors',     // RTI site has cert issues
            '--disable-web-security',
            '--window-size=1280,900',
        ],
        defaultViewport: { width: 1280, height: 900 },
        timeout: CONFIG.pageTimeout,
    });
    console.log('  ✅ Browser launched.');
    return browser;
}

/**
 * Close the browser and OCR worker.
 */
async function closeBrowser() {
    if (browser) {
        await browser.close();
        browser = null;
    }
    await terminateWorker();
}

// ── Form Interaction ──────────────────────────────
/**
 * Navigate to the RTI status page and fill the form.
 *
 * @param {import('puppeteer').Page} page
 * @param {string} registrationNo
 * @param {string} email
 */
async function fillForm(page, registrationNo, email) {
    // Navigate to status page
    await page.goto(TARGET_URL, {
        waitUntil: 'networkidle2',
        timeout: CONFIG.pageTimeout,
    });

    // Wait for the form to be visible
    await page.waitForSelector('input[name="registration_no"]', { timeout: 15000 });

    // Clear and fill Registration Number
    await page.click('input[name="registration_no"]', { clickCount: 3 });
    await page.type('input[name="registration_no"]', registrationNo, { delay: 30 });

    // Clear and fill Email
    await page.click('input[name="Email"]', { clickCount: 3 });
    await page.type('input[name="Email"]', email, { delay: 30 });
}

// ── CAPTCHA Handling ──────────────────────────────
/**
 * Solve the CAPTCHA by reading the hidden value (new portal update)
 * or fallback to OCR (old behavior).
 *
 * @param {import('puppeteer').Page} page
 * @param {number} attempt - Current attempt number
 * @returns {{ solved: boolean, text: string, confidence: number }}
 */
async function solveCaptchaOnPage(page, attempt = 0) {
    let captchaText = '';
    let confidence = 0;

    // First try the new DOM-based "Captcha" which exposes the value directly
    try {
        // Since the captcha is loaded via AJAX (captcha.php), wait a bit and wait for the div
        try {
            await page.waitForResponse(response => response.url().includes('captcha.php'), { timeout: 5000 });
        } catch (e) {
            // It might have already completed, or didn't trigger, so just wait a bit and proceed
            await new Promise(r => setTimeout(r, 1500));
        }
        await page.waitForSelector('input[name="div_captcha_hidden"]', { timeout: 8000 });
        
        const hiddenCaptcha = await page.$('input[name="div_captcha_hidden"]');
        if (hiddenCaptcha) {
            captchaText = await page.evaluate(el => el.value, hiddenCaptcha);
            confidence = 100;
        }
    } catch (e) {
        // Ignore and fallback to OCR
    }

    if (!captchaText) {
        // Fallback to Image OCR
        const captchaSelector = 'img[src*="captcha"]';
        try {
            await page.waitForSelector(captchaSelector, { timeout: 8000 });
            const captchaElement = await page.$(captchaSelector);
            if (!captchaElement) throw new Error('No captcha image');
            
            const imageBuffer = await captchaElement.screenshot({ type: 'png' });
            
            if (CONFIG.captchaMethod === '2captcha' && CONFIG.twoCaptchaKey) {
                captchaText = await solveCaptchaWith2Captcha(imageBuffer, CONFIG.twoCaptchaKey);
                confidence = 100;
            } else {
                const result = await solveCaptcha(imageBuffer, attempt);
                captchaText = result.text;
                confidence = result.confidence;
            }
        } catch (ocrErr) {
            throw new Error('Could not find CAPTCHA image or hidden text: ' + ocrErr.message);
        }
    }

    if (!captchaText || captchaText.length < 3) {
        return { solved: false, text: captchaText, confidence };
    }

    // Fill the CAPTCHA input field
    const captchaInput = await page.$('input[name="6_letters_code"]');
    if (!captchaInput) {
        throw new Error('CAPTCHA input field not found');
    }
    await captchaInput.click({ clickCount: 3 });
    await captchaInput.type(captchaText, { delay: 20 });

    return { solved: true, text: captchaText, confidence };
}

// ── Form Submission ───────────────────────────────
/**
 * Submit the form and wait for the result page.
 *
 * @param {import('puppeteer').Page} page
 * @returns {boolean} True if submission succeeded
 */
async function submitForm(page) {
    // Click the "Show" button
    const showBtn = await page.$('input[name="Status"][value="Show"]');
    if (!showBtn) {
        // Try alternative selectors
        const altBtn = await page.$('input[type="submit"]');
        if (altBtn) {
            await altBtn.click();
        } else {
            throw new Error('Submit button not found');
        }
    } else {
        await showBtn.click();
    }

    // Wait for response
    await new Promise(r => setTimeout(r, CONFIG.delayAfterSubmit));

    // Check if we're still on the same page or got a result
    await page.waitForNetworkIdle({ timeout: 10000 }).catch(() => {});

    return true;
}

// ── Result Extraction ─────────────────────────────
/**
 * Extract all visible status data from the result page.
 *
 * @param {import('puppeteer').Page} page
 * @returns {Object} Extracted data
 */
async function extractStatus(page) {
    return page.evaluate(() => {
        const result = {
            found: false,
            details: {},
            errorMessage: '',
            rawText: '',
        };

        // ── Check for error alerts ──
        // Some errors come as JS alerts; the page may also show red text
        const redTexts = document.querySelectorAll('font[color="red"], span[style*="color:red"], span[style*="color: red"], .error');
        const errorMsgs = [];
        redTexts.forEach(el => {
            const t = el.textContent.trim();
            if (t && !t.includes('Data to be entered') && !t.includes('Field marked')) {
                errorMsgs.push(t);
            }
        });

        const scripts = document.querySelectorAll('script');
        scripts.forEach(s => {
            const match = s.textContent.match(/alert\(['"](.+?)['"]\)/);
            // Only add if it's NOT the static validation script!
            if (match && !s.textContent.includes('function chcekCapVal()')) {
                errorMsgs.push(match[1]);
            }
        });

        if (errorMsgs.length > 0) {
            result.errorMessage = errorMsgs.join('; ');
            return result;
        }

        // ── Extract tables ──
        const tables = document.querySelectorAll('table');
        tables.forEach(table => {
            const rows = table.querySelectorAll('tr');
            rows.forEach(row => {
                const cells = row.querySelectorAll('td, th');
                if (cells.length >= 2) {
                    const label = cells[0].textContent.trim().replace(/\s+/g, ' ').replace(/:$/, '');
                    const value = cells[1].textContent.trim().replace(/\s+/g, ' ');
                    if (label && value && label !== value) {
                        result.details[label] = value;
                        result.found = true;
                    }
                }
            });
        });

        // ── Extract full page text for raw reference ──
        const body = document.body.cloneNode(true);
        body.querySelectorAll('script, style, nav, header, footer').forEach(el => el.remove());
        result.rawText = body.textContent.replace(/\s{2,}/g, '\n').trim().substring(0, 5000);

        return result;
    });
}

// ── Check for CAPTCHA Error ───────────────────────
/**
 * Detect if the page shows a CAPTCHA error (wrong code).
 *
 * @param {import('puppeteer').Page} page
 * @returns {boolean}
 */
async function hasCaptchaError(page) {
    const pageText = await page.evaluate(() => document.body.innerText.toLowerCase());
    return pageText.includes('verification code') ||
           pageText.includes('captcha') && pageText.includes('wrong') ||
           pageText.includes('invalid') && pageText.includes('code') ||
           pageText.includes('incorrect');
}

// ── Main: Check Single Registration ──────────────
/**
 * Check status for a single RTI registration number.
 * Handles CAPTCHA solving with retries.
 *
 * @param {string} registrationNo - RTI Registration Number
 * @param {string} email - Email ID used for registration
 * @param {Function} onProgress - Progress callback
 * @returns {Object} Status result
 */
async function checkSingleStatus(registrationNo, email, onProgress = () => {}) {
    const b = await launchBrowser();
    const page = await b.newPage();

    // Ignore certificate errors
    await page.setBypassCSP(true);

    // Handle alert dialogs
    let alertMessage = '';
    page.on('dialog', async (dialog) => {
        alertMessage = dialog.message();
        await dialog.accept();
    });

    try {
        for (let attempt = 0; attempt < CONFIG.captchaMaxRetries; attempt++) {
            onProgress({ type: 'captcha_attempt', attempt: attempt + 1, max: CONFIG.captchaMaxRetries });

            // Fill the form (navigates to the page each time)
            await fillForm(page, registrationNo, email);

            // Solve CAPTCHA
            onProgress({ type: 'solving_captcha', attempt: attempt + 1 });
            const captchaResult = await solveCaptchaOnPage(page, attempt);

            if (!captchaResult.solved) {
                onProgress({ type: 'captcha_failed', attempt: attempt + 1, text: captchaResult.text });
                continue; // Try again with fresh CAPTCHA
            }

            onProgress({
                type: 'captcha_solved',
                attempt: attempt + 1,
                text: captchaResult.text,
                confidence: captchaResult.confidence,
            });

            // Submit form
            onProgress({ type: 'submitting' });
            alertMessage = '';
            await submitForm(page);

            console.log(`[DEBUG] Attempt ${attempt+1}: solved text: '${captchaResult.text}', alert: '${alertMessage}'`);

            // Check for alert-based errors
            if (alertMessage) {
                const lowerAlert = alertMessage.toLowerCase();
                if (lowerAlert.includes('captcha') || lowerAlert.includes('verification') || lowerAlert.includes('code')) {
                    onProgress({ type: 'captcha_wrong', attempt: attempt + 1, message: alertMessage });
                    continue;
                }
                // Non-CAPTCHA error (e.g., "Registration not found")
                return {
                    registrationNo,
                    status: 'error',
                    error: alertMessage,
                    details: {},
                };
            }

            // Check page for CAPTCHA error text
            const captchaError = await hasCaptchaError(page);
            console.log(`[DEBUG] Page check captcha error: ${captchaError}`);
            if (captchaError) {
                onProgress({ type: 'captcha_wrong', attempt: attempt + 1, message: 'CAPTCHA verification failed' });
                continue;
            }

            // Extract status data
            onProgress({ type: 'extracting' });
            const statusData = await extractStatus(page);
            console.log(`[DEBUG] Extraction result: found=${statusData.found}, errorMsg='${statusData.errorMessage}'`);

            if (statusData.errorMessage) {
                // Check if it's a CAPTCHA error
                const lowerErr = statusData.errorMessage.toLowerCase();
                if (lowerErr.includes('captcha') || lowerErr.includes('verification') || lowerErr.includes('code')) {
                    onProgress({ type: 'captcha_wrong', attempt: attempt + 1, message: statusData.errorMessage });
                    continue;
                }

                return {
                    registrationNo,
                    status: 'error',
                    error: statusData.errorMessage,
                    details: statusData.details,
                };
            }

            // Success!
            return {
                registrationNo,
                status: statusData.found ? 'found' : 'no_data',
                error: '',
                details: statusData.details,
                rawText: statusData.rawText,
            };
        }

        // All CAPTCHA attempts exhausted
        return {
            registrationNo,
            status: 'captcha_failed',
            error: `CAPTCHA solving failed after ${CONFIG.captchaMaxRetries} attempts`,
            details: {},
        };
    } catch (err) {
        return {
            registrationNo,
            status: 'error',
            error: err.message,
            details: {},
        };
    } finally {
        await page.close();
    }
}

/**
 * Check status for an array of RTI registration numbers.
 *
 * @param {string[]} registrationNumbers - List of reg numbers
 * @param {string} email - Default email ID
 * @param {Function} onProgress - Progress callback
 * @param {Object|null} emailMap - Optional map of regNo -> email for per-number emails
 * @returns {Array} Array of result objects
 */
async function checkMultipleStatus(registrationNumbers, email, onProgress = () => {}, emailMap = null) {
    const results = [];
    const total = registrationNumbers.length;

    // Initialize OCR engine
    await initWorker();

    for (let i = 0; i < total; i++) {
        const regNo = registrationNumbers[i].trim();
        if (!regNo) continue;

        // Use per-number email if emailMap is provided, otherwise fall back to default
        const useEmail = (emailMap && emailMap[regNo]) ? emailMap[regNo] : email;

        const startTime = Date.now();
        onProgress({
            type: 'start_item',
            index: i,
            total,
            registrationNo: regNo,
        });

        const result = await checkSingleStatus(regNo, useEmail, (detail) => {
            onProgress({ ...detail, index: i, total, registrationNo: regNo });
        });

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        result.processingTime = `${elapsed}s`;
        results.push(result);

        onProgress({
            type: 'done_item',
            index: i,
            total,
            registrationNo: regNo,
            result,
            elapsed,
        });

        // Delay between requests
        if (i < total - 1) {
            await new Promise(r => setTimeout(r, CONFIG.delayBetween));
        }
    }

    return results;
}

module.exports = {
    launchBrowser,
    closeBrowser,
    checkSingleStatus,
    checkMultipleStatus,
    CONFIG,
};
