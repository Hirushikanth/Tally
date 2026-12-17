import { useParams, Navigate, Link } from 'react-router';
import { useBalances } from '@/hooks/useLedger';
import { useTrip } from '@/hooks/useTrips';
import { useAuthStore } from '@/store/auth.store';
import { Avatar } from '@/components/common/Avatar';
import { QueryErrorState } from '@/components/common/QueryErrorState';
import { LoadingState, Skeleton } from '@/components/common/Skeleton';
import { ArchivedTripBanner } from '@/components/trips/ArchivedTripBanner';
import { BalanceChart } from '@/components/ledger/BalanceChart';
import { formatSignedAmount } from '@/lib/utils';
import { classifyBalance } from '@/lib/balanceChart';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { MemberBalanceDto } from '@/api/types';
import './BalancesPage.css';

function sortedBalances(balances: MemberBalanceDto[]): MemberBalanceDto[] {
  return [...balances].sort(
    (a, b) =>
      b.balance - a.balance ||
      a.userName.localeCompare(b.userName) ||
      a.memberId.localeCompare(b.memberId),
  );
}

function positionStatus(balance: number): string {
  if (balance > 0) return 'Should receive';
  if (balance < 0) return 'Owes';
  return 'Settled up';
}

export function BalancesPage() {
  const { tripId } = useParams<{ tripId: string }>();
  useDocumentTitle('Trip Balances');
  const user = useAuthStore((s) => s.user);

  const {
    data: trip,
    isLoading: tripLoading,
    isError: tripError,
    refetch: refetchTrip,
  } = useTrip(tripId ?? null);
  const {
    data: balancesData,
    isLoading: balancesLoading,
    isError: balancesError,
    refetch: refetchBalances,
  } = useBalances(tripId ?? null);

  if (!tripId) return <Navigate to="/trips" replace />;

  if (tripLoading) {
    return (
      <LoadingState
        className="balances-page balances-loading"
        label="Loading trip…"
      >
        <div className="balances-header" aria-hidden="true">
          <div className="balances-heading">
            <Skeleton className="skeleton-line balances-skeleton-title" />
            <Skeleton className="skeleton-line balances-skeleton-sub" />
          </div>
        </div>
        <Skeleton className="balances-skeleton-chart" />
        <div className="balances-positions" aria-hidden="true">
          <Skeleton className="skeleton-line balances-skeleton-heading" />
          <div className="positions-list">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton
                key={index}
                className="balances-skeleton-card"
              />
            ))}
          </div>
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

  const balances = balancesData?.balances ?? [];
  const positions = sortedBalances(balances);
  const showPositions = !balancesLoading && !balancesError && positions.length > 0;

  return (
    <div className="balances-page">
      <div className="balances-header">
        <div className="balances-heading">
          <h1 className="balances-title">Trip Balances</h1>
          <p className="balances-sub">
            Who owes whom right now in {trip.name}.
          </p>
        </div>
        <div className="balances-actions">
          <Link
            to={`/trips/${tripId}/settle`}
            className="btn btn-primary balances-settle-link"
          >
            Settle up
          </Link>
        </div>
      </div>

      <ArchivedTripBanner status={trip.status} />

      <BalanceChart
        balances={balances}
        totalSum={balancesData?.totalSum}
        currentUserId={user?.id}
        currency={trip.currency}
        isLoading={balancesLoading}
        isError={balancesError}
        onRetry={() => refetchBalances()}
      />

      {showPositions && (
        <section
          className="balances-positions"
          aria-labelledby="positions-heading"
        >
          <div className="balances-section-head">
            <h2 id="positions-heading" className="balances-section-title">
              Member positions
            </h2>
            <p className="balances-section-sub">
              Exact net position for every traveler. Open someone to see their
              ledger.
            </p>
          </div>

          <ul className="positions-list">
            {positions.map((b, idx) => {
              const isMe = b.userId === user?.id;
              const side = classifyBalance(b.balance);
              const amountTone =
                side === 'owed'
                  ? 'position-value--owed'
                  : side === 'owe'
                  ? 'position-value--owe'
                  : 'position-value--square';

              return (
                <li key={b.memberId}>
                  <Link
                    to={`/trips/${tripId}/ledger?member=${b.memberId}`}
                    className="glass position-card enter-fade-up"
                    style={{ animationDelay: `${idx * 40}ms` }}
                  >
                    <span className="sr-only">View ledger for </span>
                    <div className="position-user">
                      <Avatar name={b.userName} size="md" />
                      <div className="position-identity">
                        <div className="position-name">
                          {b.userName}
                          {isMe && <span className="you-tag"> (You)</span>}
                        </div>
                        <div className="position-role">{b.role}</div>
                      </div>
                    </div>

                    <div className="position-amount">
                      <div className="position-status">
                        {positionStatus(b.balance)}
                      </div>
                      <div className={`position-value ${amountTone}`}>
                        {formatSignedAmount(b.balance, trip.currency)}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
