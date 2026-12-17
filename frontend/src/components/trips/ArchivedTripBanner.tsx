import type { TripStatus } from '@/api/types';
import { LockIcon } from '@/components/common/icons';
import './ArchivedTripBanner.css';

interface Props {
  status: TripStatus;
}

/**
 * Read-only notice for archived trips. Rendered from each trip page's
 * existing trip query; the backend remains the authority that rejects writes.
 */
export function ArchivedTripBanner({ status }: Props) {
  if (status !== 'ARCHIVED') return null;

  return (
    <div className="archived-trip-banner" role="status">
      <span className="archived-trip-banner-icon" aria-hidden="true">
        <LockIcon size={18} />
      </span>
      <div className="archived-trip-banner-body">
        <p className="archived-trip-banner-title">
          This trip is archived and read-only
        </p>
        <p className="archived-trip-banner-text">
          You can still view expenses, balances, settle up, and the ledger. No
          new expenses, payments, or changes can be added.
        </p>
      </div>
    </div>
  );
}
