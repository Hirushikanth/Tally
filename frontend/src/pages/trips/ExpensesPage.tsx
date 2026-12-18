import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useParams, Navigate } from 'react-router';
import { useInfiniteEvents } from '@/hooks/useEvents';
import { useTrip } from '@/hooks/useTrips';
import { MonoAmount } from '@/components/common/MonoAmount';
import { GlassCard } from '@/components/common/GlassCard';
import { Button } from '@/components/common/Button';
import { ActionMenu } from '@/components/common/ActionMenu';
import type { ActionMenuItem } from '@/components/common/ActionMenu';
import { QueryErrorState } from '@/components/common/QueryErrorState';
import { StateMessage } from '@/components/common/StateMessage';
import { LoadingState, Skeleton } from '@/components/common/Skeleton';
import { ReceiptIcon } from '@/components/common/icons';
import { EventDetailsModal } from '@/components/events/EventDetailsModal';
import { useUIStore } from '@/store/ui.store';
import { eventTypeLabel, formatAmount, formatDate, activityCountLabel } from '@/lib/utils';
import { categoryColor, normalizeCategoryLabel } from '@/lib/categories';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { BusinessEvent } from '@/api/types';
import { AddExpenseModal } from './modals/AddExpenseModal';
import { AddLoanModal } from './modals/AddLoanModal';
import { AddCashMovementModal } from './modals/AddCashMovementModal';
import { RefundModal } from './modals/RefundModal';
import { AdjustBalancesModal } from './modals/AdjustBalancesModal';
import { ArchivedTripBanner } from '@/components/trips/ArchivedTripBanner';
import { canAdjustBalances, canWriteEvents } from '@/lib/permissions';
import { useAuthStore } from '@/store/auth.store';
import './ExpensesPage.css';

export function ExpensesPage() {
  const { tripId } = useParams<{ tripId: string }>();
  useDocumentTitle('All Expenses');
  const user = useAuthStore((s) => s.user);
  const [selectedEvent, setSelectedEvent] = useState<BusinessEvent | null>(null);
  const [refundTarget, setRefundTarget] = useState<BusinessEvent | null>(null);
  const detailsTriggerRef = useRef<HTMLElement | null>(null);
  const actionsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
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
  const canWrite = canWriteEvents(trip, myMember);
  const canAdjust = canAdjustBalances(trip, myMember);

  const moreActions: ActionMenuItem[] = [];
  if (canWrite) {
    moreActions.push(
      {
        id: 'add-loan',
        label: 'Loan',
        onSelect: () => setAddLoanModalOpen(true),
      },
      {
        id: 'record-payment',
        label: 'Record payment',
        onSelect: () => setAddCashMovementModalOpen(true),
      },
    );
  }
  if (canAdjust) {
    moreActions.push({
      id: 'adjust-balances',
      label: 'Adjust balances',
      onSelect: () => setAdjustModalOpen(true),
    });
  }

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
            {isLoading
              ? 'Loading activities…'
              : isError
                ? 'Activities unavailable'
                : `${activityCountLabel(totalEvents)} in ${trip?.name ?? '…'}`}
          </p>
        </div>
        {(canWrite || moreActions.length > 0) && (
          <div className="expenses-actions">
            {canWrite && (
              <Button
                variant="primary"
                onClick={() => setAddExpenseModalOpen(true)}
              >
                Add expense
              </Button>
            )}
            {moreActions.length > 0 && (
              <ActionMenu
                items={moreActions}
                triggerRef={actionsTriggerRef}
              />
            )}
          </div>
        )}
      </div>

      <ArchivedTripBanner status={trip?.status ?? 'ACTIVE'} />

      <GlassCard className="expenses-list">
        {isLoading ? (
          <LoadingState className="expenses-loading" label="Loading expenses…">
            {[0, 1, 2, 3, 4].map((index) => (
              <div
                key={index}
                className="expenses-row expenses-row--skeleton"
                aria-hidden="true"
              >
                <Skeleton className="expenses-skeleton-dot" />
                <span className="expenses-main">
                  <Skeleton className="skeleton-line expenses-skeleton-title" />
                  <Skeleton className="skeleton-line expenses-skeleton-meta" />
                </span>
                <Skeleton className="skeleton-line expenses-skeleton-amount" />
              </div>
            ))}
          </LoadingState>
        ) : isError ? (
          <QueryErrorState
            message="We could not load expenses for this trip."
            onRetry={() => refetch()}
          />
        ) : sortedEvents.length === 0 ? (
          <StateMessage
            className="expenses-empty"
            icon={<ReceiptIcon size={24} />}
            title="No expenses yet"
            description={
              canWrite
                ? "Add your first expense to start tracking this trip's spending."
                : trip?.status === 'ARCHIVED'
                  ? 'This trip is archived and read-only. Nothing has been recorded in it yet.'
                  : 'Members with edit access can record expenses and other activity here.'
            }
            action={
              canWrite ? (
                <Button
                  variant="primary"
                  onClick={() => setAddExpenseModalOpen(true)}
                >
                  Add expense
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {sortedEvents.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                currency={trip?.currency ?? 'LKR'}
                onSelect={(trigger) => {
                  detailsTriggerRef.current = trigger;
                  setSelectedEvent(event);
                }}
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
        open={addExpenseModalOpen && !!myMember && !!trip && canWrite}
        tripId={tripId}
        members={trip?.members ?? []}
        currency={trip?.currency ?? 'LKR'}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddExpenseModalOpen(false)}
      />

      <AddLoanModal
        open={addLoanModalOpen && !!myMember && !!trip && canWrite}
        tripId={tripId}
        members={trip?.members ?? []}
        currency={trip?.currency ?? 'LKR'}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddLoanModalOpen(false)}
      />

      <AddCashMovementModal
        open={addCashMovementModalOpen && !!myMember && !!trip && canWrite}
        tripId={tripId}
        members={trip?.members ?? []}
        currency={trip?.currency ?? 'LKR'}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddCashMovementModalOpen(false)}
      />

      <RefundModal
        open={refundTarget !== null && canWrite}
        tripId={tripId}
        event={refundTarget}
        currency={trip?.currency ?? 'LKR'}
        onClose={() => setRefundTarget(null)}
        returnFocusTo={detailsTriggerRef.current}
      />

      <AdjustBalancesModal
        open={adjustModalOpen && canAdjust}
        tripId={tripId}
        members={trip?.members ?? []}
        currency={trip?.currency ?? 'LKR'}
        onClose={() => setAdjustModalOpen(false)}
      />

      <EventDetailsModal
        open={selectedEvent !== null}
        event={selectedEvent}
        currency={trip?.currency ?? 'LKR'}
        members={trip?.members ?? []}
        canRefund={canWrite}
        onRefund={(event) => {
          setSelectedEvent(null);
          setRefundTarget(event);
        }}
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
  onSelect: (trigger: HTMLElement) => void;
}) {
  const title = event.notes?.trim() || eventTypeLabel(event.type);
  const category = event.category?.trim()
    ? normalizeCategoryLabel(event.category)
    : null;
  const typeLabel = eventTypeLabel(event.type);
  const creator = event.createdBy?.name ?? 'Unknown';
  const descriptionId = `expense-row-summary-${event.id}`;
  const summary = [
    typeLabel,
    category,
    event.createdBy?.name ? `recorded by ${event.createdBy.name}` : null,
    formatDate(event.createdAt),
    formatAmount(event.amount, currency),
  ]
    .filter((part): part is string => Boolean(part))
    .join(', ');

  return (
    <button
      type="button"
      className="expenses-row"
      aria-label={`View details for ${title}`}
      aria-describedby={descriptionId}
      onClick={(event) => onSelect(event.currentTarget)}
    >
      <span id={descriptionId} className="sr-only">
        {summary}
      </span>
      <span
        className="category-dot expenses-dot"
        style={{ '--c': categoryColor(event.category) } as CSSProperties}
        aria-hidden="true"
      />
      <span className="expenses-main" aria-hidden="true">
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
      <span className="expenses-row-amount" aria-hidden="true">
        <MonoAmount value={event.amount} currency={currency} />
      </span>
    </button>
  );
}
