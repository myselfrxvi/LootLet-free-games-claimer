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
          <div
            key={session.store}
            className={`inline-flex items-center rounded-full text-[11px] font-medium transition ${
              selected
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-slate-800/90 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {session.loggedIn ? (
              <span
                title={`${STORE_LABELS[session.store]}: Connected`}
                className="ml-2 w-2 h-2 rounded-full bg-emerald-400 shrink-0"
              />
            ) : (
              <button
                type="button"
                onClick={() => onOpenLogin(session.loginUrl)}
                title={`Sign in to ${STORE_LABELS[session.store]}`}
                aria-label={`Sign in to ${STORE_LABELS[session.store]}`}
                className="ml-1.5 p-0.5 rounded-full hover:bg-amber-400/20 cursor-pointer flex items-center justify-center"
              >
                <span className="w-2 h-2 rounded-full bg-amber-400 block" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectStore(selected ? 'all' : session.store)}
              className="pl-1.5 pr-2 py-1 cursor-pointer"
            >
              {STORE_LABELS[session.store]}
            </button>
          </div>
        );
      })}
    </div>
  );
}
