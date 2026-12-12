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
    <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-slate-800/80 bg-slate-900/60">
      <button
        type="button"
        onClick={() => onSelectStore('all')}
        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
          activeStore === 'all'
            ? 'bg-sky-500 text-slate-950 font-semibold'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
        }`}
      >
        All
      </button>

      {visibleSessions.map((session) => {
        const selected = activeStore === session.store;
        return (
          <div key={session.store} className="flex items-center">
            <button
              type="button"
              onClick={() => onSelectStore(selected ? 'all' : session.store)}
              title={
                session.loggedIn
                  ? `${STORE_LABELS[session.store]}: Connected`
                  : `${STORE_LABELS[session.store]}: Not signed in (click dot to sign in)`
              }
              className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                selected
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'bg-slate-800/90 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  if (!session.loggedIn) {
                    e.stopPropagation();
                    onOpenLogin(session.loginUrl);
                  }
                }}
                className={`w-2 h-2 rounded-full ${
                  session.loggedIn
                    ? 'bg-emerald-400'
                    : 'bg-amber-400 hover:ring-2 hover:ring-amber-300'
                }`}
              />
              <span>{STORE_LABELS[session.store]}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
