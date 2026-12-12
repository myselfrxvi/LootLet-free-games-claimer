import { STORE_LABELS, type SessionStatus, type StoreId } from '../../shared/types';

interface StoreStripProps {
  sessions: SessionStatus[];
  enabledStores: StoreId[];
  activeStore: StoreId | 'all';
  onSelectStore: (store: StoreId | 'all') => void;
  onOpenLogin: (loginUrl: string) => void;
}

export function StoreStrip({
  sessions,
  enabledStores,
  activeStore,
  onSelectStore,
  onOpenLogin,
}: StoreStripProps) {
  const enabledSet = new Set(enabledStores);
  const visibleSessions = sessions.filter((s) => enabledSet.has(s.store));

  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-[#D5E0F0] bg-[#F1F5FB]">
      <button
        type="button"
        onClick={() => onSelectStore('all')}
        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold leading-[1.4] transition cursor-pointer ${
          activeStore === 'all'
            ? 'bg-[#1E40AF] text-white'
            : 'bg-white text-[#334155] border border-[#D5E0F0] hover:border-[#1E40AF] hover:text-[#1E40AF]'
        }`}
      >
        All
      </button>

      {visibleSessions.map((session) => {
        const selected = activeStore === session.store;
        return (
          <div
            key={session.store}
            className={`inline-flex items-center rounded-lg text-[11px] font-medium leading-[1.4] transition ${
              selected
                ? 'bg-[#1E40AF] text-white font-semibold'
                : 'bg-white text-[#09152B] border border-[#D5E0F0] hover:border-[#1E40AF]'
            }`}
          >
            {session.loggedIn ? (
              <span
                title={`${STORE_LABELS[session.store]}: Signed in`}
                className={`pl-2 text-[11px] font-bold ${
                  selected ? 'text-emerald-200' : 'text-[#15803D]'
                }`}
              >
                ✓
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onOpenLogin(session.loginUrl)}
                title={`Click to sign in to ${STORE_LABELS[session.store]}`}
                aria-label={`Sign in to ${STORE_LABELS[session.store]}`}
                className="pl-2 pr-1 py-1 text-[11px] font-bold text-[#EA580C] hover:underline cursor-pointer"
              >
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectStore(selected ? 'all' : session.store)}
              className="pl-1 pr-2 py-1 cursor-pointer"
            >
              {STORE_LABELS[session.store]}
            </button>
          </div>
        );
      })}
    </div>
  );
}
