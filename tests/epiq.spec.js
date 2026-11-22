const { test, expect } = require('@playwright/test');
const { THEATRE, FORMAT, checkShows, formatResult } = require('../lib/check');

// PASS  = the show is open for booking.
// FAIL  = not open yet (the failure message says exactly why: theatre missing / format missing / blocked).
test(`${FORMAT} show is open for booking at ${THEATRE}`, async ({ page }) => {
  const result = await checkShows(page);
  console.log(formatResult(result));
  expect(result.status, result.message).toBe('available');
});
