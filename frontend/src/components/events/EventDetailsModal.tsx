import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { Modal } from '@/components/common/Modal';
import { Avatar } from '@/components/common/Avatar';
import { Button } from '@/components/common/Button';
import { MonoAmount } from '@/components/common/MonoAmount';
import { eventTypeLabel, formatDate, formatAmount } from '@/lib/utils';
import { categoryColor, normalizeCategoryLabel } from '@/lib/categories';
import { buildBreakdown } from '@/lib/eventBreakdown';
import { useEventDetail } from '@/hooks/useEvents';
import type {
  BusinessEvent,
  TripMember,
} from '@/api/types';
import './EventDetailsModal.css';

interface Props {
  open: boolean;
  event: BusinessEvent | null;
  currency: string;
  members: TripMember[];
  /** True when the current member can create refunds on this active trip. */
  canRefund?: boolean;
  /** Called when the member chooses to refund an eligible original event. */
  onRefund?: (event: BusinessEvent) => void;
  onClose: () => void;
}

export function EventDetailsModal(props: Props) {
  if (!props.event) return null;
  return <EventDetailsModalContent {...props} event={props.event} />;
}

function EventDetailsModalContent({
  open,
  event,
  currency,
  members,
  canRefund = false,
  onRefund,
  onClose,
}: Omit<Props, 'event'> & { event: BusinessEvent }) {
  // List rows are compact (no postings/metadata); opening details loads the
  // full event-detail payload, while the passed event stays visible until it
  // arrives (and as a fallback if detail fetching fails).
  const detailQuery = useEventDetail(event.tripId, event.id, open);
  const resolvedEvent =
    detailQuery.data && detailQuery.data.id === event.id
      ? detailQuery.data
      : event;

  const memberName = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) map.set(m.id, m.user.name);
    for (const p of resolvedEvent?.postings ?? []) {
      if (p.member?.user.name) map.set(p.memberId, p.member.user.name);
    }
    return (id: string) => map.get(id) ?? 'Unknown';
  }, [resolvedEvent, members]);

  const breakdown = buildBreakdown(resolvedEvent, currency);

  return (
    <Modal open={open} onClose={onClose} title={`${eventTypeLabel(resolvedEvent.type)} details`}>
      <div className="event-detail">
        {/* Header */}
        <div className="event-detail-head">
          <div className="event-detail-icon" aria-hidden="true">
            <span
              className="category-dot event-detail-dot"
              style={{ '--c': categoryColor(resolvedEvent.category) } as CSSProperties}
            />
          </div>
          <div className="event-detail-main">
            <div className="event-detail-title">
              {resolvedEvent.notes || eventTypeLabel(resolvedEvent.type)}
            </div>
            <div className="event-detail-meta">
              <span className="badge event-detail-type">
                {eventTypeLabel(resolvedEvent.type)}
              </span>
              {resolvedEvent.category && (
                <span>{normalizeCategoryLabel(resolvedEvent.category)}</span>
              )}
              <span>by {resolvedEvent.createdBy?.name ?? 'Unknown'}</span>
              <span>{formatDate(resolvedEvent.createdAt)}</span>
            </div>
          </div>
        </div>

        {/* Summary */}
        <div className="event-detail-total">
          <MonoAmount value={resolvedEvent.amount} currency={currency} />
          {breakdown.method && (
            <span className="event-detail-total-sub">
              {breakdown.method}
              {breakdown.subline ? ` — ${breakdown.subline}` : ''}
            </span>
          )}
        </div>

        {resolvedEvent.type === 'SHARED_EXPENSE' && (
          <SharedExpenseDetail event={resolvedEvent} memberName={memberName} currency={currency} />
        )}
        {resolvedEvent.type === 'LOAN' && (
          <FlowDetail event={resolvedEvent} memberName={memberName} currency={currency} flow="lent to" />
        )}
        {(resolvedEvent.type === 'REPAYMENT' || resolvedEvent.type === 'SETTLEMENT') && (
          <FlowDetail event={resolvedEvent} memberName={memberName} currency={currency} flow="paid" />
        )}
        {resolvedEvent.type === 'REFUND' && (
          <RefundDetail event={resolvedEvent} currency={currency} />
        )}
        {resolvedEvent.type === 'ADJUSTMENT' && (
          <AdjustmentDetail event={resolvedEvent} memberName={memberName} currency={currency} />
        )}
        {(resolvedEvent.type === 'SHARED_EXPENSE' || resolvedEvent.type === 'LOAN') && (
          <RefundSection
            event={resolvedEvent}
            currency={currency}
            canRefund={canRefund}
            onRefund={onRefund}
          />
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------
// Sub-panels per event type
// ---------------------------------------------------------------

function SharedExpenseDetail({
  event,
  memberName,
  currency,
}: {
  event: BusinessEvent;
  memberName: (id: string) => string;
  currency: string;
}) {
  const breakdown = buildBreakdown(event, currency);
  const rows = breakdown.people.map((row) => ({
    ...row,
    name: memberName(row.memberId),
  }));

  return (
    <div className="event-detail-section">
      <div className="event-detail-section-title">Paid by</div>
      {rows.filter((r) => r.paid > 0).length > 0 ? (
        <div className="event-detail-rows">
          {rows
            .filter((r) => r.paid > 0)
            .map((row) => (
              <div key={row.memberId} className="event-detail-row">
                <Avatar name={row.name} size="sm" />
                <span className="event-detail-row-name">{row.name}</span>
                <MonoAmount value={row.paid} currency={currency} />
              </div>
            ))}
        </div>
      ) : (
        <div className="event-detail-rows">
          {rows
            .filter((r) => r.posting > 0)
            .map((row) => (
              <div key={row.memberId} className="event-detail-row">
                <Avatar name={row.name} size="sm" />
                <span className="event-detail-row-name">{row.name}</span>
                <MonoAmount value={row.posting} currency={currency} />
              </div>
            ))}
        </div>
      )}

      <div className="event-detail-section-title event-detail-section-title--split">
        Who owes what
      </div>
      <div className="event-detail-rows">
        {rows.length === 0 && (
          <div className="event-detail-row event-detail-row-muted">
            <span>No participant detail available.</span>
          </div>
        )}
        {rows.map((row) => (
          <div key={row.memberId} className="event-detail-row">
            <Avatar name={row.name} size="sm" />
            <span className="event-detail-row-name">{row.name}</span>
            <span className="event-detail-row-side">
              {row.share > 0 && row.paid > 0 ? (
                <>
                  paid {formatAmount(row.paid, currency)} · share{' '}
                  {formatAmount(row.share, currency)}
                </>
              ) : row.share > 0 ? (
                <>
                  owes <strong>{formatAmount(row.share, currency)}</strong>
                </>
              ) : row.posting > 0 ? (
                <>
                  is owed <strong>{formatAmount(row.posting, currency)}</strong>
                </>
              ) : (
                'settled'
              )}
            </span>
          </div>
        ))}
      </div>

      {breakdown.derivedFromLedger && (
        <p className="event-detail-note">
          Details derived from the ledger for this older expense.
        </p>
      )}
    </div>
  );
}

function FlowDetail({
  event,
  memberName,
  currency,
  flow,
}: {
  event: BusinessEvent;
  memberName: (id: string) => string;
  currency: string;
  flow: 'lent to' | 'paid';
}) {
  const meta = event.metadata;
  const fromId =
    flow === 'lent to' ? meta?.lenderMemberId : meta?.cashPayerMemberId;
  const toId =
    flow === 'lent to' ? meta?.borrowerMemberId : meta?.cashReceiverMemberId;

  // Fall back to the ledger when metadata is absent (older events).
  const postings = event.postings ?? [];
  const fromFallback = fromId ?? postings.find((p) => p.amount > 0)?.memberId;
  const toFallback = toId ?? postings.find((p) => p.amount < 0)?.memberId;

  const fromName = fromId ? memberName(fromId) : fromFallback ? memberName(fromFallback) : null;
  const toName = toId ? memberName(toId) : toFallback ? memberName(toFallback) : null;

  return (
    <div className="event-detail-section">
      {fromName && toName && (
        <div className="event-detail-flow">
          <div className="event-detail-flow-person">
            <Avatar name={fromName} size="md" />
            <span>{fromName}</span>
          </div>
          <div className="event-detail-flow-middle">
            <span className="event-detail-flow-label">
              {flow === 'lent to' ? 'lent' : 'paid'}
            </span>
            <MonoAmount value={event.amount} currency={currency} />
          </div>
          <div className="event-detail-flow-person">
            <Avatar name={toName} size="md" />
            <span>{toName}</span>
          </div>
        </div>
      )}
      <p className="event-detail-flow-sentence">
        {fromName} {flow === 'lent to' ? 'lent' : 'paid'}{' '}
        <MonoAmount value={event.amount} currency={currency} /> to {toName}.
      </p>
      {!meta && fromFallback && toFallback && (
        <p className="event-detail-note">Details derived from the ledger.</p>
      )}
    </div>
  );
}

function RefundDetail({
  event,
  currency,
}: {
  event: BusinessEvent;
  currency: string;
}) {
  const meta = event.metadata;
  const originalAmount = meta?.refundedAmount ?? event.refundOf?.amount ?? event.amount;
  const originalId = meta?.refundedOfId ?? event.refundOfId;

  return (
    <div className="event-detail-section">
      <div className="event-detail-panel">
        <div className="event-detail-flow-sentence">
          A refund of <MonoAmount value={event.amount} currency={currency} /> from an{' '}
          <MonoAmount value={originalAmount} currency={currency} /> expense
          {event.createdBy ? `, recorded by ${event.createdBy.name}` : ''}.
        </div>
      </div>
      {!originalId && (
        <p className="event-detail-note">The original expense is no longer available.</p>
      )}
      <p className="event-detail-note">
        Refunds rebuild balances as if the original amount had never left the payers’
        pockets.
      </p>
    </div>
  );
}

function AdjustmentDetail({
  event,
  memberName,
  currency,
}: {
  event: BusinessEvent;
  memberName: (id: string) => string;
  currency: string;
}) {
  const meta = event.metadata;
  const allocations =
    meta?.allocations ??
    event.postings?.map((posting) => ({
      memberId: posting.memberId,
      amount: posting.amount,
    })) ??
    [];

  return (
    <div className="event-detail-section">
      <div className="event-detail-section-title">Applies a balance adjustment of</div>
      <div className="event-detail-rows">
        {allocations.length === 0 && (
          <div className="event-detail-row event-detail-row-muted">
            <span>No allocation detail available.</span>
          </div>
        )}
        {allocations.map((a, index) => (
          <div key={`${a.memberId}-${index}`} className="event-detail-row">
            <Avatar name={memberName(a.memberId)} size="sm" />
            <span className="event-detail-row-name">{memberName(a.memberId)}</span>
            <MonoAmount value={a.amount} currency={currency} asBalance />
          </div>
        ))}
      </div>
      {!meta?.allocations && allocations.length > 0 && (
        <p className="event-detail-note">Details derived from the ledger.</p>
      )}
    </div>
  );
}

function RefundSection({
  event,
  currency,
  canRefund,
  onRefund,
}: {
  event: BusinessEvent;
  currency: string;
  canRefund: boolean;
  onRefund?: (event: BusinessEvent) => void;
}) {
  const refundedTotal = Math.max(0, event.refundedTotal ?? 0);
  const remaining = Math.max(0, event.amount - refundedTotal);
  const fullyRefunded = remaining <= 0;

  return (
    <div className="event-detail-section event-detail-refund">
      <div className="event-detail-section-title">Refunds</div>
      <div className="event-detail-rows">
        <div className="event-detail-row">
          <span className="event-detail-row-name">Refunded so far</span>
          <MonoAmount value={refundedTotal} currency={currency} />
        </div>
        {!fullyRefunded && (
          <div className="event-detail-row">
            <span className="event-detail-row-name">Still refundable</span>
            <MonoAmount value={remaining} currency={currency} />
          </div>
        )}
      </div>
      {fullyRefunded ? (
        <p className="event-detail-note" role="status">
          Fully refunded — no amount remains to refund.
        </p>
      ) : (
        canRefund &&
        onRefund && (
          <Button variant="primary" fullWidth onClick={() => onRefund(event)}>
            Refund
          </Button>
        )
      )}
    </div>
  );
}
