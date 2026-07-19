/**
 * ============================================
 *  REPORT GENERATOR MODULE
 *  Creates JSON, CSV, Excel, and PDF reports
 *  from scraped RTI status data.
 * ============================================
 */

const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');

const RESULTS_DIR = process.env.RESULTS_DIR || path.join(__dirname, '..', 'results');
if (!fs.existsSync(RESULTS_DIR)) fs.mkdirSync(RESULTS_DIR, { recursive: true });

/**
 * Generate a timestamped filename.
 * @param {string} ext - File extension
 * @returns {string} Full file path
 */
function getFilePath(ext) {
    const timestamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    return path.join(RESULTS_DIR, `rti_status_${timestamp}.${ext}`);
}

/**
 * Flatten a result object into a single-level object for tabular export.
 * @param {Object} result - A single RTI result object
 * @returns {Object} Flat key-value pairs
 */
function flattenResult(result) {
    const flat = {
        'Registration No': result.registrationNo || '',
        'Status': result.status || '',
        'Error': result.error || '',
    };

    // Flatten all detail fields
    if (result.details && typeof result.details === 'object') {
        for (const [key, value] of Object.entries(result.details)) {
            flat[key] = value || '';
        }
    }

    return flat;
}

// ── JSON Export ────────────────────────────────────
/**
 * Save results as a formatted JSON file.
 * @param {Array} results - Array of result objects
 * @returns {string} Path to saved file
 */
function saveJSON(results) {
    const filePath = getFilePath('json');
    fs.writeFileSync(filePath, JSON.stringify(results, null, 2), 'utf-8');
    return filePath;
}

// ── CSV Export ─────────────────────────────────────
/**
 * Save results as a CSV file.
 * @param {Array} results - Array of result objects
 * @returns {string} Path to saved file
 */
function saveCSV(results) {
    const filePath = getFilePath('csv');

    // Collect all unique headers from all results
    const flatResults = results.map(flattenResult);
    const headers = new Set();
    flatResults.forEach(r => Object.keys(r).forEach(k => headers.add(k)));
    const headerArr = Array.from(headers);

    // Build CSV
    const escapeCSV = (val) => {
        const str = String(val || '').replace(/"/g, '""');
        return `"${str}"`;
    };

    const lines = [
        headerArr.map(escapeCSV).join(','),
        ...flatResults.map(r => headerArr.map(h => escapeCSV(r[h] || '')).join(','))
    ];

    fs.writeFileSync(filePath, '\ufeff' + lines.join('\n'), 'utf-8'); // BOM for Excel
    return filePath;
}

// ── Excel Export ──────────────────────────────────
/**
 * Save results as a styled Excel (.xlsx) file.
 * @param {Array} results - Array of result objects
 * @returns {string} Path to saved file
 */
async function saveExcel(results) {
    const filePath = getFilePath('xlsx');

    const flatResults = results.map(flattenResult);
    const headers = new Set();
    flatResults.forEach(r => Object.keys(r).forEach(k => headers.add(k)));
    const headerArr = Array.from(headers);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'RTI Status Checker';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet('RTI Status Report', {
        properties: { tabColor: { argb: '6366F1' } }
    });

    // ── Header Row ──
    worksheet.columns = headerArr.map(h => ({
        header: h,
        key: h,
        width: Math.max(18, h.length + 4),
    }));

    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF6366F1' },
    };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    headerRow.height = 28;

    // ── Data Rows ──
    flatResults.forEach((r, idx) => {
        const row = worksheet.addRow(r);
        row.alignment = { vertical: 'top', wrapText: true };

        // Alternate row colors
        if (idx % 2 === 0) {
            row.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFF8F8FF' },
            };
        }

        // Color-code status column
        const statusCell = row.getCell('Status');
        const statusVal = (statusCell.value || '').toString().toLowerCase();
        if (statusVal.includes('disposed') || statusVal.includes('replied')) {
            statusCell.font = { color: { argb: 'FF10B981' }, bold: true };
        } else if (statusVal.includes('pending')) {
            statusCell.font = { color: { argb: 'FFF59E0B' }, bold: true };
        } else if (statusVal.includes('error') || statusVal.includes('fail')) {
            statusCell.font = { color: { argb: 'FFEF4444' }, bold: true };
        }
    });

    // ── Freeze header ──
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];

    // ── Auto-filter ──
    worksheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: flatResults.length + 1, column: headerArr.length },
    };

    // ── Borders ──
    worksheet.eachRow((row) => {
        row.eachCell((cell) => {
            cell.border = {
                top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
                right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            };
        });
    });

    await workbook.xlsx.writeFile(filePath);
    return filePath;
}

// ── PDF Export ────────────────────────────────────
/**
 * Save results as a styled PDF file.
 * @param {Array} results - Array of result objects
 * @returns {Promise<string>} Path to saved file
 */
async function savePDF(results) {
    const filePath = getFilePath('pdf');

    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({
            size: 'A4',
            margins: { top: 50, bottom: 50, left: 40, right: 40 },
            bufferPages: true,
            info: {
                Title: 'RTI Status Report',
                Author: 'RTI Status Checker Tool',
                Subject: 'Bulk RTI Application Status Report',
            },
        });

        const stream = fs.createWriteStream(filePath);
        doc.pipe(stream);

        const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

        // ── Title Page / Header ──
        doc.rect(0, 0, doc.page.width, 110).fill('#6366f1');
        doc.fill('#ffffff')
           .fontSize(24)
           .font('Helvetica-Bold')
           .text('RTI Status Report', 40, 35, { width: pageWidth });
        doc.fontSize(10)
           .font('Helvetica')
           .text(`Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, 40, 68, { width: pageWidth });
        doc.text(`Total Applications: ${results.length}`, 40, 82, { width: pageWidth });

        // ── Summary stats ──
        const found = results.filter(r => r.status === 'found').length;
        const failed = results.filter(r => r.status !== 'found').length;

        doc.fill('#1e293b');
        let yPos = 130;

        // Summary boxes
        doc.roundedRect(40, yPos, pageWidth / 3 - 10, 50, 6).fill('#f0fdf4').stroke();
        doc.fill('#15803d').fontSize(20).font('Helvetica-Bold').text(String(found), 50, yPos + 8, { width: pageWidth / 3 - 30, align: 'center' });
        doc.fill('#15803d').fontSize(8).font('Helvetica').text('FOUND', 50, yPos + 33, { width: pageWidth / 3 - 30, align: 'center' });

        doc.roundedRect(40 + pageWidth / 3, yPos, pageWidth / 3 - 10, 50, 6).fill('#fef2f2').stroke();
        doc.fill('#dc2626').fontSize(20).font('Helvetica-Bold').text(String(failed), 50 + pageWidth / 3, yPos + 8, { width: pageWidth / 3 - 30, align: 'center' });
        doc.fill('#dc2626').fontSize(8).font('Helvetica').text('FAILED', 50 + pageWidth / 3, yPos + 33, { width: pageWidth / 3 - 30, align: 'center' });

        doc.roundedRect(40 + (pageWidth / 3) * 2, yPos, pageWidth / 3 - 10, 50, 6).fill('#eff6ff').stroke();
        doc.fill('#1d4ed8').fontSize(20).font('Helvetica-Bold').text(String(results.length), 50 + (pageWidth / 3) * 2, yPos + 8, { width: pageWidth / 3 - 30, align: 'center' });
        doc.fill('#1d4ed8').fontSize(8).font('Helvetica').text('TOTAL', 50 + (pageWidth / 3) * 2, yPos + 33, { width: pageWidth / 3 - 30, align: 'center' });

        yPos = 205;
        doc.moveTo(40, yPos).lineTo(40 + pageWidth, yPos).stroke('#e2e8f0');
        yPos += 15;

        // ── Detail entries ──
        results.forEach((result, idx) => {
            // Check if we need a new page (leave 200px room)
            if (yPos > doc.page.height - 200) {
                doc.addPage();
                yPos = 50;
            }

            const flat = flattenResult(result);
            const isFound = result.status === 'found';

            // Entry header bar
            const barColor = isFound ? '#10b981' : '#ef4444';
            doc.roundedRect(40, yPos, pageWidth, 26, 4).fill(barColor);
            doc.fill('#ffffff').fontSize(10).font('Helvetica-Bold')
               .text(`#${idx + 1}  ${result.registrationNo || 'N/A'}`, 50, yPos + 7, { width: pageWidth - 130 });
            doc.fill('#ffffff').fontSize(8).font('Helvetica')
               .text(isFound ? '● FOUND' : '● ' + (result.status || 'ERROR').toUpperCase(), 40 + pageWidth - 80, yPos + 9, { width: 70, align: 'right' });

            yPos += 34;

            // Detail rows
            const entries = Object.entries(flat).filter(([k]) => k !== 'Registration No');
            entries.forEach(([key, value]) => {
                if (!value || value.toString().trim() === '') return;

                // Ensure enough room
                if (yPos > doc.page.height - 60) {
                    doc.addPage();
                    yPos = 50;
                }

                // Key-value pair
                doc.fill('#64748b').fontSize(8).font('Helvetica-Bold')
                   .text(key, 50, yPos, { width: 150, continued: false });
                doc.fill('#1e293b').fontSize(9).font('Helvetica')
                   .text(String(value), 200, yPos, { width: pageWidth - 170, lineBreak: true });

                // Calc height used by value text
                const textHeight = doc.heightOfString(String(value), { width: pageWidth - 170 });
                yPos += Math.max(16, textHeight + 6);
            });

            // Separator
            yPos += 5;
            doc.moveTo(40, yPos).lineTo(40 + pageWidth, yPos).stroke('#e2e8f0');
            yPos += 15;
        });

        // ── Footer on every page ──
        const pageCount = doc.bufferedPageRange().count;
        for (let i = 0; i < pageCount; i++) {
            doc.switchToPage(i);
            doc.fill('#94a3b8').fontSize(7).font('Helvetica')
               .text(
                   `RTI Status Checker · Page ${i + 1} of ${pageCount} · rtionline.delhi.gov.in`,
                   40,
                   doc.page.height - 35,
                   { width: pageWidth, align: 'center' }
               );
        }

        doc.end();

        stream.on('finish', () => resolve(filePath));
        stream.on('error', reject);
    });
}

// ── Generate All Reports ──────────────────────────
/**
 * Generate JSON, CSV, Excel, and PDF reports at once.
 * @param {Array} results - Array of result objects
 * @returns {{ json: string, csv: string, excel: string, pdf: string }}
 */
async function generateAllReports(results) {
    const jsonPath = saveJSON(results);
    const csvPath = saveCSV(results);
    const excelPath = await saveExcel(results);
    const pdfPath = await savePDF(results);
    return { json: jsonPath, csv: csvPath, excel: excelPath, pdf: pdfPath };
}

module.exports = {
    saveJSON,
    saveCSV,
    saveExcel,
    savePDF,
    generateAllReports,
    flattenResult,
};
