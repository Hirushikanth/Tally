import { useState } from 'react';
import { useParams, Navigate, Link } from 'react-router';
import { useTrip } from '@/hooks/useTrips';
import { useSuggestions } from '@/hooks/useSettlements';
import { useCreateCashMovement } from '@/hooks/useEvents';
import { useUIStore } from '@/store/ui.store';
import { useAuthStore } from '@/store/auth.store';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { MonoAmount } from '@/components/common/MonoAmount';
import { QueryErrorState } from '@/components/common/QueryErrorState';
import { StateMessage } from '@/components/common/StateMessage';
import { LoadingState, Skeleton } from '@/components/common/Skeleton';
import { CheckCircleIcon } from '@/components/common/icons';
import { ArchivedTripBanner } from '@/components/trips/ArchivedTripBanner';
import { getApiErrorMessage } from '@/api/errors';
import { canWriteEvents } from '@/lib/permissions';
import { formatAmount } from '@/lib/utils';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { SuggestedSettlement } from '@/api/types';
import './SettleUpPage.css';

export function SettleUpPage() {
  const { tripId } = useParams<{ tripId: string }>();
  useDocumentTitle('Settle up');
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(() => new Set());
  const [lastSettled, setLastSettled] = useState<SuggestedSettlement | null>(
    null,
  );

  const {
    data: trip,
    isLoading: tripLoading,
    isError: tripError,
    refetch: refetchTrip,
  } = useTrip(tripId ?? null);
  const {
    data: suggestionsData,
    isLoading: suggestionsLoading,
    isError: suggestionsError,
    refetch: refetchSuggestions,
  } = useSuggestions(tripId ?? null);
  const createCashMovement = useCreateCashMovement(tripId ?? '');

  if (!tripId) return <Navigate to="/trips" replace />;

  if (tripLoading) {
    return (
      <LoadingState
        className="settle-page settle-loading-page"
        label="Loading trip…"
      >
        <div className="settle-header" aria-hidden="true">
          <div className="settle-heading">
            <Skeleton className="skeleton-line settle-skeleton-page-title" />
            <Skeleton className="skeleton-line settle-skeleton-page-sub" />
          </div>
        </div>
        <div className="settle-list" aria-hidden="true">
          {[0, 1].map((index) => (
            <div
              key={index}
              className="glass settle-card settle-card--skeleton"
            >
              <div className="settle-transfer">
                <div className="settle-person">
                  <Skeleton className="skeleton-circle settle-skeleton-avatar" />
                  <Skeleton className="skeleton-line settle-skeleton-name" />
                </div>
                <Skeleton className="skeleton-line settle-skeleton-link" />
                <div className="settle-person">
                  <Skeleton className="skeleton-circle settle-skeleton-avatar" />
                  <Skeleton className="skeleton-line settle-skeleton-name" />
                </div>
              </div>
              <div className="settle-action">
                <Skeleton className="skeleton-line settle-skeleton-amount" />
                <Skeleton className="skeleton-pill settle-skeleton-button" />
              </div>
            </div>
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

  const suggestions = suggestionsData?.suggestedSettlements ?? [];
  const myMember = trip.members.find((m) => m.userId === user?.id);
  const canRecordPayment = canWriteEvents(trip, myMember);
  const isRecording = pendingKeys.size > 0;
  // All-event count distinguishes a genuinely settled trip from one with no
  // activity at all; the count itself stays an all-event count.
  const eventCount = trip._count?.businessEvents ?? 0;

  const handleSettle = async (s: SuggestedSettlement, key: string) => {
    if (!canRecordPayment || pendingKeys.has(key)) return;
    setPendingKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    try {
      await createCashMovement.mutateAsync({
        cashPayerMemberId: s.fromMemberId,
        cashReceiverMemberId: s.toMemberId,
        amount: s.amount,
        type: 'SETTLEMENT',
        notes: `Settlement: ${s.fromMemberName} → ${s.toMemberName}`,
      });
      setLastSettled(s);
      addToast({
        message: `Recorded settlement of ${formatAmount(s.amount, trip.currency)}`,
        type: 'success',
      });
    } catch (err) {
      addToast({
        message: getApiErrorMessage(err, 'Failed to record settlement'),
        type: 'error',
      });
    } finally {
      setPendingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  return (
    <div className="settle-page">
      <div className="settle-header">
        <div className="settle-heading">
          <h1 className="settle-title">Settle up</h1>
          <p className="settle-sub">
            Suggested transfers to square up {trip.name}.
          </p>
        </div>
      </div>

      <ArchivedTripBanner status={trip.status} />

      {/* Immediate, settlement-specific pending feedback while the POST is in
          flight. Never labelled as success; cleared with the request. */}
      <p className="sr-only" role="status" aria-live="polite">
        {isRecording ? 'Recording payment…' : ''}
      </p>

      {/* Persistent confirmation for the last recorded payment; replaces
          itself on the next settlement and disappears on navigation. */}
      {lastSettled && (
        <div className="glass settle-confirmation" role="status">
          <span className="settle-confirmation-icon" aria-hidden="true">
            <CheckCircleIcon size={20} />
          </span>
          <span>
            Payment recorded: {lastSettled.fromMemberName} →{' '}
            {lastSettled.toMemberName}{' '}
            <MonoAmount
              value={lastSettled.amount}
              currency={trip.currency}
              className="settle-confirmation-amount"
            />
          </span>
        </div>
      )}

      {suggestionsLoading ? (
        <LoadingState
          className="settle-loading"
          label="Loading settlement suggestions…"
        >
          {[0, 1].map((index) => (
            <div
              key={index}
              className="glass settle-card settle-card--skeleton"
              aria-hidden="true"
            >
              <div className="settle-transfer">
                <div className="settle-person">
                  <Skeleton className="skeleton-circle settle-skeleton-avatar" />
                  <Skeleton className="skeleton-line settle-skeleton-name" />
                </div>
                <Skeleton className="skeleton-line settle-skeleton-link" />
                <div className="settle-person">
                  <Skeleton className="skeleton-circle settle-skeleton-avatar" />
                  <Skeleton className="skeleton-line settle-skeleton-name" />
                </div>
              </div>
              <div className="settle-action">
                <Skeleton className="skeleton-line settle-skeleton-amount" />
                <Skeleton className="skeleton-pill settle-skeleton-button" />
              </div>
            </div>
          ))}
        </LoadingState>
      ) : suggestionsError ? (
        <QueryErrorState
          message="We could not load settlement suggestions."
          onRetry={() => refetchSuggestions()}
        />
      ) : suggestions.length === 0 ? (
        <StateMessage
          as="section"
          align="start"
          className="glass settle-empty"
          icon={<CheckCircleIcon size={24} />}
          title={
            eventCount > 0
              ? 'Everyone is square'
              : canRecordPayment
                ? 'Nothing to settle yet'
                : 'No activity yet'
          }
          titleAs="h2"
          titleId="settle-empty-title"
          description={
            eventCount > 0
              ? canRecordPayment
                ? `All transfers in ${trip.name} are recorded. New activity will refresh the suggestions here.`
                : `All balances in ${trip.name} are settled.`
              : canRecordPayment
                ? `Add an expense in ${trip.name} and suggested transfers will appear here.`
                : `${trip.name} has no recorded activity yet.`
          }
          action={
            <div className="settle-empty-links">
              <Link
                to={`/trips/${tripId}/expenses`}
                className="settle-empty-link"
              >
                View expenses
              </Link>
              <span className="settle-empty-sep" aria-hidden="true">
                ·
              </span>
              <Link to={`/trips/${tripId}`} className="settle-empty-link">
                Trip overview
              </Link>
            </div>
          }
        />
      ) : (
        <div className="settle-list">
          {suggestions.map((s, idx) => {
            const key = `${idx}-${s.fromMemberId}-${s.toMemberId}-${s.amount}`;
            const isPending = pendingKeys.has(key);

            return (
              <section
                key={key}
                className="glass settle-card enter-fade-up"
                style={{ animationDelay: `${idx * 40}ms` }}
                aria-label={`${s.fromMemberName} pays ${s.toMemberName}`}
              >
                <div className="settle-transfer">
                  <div className="settle-person">
                    <Avatar name={s.fromMemberName} size="lg" />
                    <span className="settle-person-name">
                      {s.fromMemberName}
                    </span>
                  </div>
                  <span className="sr-only">pays</span>
                  <span className="settle-link" aria-hidden="true" />
                  <div className="settle-person">
                    <Avatar name={s.toMemberName} size="lg" />
                    <span className="settle-person-name">{s.toMemberName}</span>
                  </div>
                </div>

                <div className="settle-action">
                  <MonoAmount
                    value={s.amount}
                    currency={trip.currency}
                    className="settle-amount"
                  />
                  {canRecordPayment && (
                    <Button
                      variant="primary"
                      loading={isPending}
                      disabled={isPending}
                      aria-label={`Record payment from ${s.fromMemberName} to ${s.toMemberName} (${formatAmount(s.amount, trip.currency)})`}
                      onClick={() => handleSettle(s, key)}
                    >
                      Record payment
                    </Button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
