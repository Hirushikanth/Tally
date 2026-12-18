import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useCreateAdjustment } from '@/hooks/useEvents';
import { useUIStore } from '@/store/ui.store';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { MonoAmount } from '@/components/common/MonoAmount';
import { getApiErrorMessage } from '@/api/errors';
import { currencySymbol, formatSignedAmount } from '@/lib/utils';
import type { CreateAdjustmentDto, TripMember } from '@/api/types';
import './Modals.css';

interface Props {
  open: boolean;
  tripId: string;
  members: TripMember[];
  currency: string;
  onClose: () => void;
}

interface ParsedValue {
  minor: number;
  valid: boolean;
}

function parseSignedMinor(raw: string | undefined): ParsedValue {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { minor: 0, valid: true };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { minor: 0, valid: false };
  return { minor: Math.round(value * 100), valid: true };
}

export function AdjustBalancesModal({
  open,
  tripId,
  members,
  currency,
  onClose,
}: Props) {
  const createAdjustment = useCreateAdjustment(tripId);
  const addToast = useUIStore((s) => s.addToast);

  const activeMembers = useMemo(
    () => members.filter((m) => m.leftAt == null),
    [members],
  );

  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValues({});
      setNotes('');
      setServerError(null);
    }
  }, [open, tripId]);

  const parsedByMember = activeMembers.map((member) => ({
    memberId: member.id,
    ...parseSignedMinor(values[member.id]),
  }));
  const hasInvalidEntry = parsedByMember.some((entry) => !entry.valid);
  const allocations = parsedByMember
    .filter((entry) => entry.valid && entry.minor !== 0)
    .map((entry) => ({ memberId: entry.memberId, amount: entry.minor }));

  const hasAllocation = allocations.length > 0;
  const signedTotal = allocations.reduce((sum, entry) => sum + entry.amount, 0);
  const positiveTotal = allocations.reduce(
    (sum, entry) => sum + (entry.amount > 0 ? entry.amount : 0),
    0,
  );
  const balanced = !hasInvalidEntry && hasAllocation && signedTotal === 0;
  const canSubmit = balanced && !createAdjustment.isPending;

  const setMemberValue = (memberId: string, value: string) => {
    setValues((prev) => ({ ...prev, [memberId]: value }));
  };

  const handleClose = () => {
    setServerError(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!canSubmit) return;

    try {
      const payload: CreateAdjustmentDto = { allocations };
      if (notes.trim()) payload.notes = notes.trim();
      await createAdjustment.mutateAsync(payload);
      addToast({ message: 'Balances adjusted!', type: 'success' });
      onClose();
    } catch (err) {
      setServerError(
        getApiErrorMessage(err, 'Could not adjust balances.'),
      );
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title="Adjust balances">
      <form className="modal-form" onSubmit={handleSubmit} noValidate>
        <p className="confirm-copy">
          Enter positive amounts for members who should receive more, and
          negative amounts for members who owe more. The amounts must add up to
          zero.
        </p>

        <div className="form-group">
          <div className="form-label" id="adjust-members-label">
            Amount for each member ({currency})
          </div>
          <div
            className="split-input-list"
            role="group"
            aria-labelledby="adjust-members-label"
          >
            {activeMembers.map((member) => {
              const entry = parseSignedMinor(values[member.id]);
              const invalid = !entry.valid;
              return (
                <div key={member.id} className="split-input-row">
                  <label
                    className="split-input-name"
                    htmlFor={`adjust-${member.id}`}
                  >
                    {member.user.name}
                  </label>
                  <div className="amount-input-wrap split-input-field split-input-field--signed">
                    <span className="amount-prefix" aria-hidden="true">
                      {currencySymbol(currency)}
                    </span>
                    <input
                      id={`adjust-${member.id}`}
                      type="number"
                      step="0.01"
                      className={`form-input form-input-mono split-number-input ${
                        invalid ? 'error' : ''
                      }`}
                      placeholder="0.00"
                      value={values[member.id] ?? ''}
                      aria-invalid={invalid ? true : undefined}
                      onChange={(e) =>
                        setMemberValue(member.id, e.target.value)
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {activeMembers.length === 0 && (
            <p className="confirm-copy">
              There are no active members to adjust.
            </p>
          )}
          {hasInvalidEntry && (
            <span className="form-error" role="alert">
              Enter a valid amount for each member.
            </span>
          )}
        </div>

        <div
          className={`split-preview ${
            balanced
              ? 'split-preview-ok'
              : hasAllocation || hasInvalidEntry
                ? 'split-preview-warn'
                : ''
          }`}
          role="status"
        >
          Signed total: {formatSignedAmount(signedTotal, currency)} ·{' '}
          {balanced
            ? 'Balanced'
            : hasAllocation || hasInvalidEntry
              ? 'Not balanced yet'
              : 'No amounts entered'}
        </div>

        {hasAllocation && !hasInvalidEntry && (
          <div className="modal-summary" aria-label="Adjustment preview">
            <div className="modal-summary-row modal-summary-row--strong">
              <span className="modal-summary-label">Adjustment amount</span>
              <MonoAmount value={positiveTotal} currency={currency} />
            </div>
            <p className="modal-summary-note">
              Calculated from the positive entries only.
            </p>
          </div>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor="adjust-notes">
            Description <span className="form-optional">(optional)</span>
          </label>
          <input
            id="adjust-notes"
            className="form-input"
            maxLength={500}
            placeholder="e.g. Correction for a missed payment"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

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
            loading={createAdjustment.isPending}
            disabled={!canSubmit}
            type="submit"
          >
            Adjust balances
          </Button>
        </div>
      </form>
    </Modal>
  );
}
