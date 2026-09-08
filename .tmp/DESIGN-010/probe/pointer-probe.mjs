import { chromium, webkit, devices } from '@playwright/test';
const results = {};
for (const [name, launcher] of [['chromium', chromium], ['webkit', webkit]]) {
  const browser = await launcher.launch();
  for (const [label, opts] of [
    ['iPhone14', { ...devices['iPhone 14'], colorScheme: 'light' }],
    ['DesktopChrome1440', { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }],
  ]) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    await page.setContent('<p>x</p>');
    results[`${name}/${label}`] = await page.evaluate(() => ({
      coarse: matchMedia('(pointer: coarse)').matches,
      fine: matchMedia('(pointer: fine)').matches,
      hoverNone: matchMedia('(hover: none)').matches,
      hoverHover: matchMedia('(hover: hover)').matches,
      w: innerWidth, h: innerHeight,
    }));
    await ctx.close();
  }
  await browser.close();
}
console.log(JSON.stringify(results, null, 2));
