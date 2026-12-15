import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('case study fits mobile and desktop and separates the three sample operations', async ({ page }) => {
  await page.goto('/showcase/index.html')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('From a message to a finished project.')
  await expect(page.getByRole('heading', { name: 'Every shift is covered. Everyone has the schedule.' })).toBeVisible()
  await expect(page.getByRole('img')).toHaveJSProperty('complete', true)
  expect(await page.getByRole('img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0)
  for (const width of [1440, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    for (const [id, title] of [
      ['capture', 'Capture now. Decide later.'],
      ['plan', 'A draft stays in chat.'],
      ['propose', 'I review the exact change.'],
    ]) {
      await page.locator('label[for="' + id + '"]').click()
      await expect(page.getByRole('article')).toHaveCount(1)
      await expect(page.getByRole('article')).toContainText(title)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    }
  }
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(result.violations).toEqual([])
})
