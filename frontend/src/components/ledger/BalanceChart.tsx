import { useEffect, useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { Button } from '@/components/common/Button';
import { LoadingState, Skeleton } from '@/components/common/Skeleton';
import { formatAmount } from '@/lib/utils';
import { balanceBarPercent, classifyBalance } from '@/lib/balanceChart';
import type { MemberBalanceDto } from '@/api/types';
import './BalanceChart.css';

export interface BalanceChartProps {
  balances: MemberBalanceDto[];
  currency: string;
  currentUserId?: string;
  /** Optional server-provided sum of all member balances. */
  totalSum?: number;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  title?: string;
  subtitle?: string;
}

function sortedBalances(balances: MemberBalanceDto[]): MemberBalanceDto[] {
  return [...balances].sort(
    (a, b) =>
      b.balance - a.balance ||
      a.userName.localeCompare(b.userName) ||
      a.memberId.localeCompare(b.memberId),
  );
}

function formatPercent(percent: number): string {
  return `${Number(percent.toFixed(2))}%`;
}

function signedAmount(value: number, currency: string): string {
  if (value === 0) return formatAmount(0, currency);
  const sign = value > 0 ? '+' : '−';
  return `${sign} ${formatAmount(Math.abs(value), currency)}`;
}

export function BalanceChart({
  balances,
  currency,
  currentUserId,
  totalSum,
  isLoading = false,
  isError = false,
  onRetry,
  title = 'Where everyone stands',
  subtitle = 'Left of the line owes, right of the line is owed.',
}: BalanceChartProps) {
  const headingId = useId();
  const hasBalances = !isLoading && !isError && balances.length > 0;
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    if (!hasBalances) {
      setAnimated(false);
      return;
    }
    // Mark the chart as entered after mount so bar widths transition once.
    setAnimated(true);
  }, [hasBalances]);

  const rows = sortedBalances(balances);
  const maxAbs = Math.max(...rows.map((row) => Math.abs(row.balance)), 0);
  const netTotal =
    totalSum ?? rows.reduce((sum, row) => sum + row.balance, 0);

  return (
    <section
      className={`glass balance-chart ${animated ? 'balance-chart--go' : ''}`}
      aria-labelledby={headingId}
    >
      <h2 id={headingId} className="balance-chart-title">
        {title}
      </h2>
      <p className="balance-chart-sub">{subtitle}</p>

      {isLoading ? (
        <LoadingState
          className="balance-chart-skeleton"
          label="Loading balances…"
        >
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="zc-row balance-chart-skeleton-row"
              aria-hidden="true"
            >
              <Skeleton className="skeleton-line balance-skeleton-name" />
              <Skeleton className="skeleton-line balance-skeleton-track" />
              <Skeleton className="skeleton-line balance-skeleton-amount" />
            </div>
          ))}
          <div className="zc-axis" aria-hidden="true">
            <span />
            <div className="zc-axis-labels">
              <Skeleton className="skeleton-line balance-skeleton-axis" />
              <Skeleton className="skeleton-line balance-skeleton-axis" />
            </div>
            <span />
          </div>
        </LoadingState>
      ) : isError ? (
        <div className="balance-chart-state" role="alert">
          <p>We could not load member balances.</p>
          {onRetry && (
            <Button variant="primary" size="sm" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      ) : balances.length === 0 ? (
        <p className="balance-chart-state balance-chart-state--text">
          No member balances yet.
        </p>
      ) : (
        <>
          <div className="balance-chart-body">
            <ul className="zc-list" aria-label="Member balances">
              {rows.map((balance) => {
                const side = classifyBalance(balance.balance);
                const isMe = balance.userId === currentUserId;
                const displayName = isMe
                  ? `${balance.userName} (you)`
                  : balance.userName;
                const amountText = formatAmount(
                  Math.abs(balance.balance),
                  currency,
                );
                const percent =
                  side === 'square'
                    ? 0
                    : balanceBarPercent(balance.balance, maxAbs);
                const accessibleText =
                  side === 'owed'
                    ? `${displayName} is owed ${amountText}`
                    : side === 'owe'
                    ? `${displayName} owes ${amountText}`
                    : `${displayName} is square`;

                return (
                  <li
                    key={balance.memberId}
                    className="zc-row"
                    data-side={side}
                  >
                    <span
                      className="zc-name"
                      title={displayName}
                      aria-hidden="true"
                    >
                      <span className="zc-name-text">{balance.userName}</span>
                      {isMe && <span className="zc-you">(you)</span>}
                    </span>
                    <div className="zc-track" aria-hidden="true">
                      {side !== 'square' && (
                        <span
                          className={`zc-bar zc-bar--${side}`}
                          style={
                            { '--w': formatPercent(percent) } as CSSProperties
                          }
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <span
                      className={`zc-amount zc-amount--${side}`}
                      aria-hidden="true"
                      title={
                        side === 'square'
                          ? 'square'
                          : `${side === 'owe' ? '−' : '+'} ${amountText}`
                      }
                    >
                      {side === 'square'
                        ? 'square'
                        : signedAmount(balance.balance, currency)}
                    </span>
                    <span className="sr-only">{accessibleText}</span>
                  </li>
                );
              })}
            </ul>

            <div className="zc-axis" aria-hidden="true">
              <span />
              <div className="zc-axis-labels">
                <span>owes</span>
                <span>is owed</span>
              </div>
              <span />
            </div>
          </div>

          <p className="zc-net">
            The group nets to {signedAmount(netTotal, currency)}. Every amount
            owed is matched by an amount due.
          </p>
        </>
      )}
    </section>
  );
}
