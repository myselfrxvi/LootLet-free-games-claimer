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
    <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-[#DCE5F2] bg-[#F6F8FC]">
      <button
        type="button"
        onClick={() => onSelectStore('all')}
        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
          activeStore === 'all'
            ? 'bg-[#1D4ED8] text-white'
            : 'bg-white text-[#4E607D] border border-[#DCE5F2] hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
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
                ? 'bg-[#1D4ED8] text-white font-semibold'
                : 'bg-white text-[#0F1F3D] border border-[#DCE5F2] hover:border-[#1D4ED8]'
            }`}
          >
            {session.loggedIn ? (
              <span
                title={`${STORE_LABELS[session.store]}: Connected`}
                className={`ml-2 w-2 h-2 rounded-full shrink-0 ${
                  selected ? 'bg-emerald-300' : 'bg-[#16A34A]'
                }`}
              />
            ) : (
              <button
                type="button"
                onClick={() => onOpenLogin(session.loginUrl)}
                title={`Sign in to ${STORE_LABELS[session.store]}`}
                aria-label={`Sign in to ${STORE_LABELS[session.store]}`}
                className="ml-1.5 p-0.5 rounded-full hover:bg-[#FFF7ED] cursor-pointer flex items-center justify-center"
              >
                <span className="w-2 h-2 rounded-full bg-[#F97316] block" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectStore(selected ? 'all' : session.store)}
              className="pl-1.5 pr-2.5 py-1 cursor-pointer"
            >
              {STORE_LABELS[session.store]}
            </button>
          </div>
        );
      })}
    </div>
  );
}
