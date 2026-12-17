import { expect, type Page, type TestInfo } from '@playwright/test';
import {
  ACTIVE_TRIP,
  ACTIVE_TRIP_ID,
  ARCHIVED_TRIP,
  ARCHIVED_TRIP_ID,
} from './data';
import {
  openView,
  waitForStable,
  type Theme,
  type ViewportWidth,
} from './session';

const ALL_WIDTHS: readonly ViewportWidth[] = [390, 820, 1440];
/**
 * Modals are captured at phone (bottom sheet) and desktop (centred dialog)
 * widths. At 820 they share the desktop dialog layout and the underlying
 * tablet page state is already captured by the page views.
 */
const MODAL_WIDTHS: readonly ViewportWidth[] = [390, 1440];

async function expectChartReady(page: Page): Promise<void> {
  await expect(page.locator('.balance-chart.balance-chart--go')).toBeVisible();
}

async function openLogin(page: Page, theme: Theme): Promise<void> {
  await openView(page, '/login', { theme, authenticated: false });
  await expect(
    page.getByRole('heading', { name: 'Welcome back', level: 1 }),
  ).toBeVisible();
  await waitForStable(page);
}

async function openRegister(page: Page, theme: Theme): Promise<void> {
  await openView(page, '/register', { theme, authenticated: false });
  await expect(
    page.getByRole('heading', { name: 'Create your account', level: 1 }),
  ).toBeVisible();
  await waitForStable(page);
}

async function openTrips(page: Page, theme: Theme): Promise<void> {
  await openView(page, '/trips', { theme, authenticated: true });
  await expect(
    page.getByRole('heading', { name: 'Your Trips', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: ARCHIVED_TRIP.name, level: 2 }),
  ).toBeVisible();
  await waitForStable(page);
}

async function openActiveDashboard(page: Page, theme: Theme): Promise<void> {
  await openView(page, `/trips/${ACTIVE_TRIP_ID}`, {
    theme,
    authenticated: true,
  });
  await expect(
    page.getByRole('heading', { name: ACTIVE_TRIP.name, level: 1 }),
  ).toBeVisible();
  await expectChartReady(page);
  await expect(page.getByText('Where the money went')).toBeVisible();
  await expect(page.getByText('Latest')).toBeVisible();
  await waitForStable(page);
}

async function openArchivedDashboard(page: Page, theme: Theme): Promise<void> {
  await openView(page, `/trips/${ARCHIVED_TRIP_ID}`, {
    theme,
    authenticated: true,
  });
  await expect(
    page.getByRole('heading', { name: ARCHIVED_TRIP.name, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText('This trip is archived and read-only'),
  ).toBeVisible();
  await expectChartReady(page);
  await expect(page.getByRole('button', { name: 'Add expense' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0);
  await waitForStable(page);
}

async function openBalances(page: Page, theme: Theme): Promise<void> {
  await openView(page, `/trips/${ACTIVE_TRIP_ID}/balances`, {
    theme,
    authenticated: true,
  });
  await expect(
    page.getByRole('heading', { name: 'Trip Balances', level: 1 }),
  ).toBeVisible();
  await expectChartReady(page);
  await expect(
    page.getByRole('heading', { name: 'Member positions' }),
  ).toBeVisible();
  await waitForStable(page);
}

async function openSettle(page: Page, theme: Theme): Promise<void> {
  await openView(page, `/trips/${ACTIVE_TRIP_ID}/settle`, {
    theme,
    authenticated: true,
  });
  await expect(
    page.getByRole('heading', { name: 'Settle up', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('.settle-card')).toHaveCount(3);
  await expect(
    page.getByRole('button', {
      name: /^Record payment from Dilini Jayawardene to Chamara Silva/,
    }),
  ).toBeVisible();
  await waitForStable(page);
}

async function openLedger(page: Page, theme: Theme): Promise<void> {
  await openView(page, `/trips/${ACTIVE_TRIP_ID}/ledger`, {
    theme,
    authenticated: true,
  });
  await expect(
    page.getByRole('heading', { name: 'Member Ledger', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('.ledger-row')).toHaveCount(7);
  await expect(page.getByText('Current position')).toBeVisible();
  await expect(page.getByText('Partial dinner refund')).toBeVisible();
  await waitForStable(page);
}

async function openSettings(page: Page, theme: Theme): Promise<void> {
  await openView(page, '/settings', { theme, authenticated: true });
  await expect(
    page.getByRole('heading', { name: 'Settings', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('Currently set up:')).toBeVisible();
  await waitForStable(page);
}

async function openEventDetailsModal(page: Page, theme: Theme): Promise<void> {
  await openActiveDashboard(page, theme);
  await page
    .getByRole('button', {
      name: 'View details for Dinner at Slightly Chilled Lounge',
    })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Shared expense details' });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText('Dinner at Slightly Chilled Lounge'),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Refund' })).toBeVisible();
  await waitForStable(page);
}

async function openAddExpenseModal(page: Page, theme: Theme): Promise<void> {
  await openActiveDashboard(page, theme);
  await page.getByRole('button', { name: 'Add expense' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add expense' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Amount (LKR)')).toBeVisible();
  await waitForStable(page);
}

async function openMoreSheet(page: Page, theme: Theme): Promise<void> {
  await openActiveDashboard(page, theme);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'More' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Balances' })).toBeVisible();
  await waitForStable(page);
}

export interface ViewCase {
  /** Screenshot/axe case id (also the PNG basename). */
  readonly name: string;
  /** Viewport widths where this view is in the Tier 1 matrix. */
  readonly widths: readonly ViewportWidth[];
  /** Navigates, waits for deterministic loaded content and settles motion. */
  readonly open: (page: Page, theme: Theme) => Promise<void>;
}

/** Tier 1 visual + a11y capture matrix (see PHASE4_FRONTEND_FINISH_PLAN.md WP5). */
export const VIEW_CASES: readonly ViewCase[] = [
  { name: 'login', widths: ALL_WIDTHS, open: openLogin },
  { name: 'register', widths: ALL_WIDTHS, open: openRegister },
  { name: 'trips', widths: ALL_WIDTHS, open: openTrips },
  { name: 'dashboard', widths: ALL_WIDTHS, open: openActiveDashboard },
  { name: 'balances', widths: ALL_WIDTHS, open: openBalances },
  { name: 'settle', widths: ALL_WIDTHS, open: openSettle },
  { name: 'ledger', widths: ALL_WIDTHS, open: openLedger },
  { name: 'settings', widths: ALL_WIDTHS, open: openSettings },
  { name: 'archived-trip', widths: ALL_WIDTHS, open: openArchivedDashboard },
  {
    name: 'event-details-modal',
    widths: MODAL_WIDTHS,
    open: openEventDetailsModal,
  },
  {
    name: 'add-expense-modal',
    widths: MODAL_WIDTHS,
    open: openAddExpenseModal,
  },
  { name: 'more-sheet', widths: [390], open: openMoreSheet },
];

/** Reads the generated Playwright project metadata (`{ theme, width }`). */
export function projectMatrix(testInfo: TestInfo): {
  theme: Theme;
  width: ViewportWidth;
} {
  const metadata = testInfo.project.metadata as {
    theme?: unknown;
    width?: unknown;
  };
  const { theme, width } = metadata;
  if (
    (theme !== 'light' && theme !== 'dark') ||
    (width !== 390 && width !== 820 && width !== 1440)
  ) {
    throw new Error(
      `Unexpected Playwright project metadata for "${testInfo.project.name}"`,
    );
  }
  return { theme, width };
}

export function viewsForWidth(width: ViewportWidth): ViewCase[] {
  return VIEW_CASES.filter((view) => view.widths.includes(width));
}
