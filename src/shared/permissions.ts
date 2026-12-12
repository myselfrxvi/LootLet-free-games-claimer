import type { StoreId } from './types';

export const OPTIONAL_STORE_ORIGINS: Partial<Record<StoreId, string[]>> = {
  gog: ['https://www.gog.com/*', 'https://*.gog.com/*'],
  prime: [
    'https://gaming.amazon.com/*',
    'https://*.amazon.com/*',
    'https://*.amazon.co.uk/*',
    'https://*.amazon.de/*',
    'https://*.amazon.ca/*',
    'https://*.amazon.fr/*',
    'https://*.amazon.co.jp/*',
    'https://*.amazon.in/*',
  ],
  itch: ['https://itch.io/*', 'https://*.itch.io/*'],
  humble: ['https://www.humblebundle.com/*'],
  indiegala: ['https://*.indiegala.com/*', 'https://freebies.indiegala.com/*'],
};

export async function hasStorePermission(store: StoreId): Promise<boolean> {
  const origins = OPTIONAL_STORE_ORIGINS[store];
  if (!origins) return true;
  if (typeof chrome === 'undefined' || !chrome.permissions?.contains) return true;
  return chrome.permissions.contains({ origins });
}

export async function requestStorePermission(store: StoreId): Promise<boolean> {
  const origins = OPTIONAL_STORE_ORIGINS[store];
  if (!origins) return true;
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return true;
  return chrome.permissions.request({ origins });
}
