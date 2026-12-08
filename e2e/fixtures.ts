import { test as base, expect, chromium as playwrightChromium, type Browser } from '@playwright/test';
import chromium, { inflate } from '@sparticuz/chromium';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

export const test = base.extend<{ browser: Browser }>({
  browser: async ({}, runFixture) => {
    const executablePath = await chromium.executablePath();
    const packagedLibraries = path.join(path.dirname(executablePath), 'al2023', 'lib');
    // Sparticuz only unpacks its AL2023 shared libraries when running on AL2023.
    // This sandbox is another Linux distro, but its Chromium binary still needs them.
    if (!existsSync(path.join(packagedLibraries, 'libnspr4.so'))) {
      const require = createRequire(path.join(process.cwd(), 'package.json'));
      const packageEntry = require.resolve('@sparticuz/chromium');
      const packageBin = path.resolve(path.dirname(packageEntry), '../bin');
      await inflate(path.join(packageBin, 'al2023.tar.br'));
    }
    if (!existsSync(path.join(packagedLibraries, 'libnspr4.so'))) {
      throw new Error('Chromium runtime libraries were not extracted from @sparticuz/chromium.');
    }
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
