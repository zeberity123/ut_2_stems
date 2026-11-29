// The README screenshots, from the release build in English: the mixer with a real song in the dark
// theme (docs/screenshot.png), then the same view in Theme 1 and Theme 2 (docs/theme1.png, docs/theme2.png).
//   node scripts/shot-readme.cjs "C:\path\to\song.mp3"
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const song = process.argv[2];
if (!song || !fs.existsSync(song)) { console.error('usage: node scripts/shot-readme.cjs <song file>'); process.exit(2); }
const docs = path.join(root, 'docs');
const output = path.join(root, 'diagnostics', 'output');
const PORT = 9333;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  fs.mkdirSync(output, {recursive: true});
  const exe = process.env.UT_STEMS_TEST_APP || path.join(root, 'src-tauri', 'target', 'release', 'ut-stems.exe');
  const app = spawn(exe, [], {cwd: root, stdio: 'ignore', env: {...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --lang=en-US`}});
  let browser;
  try {
    for (let i = 0; i < 200; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break; } catch {} await sleep(300); }
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    await sleep(1500);
    const page = browser.contexts().flatMap(c => c.pages()).find(p => /^http:\/\/tauri\.localhost\/(index\.html)?$|^http:\/\/127\.0\.0\.1/.test(p.url()));
    await page.waitForFunction(() => document.querySelector('#stem-chips')?.children.length > 0, null, {timeout: 60000});
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.querySelector('#theme').dataset.theme = 'dark'; });
    await page.locator('#output').fill(output);
    await page.locator('#output').dispatchEvent('change');
    await page.locator('#source').fill(song);
    await page.locator('#add-source').click();
    await page.waitForFunction(() => document.querySelectorAll('.song-item').length === 1);
    await page.locator('#model [data-value="bs_roformer_sw"]').click();
    await page.locator('#separate').click();
    await page.waitForFunction(() => ['done', 'failed'].includes(document.querySelector('.song-item')?.dataset.status), null, {timeout: 900000});
    if (await page.evaluate(() => document.querySelector('.song-item')?.dataset.status) === 'failed') {
      throw new Error(`separation failed: ${await page.evaluate(() => document.querySelector('#pending-note')?.textContent)}`);
    }
    await page.waitForFunction(() => !document.querySelector('#mixer').hidden);
    await page.evaluate(() => { document.querySelector('.sidebar-scroll').scrollTop = 0; });
    await sleep(800);
    // play a little way in so the playhead sits inside the song, then solo the vocals
    await page.locator('#play').click();
    await sleep(4000);
    await page.locator('#play').click();
    await page.locator('.track .solo').first().click();
    await sleep(500);
    await page.screenshot({path: path.join(docs, 'screenshot.png')});
    for (const name of ['theme1', 'theme2']) {
      await page.locator('#theme').click();   // dark -> theme1 -> theme2
      await sleep(1200);
      await page.screenshot({path: path.join(docs, `${name}.png`)});
    }
    console.log('README screenshots written');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    app.kill();
    spawn('taskkill', ['/f', '/im', 'ut-stems.exe', '/t'], {stdio: 'ignore'});
  }
})();
