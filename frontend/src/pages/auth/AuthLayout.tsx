import type { ReactNode } from 'react';
import { BrandMark } from '@/components/common/BrandMark';
import { ToastContainer } from '@/components/layout/ToastContainer';
import './AuthPages.css';

interface AuthLayoutProps {
  children: ReactNode;
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="auth-page">
      <div className="auth-shell">
        <aside className="auth-aside" aria-label="About Tally">
          <div className="auth-brand">
            <BrandMark className="auth-brand-mark" size={34} />
            <span className="auth-brand-name">tally</span>
          </div>

          <div className="auth-aside-copy">
            <p className="auth-eyebrow">Trip ledger</p>
            <p className="auth-aside-title">
              Split the trip, not the friendship.
            </p>
            <p className="auth-aside-text">
              Track shared expenses, see who owes whom on a zero-line balance
              chart, and settle up without the spreadsheet.
            </p>
            <div className="auth-aside-art" aria-hidden="true">
              <span className="auth-art-bar auth-art-bar--owe" />
              <span className="auth-art-bar auth-art-bar--owed" />
              <span className="auth-art-zero" />
            </div>
          </div>
        </aside>

        <div className="auth-card glass">{children}</div>
      </div>
      <ToastContainer />
    </div>
  );
}
