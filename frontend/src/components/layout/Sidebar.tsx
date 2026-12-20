import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate, useParams } from 'react-router';
import { useTrips } from '@/hooks/useTrips';
import { authApi } from '@/api/auth';
import { useAuthStore } from '@/store/auth.store';
import { useUIStore } from '@/store/ui.store';
import { useThemeStore } from '@/store/theme.store';
import { Avatar } from '@/components/common/Avatar';
import { BrandMark } from '@/components/common/BrandMark';
import {
  CloseIcon,
  MoonIcon,
  SettingsIcon,
  SignOutIcon,
  SunIcon,
} from '@/components/common/icons';
import { MORE_SHEET_BACKGROUND_SELECTORS } from '@/lib/backgroundInert';
import { activityCountLabel } from '@/lib/utils';
import { useDialog } from '@/hooks/useDialog';
import './Sidebar.css';

const TRIP_NAV_ITEMS = [
  { label: 'Overview', path: '', end: true },
  { label: 'Expenses', path: 'expenses', end: true },
  { label: 'Balances', path: 'balances', end: true },
  { label: 'Settle up', path: 'settle', end: true },
  { label: 'Ledger', path: 'ledger', end: true },
];

export function Sidebar() {
  const { tripId } = useParams<{ tripId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { data: trips } = useTrips();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const setNewTripModalOpen = useUIStore((s) => s.setNewTripModalOpen);
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const isDark = resolvedTheme === 'dark';
  const themeToggleLabel = isDark
    ? 'Switch to Paper & Copper (light theme)'
    : 'Switch to Night Teal (dark theme)';

  const { panelRef: sheetRef, overlayHandlers } = useDialog({
    open: moreOpen,
    onClose: () => setMoreOpen(false),
    inertSelectors: MORE_SHEET_BACKGROUND_SELECTORS,
    initialFocusRef: closeButtonRef,
    returnFocusRef: moreButtonRef,
  });

  // Close the mobile sheet whenever navigation happens.
  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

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
        const totalEvents =
          'activityCount' in trip
            ? trip.activityCount
            : (trip._count?.businessEvents ?? 0);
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
              {totalEvents > 0 ? activityCountLabel(totalEvents) : trip.currency}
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
              {isDark ? <SunIcon /> : <MoonIcon />}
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
            {...overlayHandlers}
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
                <span aria-hidden="true">
                  <CloseIcon size={18} />
                </span>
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
                {isDark ? <SunIcon /> : <MoonIcon />}
                <span>
                  {isDark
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
