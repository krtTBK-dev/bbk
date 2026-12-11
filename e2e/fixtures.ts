import { test as base, expect, chromium as playwrightChromium, type Browser } from '@playwright/test';
import chromium from '@sparticuz/chromium';
import path from 'node:path';

export const test = base.extend<{ browser: Browser }>({
  browser: async ({}, runFixture) => {
    const executablePath = await chromium.executablePath();
    const packagedLibraries = path.join(path.dirname(executablePath), 'al2023', 'lib');
    process.env.LD_LIBRARY_PATH = [packagedLibraries, process.env.LD_LIBRARY_PATH].filter(Boolean).join(path.delimiter);
    const browser = await playwrightChromium.launch({
      executablePath,
      args: chromium.args,
      headless: true,
    });
    try {
      await runFixture(browser);
    } finally {
      await browser.close();
    }
  },
});

export { expect };
