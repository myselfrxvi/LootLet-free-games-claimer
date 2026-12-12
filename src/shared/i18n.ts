export const SUPPORTED_LOCALES = ['en', 'es', 'de', 'fr', 'pt', 'pl', 'ru', 'ja'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_LABELS: Record<'auto' | SupportedLocale, string> = {
  auto: 'Auto (Browser)',
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  fr: 'Français',
  pt: 'Português',
  pl: 'Polski',
  ru: 'Русский',
  ja: '日本語',
};

type TranslationKey =
  | 'ready'
  | 'action'
  | 'claimed'
  | 'upcoming'
  | 'all'
  | 'claimAll'
  | 'openNext'
  | 'f2pVault'
  | 'refresh'
  | 'settings'
  | 'skipDlcs'
  | 'allCaughtUp'
  | 'gamesReady'
  | 'needAction';

const DICT: Record<SupportedLocale, Record<TranslationKey, string>> = {
  en: {
    ready: 'Ready',
    action: 'Action',
    claimed: 'Claimed',
    upcoming: 'Upcoming',
    all: 'All',
    claimAll: 'Claim All',
    openNext: 'Open Next',
    f2pVault: 'F2P Vault',
    refresh: 'Refresh',
    settings: 'Settings',
    skipDlcs: 'Skip DLCs',
    allCaughtUp: 'All Caught Up',
    gamesReady: 'Free Games Ready',
    needAction: 'Need Your Action',
  },
  es: {
    ready: 'Listos',
    action: 'Acción',
    claimed: 'Reclamados',
    upcoming: 'Próximos',
    all: 'Todos',
    claimAll: 'Reclamar Todo',
    openNext: 'Abrir Siguiente',
    f2pVault: 'Bóveda F2P',
    refresh: 'Actualizar',
    settings: 'Ajustes',
    skipDlcs: 'Omitir DLCs',
    allCaughtUp: 'Todo al Día',
    gamesReady: 'Juegos Gratis Listos',
    needAction: 'Requieren Acción',
  },
  de: {
    ready: 'Bereit',
    action: 'Aktion',
    claimed: 'Gesichert',
    upcoming: 'Bald',
    all: 'Alle',
    claimAll: 'Alle Sichern',
    openNext: 'Nächsten Öffnen',
    f2pVault: 'F2P-Tresor',
    refresh: 'Aktualisieren',
    settings: 'Einstellungen',
    skipDlcs: 'DLCs überspringen',
    allCaughtUp: 'Alles erledigt',
    gamesReady: 'Gratis-Spiele Bereit',
    needAction: 'Aktion Erforderlich',
  },
  fr: {
    ready: 'Prêts',
    action: 'Action',
    claimed: 'Récupérés',
    upcoming: 'À venir',
    all: 'Tous',
    claimAll: 'Tout Récupérer',
    openNext: 'Ouvrir Suivant',
    f2pVault: 'Coffre F2P',
    refresh: 'Actualiser',
    settings: 'Paramètres',
    skipDlcs: 'Ignorer DLC',
    allCaughtUp: 'Tout est à jour',
    gamesReady: 'Jeux Gratuits Prêts',
    needAction: 'Action Requise',
  },
  pt: {
    ready: 'Prontos',
    action: 'Ação',
    claimed: 'Resgatados',
    upcoming: 'Em breve',
    all: 'Todos',
    claimAll: 'Resgatar Tudo',
    openNext: 'Abrir Próximo',
    f2pVault: 'Cofre F2P',
    refresh: 'Atualizar',
    settings: 'Configurações',
    skipDlcs: 'Pular DLCs',
    allCaughtUp: 'Tudo em Dia',
    gamesReady: 'Jogos Grátis Prontos',
    needAction: 'Precisam de Ação',
  },
  pl: {
    ready: 'Gotowe',
    action: 'Akcja',
    claimed: 'Odebrane',
    upcoming: 'Wkrótce',
    all: 'Wszystkie',
    claimAll: 'Odbierz Wszystko',
    openNext: 'Otwórz Następny',
    f2pVault: 'Skarbiec F2P',
    refresh: 'Odśwież',
    settings: 'Ustawienia',
    skipDlcs: 'Pomiń DLC',
    allCaughtUp: 'Wszystko Odebrane',
    gamesReady: 'Darmowe Gry Gotowe',
    needAction: 'Wymaga Akcji',
  },
  ru: {
    ready: 'Готово',
    action: 'Действие',
    claimed: 'Получено',
    upcoming: 'Скоро',
    all: 'Все',
    claimAll: 'Забрать Все',
    openNext: 'Открыть Далее',
    f2pVault: 'F2P Сейф',
    refresh: 'Обновить',
    settings: 'Настройки',
    skipDlcs: 'Скрыть DLC',
    allCaughtUp: 'Всё Получено',
    gamesReady: 'Бесплатные Игры',
    needAction: 'Нужно Действие',
  },
  ja: {
    ready: '受取可能',
    action: '要確認',
    claimed: '取得済み',
    upcoming: '近日公開',
    all: 'すべて',
    claimAll: '一括取得',
    openNext: '次を開く',
    f2pVault: 'F2P保管庫',
    refresh: '更新',
    settings: '設定',
    skipDlcs: 'DLC除外',
    allCaughtUp: 'すべて完了',
    gamesReady: '無料ゲームあり',
    needAction: '操作が必要です',
  },
};

export function resolveLocale(preferred?: string): SupportedLocale {
  const raw =
    preferred && preferred !== 'auto'
      ? preferred
      : typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage
        ? chrome.i18n.getUILanguage()
        : typeof navigator !== 'undefined'
          ? navigator.language
          : 'en';
  const base = raw.toLowerCase().split(/[-_]/)[0] as SupportedLocale;
  return (SUPPORTED_LOCALES as readonly string[]).includes(base) ? base : 'en';
}

export function translate(locale: SupportedLocale, key: TranslationKey): string {
  return DICT[locale]?.[key] ?? DICT.en[key];
}
