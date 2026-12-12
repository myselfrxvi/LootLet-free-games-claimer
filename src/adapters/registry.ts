import type { StoreAdapter, StoreId } from '../shared/types';
import { epicAdapter } from './epicAdapter';
import { gogAdapter } from './gogAdapter';
import { humbleAdapter } from './humbleAdapter';
import { indiegalaAdapter } from './indiegalaAdapter';
import { itchAdapter } from './itchAdapter';
import { primeAdapter } from './primeAdapter';
import { steamAdapter } from './steamAdapter';

export const ALL_ADAPTERS: Record<StoreId, StoreAdapter> = {
  epic: epicAdapter,
  steam: steamAdapter,
  gog: gogAdapter,
  prime: primeAdapter,
  itch: itchAdapter,
  humble: humbleAdapter,
  indiegala: indiegalaAdapter,
};

export function getAdapter(store: StoreId): StoreAdapter {
  return ALL_ADAPTERS[store];
}
