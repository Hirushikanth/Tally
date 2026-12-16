import { useState } from 'react';
import type { CSSProperties } from 'react';
import { useParams, Navigate } from 'react-router';
import { useInfiniteEvents } from '@/hooks/useEvents';
import { useTrip } from '@/hooks/useTrips';
import { MonoAmount } from '@/components/common/MonoAmount';
import { GlassCard } from '@/components/common/GlassCard';
import { Button } from '@/components/common/Button';
import { QueryErrorState } from '@/components/common/QueryErrorState';
import { EventDetailsModal } from '@/components/events/EventDetailsModal';
import { useUIStore } from '@/store/ui.store';
import { eventTypeLabel, formatDate } from '@/lib/utils';
import { categoryColor, normalizeCategoryLabel } from '@/lib/categories';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { BusinessEvent } from '@/api/types';
import { AddExpenseModal } from './modals/AddExpenseModal';
import { AddLoanModal } from './modals/AddLoanModal';
import { AddCashMovementModal } from './modals/AddCashMovementModal';
import { useAuthStore } from '@/store/auth.store';
import './ExpensesPage.css';

export function ExpensesPage() {
  const { tripId } = useParams<{ tripId: string }>();
  useDocumentTitle('All Expenses');
  const user = useAuthStore((s) => s.user);
  const [selectedEvent, setSelectedEvent] = useState<BusinessEvent | null>(null);
  const { data: trip } = useTrip(tripId ?? null);
  const {
    data: eventsData,
    isLoading,
    isError,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteEvents(tripId ?? null);
  const addExpenseModalOpen = useUIStore((s) => s.addExpenseModalOpen);
  const setAddExpenseModalOpen = useUIStore((s) => s.setAddExpenseModalOpen);
  const addLoanModalOpen = useUIStore((s) => s.addLoanModalOpen);
  const setAddLoanModalOpen = useUIStore((s) => s.setAddLoanModalOpen);
  const addCashMovementModalOpen = useUIStore((s) => s.addCashMovementModalOpen);
  const setAddCashMovementModalOpen = useUIStore((s) => s.setAddCashMovementModalOpen);

  if (!tripId) return <Navigate to="/trips" replace />;

  const myMember = trip?.members.find((m) => m.userId === user?.id);

  const events = eventsData?.pages.flatMap((page) => page.items) ?? [];
  const totalEvents = eventsData?.pages[0]?.total ?? 0;

  const sortedEvents = [...events].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return (
    <div className="expenses-page">
      <div className="expenses-header">
        <div>
          <h1 className="expenses-title">All Expenses</h1>
          <p className="expenses-sub">
            {totalEvents} expense{totalEvents !== 1 ? 's' : ''} in {trip?.name ?? '…'}
          </p>
        </div>
        <div className="expenses-actions">
          <Button onClick={() => setAddLoanModalOpen(true)}>Loan</Button>
          <Button onClick={() => setAddCashMovementModalOpen(true)}>
            Record payment
          </Button>
          <Button variant="primary" onClick={() => setAddExpenseModalOpen(true)}>
            Add expense
          </Button>
        </div>
      </div>

      <GlassCard className="expenses-list">
        {isLoading ? (
          <div className="expenses-loading" role="status">
            <div className="spinner" aria-hidden="true" />
            <span className="sr-only">Loading expenses…</span>
          </div>
        ) : isError ? (
          <QueryErrorState
            message="We could not load expenses for this trip."
            onRetry={() => refetch()}
          />
        ) : sortedEvents.length === 0 ? (
          <div className="empty-state expenses-empty">
            <div className="empty-state-icon" aria-hidden="true">🧾</div>
            <div className="empty-state-title">No expenses yet</div>
            <div className="empty-state-desc">
              Add your first expense to start tracking this trip's spending.
            </div>
            <Button variant="primary" onClick={() => setAddExpenseModalOpen(true)}>
              Add expense
            </Button>
          </div>
        ) : (
          <>
            {sortedEvents.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                currency={trip?.currency ?? 'LKR'}
                onSelect={() => setSelectedEvent(event)}
              />
            ))}
            {hasNextPage && (
              <div className="expenses-load-more">
                <Button
                  variant="ghost"
                  fullWidth
                  loading={isFetchingNextPage}
                  onClick={() => fetchNextPage()}
                >
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </GlassCard>

      <AddExpenseModal
        open={addExpenseModalOpen && !!myMember && !!trip}
        tripId={tripId}
        members={trip?.members ?? []}
        currency={trip?.currency ?? 'LKR'}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddExpenseModalOpen(false)}
      />

      <AddLoanModal
        open={addLoanModalOpen && !!myMember && !!trip}
        tripId={tripId}
        members={trip?.members ?? []}
        currency={trip?.currency ?? 'LKR'}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddLoanModalOpen(false)}
      />

      <AddCashMovementModal
        open={addCashMovementModalOpen && !!myMember && !!trip}
        tripId={tripId}
        members={trip?.members ?? []}
        currency={trip?.currency ?? 'LKR'}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddCashMovementModalOpen(false)}
      />

      <EventDetailsModal
        open={selectedEvent !== null}
        event={selectedEvent}
        currency={trip?.currency ?? 'LKR'}
        members={trip?.members ?? []}
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  );
}

function EventRow({
  event,
  currency,
  onSelect,
}: {
  event: BusinessEvent;
  currency: string;
  onSelect: () => void;
}) {
  const title = event.notes?.trim() || eventTypeLabel(event.type);
  const category = event.category?.trim()
    ? normalizeCategoryLabel(event.category)
    : null;
  const typeLabel = eventTypeLabel(event.type);
  const creator = event.createdBy?.name ?? 'Unknown';

  return (
    <button
      type="button"
      className="expenses-row"
      aria-label={`View details for ${title}`}
      onClick={onSelect}
    >
      <span
        className="category-dot expenses-dot"
        style={{ '--c': categoryColor(event.category) } as CSSProperties}
        aria-hidden="true"
      />
      <span className="expenses-main">
        <span className="expenses-row-title">{title}</span>
        <span className="expenses-row-meta">
          {category && (
            <>
              <span>{category}</span>
              <span className="expenses-sep" aria-hidden="true">·</span>
            </>
          )}
          <span>{typeLabel}</span>
          <span className="expenses-sep" aria-hidden="true">·</span>
          <span>recorded by {creator}</span>
          <span className="expenses-sep" aria-hidden="true">·</span>
          <span>{formatDate(event.createdAt)}</span>
        </span>
      </span>
      <span className="expenses-row-amount">
        <MonoAmount value={event.amount} currency={currency} />
      </span>
    </button>
  );
}
