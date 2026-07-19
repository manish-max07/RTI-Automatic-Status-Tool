const puppeteer = require('puppeteer');
(async () => {
    const browser = await puppeteer.launch({headless: true, args: ['--no-sandbox', '--ignore-certificate-errors', '--disable-web-security']});
    const page = await browser.newPage();
    await page.setBypassCSP(true);
    page.on('dialog', async dialog => {
        console.log('ALERT WAS TRIGGERED:', dialog.message());
        await dialog.accept();
    });
    await page.goto('https://rtionline.delhi.gov.in/request/status.php?lan=E', {waitUntil: 'networkidle0'});
    await page.type('input[name="registration_no"]', 'DRTIE/R/2024/50001');
    await page.type('input[name="Email"]', 'test@gmail.com');
    const captchaText = await page.$eval('input[name="div_captcha_hidden"]', el => el.value);
    console.log('Typing captcha:', captchaText);
    await page.type('input[name="6_letters_code"]', captchaText);
    await Promise.all([
        page.click('input[name="Submit"]'),
        page.waitForNavigation({waitUntil: 'networkidle0'}).catch(e => console.log('nav err', e.message))
    ]);
    console.log('Navigation complete!');
    const txt = await page.evaluate(() => document.body.innerText);
    console.log("Page Content Snippet:\n", txt.substring(0, 300));
    const isError = txt.toLowerCase().includes('captcha code does not match');
    console.log("Contains captcha error text in body?:", isError);
    await browser.close();
})();
