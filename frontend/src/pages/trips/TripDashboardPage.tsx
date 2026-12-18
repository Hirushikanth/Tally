import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useParams, Navigate } from 'react-router';
import { useTrip, useTripSummary } from '@/hooks/useTrips';
import { useBalances } from '@/hooks/useLedger';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { Button } from '@/components/common/Button';
import { ActionMenu } from '@/components/common/ActionMenu';
import type { ActionMenuItem } from '@/components/common/ActionMenu';
import { MonoAmount } from '@/components/common/MonoAmount';
import { QueryErrorState } from '@/components/common/QueryErrorState';
import { LoadingState, Skeleton } from '@/components/common/Skeleton';
import { BalanceChart } from '@/components/ledger/BalanceChart';
import { EventDetailsModal } from '@/components/events/EventDetailsModal';
import { AddExpenseModal } from './modals/AddExpenseModal';
import { AddLoanModal } from './modals/AddLoanModal';
import { AddCashMovementModal } from './modals/AddCashMovementModal';
import { AddMemberModal } from './modals/AddMemberModal';
import { ArchiveTripModal } from './modals/ArchiveTripModal';
import { LeaveTripModal } from './modals/LeaveTripModal';
import { RefundModal } from './modals/RefundModal';
import { AdjustBalancesModal } from './modals/AdjustBalancesModal';
import { ArchivedTripBanner } from '@/components/trips/ArchivedTripBanner';
import {
  canAdjustBalances,
  canArchiveTrip,
  canLeaveTrip,
  canManageMembers,
  canWriteEvents,
} from '@/lib/permissions';
import { formatAmount, eventTypeLabel, formatDate } from '@/lib/utils';
import { categoryColor, normalizeCategoryLabel } from '@/lib/categories';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { BusinessEvent, TripMember } from '@/api/types';
import './TripDashboardPage.css';

export function TripDashboardPage() {
  const { tripId } = useParams<{ tripId: string }>();
  const user = useAuthStore((s) => s.user);
  const [selectedEvent, setSelectedEvent] = useState<BusinessEvent | null>(null);
  const [refundTarget, setRefundTarget] = useState<BusinessEvent | null>(null);
  const detailsTriggerRef = useRef<HTMLElement | null>(null);
  const actionsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const setAddExpenseModalOpen = useUIStore((s) => s.setAddExpenseModalOpen);
  const setAddLoanModalOpen = useUIStore((s) => s.setAddLoanModalOpen);
  const setAddCashMovementModalOpen = useUIStore((s) => s.setAddCashMovementModalOpen);
  const setAddMemberModalOpen = useUIStore((s) => s.setAddMemberModalOpen);
  const addExpenseModalOpen = useUIStore((s) => s.addExpenseModalOpen);
  const addLoanModalOpen = useUIStore((s) => s.addLoanModalOpen);
  const addCashMovementModalOpen = useUIStore((s) => s.addCashMovementModalOpen);
  const addMemberModalOpen = useUIStore((s) => s.addMemberModalOpen);

  const { data: trip, isLoading: tripLoading, isError: tripError, refetch: refetchTrip } = useTrip(tripId ?? null);
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    refetch: refetchSummary,
  } = useTripSummary(tripId ?? null);
  const {
    data: balancesData,
    isLoading: balancesLoading,
    isError: balancesError,
    refetch: refetchBalances,
  } = useBalances(tripId ?? null);
  useDocumentTitle(trip?.name ?? 'Trip');

  const categories = summary?.categories ?? [];
  const recentEvents = summary?.recentEvents ?? [];

  if (!tripId) return <Navigate to="/trips" replace />;

  if (tripLoading) {
    return (
      <LoadingState
        className="dashboard dashboard-loading"
        label="Loading trip…"
      >
        <div className="dashboard-topbar" aria-hidden="true">
          <div className="dashboard-heading">
            <Skeleton className="skeleton-line dashboard-skeleton-title" />
            <Skeleton className="skeleton-line dashboard-skeleton-sub" />
          </div>
        </div>
        <div className="dashboard-figures" aria-hidden="true">
          {[0, 1].map((index) => (
            <div key={index} className="dashboard-figure">
              <Skeleton className="skeleton-line dashboard-skeleton-label" />
              <Skeleton className="skeleton-line dashboard-skeleton-figure" />
            </div>
          ))}
        </div>
        <Skeleton className="dashboard-skeleton-chart" />
        <div className="dashboard-two" aria-hidden="true">
          {[0, 1].map((index) => (
            <Skeleton
              key={index}
              className="dashboard-skeleton-overview"
            />
          ))}
        </div>
      </LoadingState>
    );
  }

  if (tripError || !trip) {
    return (
      <QueryErrorState
        message="We could not load this trip."
        onRetry={() => refetchTrip()}
      />
    );
  }

  // Find the current user's member record and backend-computed position.
  const myMember = trip.members.find((m) => m.userId === user?.id);
  const myBalance = balancesData?.balances.find((b) => b.userId === user?.id);
  const memberCount = trip.members.length;
  const canWrite = canWriteEvents(trip, myMember);
  const canAdjust = canAdjustBalances(trip, myMember);
  const canManage = canManageMembers(trip, myMember);
  const canArchive = canArchiveTrip(trip, myMember);
  const canLeave = canLeaveTrip(trip, myMember);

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
  if (canManage) {
    moreActions.push({
      id: 'add-member',
      label: 'Add member',
      onSelect: () => setAddMemberModalOpen(true),
    });
  }
  if (canAdjust) {
    moreActions.push({
      id: 'adjust-balances',
      label: 'Adjust balances',
      onSelect: () => setAdjustModalOpen(true),
    });
  }
  if (canArchive) {
    moreActions.push({
      id: 'archive-trip',
      label: 'Archive trip',
      variant: 'danger',
      onSelect: () => setArchiveModalOpen(true),
    });
  }
  if (canLeave) {
    moreActions.push({
      id: 'leave-trip',
      label: 'Leave trip',
      variant: 'danger',
      onSelect: () => setLeaveModalOpen(true),
    });
  }

  let positionLabel = 'Your position';
  let positionValue = '—';
  let positionTone = 'dashboard-figure-value--muted';

  if (!myMember) {
    positionValue = 'Not a member';
  } else if (balancesLoading) {
    positionValue = '…';
  } else if (balancesError || !myBalance) {
    positionValue = '—';
  } else if (myBalance.balance > 0) {
    positionLabel = 'You are owed';
    positionValue = formatAmount(myBalance.balance, trip.currency);
    positionTone = 'dashboard-figure-value--owed';
  } else if (myBalance.balance < 0) {
    positionLabel = 'You owe';
    positionValue = formatAmount(Math.abs(myBalance.balance), trip.currency);
    positionTone = 'dashboard-figure-value--owe';
  } else {
    positionLabel = 'You are';
    positionValue = 'square';
    positionTone = '';
  }

  return (
    <div className="dashboard">
      {/* Top bar */}
      <div className="dashboard-topbar">
        <div className="dashboard-heading">
          <h1 className="dashboard-title">{trip.name}</h1>
          <p className="dashboard-sub">
            <span>
              {memberCount} traveler{memberCount !== 1 ? 's' : ''}
            </span>
            <span className="dashboard-sep" aria-hidden="true">
              ·
            </span>
            <span>{trip.currency}</span>
            {trip.description && (
              <>
                <span className="dashboard-sep" aria-hidden="true">
                  ·
                </span>
                <span>{trip.description}</span>
              </>
            )}
          </p>
        </div>
        {(canWrite || moreActions.length > 0) && (
          <div className="dashboard-actions">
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

      <ArchivedTripBanner status={trip.status} />

      {/* Headline figures */}
      <dl className="dashboard-figures">
        <div className="dashboard-figure">
          <dt>Spent together</dt>
          <dd>
            {summaryLoading
              ? '…'
              : summaryError
              ? '—'
              : formatAmount(summary?.totalSpent ?? 0, trip.currency)}
          </dd>
        </div>
        <div className="dashboard-figure">
          <dt>{positionLabel}</dt>
          <dd className={positionTone}>{positionValue}</dd>
        </div>
      </dl>

      {/* Where everyone stands (zero-line chart) */}
      <BalanceChart
        balances={balancesData?.balances ?? []}
        totalSum={balancesData?.totalSum}
        currentUserId={user?.id}
        currency={trip.currency}
        isLoading={balancesLoading}
        isError={balancesError}
        onRetry={() => refetchBalances()}
      />

      {/* Spending + recent activity */}
      <div className="dashboard-two">
        <section className="glass overview-card" aria-labelledby="spending-heading">
          <h2 id="spending-heading">Where the money went</h2>
          {summaryLoading ? (
            <CardLoading label="Loading spending breakdown…" variant="spending" />
          ) : summaryError ? (
            <CardError
              message="We could not load spending."
              onRetry={() => refetchSummary()}
            />
          ) : categories.length === 0 ? (
            <p className="overview-empty">
              {canWrite
                ? 'No shared spending yet. Add an expense and the breakdown will appear here.'
                : 'No shared spending recorded yet.'}
            </p>
          ) : (
            <>
              <div className="category-seg" aria-hidden="true">
                {categories.map((entry) => (
                  <span
                    key={entry.category}
                    style={{
                      flexGrow: entry.amount,
                      flexBasis: 0,
                      background: categoryColor(entry.category),
                    }}
                  />
                ))}
              </div>
              <ul className="category-legend">
                {categories.map((entry) => (
                  <li key={entry.category} className="category-legend-row">
                    <span className="category-legend-name">
                      <span
                        className="category-dot"
                        style={
                          { '--c': categoryColor(entry.category) } as CSSProperties
                        }
                        aria-hidden="true"
                      />
                      {entry.category}
                    </span>
                    <span className="category-legend-amount">
                      {formatAmount(entry.amount, trip.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="glass overview-card" aria-labelledby="latest-heading">
          <h2 id="latest-heading">Latest</h2>
          {summaryLoading ? (
            <CardLoading label="Loading recent activity…" variant="activity" />
          ) : summaryError ? (
            <CardError
              message="We could not load recent activity."
              onRetry={() => refetchSummary()}
            />
          ) : recentEvents.length === 0 ? (
            <p className="overview-empty">
              {canWrite
                ? 'No activity yet. Add an expense, loan, or payment to see it here.'
                : 'Nothing has been recorded in this trip yet.'}
            </p>
          ) : (
            <div className="latest-list">
              {recentEvents.map((event) => (
                <LatestRow
                  key={event.id}
                  event={event}
                  members={trip.members}
                  currency={trip.currency}
                  onSelect={(trigger) => {
                    detailsTriggerRef.current = trigger;
                    setSelectedEvent(event);
                  }}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Modals */}
      <AddExpenseModal
        open={addExpenseModalOpen && !!myMember && canWrite}
        tripId={tripId}
        members={trip.members}
        currency={trip.currency}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddExpenseModalOpen(false)}
      />

      <AddLoanModal
        open={addLoanModalOpen && !!myMember && canWrite}
        tripId={tripId}
        members={trip.members}
        currency={trip.currency}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddLoanModalOpen(false)}
      />

      <AddCashMovementModal
        open={addCashMovementModalOpen && !!myMember && canWrite}
        tripId={tripId}
        members={trip.members}
        currency={trip.currency}
        currentMemberId={myMember?.id ?? ''}
        onClose={() => setAddCashMovementModalOpen(false)}
      />

      <AddMemberModal
        open={addMemberModalOpen && canManage}
        tripId={tripId}
        onClose={() => setAddMemberModalOpen(false)}
      />

      <AdjustBalancesModal
        open={adjustModalOpen && canAdjust}
        tripId={tripId}
        members={trip.members}
        currency={trip.currency}
        onClose={() => setAdjustModalOpen(false)}
      />

      <RefundModal
        open={refundTarget !== null && canWrite}
        tripId={tripId}
        event={refundTarget}
        currency={trip.currency}
        onClose={() => setRefundTarget(null)}
        returnFocusTo={detailsTriggerRef.current}
      />

      <ArchiveTripModal
        open={archiveModalOpen && canArchive}
        tripId={tripId}
        tripName={trip.name}
        onClose={() => setArchiveModalOpen(false)}
      />

      <LeaveTripModal
        open={leaveModalOpen && canLeave}
        tripId={tripId}
        tripName={trip.name}
        currency={trip.currency}
        balance={myBalance?.balance ?? null}
        balanceLoading={balancesLoading}
        onClose={() => setLeaveModalOpen(false)}
      />

      <EventDetailsModal
        open={selectedEvent !== null}
        event={selectedEvent}
        currency={trip.currency}
        members={trip.members}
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

// ── Sub-components ──

function CardLoading({
  label,
  variant,
}: {
  label: string;
  variant: 'spending' | 'activity';
}) {
  if (variant === 'spending') {
    return (
      <LoadingState className="overview-state" label={label}>
        <Skeleton className="skeleton-line overview-skeleton-seg" />
        <div className="overview-skeleton-rows" aria-hidden="true">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="overview-skeleton-row">
              <Skeleton className="overview-skeleton-dot" />
              <Skeleton className="skeleton-line overview-skeleton-name" />
              <Skeleton className="skeleton-line overview-skeleton-amount" />
            </div>
          ))}
        </div>
      </LoadingState>
    );
  }

  return (
    <LoadingState className="overview-state" label={label}>
      <div className="overview-skeleton-rows" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="overview-skeleton-row">
            <Skeleton className="overview-skeleton-dot" />
            <div className="overview-skeleton-lines">
              <Skeleton className="skeleton-line overview-skeleton-title" />
              <Skeleton className="skeleton-line overview-skeleton-meta" />
            </div>
            <Skeleton className="skeleton-line overview-skeleton-amount" />
          </div>
        ))}
      </div>
    </LoadingState>
  );
}

function CardError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="overview-error">
      <p>{message}</p>
      <Button variant="primary" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function LatestRow({
  event,
  members,
  currency,
  onSelect,
}: {
  event: BusinessEvent;
  members: TripMember[];
  currency: string;
  onSelect: (trigger: HTMLElement) => void;
}) {
  const title = event.notes?.trim() || eventTypeLabel(event.type);
  const meta = buildEventMeta(event, members);

  return (
    <button
      type="button"
      className="latest-row"
      onClick={(event) => onSelect(event.currentTarget)}
    >
      <span className="sr-only">View details for </span>
      <span
        className="category-dot latest-dot"
        style={{ '--c': categoryColor(event.category) } as CSSProperties}
        aria-hidden="true"
      />
      <span className="latest-main">
        <span className="latest-title">{title}</span>
        <span className="latest-meta">{meta}</span>
      </span>
      <span className="latest-amount">
        <MonoAmount value={event.amount} currency={currency} size="14px" />
      </span>
    </button>
  );
}

function buildEventMeta(event: BusinessEvent, members: TripMember[]): string {
  const date = formatDate(event.createdAt);

  if (event.type === 'SHARED_EXPENSE') {
    const payerId = event.metadata?.payers?.[0]?.memberId;
    const payerName = payerId
      ? members.find((member) => member.id === payerId)?.user.name
      : undefined;
    const parts = [normalizeCategoryLabel(event.category), date];
    if (payerName) {
      parts.push(`paid by ${payerName}`);
    } else if (event.createdBy?.name) {
      parts.push(`created by ${event.createdBy.name}`);
    }
    return parts.join(' · ');
  }

  const parts = [eventTypeLabel(event.type), date];
  if (event.createdBy?.name) {
    parts.push(`recorded by ${event.createdBy.name}`);
  }
  return parts.join(' · ');
}
