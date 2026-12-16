import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLeaveTrip } from '@/hooks/useMembers';
import { useUIStore } from '@/store/ui.store';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { getApiErrorMessage } from '@/api/errors';
import { formatSignedAmount } from '@/lib/utils';
import './Modals.css';

interface Props {
  open: boolean;
  tripId: string;
  tripName?: string;
  currency?: string;
  /** Current member's signed balance in minor units; null when not known yet. */
  balance: number | null;
  balanceLoading?: boolean;
  onClose: () => void;
}

export function LeaveTripModal({
  open,
  tripId,
  tripName,
  currency = 'LKR',
  balance,
  balanceLoading = false,
  onClose,
}: Props) {
  const leaveTrip = useLeaveTrip(tripId);
  const navigate = useNavigate();
  const addToast = useUIStore((s) => s.addToast);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const hasKnownBalance = typeof balance === 'number';
  const hasNonZeroBalance = hasKnownBalance && balance !== 0;
  const waitingForBalance = !hasKnownBalance && balanceLoading;
  const confirmDisabled =
    leaveTrip.isPending || hasNonZeroBalance || waitingForBalance;

  const handleClose = () => {
    setError(null);
    onClose();
  };

  const handleLeave = async () => {
    if (confirmDisabled) return;
    setError(null);
    try {
      await leaveTrip.mutateAsync();
      addToast({ message: 'You left the trip.', type: 'success' });
      onClose();
      navigate('/trips');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not leave this trip.'));
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title="Leave trip">
      <div className="confirm-dialog">
        <p className="confirm-copy">
          You will stop being a member of {tripName ?? 'this trip'} and it will
          disappear from your trips list. You can only rejoin if a trip admin
          adds you again.
        </p>

        {waitingForBalance && (
          <p className="confirm-warning" role="status">
            Checking your balance…
          </p>
        )}

        {hasNonZeroBalance && (
          <p className="confirm-warning" role="status">
            Your balance must be settled first. Settle up so your balance is
            zero (currently {formatSignedAmount(balance, currency)}), then try
            leaving again.
          </p>
        )}

        {error && (
          <p className="auth-server-error confirm-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <Button variant="ghost" fullWidth onClick={handleClose} type="button">
            Cancel
          </Button>
          <Button
            variant="primary"
            fullWidth
            loading={leaveTrip.isPending}
            disabled={confirmDisabled}
            onClick={handleLeave}
            type="button"
          >
            Leave
          </Button>
        </div>
      </div>
    </Modal>
  );
}
