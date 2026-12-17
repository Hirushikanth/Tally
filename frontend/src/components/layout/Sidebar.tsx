import { useEffect, useRef, useState } from 'react';
import type { SVGProps } from 'react';
import { NavLink, useLocation, useNavigate, useParams } from 'react-router';
import { useTrips } from '@/hooks/useTrips';
import { authApi } from '@/api/auth';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { useThemeStore } from '@/store/theme.store';
import { Avatar } from '@/components/common/Avatar';
import { BrandMark } from '@/components/common/BrandMark';
import {
  inertBackground,
  MORE_SHEET_BACKGROUND_SELECTORS,
} from '@/lib/backgroundInert';
import './Sidebar.css';

const TRIP_NAV_ITEMS = [
  { label: 'Overview', path: '', end: true },
  { label: 'Expenses', path: 'expenses', end: true },
  { label: 'Balances', path: 'balances', end: true },
  { label: 'Settle up', path: 'settle', end: true },
  { label: 'Ledger', path: 'ledger', end: true },
];

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function IconBase({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

function SunIcon() {
  return (
    <IconBase>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </IconBase>
  );
}

function MoonIcon() {
  return (
    <IconBase>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
    </IconBase>
  );
}

function SettingsIcon() {
  return (
    <IconBase>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </IconBase>
  );
}

function SignOutIcon() {
  return (
    <IconBase>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </IconBase>
  );
}

export function Sidebar() {
  const { tripId } = useParams<{ tripId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { data: trips } = useTrips();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const setNewTripModalOpen = useUIStore((s) => s.setNewTripModalOpen);
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const wasMoreOpenRef = useRef(false);

  const themeToggleLabel =
    theme === 'dark'
      ? 'Switch to Paper & Copper (light theme)'
      : 'Switch to Night Teal (dark theme)';

  // Close the mobile sheet whenever navigation happens.
  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  // Move focus into the sheet on open, and restore it to the trigger on close.
  useEffect(() => {
    if (moreOpen) {
      wasMoreOpenRef.current = true;
      closeButtonRef.current?.focus();
      return;
    }
    if (wasMoreOpenRef.current) {
      wasMoreOpenRef.current = false;
      moreButtonRef.current?.focus();
    }
  }, [moreOpen]);

  // Lock body scroll and handle Escape / focus trapping while the sheet is open.
  useEffect(() => {
    if (!moreOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Hide the app content behind the sheet from focus and assistive tech,
    // while leaving the sheet and the live-region toast container usable.
    const releaseInert = inertBackground(MORE_SHEET_BACKGROUND_SELECTORS);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMoreOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = Array.from(
        sheet.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusables.length === 0) return;

      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;

      if (!sheet.contains(active)) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      releaseInert();
      document.body.style.overflow = previousOverflow;
    };
  }, [moreOpen]);

  const handleLogout = async () => {
    const refreshToken = useAuthStore.getState().refreshToken;
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch {
        // Revocation is best-effort; always clear local session
      }
    }
    logout();
    setMoreOpen(false);
    navigate('/login');
  };

  const goToTrip = (id: string) => {
    setMoreOpen(false);
    navigate(`/trips/${id}`);
  };

  const handleNewTrip = () => {
    setMoreOpen(false);
    setNewTripModalOpen(true);
    if (location.pathname !== '/trips') {
      navigate('/trips');
    }
  };

  const moreIsActive = moreOpen || location.pathname === '/settings';

  const renderTripList = (variant: 'rail' | 'sheet') => (
    <div className={variant === 'rail' ? 'sidebar-trip-list' : 'more-trip-list'}>
      {trips?.map((trip) => {
        const totalEvents = trip._count?.businessEvents ?? 0;
        const active = trip.id === tripId;
        return (
          <button
            key={trip.id}
            type="button"
            className={`${variant === 'rail' ? 'sidebar-trip-chip' : 'more-trip-row'}${active ? ' active' : ''}`}
            aria-current={active ? 'true' : undefined}
            onClick={() => goToTrip(trip.id)}
          >
            <span className="sidebar-trip-name">{trip.name}</span>
            <span className="sidebar-trip-meta">
              {totalEvents > 0 ? `${totalEvents} exp` : trip.currency}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        className={
          variant === 'rail'
            ? 'sidebar-trip-chip new-trip'
            : 'more-trip-row more-new-trip'
        }
        onClick={handleNewTrip}
      >
        <span className="sidebar-new-trip-label">
          <span aria-hidden="true">+</span> New trip
        </span>
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <BrandMark className="sidebar-brand-mark" size={30} />
          <div className="sidebar-brand-name">tally</div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary">
          <NavLink
            to="/trips"
            end
            className={({ isActive }) =>
              `sidebar-nav-item${isActive ? ' active' : ''}`
            }
          >
            Trips
          </NavLink>
          {tripId &&
            TRIP_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.label}
                to={
                  item.path
                    ? `/trips/${tripId}/${item.path}`
                    : `/trips/${tripId}`
                }
                end={item.end}
                className={({ isActive }) =>
                  `sidebar-nav-item${isActive ? ' active' : ''}`
                }
              >
                {item.label}
              </NavLink>
            ))}
        </nav>

        <div className="sidebar-trips">
          <div className="sidebar-section-label">Trips</div>
          {renderTripList('rail')}
        </div>

        <div className="sidebar-footer">
          {user && (
            <div className="sidebar-user-row">
              <Avatar name={user.name} size="md" />
              <div className="sidebar-user">
                <div className="sidebar-user-name">{user.name}</div>
                <div className="sidebar-user-email">{user.email}</div>
              </div>
            </div>
          )}
          <div className="sidebar-footer-actions">
            <button
              type="button"
              className="sidebar-icon-btn"
              onClick={toggleTheme}
              aria-label={themeToggleLabel}
              title={themeToggleLabel}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
            <NavLink
              to="/settings"
              className={({ isActive }) =>
                `sidebar-icon-btn${isActive ? ' active' : ''}`
              }
              aria-label="Settings"
              title="Settings"
            >
              <SettingsIcon />
            </NavLink>
            <button
              type="button"
              className="sidebar-icon-btn sidebar-signout"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
            >
              <SignOutIcon />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile bottom navigation */}
      <nav className="bottom-nav" aria-label="Mobile navigation">
        <NavLink
          to="/trips"
          end
          className={({ isActive }) =>
            `bottom-nav-item${isActive ? ' active' : ''}`
          }
        >
          Trips
        </NavLink>
        {tripId ? (
          <>
            <NavLink
              to={`/trips/${tripId}`}
              end
              className={({ isActive }) =>
                `bottom-nav-item${isActive ? ' active' : ''}`
              }
            >
              Overview
            </NavLink>
            <NavLink
              to={`/trips/${tripId}/expenses`}
              end
              className={({ isActive }) =>
                `bottom-nav-item${isActive ? ' active' : ''}`
              }
            >
              Expenses
            </NavLink>
            <NavLink
              to={`/trips/${tripId}/settle`}
              end
              className={({ isActive }) =>
                `bottom-nav-item${isActive ? ' active' : ''}`
              }
            >
              Settle
            </NavLink>
          </>
        ) : (
          <>
            <span className="bottom-nav-item is-disabled" aria-disabled="true">
              Overview
            </span>
            <span className="bottom-nav-item is-disabled" aria-disabled="true">
              Expenses
            </span>
            <span className="bottom-nav-item is-disabled" aria-disabled="true">
              Settle
            </span>
          </>
        )}
        <button
          ref={moreButtonRef}
          type="button"
          className={`bottom-nav-item bottom-nav-more${moreIsActive ? ' active' : ''}`}
          aria-label="More"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          aria-controls="mobile-more-sheet"
          onClick={() => setMoreOpen(true)}
        >
          More
        </button>
      </nav>

      {/* Mobile "More" sheet */}
      {moreOpen && (
        <div className="mobile-more-root">
          <div
            className="more-backdrop backdrop-enter"
            aria-hidden="true"
            onClick={() => setMoreOpen(false)}
          />
          <div
            ref={sheetRef}
            id="mobile-more-sheet"
            className="more-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-more-title"
            tabIndex={-1}
          >
            <div className="more-sheet-header">
              <div className="more-sheet-title-group">
                <BrandMark size={24} />
                <h2 id="mobile-more-title" className="more-sheet-title">
                  More
                </h2>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                className="more-close"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>

            {user && (
              <div className="more-user">
                <Avatar name={user.name} size="md" />
                <div className="sidebar-user">
                  <div className="sidebar-user-name">{user.name}</div>
                  <div className="sidebar-user-email">{user.email}</div>
                </div>
              </div>
            )}

            <nav className="more-group" aria-label="Trip sections">
              <div className="more-group-label">This trip</div>
              {tripId ? (
                <>
                  <NavLink
                    to={`/trips/${tripId}/balances`}
                    end
                    className={({ isActive }) =>
                      `more-action${isActive ? ' active' : ''}`
                    }
                    onClick={() => setMoreOpen(false)}
                  >
                    Balances
                  </NavLink>
                  <NavLink
                    to={`/trips/${tripId}/ledger`}
                    end
                    className={({ isActive }) =>
                      `more-action${isActive ? ' active' : ''}`
                    }
                    onClick={() => setMoreOpen(false)}
                  >
                    Ledger
                  </NavLink>
                </>
              ) : (
                <p className="more-hint">
                  Open a trip to see its balances and ledger.
                </p>
              )}
            </nav>

            <div className="more-group">
              <div className="more-group-label">Trips</div>
              {renderTripList('sheet')}
            </div>

            <div className="more-group">
              <div className="more-group-label">Account</div>
              <button
                type="button"
                className="more-action"
                onClick={toggleTheme}
                aria-label={themeToggleLabel}
              >
                {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
                <span>
                  {theme === 'dark'
                    ? 'Switch to Paper & Copper'
                    : 'Switch to Night Teal'}
                </span>
              </button>
              <NavLink
                to="/settings"
                className={({ isActive }) =>
                  `more-action${isActive ? ' active' : ''}`
                }
                onClick={() => setMoreOpen(false)}
              >
                <SettingsIcon />
                <span>Settings</span>
              </NavLink>
              <button
                type="button"
                className="more-action more-action-danger"
                onClick={handleLogout}
              >
                <SignOutIcon />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
