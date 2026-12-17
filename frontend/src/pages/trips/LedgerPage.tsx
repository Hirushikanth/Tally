import type { CSSProperties } from 'react';
import { useParams, Navigate, useSearchParams } from 'react-router';
import { useTrip } from '@/hooks/useTrips';
import { useMemberLedger } from '@/hooks/useLedger';
import { useAuthStore } from '@/store/auth.store';
import { GlassCard } from '@/components/common/GlassCard';
import { Avatar } from '@/components/common/Avatar';
import { QueryErrorState } from '@/components/common/QueryErrorState';
import { StateMessage } from '@/components/common/StateMessage';
import { LoadingState, Skeleton } from '@/components/common/Skeleton';
import { BookOpenIcon, CheckIcon } from '@/components/common/icons';
import { ArchivedTripBanner } from '@/components/trips/ArchivedTripBanner';
import {
  formatDate,
  formatSignedAmount,
  eventTypeLabel,
} from '@/lib/utils';
import { categoryColor, normalizeCategoryLabel } from '@/lib/categories';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { MemberLedgerEntry } from '@/api/types';
import './LedgerPage.css';

export function LedgerPage() {
  const { tripId } = useParams<{ tripId: string }>();
  useDocumentTitle('Member Ledger');
  const user = useAuthStore((s) => s.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    data: trip,
    isLoading: tripLoading,
    isError: tripError,
    refetch: refetchTrip,
  } = useTrip(tripId ?? null);

  const requestedMemberId = searchParams.get('member');
  const requestedMember = requestedMemberId
    ? trip?.members.find((m) => m.id === requestedMemberId)
    : undefined;
  const activeMemberId =
    requestedMember?.id ??
    trip?.members.find((m) => m.userId === user?.id)?.id ??
    trip?.members[0]?.id ??
    null;

  const { data: ledger, isLoading, isError, refetch } = useMemberLedger(
    tripId ?? '',
    activeMemberId ?? '',
  );

  if (!tripId) return <Navigate to="/trips" replace />;

  if (tripLoading) {
    return (
      <LoadingState
        className="ledger-page ledger-loading"
        label="Loading trip…"
      >
        <div className="ledger-header" aria-hidden="true">
          <div className="ledger-heading">
            <Skeleton className="skeleton-line ledger-skeleton-page-title" />
            <Skeleton className="skeleton-line ledger-skeleton-page-sub" />
          </div>
        </div>
        <div className="ledger-members" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <Skeleton
              key={index}
              className="skeleton-pill ledger-skeleton-chip"
            />
          ))}
        </div>
        <div className="ledger-summary" aria-hidden="true">
          {[0, 1].map((index) => (
            <Skeleton
              key={index}
              className="ledger-skeleton-summary"
            />
          ))}
        </div>
        <div className="glass ledger-list" aria-hidden="true">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="ledger-row ledger-row--skeleton">
              <Skeleton className="ledger-skeleton-dot" />
              <div className="ledger-main">
                <Skeleton className="skeleton-line ledger-skeleton-title" />
                <Skeleton className="skeleton-line ledger-skeleton-meta" />
              </div>
              <div className="ledger-amounts">
                <Skeleton className="skeleton-line ledger-skeleton-amount" />
                <Skeleton className="skeleton-line ledger-skeleton-running" />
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

  const activeMember = trip.members.find((m) => m.id === activeMemberId);
  const currency = trip.currency;

  const selectMember = (memberId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('member', memberId);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="ledger-page">
      <div className="ledger-header">
        <div className="ledger-heading">
          <h1 className="ledger-title">Member Ledger</h1>
          <p className="ledger-sub">
            Every money movement for one person in {trip.name}, in order, with
            the running total.
          </p>
        </div>
      </div>

      <ArchivedTripBanner status={trip.status} />

      {/* Member selector */}
      <div className="ledger-members" role="group" aria-label="Choose member">
        {trip.members.map((m) => {
          const isActive = m.id === activeMemberId;
          return (
            <button
              key={m.id}
              type="button"
              className={`ledger-member-chip${isActive ? ' active' : ''}`}
              aria-label={m.user.name}
              aria-pressed={isActive}
              onClick={() => selectMember(m.id)}
            >
              <Avatar name={m.user.name} size="sm" />
              <span className="ledger-member-name">{m.user.name}</span>
              {isActive && (
                <span className="ledger-member-check" aria-hidden="true">
                  <CheckIcon size={14} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Summary strip */}
      {ledger && (
        <div className="ledger-summary">
          <GlassCard className="ledger-summary-card">
            <span className="ledger-summary-label">Current position</span>
            <span
              className={`ledger-summary-value ${balanceTone(ledger.currentBalance)}`}
            >
              {formatSignedAmount(ledger.currentBalance, currency)}
            </span>
            <span className="ledger-summary-sub">
              {ledger.currentBalance > 0
                ? `${ledger.userName} should receive this`
                : ledger.currentBalance < 0
                ? `${ledger.userName} owes this`
                : 'All settled up'}
            </span>
          </GlassCard>
          <GlassCard className="ledger-summary-card">
            <span className="ledger-summary-label">Activity</span>
            <span className="ledger-summary-count">{ledger.total}</span>
            <span className="ledger-summary-sub">
              {ledger.total === 1 ? 'money movement' : 'money movements'}
            </span>
          </GlassCard>
        </div>
      )}

      {/* Entries */}
      <GlassCard className="ledger-list">
        {isLoading ? (
          <LoadingState
            className="ledger-list-state"
            label="Loading member ledger…"
          >
            {[0, 1, 2, 3, 4].map((index) => (
              <div
                key={index}
                className="ledger-row ledger-row--skeleton"
                aria-hidden="true"
              >
                <Skeleton className="ledger-skeleton-dot" />
                <div className="ledger-main">
                  <Skeleton className="skeleton-line ledger-skeleton-title" />
                  <Skeleton className="skeleton-line ledger-skeleton-meta" />
                </div>
                <div className="ledger-amounts">
                  <Skeleton className="skeleton-line ledger-skeleton-amount" />
                  <Skeleton className="skeleton-line ledger-skeleton-running" />
                </div>
              </div>
            ))}
          </LoadingState>
        ) : isError ? (
          <QueryErrorState
            message="We could not load this member's ledger."
            onRetry={() => refetch()}
          />
        ) : !ledger || ledger.items.length === 0 ? (
          <StateMessage
            className="ledger-empty"
            icon={<BookOpenIcon size={24} />}
            title="No activity yet"
            description={
              activeMember
                ? `${activeMember.user.name} hasn't been part of any money movement yet.`
                : 'This member has no history yet.'
            }
          />
        ) : (
          ledger.items.map((entry, idx) => (
            <LedgerRow
              key={entry.entryId}
              entry={entry}
              currency={currency}
              index={idx}
            />
          ))
        )}
      </GlassCard>
    </div>
  );
}

function balanceTone(value: number): string {
  if (value > 0) return 'positive';
  if (value < 0) return 'negative';
  return 'neutral';
}

function LedgerRow({
  entry,
  currency,
  index,
}: {
  entry: MemberLedgerEntry;
  currency: string;
  index: number;
}) {
  const event = entry.businessEvent;
  const typeLabel = eventTypeLabel(event.type);
  const title = event.notes?.trim() || typeLabel;
  const category = event.category?.trim()
    ? normalizeCategoryLabel(event.category)
    : null;
  const creator = event.createdBy?.name ?? 'Unknown';

  return (
    <div
      className="ledger-row enter-fade-up"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <span
        className="category-dot ledger-dot"
        style={{ '--c': categoryColor(event.category) } as CSSProperties}
        aria-hidden="true"
      />
      <div className="ledger-main">
        <div className="ledger-row-title">{title}</div>
        <div className="ledger-row-meta">
          <span className="badge ledger-type-badge">{typeLabel}</span>
          {category && (
            <>
              <span>{category}</span>
              <span className="ledger-sep" aria-hidden="true">
                ·
              </span>
            </>
          )}
          <span>recorded by {creator}</span>
          <span className="ledger-sep" aria-hidden="true">
            ·
          </span>
          <span>{formatDate(event.createdAt)}</span>
        </div>
      </div>
      <div className="ledger-amounts">
        <span
          className={`ledger-row-amount ${balanceTone(entry.amount)}`}
        >
          {formatSignedAmount(entry.amount, currency)}
        </span>
        <span
          className={`ledger-running ${balanceTone(entry.runningBalance)}`}
        >
          running {formatSignedAmount(entry.runningBalance, currency)}
        </span>
      </div>
    </div>
  );
}
