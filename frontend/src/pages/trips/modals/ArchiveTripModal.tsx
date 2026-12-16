import { useEffect, useState } from 'react';
import { useArchiveTrip } from '@/hooks/useTrips';
import { useUIStore } from '@/store/ui.store';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { getApiErrorMessage } from '@/api/errors';
import './Modals.css';

interface Props {
  open: boolean;
  tripId: string;
  tripName?: string;
  onClose: () => void;
}

export function ArchiveTripModal({ open, tripId, tripName, onClose }: Props) {
  const archiveTrip = useArchiveTrip(tripId);
  const addToast = useUIStore((s) => s.addToast);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const handleClose = () => {
    setError(null);
    onClose();
  };

  const handleArchive = async () => {
    if (archiveTrip.isPending) return;
    setError(null);
    try {
      await archiveTrip.mutateAsync();
      addToast({
        message: tripName
          ? `${tripName} is archived and now read-only.`
          : 'Trip archived. It is now read-only.',
        type: 'success',
      });
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not archive this trip.'));
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title="Archive trip">
      <div className="confirm-dialog">
        <p className="confirm-copy">
          Archiving makes this trip read-only. Expenses, balances, settle up,
          and the ledger stay available to view, but no one can add expenses,
          loans, payments, or members.
        </p>
        <p className="confirm-copy">
          This cannot be undone — an archived trip cannot be unarchived.
        </p>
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
            variant="danger"
            fullWidth
            loading={archiveTrip.isPending}
            onClick={handleArchive}
            type="button"
          >
            Archive
          </Button>
        </div>
      </div>
    </Modal>
  );
}
