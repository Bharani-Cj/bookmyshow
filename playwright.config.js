const { defineConfig } = require('@playwright/test');

const useFirefox = (process.env.BROWSER || 'firefox').toLowerCase() === 'firefox';

module.exports = defineConfig({
  testDir: './tests',
  timeout: 120_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    // BookMyShow's Cloudflare returns 403 to headless Chrome, so use real Chrome with a window.
    // BROWSER=firefox switches to Playwright's Firefox build (also headed).
    ...(useFirefox ? { browserName: 'firefox' } : { channel: 'chrome' }),
    headless: false,
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
  },
});
