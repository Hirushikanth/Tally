import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { ExpensesPage } from '@/pages/trips/ExpensesPage';
import { SettleUpPage } from '@/pages/trips/SettleUpPage';
import { TripsListPage } from '@/pages/trips/TripsListPage';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { mockAuthResponse, mockMember, mockTrip } from '@/test/fixtures';
import { createTestQueryClient, renderWithProviders } from '@/test/testUtils';
import type { BusinessEvent } from '@/api/types';

vi.mock('@/hooks/useEvents', () => ({
  useInfiniteEvents: vi.fn(),
  useEventDetail: vi.fn(() => ({ data: undefined })),
  useCreateSharedExpense: () => ({ mutateAsync: vi.fn() }),
  useCreateLoan: () => ({ mutateAsync: vi.fn() }),
  useCreateCashMovement: () => ({ mutateAsync: vi.fn() }),
  useCreateRefund: () => ({ mutateAsync: vi.fn() }),
  useCreateAdjustment: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock('@/hooks/useTrips', () => ({
  useTrip: vi.fn(),
  useTrips: vi.fn(),
  useCreateTrip: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/hooks/useSettlements', () => ({
  useSuggestions: vi.fn(),
}));

import { useInfiniteEvents } from '@/hooks/useEvents';
import { useTrip, useTrips } from '@/hooks/useTrips';
import { useSuggestions } from '@/hooks/useSettlements';

const mockedUseInfiniteEvents = vi.mocked(useInfiniteEvents);
const mockedUseTrip = vi.mocked(useTrip);
const mockedUseTrips = vi.mocked(useTrips);
const mockedUseSuggestions = vi.mocked(useSuggestions);

const SCRIPT_PAYLOAD = "<script>alert('x')</script>";
const IMG_PAYLOAD = '<img src=x onerror=alert(1)>';
const JS_URL_PAYLOAD = 'javascript:alert(1)';

function makeEvent(overrides: Partial<BusinessEvent> = {}): BusinessEvent {
  return {
    id: 'e1',
    tripId: 't1',
    type: 'SHARED_EXPENSE',
    notes: 'Dinner at the lodge',
    category: 'food',
    amount: 5000,
    createdById: 'u1',
    createdAt: '2026-07-02T00:00:00.000Z',
    refundOfId: null,
    ...overrides,
  };
}

function expectInertText(container: HTMLElement, payloads: string[]) {
  for (const payload of payloads) {
    expect(container.textContent).toContain(payload);
  }
  // Markup-looking strings must never be parsed into live elements.
  expect(container.querySelectorAll('script')).toHaveLength(0);
  for (const element of container.querySelectorAll('*')) {
    expect(element.hasAttribute('onerror')).toBe(false);
    for (const attr of Array.from(element.attributes)) {
      expect(attr.name.toLowerCase().startsWith('on')).toBe(false);
    }
  }
  // javascript: strings must never become executable URLs.
  for (const element of container.querySelectorAll('*')) {
    for (const attr of Array.from(element.attributes)) {
      if (attr.name === 'href' || attr.name === 'src' || attr.name === 'action') {
        expect(attr.value.trim().toLowerCase().startsWith('javascript:')).toBe(false);
      }
    }
  }
}

beforeEach(() => {
  mockedUseInfiniteEvents.mockReset();
  mockedUseTrip.mockReset();
  mockedUseTrips.mockReset();
  mockedUseSuggestions.mockReset();
  useAuthStore.setState({
    user: mockAuthResponse.user,
    token: 'access-token',
    refreshToken: 'refresh-token',
    isAuthenticated: true,
  });
  useUIStore.setState({
    addExpenseModalOpen: false,
    addLoanModalOpen: false,
    addCashMovementModalOpen: false,
    addMemberModalOpen: false,
    newTripModalOpen: false,
    toasts: [],
  });
  mockedUseTrip.mockReturnValue({
    data: mockTrip({ id: 't1', members: [mockMember({ role: 'OWNER' })] }),
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
  mockedUseSuggestions.mockReturnValue({
    data: { tripId: 't1', suggestedSettlements: [] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
});

describe('hostile user-controlled text renders as inert literal text', () => {
  it('renders hostile expense notes, creator name, and trip name without executing markup', () => {
    const tripName = 'Kandy "quoted" & <b>trip</b>';
    const hostileCreator = `${JS_URL_PAYLOAD} <script>alert("creator")</script>`;
    mockedUseTrip.mockReturnValue({
      data: mockTrip({
        id: 't1',
        name: tripName,
        members: [mockMember({ role: 'OWNER' })],
      }),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);
    mockedUseInfiniteEvents.mockReturnValue({
      data: {
        pages: [
          {
            items: [
              makeEvent({
                id: 'e1',
                notes: SCRIPT_PAYLOAD,
                createdBy: { id: 'u1', name: hostileCreator, email: 'x@example.com' },
              }),
              makeEvent({
                id: 'e2',
                notes: IMG_PAYLOAD,
                createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
              }),
              makeEvent({
                id: 'e3',
                notes: JS_URL_PAYLOAD,
                createdBy: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
              }),
            ],
            page: 1,
            pageSize: 50,
            total: 3,
            totalPages: 1,
          },
        ],
      },
      isLoading: false,
      isError: false,
      isFetchingNextPage: false,
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      refetch: vi.fn(),
    } as never);

    const { container } = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/trips/t1/expenses']}>
          <Routes>
            <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expectInertText(container, [
      SCRIPT_PAYLOAD,
      IMG_PAYLOAD,
      JS_URL_PAYLOAD,
      hostileCreator,
      tripName,
    ]);

    for (const payload of [SCRIPT_PAYLOAD, IMG_PAYLOAD, JS_URL_PAYLOAD]) {
      const row = screen.getByRole('button', {
        name: `View details for ${payload}`,
      });
      expect(row).toHaveAccessibleName(`View details for ${payload}`);
      expect(row.getAttribute('aria-label')).toBe(`View details for ${payload}`);
      const descriptionId = row.getAttribute('aria-describedby');
      expect(descriptionId).toBeTruthy();
      const description = document.getElementById(descriptionId!);
      expect(description).toBeTruthy();
      expect(description!.textContent).toContain('Shared expense');
      expect(description!.querySelectorAll('script')).toHaveLength(0);
    }

    const creatorRow = screen.getByRole('button', {
      name: `View details for ${SCRIPT_PAYLOAD}`,
    });
    const creatorDescription = document.getElementById(
      creatorRow.getAttribute('aria-describedby')!,
    );
    expect(creatorDescription).toHaveTextContent(
      `recorded by ${hostileCreator}`,
    );
    expect(creatorDescription!.querySelectorAll('script')).toHaveLength(0);
  });

  it('renders hostile trip names on TripsListPage as literal text', () => {
    const hostileTripName = `Trip ${SCRIPT_PAYLOAD} & ${IMG_PAYLOAD}`;
    mockedUseTrips.mockReturnValue({
      data: [
        mockTrip({ id: 't1', name: hostileTripName, status: 'ACTIVE' }),
        mockTrip({ id: 't2', name: `Old ${JS_URL_PAYLOAD}`, status: 'ARCHIVED' }),
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);

    const { container } = renderWithProviders(<TripsListPage />);

    expectInertText(container, [
      hostileTripName,
      `Old ${JS_URL_PAYLOAD}`,
    ]);

    const link = screen.getByRole('link', { name: new RegExp('Trip') });
    expect(link).toHaveAttribute('href', '/trips/t1');
    expect(link).toHaveTextContent(hostileTripName);
    expect(link).toHaveAccessibleName(expect.stringContaining(hostileTripName));
  });

  it('renders hostile member names on SettleUpPage as literal text', () => {
    const hostilePayer = `<img src=x onerror=alert(1)>`;
    const hostilePayee = `<script>alert('payee')</script> & Co`;
    mockedUseSuggestions.mockReturnValue({
      data: {
        tripId: 't1',
        suggestedSettlements: [
          {
            fromMemberId: 'm2',
            fromMemberName: hostilePayer,
            toMemberId: 'm1',
            toMemberName: hostilePayee,
            amount: 50000,
          },
        ],
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as never);

    const { container } = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/trips/t1/settle']}>
          <Routes>
            <Route path="/trips/:tripId/settle" element={<SettleUpPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expectInertText(container, [hostilePayer, hostilePayee]);

    const card = screen.getByRole('region', {
      name: `${hostilePayer} pays ${hostilePayee}`,
    });
    expect(card).toHaveTextContent(hostilePayer);
    expect(card).toHaveTextContent(hostilePayee);

    const payButton = screen.getByRole('button', {
      name: `Record payment from ${hostilePayer} to ${hostilePayee} (Rs 500.00)`,
    });
    expect(payButton).toHaveAccessibleName(
      `Record payment from ${hostilePayer} to ${hostilePayee} (Rs 500.00)`,
    );
    expect(payButton.querySelectorAll('script')).toHaveLength(0);
  });
});
