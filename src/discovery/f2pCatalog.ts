import type { FreeGameItem } from '../shared/types';

interface SteamF2PEntry {
  appId: string;
  subId?: string;
  title: string;
}

const CURATED_STEAM_F2P: readonly SteamF2PEntry[] = [
  { appId: '730', title: 'Counter-Strike 2' },
  { appId: '570', title: 'Dota 2' },
  { appId: '440', title: 'Team Fortress 2' },
  { appId: '230410', title: 'Warframe' },
  { appId: '238960', title: 'Path of Exile' },
  { appId: '1172470', title: 'Apex Legends' },
  { appId: '1085660', title: 'Destiny 2' },
  { appId: '1240440', title: 'Halo Infinite' },
  { appId: '291550', title: 'Brawlhalla' },
  { appId: '304930', title: 'Unturned' },
  { appId: '236390', title: 'War Thunder' },
  { appId: '1407200', title: 'World of Tanks' },
  { appId: '552990', title: 'World of Warships' },
  { appId: '444090', title: 'Paladins' },
  { appId: '386360', title: 'SMITE' },
  { appId: '1222670', title: 'The Sims 4' },
  { appId: '1203220', title: 'NARAKA: BLADEPOINT' },
  { appId: '2139460', title: 'Once Human' },
  { appId: '2767030', title: 'Marvel Rivals' },
  { appId: '2507950', title: 'Delta Force' },
];

export function createCustomSteamF2PItem(appOrSubId: string, label?: string): FreeGameItem | null {
  const clean = appOrSubId.trim();
  if (!clean) return null;

  const subUrlMatch = clean.match(/store\.steampowered\.com\/sub\/(\d+)/i);
  const appUrlMatch = clean.match(/store\.steampowered\.com\/app\/(\d+)/i);
  const isSub = clean.toLowerCase().startsWith('sub:') || Boolean(subUrlMatch);
  const numeric =
    subUrlMatch?.[1] ?? appUrlMatch?.[1] ?? clean.replace(/^sub:/i, '').trim();

  if (!/^\d+$/.test(numeric)) {
    return null;
  }

  const url = isSub
    ? `https://store.steampowered.com/sub/${numeric}/`
    : `https://store.steampowered.com/app/${numeric}/`;

  return {
    id: isSub ? `steam:f2p-sub-${numeric}` : `steam:f2p-${numeric}`,
    store: 'steam',
    title: label?.trim() || (isSub ? `Steam Package #${numeric}` : `Steam App #${numeric}`),
    url,
    claimUrl: url,
    imageUrl: isSub
      ? ''
      : `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${numeric}/header.jpg`,
    kind: 'f2p',
    isDlc: false,
    endsAt: null,
    worth: 'Free to Play',
    subIds: isSub ? [numeric] : undefined,
    status: 'unclaimed',
  };
}

export function getF2PVaultCatalog(): FreeGameItem[] {
  return CURATED_STEAM_F2P.map((entry) => ({
    id: `steam:f2p-${entry.appId}`,
    store: 'steam',
    title: entry.title,
    url: `https://store.steampowered.com/app/${entry.appId}/`,
    claimUrl: `https://store.steampowered.com/app/${entry.appId}/`,
    imageUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${entry.appId}/header.jpg`,
    kind: 'f2p',
    isDlc: false,
    endsAt: null,
    worth: 'Free to Play',
    subIds: entry.subId ? [entry.subId] : undefined,
    status: 'unclaimed',
  }));
}
