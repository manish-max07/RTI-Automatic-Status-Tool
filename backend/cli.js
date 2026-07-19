#!/usr/bin/env node
/**
 * ============================================
 *  RTI STATUS CHECKER — CLI RUNNER
 *  Command-line interface for bulk RTI status
 *  checking with progress bars and tables.
 *
 *  Usage:
 *    node cli.js --numbers "REG1,REG2,REG3" --email "email@example.com"
 *    node cli.js --file input.txt --email "email@example.com"
 * ============================================
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const chalk = require('chalk');
const cliProgress = require('cli-progress');
const { checkMultipleStatus, closeBrowser } = require('./scraper');
const { generateAllReports } = require('./report-generator');

// ── Parse CLI Arguments ───────────────────────────
function parseArgs() {
    const args = process.argv.slice(2);
    const parsed = {};

    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--numbers' || args[i] === '-n') {
            parsed.numbers = args[++i];
        } else if (args[i] === '--email' || args[i] === '-e') {
            parsed.email = args[++i];
        } else if (args[i] === '--file' || args[i] === '-f') {
            parsed.file = args[++i];
        } else if (args[i] === '--help' || args[i] === '-h') {
            printHelp();
            process.exit(0);
        }
    }
    return parsed;
}

function printHelp() {
    console.log(`
${chalk.bold.hex('#6366f1')('🔍 RTI Status Checker — CLI')}

${chalk.bold('Usage:')}
  node cli.js --numbers "REG1,REG2,REG3" --email "your@email.com"
  node cli.js --file input.txt --email "your@email.com"

${chalk.bold('Options:')}
  -n, --numbers   Comma-separated list of RTI registration numbers
  -f, --file      Path to a text file with one registration number per line
  -e, --email     Email ID used for RTI registration
  -h, --help      Show this help message

${chalk.bold('Environment Variables (.env):')}
  HEADLESS              true/false (default: true)
  CAPTCHA_METHOD        tesseract/2captcha (default: tesseract)
  CAPTCHA_MAX_RETRIES   Number of CAPTCHA retry attempts (default: 3)
  DELAY_BETWEEN_REQUESTS  Delay between each request in ms (default: 2000)
`);
}

// ── Main ──────────────────────────────────────────
async function main() {
    const args = parseArgs();

    // ── Parse registration numbers ──
    let numbers = [];
    if (args.file) {
        if (!fs.existsSync(args.file)) {
            console.error(chalk.red(`❌ File not found: ${args.file}`));
            process.exit(1);
        }
        const content = fs.readFileSync(args.file, 'utf-8');
        numbers = content.split(/[\n,;]+/).map(s => s.trim()).filter(s => s.length > 0);
    } else if (args.numbers) {
        numbers = args.numbers.split(/[,;\n]+/).map(s => s.trim()).filter(s => s.length > 0);
    } else {
        console.error(chalk.red('❌ Please provide registration numbers via --numbers or --file'));
        printHelp();
        process.exit(1);
    }

    const email = args.email;
    if (!email) {
        console.error(chalk.red('❌ Please provide an email via --email'));
        process.exit(1);
    }

    // ── Banner ──
    console.log('');
    console.log(chalk.bold.hex('#6366f1')('  ╔══════════════════════════════════════════════╗'));
    console.log(chalk.bold.hex('#6366f1')('  ║   🔍  RTI STATUS CHECKER — CLI Mode          ║'));
    console.log(chalk.bold.hex('#6366f1')('  ╚══════════════════════════════════════════════╝'));
    console.log('');
    console.log(chalk.gray(`  📋 Registration Numbers: ${chalk.white(numbers.length)}`));
    console.log(chalk.gray(`  📧 Email: ${chalk.white(email)}`));
    console.log(chalk.gray(`  🧠 CAPTCHA Method: ${chalk.white(process.env.CAPTCHA_METHOD || 'tesseract')}`));
    console.log('');

    // ── Progress Bar ──
    const progressBar = new cliProgress.SingleBar({
        format: chalk.hex('#6366f1')('{bar}') + ' | {percentage}% | {value}/{total} | {regNo} | {status}',
        barCompleteChar: '█',
        barIncompleteChar: '░',
        hideCursor: true,
    });
    progressBar.start(numbers.length, 0, { regNo: 'Starting...', status: '' });

    // ── Run ──
    const startTime = Date.now();
    const results = [];

    try {
        const allResults = await checkMultipleStatus(numbers, email, (progress) => {
            switch (progress.type) {
                case 'start_item':
                    progressBar.update(progress.index, {
                        regNo: chalk.cyan(progress.registrationNo),
                        status: chalk.yellow('loading...'),
                    });
                    break;
                case 'solving_captcha':
                    progressBar.update(progress.index, {
                        regNo: chalk.cyan(progress.registrationNo),
                        status: chalk.yellow(`CAPTCHA attempt ${progress.attempt}`),
                    });
                    break;
                case 'captcha_solved':
                    progressBar.update(progress.index, {
                        regNo: chalk.cyan(progress.registrationNo),
                        status: chalk.green(`CAPTCHA: "${progress.text}" (${progress.confidence?.toFixed(0)}%)`),
                    });
                    break;
                case 'captcha_wrong':
                    progressBar.update(progress.index, {
                        regNo: chalk.cyan(progress.registrationNo),
                        status: chalk.red(`CAPTCHA wrong, retrying...`),
                    });
                    break;
                case 'submitting':
                    progressBar.update(progress.index, {
                        regNo: chalk.cyan(progress.registrationNo),
                        status: chalk.yellow('submitting...'),
                    });
                    break;
                case 'extracting':
                    progressBar.update(progress.index, {
                        regNo: chalk.cyan(progress.registrationNo),
                        status: chalk.yellow('extracting...'),
                    });
                    break;
                case 'done_item':
                    const r = progress.result;
                    const statusColor = r.status === 'found' ? chalk.green :
                                        r.status === 'error' ? chalk.red : chalk.yellow;
                    progressBar.update(progress.index + 1, {
                        regNo: chalk.cyan(progress.registrationNo),
                        status: statusColor(r.status === 'found' ? '✓ Data found' : r.error || r.status),
                    });
                    results.push(r);
                    break;
            }
        });

        progressBar.stop();

        // ── Summary Table ──
        const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
        const found = allResults.filter(r => r.status === 'found').length;
        const failed = allResults.filter(r => r.status !== 'found').length;

        console.log('');
        console.log(chalk.bold.hex('#6366f1')('  ═══════════════════════════════════════'));
        console.log(chalk.bold('  📊 RESULTS SUMMARY'));
        console.log(chalk.bold.hex('#6366f1')('  ═══════════════════════════════════════'));
        console.log(`  Total:     ${chalk.white(allResults.length)}`);
        console.log(`  Found:     ${chalk.green(found)}`);
        console.log(`  Failed:    ${chalk.red(failed)}`);
        console.log(`  Time:      ${chalk.white(totalTime + 's')}`);
        console.log('');

        // Print each result
        for (const r of allResults) {
            const icon = r.status === 'found' ? chalk.green('✓') : chalk.red('✗');
            console.log(`  ${icon} ${chalk.bold(r.registrationNo)} — ${r.status === 'found' ? chalk.green('Data Found') : chalk.red(r.error || r.status)}`);
            if (r.details && Object.keys(r.details).length > 0) {
                for (const [k, v] of Object.entries(r.details)) {
                    console.log(chalk.gray(`      ${k}: ${v}`));
                }
            }
        }

        // ── Generate Reports ──
        console.log('');
        console.log(chalk.yellow('  📁 Generating reports...'));
        const reports = await generateAllReports(allResults);
        console.log(chalk.green(`  ✅ JSON:  ${reports.json}`));
        console.log(chalk.green(`  ✅ CSV:   ${reports.csv}`));
        console.log(chalk.green(`  ✅ Excel: ${reports.excel}`));
        console.log('');

    } catch (err) {
        progressBar.stop();
        console.error(chalk.red(`\n  ❌ Fatal error: ${err.message}`));
    } finally {
        await closeBrowser();
        process.exit(0);
    }
}

main();
