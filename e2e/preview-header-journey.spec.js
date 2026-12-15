import { expect, test } from '@playwright/test';

/**
 * With the preview open, every header control must still take a click (#304).
 *
 * The preview panel is fixed to the right edge of the window. Below 1600 px it
 * used to sit on top of the header controls, and at 1280 px it left no way to
 * close it. `click({ trial: true })` runs Playwright's actionability checks,
 * including that the control itself would receive the click, without clicking:
 * a control covered by the panel fails it.
 *
 * Needs no backend, Keycloak or Operaton, so it is tagged @stack-free.
 */

const WIDTHS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1600, height: 900 },
];

const headerControls = (page) => [
  page.getByRole('button', { name: 'Sign in' }),
  page.getByText('Import TTL File', { exact: true }),
  page.getByLabel('CPRMV'),
  page.getByRole('button', { name: 'Hide Preview' }),
  page.getByRole('button', { name: 'Clear All', exact: true }),
];

for (const viewport of WIDTHS) {
  test(`with the preview open at ${viewport.width} px, every header control can be used @stack-free`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: 'Show Preview' }).click();
    await expect(page.getByText('Live TTL Preview', { exact: true })).toBeVisible();

    // The whole control, not only its centre, must lie left of the panel: a
    // trial click checks one point, and a control half under the panel passes it.
    const panel = await page
      .getByText('Live TTL Preview', { exact: true })
      .locator('xpath=ancestor::div[contains(@class, "fixed")][1]')
      .boundingBox();
    for (const control of headerControls(page)) {
      await control.click({ trial: true, timeout: 5_000 });
      const box = await control.boundingBox();
      expect(box.x + box.width, await control.textContent()).toBeLessThanOrEqual(panel.x);
    }

    await page.getByRole('button', { name: 'Hide Preview' }).click();
    await expect(page.getByText('Live TTL Preview', { exact: true })).toHaveCount(0);
  });
}
