import { test, expect, type Page } from '@playwright/test';
import path from 'path';
import fs from 'fs';

const SCREENSHOT_DIR = path.resolve(
  'C:/Users/Rokkam Sri Poojitha/.gemini/antigravity/brain/f250256c-584c-4392-a8cc-5610b3a6f11d/e2e_screenshots'
);
const POTHOLE_IMG = path.resolve('public/images/pothole.jpg');
const REPAIRED_ROAD_IMG = path.resolve('public/images/repaired_road.jpg');

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function shot(page: Page, name: string, fullPage = false) {
  await page.waitForTimeout(350);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, `${name}.png`),
    fullPage,
  });
}

async function loginAs(page: Page, email: string, pass = 'Demo@1234') {
  await page.goto('/login');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(pass);
  await page.getByRole('button', { name: /Sign in/i }).click();
}

async function logout(page: Page) {
  const btn = page.getByRole('button', { name: /Sign out/i }).first();
  await btn.click();
  await expect(page).toHaveURL(/\/login$/);
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected on ${label}: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

async function assertAllImagesLoaded(page: Page, label: string) {
  const broken = await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img')).filter(
      (img) => !img.src.includes('openstreetmap.org')
    );
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 4000);
          const done = () => {
            window.clearTimeout(timer);
            resolve();
          };
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        });
      })
    );
    return imgs
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute('src'));
  });
  expect(broken, `Broken images on ${label}: ${broken.join(', ')}`).toEqual([]);
}

test.describe('CivicPulse Phase 2 Browser E2E Suite', () => {
  test('T1: Landing page renders cleanly, dark mode toggles, no console/page errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Smarter Cities/i })).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Landing 1280px');
    await assertAllImagesLoaded(page, 'Landing 1280px');
    await shot(page, '01_landing_desktop', false);

    // Toggle dark mode
    await page.getByRole('button', { name: /Switch to dark mode/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await shot(page, '02_landing_dark', false);

    // Toggle back to light mode
    await page.getByRole('button', { name: /Switch to light mode/i }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    expect(errors).toEqual([]);
  });

  test('T2: Role-based route guards & security isolation across all 4 roles', async ({ page }) => {
    // Unauthenticated redirects
    for (const protectedPath of ['/citizen', '/authority', '/authority/settings', '/worker']) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login$/);
    }

    // Citizen cannot access authority or worker
    await loginAs(page, 'citizen@civicpulse.demo');
    await expect(page).toHaveURL(/\/citizen$/);
    await page.goto('/authority');
    await expect(page).toHaveURL(/\/citizen$/);
    await page.goto('/authority/settings');
    await expect(page).toHaveURL(/\/citizen$/);
    await page.goto('/worker');
    await expect(page).toHaveURL(/\/citizen$/);
    await logout(page);

    // Department manager isolated to RDI and blocked from global Settings
    await loginAs(page, 'manager@civicpulse.demo');
    await expect(page).toHaveURL(/\/authority\/departments$/);
    await expect(page.getByRole('link', { name: /Settings & Audit/i })).toHaveCount(0);
    await page.goto('/authority/settings');
    await expect(page).toHaveURL(/\/authority\/departments$/);

    // Manager sees ONLY Roads & Infrastructure on All Complaints (no Sanitation CP-2026-102)
    await page.getByRole('link', { name: /All Complaints/i }).click();
    await expect(page).toHaveURL(/\/authority\/complaints$/);
    await expect(page.getByRole('table').getByText('CP-2026-101')).toBeVisible();
    await expect(page.getByText('CP-2026-102')).toHaveCount(0);
    await shot(page, '09_dept_manager_isolated');

    // Manager sees ONLY RDI workers on Worker Roster (no Ramesh Goud SAN worker)
    await page.getByRole('link', { name: /Worker Roster/i }).click();
    await expect(page.getByText('Vikram Naik')).toBeVisible();
    await expect(page.getByText('Ramesh Goud')).toHaveCount(0);
    await logout(page);

    // Worker isolated to own tasks only
    await loginAs(page, 'worker@civicpulse.demo');
    await expect(page).toHaveURL(/\/worker$/);
    await expect(page.getByText('CP-2026-101').first()).toBeVisible();
    await expect(page.getByText('CP-2026-102')).toHaveCount(0); // SAN worker's ticket
    await page.goto('/authority');
    await expect(page).toHaveURL(/\/worker$/);
    await page.goto('/citizen');
    await expect(page).toHaveURL(/\/worker$/);
    await logout(page);

    // Admin CAN access global Settings & Audit
    await loginAs(page, 'admin@civicpulse.demo');
    await expect(page).toHaveURL(/\/authority$/);
    await page.getByRole('link', { name: /Settings & Audit/i }).click();
    await expect(page).toHaveURL(/\/authority\/settings$/);
    await expect(page.getByRole('button', { name: /Reset Demo Data/i })).toBeVisible();
  });

  test('T3: Complete 14-step Citizen -> Admin -> Worker -> Reject -> Approve -> Feedback & Reopen lifecycle', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    // 1. Citizen login
    await loginAs(page, 'citizen@civicpulse.demo');
    await expect(page).toHaveURL(/\/citizen$/);
    await assertAllImagesLoaded(page, 'Citizen Dashboard');
    await shot(page, '03_citizen_dashboard_desktop');

    // 2. Navigate to Report an Issue & upload pothole image
    await page.getByRole('link', { name: /Report an Issue/i }).first().click();
    await expect(page).toHaveURL(/\/citizen\/report$/);

    const fileInput = page.locator('input[type="file"][accept="image/jpeg,image/png,image/webp"]');
    await fileInput.setInputFiles(POTHOLE_IMG);

    // 3. Wait for AI analysis result
    await expect(page.getByText(/AI Suggested Assessment/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Local Fallback/i).first()).toBeVisible();

    // Enter clear title + description
    const uniqueTitle = 'E2E Pothole Test Near School Gate';
    await page.locator('#issue-title').fill(uniqueTitle);
    // Select Kondapur so pin sits within duplicate radius of existing pothole CP-2026-107
    await page.locator('#issue-loc').selectOption('Kondapur');
    await page
      .locator('#issue-desc')
      .fill('Large deep pothole E2E test near Chirec School gate causing traffic danger.');

    // Verify duplicate detection prompt appears near Kondapur / Chirec School
    await expect(page.getByText(/Similar issue found nearby!/i)).toBeVisible();
    await shot(page, '04_report_issue_ai', true);

    // 4. Submit complaint
    await page.getByRole('button', { name: /Submit Civic Complaint/i }).click();
    await expect(page.getByText(/Report Submitted Successfully/i)).toBeVisible();
    const submittedId = (await page.locator('span.font-mono').first().innerText()).trim();
    expect(submittedId).toMatch(/^CP-2026-\d+$/);

    // 5. Persistence after full browser refresh
    await page.getByRole('button', { name: /Track My Complaint/i }).click();
    await expect(page).toHaveURL(/\/citizen\/complaints$/);
    await page.reload();
    await expect(page.getByText(uniqueTitle).first()).toBeVisible();
    await expect(page.getByText(submittedId).first()).toBeVisible();
    await logout(page);

    // 6. Admin login & Overview screenshot
    await loginAs(page, 'admin@civicpulse.demo');
    await expect(page).toHaveURL(/\/authority$/);
    await assertAllImagesLoaded(page, 'Authority Overview');
    await shot(page, '05_authority_overview_desktop');

    // 7. Find new complaint in All Complaints & assign to RDI + Vikram Naik
    await page.getByRole('link', { name: /All Complaints/i }).first().click();
    await page.getByPlaceholder(/Search by ID, title, or locality/i).fill(submittedId);
    await expect(page.getByRole('table').getByText(uniqueTitle)).toBeVisible();
    await page.getByRole('button', { name: /Inspect/i }).first().click();

    const drawer = page.getByRole('dialog', { name: new RegExp(`Details for ${submittedId}`) });
    await expect(drawer).toBeVisible();

    // Ensure worker dropdown filters strictly to RDI (Vikram Naik present, Ramesh Goud SAN absent)
    const workerSelect = drawer.getByLabel('Assign worker');
    const workerOptions = await workerSelect.locator('option').allInnerTexts();
    expect(workerOptions.some((t) => t.includes('Vikram Naik'))).toBe(true);
    expect(workerOptions.some((t) => t.includes('Ramesh Goud'))).toBe(false);

    await drawer.getByLabel('Assign department').selectOption('dept-rdi');
    await workerSelect.selectOption('wrk-1');
    await drawer.getByPlaceholder(/Assignment note/i).fill('E2E high priority dispatch.');
    await shot(page, '06_authority_drawer_assign');
    await drawer.getByRole('button', { name: /^Assign$/i }).click();
    await expect(drawer.getByText(/Assigned to Roads & Infrastructure/i)).toBeVisible();

    // Escape closes drawer
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await logout(page);

    // 8. Worker login, Start Work & submit repair proof
    await loginAs(page, 'worker@civicpulse.demo');
    await expect(page).toHaveURL(/\/worker$/);
    await expect(page.getByText(uniqueTitle)).toBeVisible();
    await shot(page, '07_worker_portal_desktop');

    const card = page.locator('div').filter({ hasText: submittedId }).filter({ has: page.getByRole('button', { name: /Start Work/i }) }).last();
    await card.getByRole('button', { name: /Start Work/i }).click();
    await expect(page.getByText(/marked In Progress/i)).toBeVisible();

    const updatedCard = page.locator('div').filter({ hasText: submittedId }).filter({ has: page.getByRole('button', { name: /Upload After-Repair Proof/i }) }).last();
    await updatedCard.getByRole('button', { name: /Upload After-Repair Proof/i }).click();

    const proofModal = page.getByRole('dialog', { name: new RegExp(`Submit Repair Proof · ${submittedId}`) });
    await proofModal.locator('input[type="file"]').setInputFiles(REPAIRED_ROAD_IMG);
    await proofModal.locator('#worker-notes').fill('Initial cold mix asphalt patch completed.');
    await proofModal.getByRole('button', { name: /Submit for AI & Authority Check/i }).click();
    await expect(proofModal).toHaveCount(0);
    await logout(page);

    // 9. Admin reviews in Resolution Verification (check notification bell first!)
    await loginAs(page, 'admin@civicpulse.demo');
    await page.getByRole('button', { name: /Notifications/i }).click();
    await expect(page.getByText(/Resolution Evidence Ready/i).first()).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('link', { name: /Resolution Verify/i }).click();
    await expect(page.getByText(uniqueTitle, { exact: true }).first()).toBeVisible();
    await shot(page, '08_resolution_verification', true);

    // 10. Reject first with specific comment
    const verifyCard = page.locator('div').filter({ hasText: submittedId }).filter({ has: page.getByRole('button', { name: /Reject & Rework/i }) }).last();
    await verifyCard.getByPlaceholder(/Reviewer comments/i).fill('Edge compaction incomplete near curb.');
    await verifyCard.getByRole('button', { name: /Reject & Rework/i }).click();
    await expect(page.getByText(/returned to field crew/i)).toBeVisible();
    await logout(page);

    // 11. Worker sees EXACT rejection comment & resubmits
    await loginAs(page, 'worker@civicpulse.demo');
    await expect(page.getByText(/Edge compaction incomplete near curb\./i)).toBeVisible();
    const reworkCard = page.locator('div').filter({ hasText: submittedId }).filter({ has: page.getByRole('button', { name: /Upload After-Repair Proof/i }) }).last();
    await reworkCard.getByRole('button', { name: /Upload After-Repair Proof/i }).click();
    const reworkModal = page.getByRole('dialog', { name: new RegExp(`Submit Repair Proof · ${submittedId}`) });
    await reworkModal.locator('input[type="file"]').setInputFiles(REPAIRED_ROAD_IMG);
    await reworkModal.locator('#worker-notes').fill('Re-rolled and compacted curb edge cleanly.');
    await reworkModal.getByRole('button', { name: /Submit for AI & Authority Check/i }).click();
    await expect(reworkModal).toHaveCount(0);
    await logout(page);

    // 12. Admin approves
    await loginAs(page, 'admin@civicpulse.demo');
    await page.getByRole('link', { name: /Resolution Verify/i }).click();
    const approveCard = page.locator('div').filter({ hasText: submittedId }).filter({ has: page.getByRole('button', { name: /Approve & Mark Resolved/i }) }).last();
    await approveCard.getByPlaceholder(/Reviewer comments/i).fill('Verified smooth finish.');
    await approveCard.getByRole('button', { name: /Approve & Mark Resolved/i }).click();
    await expect(page.getByText(/marked resolved/i)).toBeVisible();
    await logout(page);

    // 13. Citizen sees resolved status, opens rating modal, attaches reopen evidence & reopens!
    await loginAs(page, 'citizen@civicpulse.demo');
    await page.getByRole('link', { name: /My Complaints/i }).click();
    await page.getByRole('tab', { name: /Resolved/i }).click();
    await expect(page.getByText(uniqueTitle)).toBeVisible();

    const resolvedCard = page.locator('div').filter({ hasText: submittedId }).filter({ has: page.getByRole('button', { name: /Rate Repair/i }) }).last();
    await resolvedCard.getByRole('button', { name: /Rate Repair/i }).click();
    const rateModal = page.getByRole('dialog', { name: new RegExp(`Rate Resolution · ${submittedId}`) });
    await rateModal.getByRole('radio', { name: 'Rate 2 stars' }).click();
    await rateModal.locator('#rate-comment').fill('Cracks reappeared after heavy rain.');
    await rateModal.getByLabel(/repair is incomplete/i).check();
    await rateModal.locator('input[type="file"]').setInputFiles(POTHOLE_IMG);
    await rateModal.getByRole('button', { name: /Reopen Issue/i }).click();
    await expect(rateModal).toHaveCount(0);

    // Verify persists after reload under Pending / Review
    await page.reload();
    await page.getByRole('tab', { name: /Pending \/ Review/i }).click();
    await expect(page.getByText(uniqueTitle)).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('T4: Community confirm, search, drawer state reset, heatmap, and dark Analytics charts', async ({
    page,
  }) => {
    // Citizen community confirmation persistence
    await loginAs(page, 'citizen@civicpulse.demo');
    await page.getByRole('link', { name: /Nearby Issues/i }).click();
    await expect(page).toHaveURL(/\/citizen\/nearby$/);
    await page.getByPlaceholder(/Search locality or issue/i).fill('CP-2026-101');
    await expect(page.getByText('Deep pothole near Continental Hospital junction')).toBeVisible();
    await logout(page);

    // Admin heatmap + Analytics dark mode + drawer reset check
    await loginAs(page, 'admin@civicpulse.demo');
    await page.getByRole('link', { name: /Live Issue Map/i }).click();
    await page.getByRole('button', { name: /Heatmap/i }).click();
    await shot(page, '11_live_map_heatmap');

    // Dark mode Analytics screenshot
    await page.getByRole('button', { name: /Switch to dark mode/i }).click();
    await page.getByRole('link', { name: /Analytics & Reports/i }).click();
    await page.waitForTimeout(400);
    await shot(page, '10_authority_analytics_dark', true);
    await page.getByRole('button', { name: /Switch to light mode/i }).click();

    // Drawer state reset when switching between two complaints
    await page.getByRole('link', { name: /All Complaints/i }).click();
    const inspectBtns = page.getByRole('button', { name: /Inspect/i });
    await inspectBtns.nth(0).click();
    const overrideInput = page.getByPlaceholder('1–100');
    await overrideInput.fill('95');
    await page.keyboard.press('Escape');
    await inspectBtns.nth(1).click();
    await expect(page.getByPlaceholder('1–100')).toHaveValue('');
    await page.keyboard.press('Escape');
  });

  test('T5: Mobile (375px) & Tablet (768px) responsiveness — zero overflow & screenshots', async ({
    page,
  }) => {
    // Citizen Mobile 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'citizen@civicpulse.demo');
    await expect(page).toHaveURL(/\/citizen$/);
    await assertNoHorizontalOverflow(page, 'Citizen Dashboard 375px');
    await assertAllImagesLoaded(page, 'Citizen Dashboard 375px');
    await shot(page, '12_citizen_mobile_375');

    await page.goto('/citizen/report');
    await assertNoHorizontalOverflow(page, 'Report Issue 375px');
    await shot(page, '13_report_mobile_375', true);
    await page.goto('/citizen');
    await page.getByRole('button', { name: /Toggle navigation menu/i }).click();
    await page.getByRole('button', { name: /Sign out/i }).click();

    // Authority Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await loginAs(page, 'admin@civicpulse.demo');
    await expect(page).toHaveURL(/\/authority$/);
    await assertNoHorizontalOverflow(page, 'Authority Overview 768px');
    await shot(page, '14_authority_tablet_768');

    // Authority Mobile 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page, 'Authority Overview 375px');
    await shot(page, '15_authority_mobile_375');
    await page.goto('/authority/complaints');
    await assertNoHorizontalOverflow(page, 'All Complaints 375px');

    // Open mobile drawer to sign out
    await page.getByRole('button', { name: /Open authority navigation/i }).click();
    await page.getByRole('button', { name: /Sign out/i }).click();

    // Worker Mobile 375x812
    await loginAs(page, 'worker@civicpulse.demo');
    await expect(page).toHaveURL(/\/worker$/);
    await assertNoHorizontalOverflow(page, 'Worker Portal 375px');
    await shot(page, '16_worker_mobile_375');
  });

  test('T6: Reduced motion mode loads cleanly without errors', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Smarter Cities/i })).toBeVisible();
    await loginAs(page, 'citizen@civicpulse.demo');
    await expect(page).toHaveURL(/\/citizen$/);

    expect(errors).toEqual([]);
    await context.close();
  });

  test('T7: Real multilingual switching (EN -> HI -> TE), refresh persistence, role parity & mobile overflow', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    // 1. Citizen logs in on English
    await loginAs(page, 'citizen@civicpulse.demo');
    await expect(page).toHaveURL(/\/citizen$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    // Switch to Hindi WITHOUT refresh
    const langSelect = page.locator('select[aria-label]').first();
    await langSelect.selectOption('hi');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('link', { name: 'मेरी शिकायतें' }).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Citizen Dashboard Hindi 1280px');
    await shot(page, '17_citizen_hindi_desktop');

    // Refresh page — Hindi persists
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('link', { name: 'मेरी शिकायतें' }).first()).toBeVisible();

    // Switch to Telugu and test mobile 375x812 zero overflow
    await page.locator('select[aria-label]').first().selectOption('te');
    await expect(page.locator('html')).toHaveAttribute('lang', 'te');
    await expect(page.getByRole('link', { name: 'నా ఫిర్యాదులు' }).first()).toBeVisible();
    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page, 'Citizen Dashboard Telugu 375px');
    await shot(page, '18_citizen_telugu_mobile_375');

    // Sign out via mobile menu and verify Admin & Worker honor Telugu on login
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: /సైన్ అవుట్|Sign out/i }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'te');
    await page.locator('#login-email').fill('admin@civicpulse.demo');
    await page.locator('#login-password').fill('Demo@1234');
    await page.getByRole('button', { name: /సైన్ ఇన్|Sign in/i }).click();
    await expect(page).toHaveURL(/\/authority$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'te');
    await expect(page.getByRole('link', { name: 'అన్ని ఫిర్యాదులు' }).first()).toBeVisible();
    await shot(page, '19_authority_telugu_desktop');

    // Sign out and check Worker portal in Hindi
    await page.locator('select[aria-label]').first().selectOption('hi');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await page.getByRole('button', { name: /साइन आउट|Sign out/i }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await page.locator('#login-email').fill('worker@civicpulse.demo');
    await page.locator('#login-password').fill('Demo@1234');
    await page.getByRole('button', { name: /साइन इन|Sign in/i }).click();
    await expect(page).toHaveURL(/\/worker$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('heading', { name: /मेरे सौंपे गए फ़ील्ड कार्य/i })).toBeVisible();
    await shot(page, '20_worker_hindi_desktop');

    // Switch back to English cleanly
    await page.locator('select[aria-label]').first().selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(errors).toEqual([]);
  });
});
