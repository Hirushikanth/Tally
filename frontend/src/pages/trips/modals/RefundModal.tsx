import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useCreateRefund } from '@/hooks/useEvents';
import { useUIStore } from '@/store/ui.store';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { MonoAmount } from '@/components/common/MonoAmount';
import { getApiErrorMessage } from '@/api/errors';
import { currencySymbol, eventTypeLabel, formatAmount } from '@/lib/utils';
import type { BusinessEvent, CreateRefundDto } from '@/api/types';
import './Modals.css';

interface Props {
  open: boolean;
  tripId: string;
  event: BusinessEvent | null;
  currency: string;
  onClose: () => void;
  /** Optional element to focus when the refund dialog closes. */
  returnFocusTo?: HTMLElement | null;
}

interface AmountValidation {
  minor: number | null;
  error: string | null;
}

function validateAmount(
  raw: string,
  remaining: number,
  currency: string,
): AmountValidation {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { minor: null, error: 'Enter a refund amount.' };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) {
    return { minor: null, error: 'Enter an amount greater than zero.' };
  }
  const minor = Math.round(value * 100);
  if (minor <= 0) {
    return { minor: null, error: 'Enter an amount greater than zero.' };
  }
  if (minor > remaining) {
    return {
      minor: null,
      error: `You can refund at most ${formatAmount(remaining, currency)}.`,
    };
  }
  return { minor, error: null };
}

export function RefundModal({
  open,
  tripId,
  event,
  currency,
  onClose,
  returnFocusTo,
}: Props) {
  const createRefund = useCreateRefund(tripId);
  const addToast = useUIStore((s) => s.addToast);

  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState('');
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAmount('');
      setNotes('');
      setCategory('');
      setTouched(false);
      setServerError(null);
    }
  }, [open, event?.id]);

  const refundedTotal = Math.max(0, event?.refundedTotal ?? 0);
  const remaining = event ? Math.max(0, event.amount - refundedTotal) : 0;
  const fullyRefunded = remaining <= 0;
  const validation = fullyRefunded
    ? { minor: null, error: null }
    : validateAmount(amount, remaining, currency);
  const showAmountError =
    !fullyRefunded && (touched || amount.length > 0) && validation.error;
  const canSubmit =
    Boolean(event) &&
    !fullyRefunded &&
    validation.minor !== null &&
    validation.error === null &&
    !createRefund.isPending;

  const handleClose = () => {
    setServerError(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setServerError(null);
    if (!event || !canSubmit || validation.minor === null) return;

    try {
      const payload: CreateRefundDto = {
        refundOfId: event.id,
        refundAmount: validation.minor,
      };
      if (notes.trim()) payload.notes = notes.trim();
      if (category) payload.category = category;
      await createRefund.mutateAsync(payload);
      addToast({ message: 'Refund recorded!', type: 'success' });
      onClose();
    } catch (err) {
      setServerError(
        getApiErrorMessage(err, 'Could not record this refund.'),
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Record a refund"
      returnFocusTo={returnFocusTo}
    >
      {event && (
        <form className="modal-form" onSubmit={handleSubmit} noValidate>
          <div className="modal-summary" aria-label="Original event summary">
            <div className="modal-summary-row">
              <span className="modal-summary-label">
                Original {eventTypeLabel(event.type).toLowerCase()}
              </span>
              <span className="modal-summary-value">
                {event.notes?.trim() || eventTypeLabel(event.type)}
              </span>
            </div>
            <div className="modal-summary-row">
              <span className="modal-summary-label">Original amount</span>
              <MonoAmount value={event.amount} currency={currency} />
            </div>
            <div className="modal-summary-row">
              <span className="modal-summary-label">Already refunded</span>
              <MonoAmount value={refundedTotal} currency={currency} />
            </div>
            <div className="modal-summary-row modal-summary-row--strong">
              <span className="modal-summary-label">
                {fullyRefunded ? 'Fully refunded' : 'Still refundable'}
              </span>
              <MonoAmount value={remaining} currency={currency} />
            </div>
          </div>

          {fullyRefunded ? (
            <p className="confirm-copy" role="status">
              Fully refunded — no more refunds can be recorded for this event.
            </p>
          ) : (
            <>
              <p className="confirm-copy">
                Record how much of the original {eventTypeLabel(event.type).toLowerCase()}{' '}
                was returned. You can refund up to{' '}
                {formatAmount(remaining, currency)}.
              </p>

              <div className="form-group">
                <label className="form-label" htmlFor="refund-amount">
                  Amount ({currency})
                </label>
                <div className="amount-input-wrap">
                  <span className="amount-prefix">{currencySymbol(currency)}</span>
                  <input
                    id="refund-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    max={remaining / 100}
                    className={`form-input form-input-mono ${showAmountError ? 'error' : ''}`}
                    placeholder="0.00"
                    value={amount}
                    aria-invalid={showAmountError ? true : undefined}
                    onChange={(e) => setAmount(e.target.value)}
                    onBlur={() => setTouched(true)}
                  />
                </div>
                {showAmountError && (
                  <span className="form-error" role="alert">
                    {validation.error}
                  </span>
                )}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="refund-notes">
                  Notes <span className="form-optional">(optional)</span>
                </label>
                <input
                  id="refund-notes"
                  className="form-input"
                  maxLength={500}
                  placeholder="e.g. Hotel overcharge"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="refund-category">
                  Category <span className="form-optional">(optional)</span>
                </label>
                <select
                  id="refund-category"
                  className="form-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">Same as the original</option>
                  <option value="Food">🍽 Food</option>
                  <option value="Transport">🚕 Transport</option>
                  <option value="Stay">🏨 Stay</option>
                  <option value="Activities">🎯 Activities</option>
                  <option value="Shopping">🛒 Shopping</option>
                  <option value="Misc">📌 Misc</option>
                </select>
              </div>
            </>
          )}

          {serverError && (
            <p className="auth-server-error confirm-error" role="alert">
              {serverError}
            </p>
          )}

          <div className="modal-actions">
            <Button variant="ghost" fullWidth onClick={handleClose} type="button">
              Cancel
            </Button>
            <Button
              variant="primary"
              fullWidth
              loading={createRefund.isPending}
              disabled={!canSubmit}
              type="submit"
            >
              Record refund
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
