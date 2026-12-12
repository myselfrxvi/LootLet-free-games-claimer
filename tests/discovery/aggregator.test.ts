import { describe, expect, it } from 'vitest';
import { fetchEpicFreePromotions } from '../../src/discovery/epicFeed';
import { fetchGamerPowerGiveaways } from '../../src/discovery/gamerpower';
import { fetchSteamFreePromotions } from '../../src/discovery/steamFeed';
import { createCustomSteamF2PItem, getF2PVaultCatalog } from '../../src/discovery/f2pCatalog';
import { refreshDiscoveryFeeds } from '../../src/discovery/aggregator';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('discovery engine', () => {
  const now = new Date('2026-12-12T12:00:00.000Z');

  it('extracts active 100%-off Epic promotions and ignores upcoming or paid items', async () => {
    const payload = {
      data: {
        Catalog: {
          searchStore: {
            elements: [
              {
                id: 'epic-active-1',
                title: 'Celeste',
                productSlug: 'celeste',
                catalogNs: { mappings: [{ pageSlug: 'celeste', pageType: 'productHome' }] },
                keyImages: [{ type: 'OfferImageWide', url: 'https://cdn.epic.com/celeste.jpg' }],
                price: {
                  totalPrice: {
                    discountPrice: 0,
                    fmtPrice: { originalPrice: '$19.99' },
                  },
                },
                promotions: {
                  promotionalOffers: [
                    {
                      promotionalOffers: [
                        {
                          startDate: '2026-12-10T16:00:00.000Z',
                          endDate: '2026-12-17T16:00:00.000Z',
                          discountSetting: { discountType: 'PERCENTAGE', discountPercentage: 0 },
                        },
                      ],
                    },
                  ],
                  upcomingPromotionalOffers: [],
                },
              },
              {
                id: 'epic-upcoming-2',
                title: 'Mystery Upcoming Game',
                productSlug: 'mystery',
                keyImages: [],
                price: { totalPrice: { discountPrice: 2999, fmtPrice: { originalPrice: '$29.99' } } },
                promotions: {
                  promotionalOffers: [],
                  upcomingPromotionalOffers: [
                    {
                      promotionalOffers: [
                        {
                          startDate: '2026-12-17T16:00:00.000Z',
                          endDate: '2026-12-24T16:00:00.000Z',
                          discountSetting: { discountType: 'PERCENTAGE', discountPercentage: 0 },
                        },
                      ],
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    };

    const items = await fetchEpicFreePromotions(async () => jsonResponse(payload), now);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      store: 'epic',
      title: 'Celeste',
      kind: 'giveaway',
      isDlc: false,
      worth: '$19.99',
      endsAt: '2026-12-17T16:00:00.000Z',
      claimUrl: 'https://store.epicgames.com/en-US/p/celeste',
    });
    expect(items[1]).toMatchObject({
      store: 'epic',
      title: 'Mystery Upcoming Game',
      kind: 'upcoming',
      startsAt: '2026-12-17T16:00:00.000Z',
      endsAt: '2026-12-24T16:00:00.000Z',
    });
  });

  it('extracts Steam 100%-off games from search JSON HTML', async () => {
    const searchPayload = {
      success: 1,
      results_html: `
        <a href="https://store.steampowered.com/app/440120/Space_Giveaway/?snr=1_7" data-ds-appid="440120" class="search_result_row">
          <div class="search_capsule"><img src="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/440120/capsule.jpg"></div>
          <span class="title">Space Giveaway</span>
          <span class="search_review_summary positive" data-tooltip-html="Very Positive&lt;br&gt;89% of the 1,200 user reviews for this game are positive."></span>
          <div class="discount_original_price">$14.99</div>
        </a>
      `,
    };

    const items = await fetchSteamFreePromotions(async () => jsonResponse(searchPayload));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'steam:440120',
      store: 'steam',
      title: 'Space Giveaway',
      kind: 'giveaway',
      worth: '$14.99',
      reviewPercent: 89,
      url: 'https://store.steampowered.com/app/440120/',
    });
  });

  it('decodes numeric HTML entities in Steam search titles and validates custom F2P IDs/URLs', async () => {
    const searchPayload = {
      success: 1,
      results_html: `
        <a href="https://store.steampowered.com/app/555111/" data-ds-appid="555111">
          <span class="title">Hero&#039;s Quest &#x26; Magic</span>
        </a>
      `,
    };
    const items = await fetchSteamFreePromotions(async () => jsonResponse(searchPayload));
    expect(items[0].title).toBe("Hero's Quest & Magic");

    expect(createCustomSteamF2PItem('https://store.steampowered.com/app/730/CounterStrike_2/')?.id).toBe(
      'steam:f2p-730',
    );
    expect(createCustomSteamF2PItem('https://store.steampowered.com/sub/123456/')?.subIds).toEqual([
      '123456',
    ]);
    expect(createCustomSteamF2PItem('not-a-valid-id')).toBeNull();
  });

  it('filters GamerPower giveaways to games/DLCs only and excludes loot and betas', async () => {
    const gpData = [
      {
        id: 101,
        title: 'Celeste (Epic Games) Giveaway',
        worth: '$19.99',
        thumbnail: 'https://gp.com/celeste.jpg',
        open_giveaway_url: 'https://www.gamerpower.com/open/celeste',
        giveaway_url: 'https://store.epicgames.com/en-US/p/celeste',
        platforms: 'PC, Epic Games Store',
        type: 'Game',
        end_date: '2026-12-17 16:00:00',
        status: 'Active',
      },
      {
        id: 102,
        title: 'Apex Legends Weapon Skin',
        worth: 'N/A',
        thumbnail: 'https://gp.com/skin.jpg',
        open_giveaway_url: 'https://www.gamerpower.com/open/apex-skin',
        platforms: 'PC, Steam',
        type: 'Loot',
        end_date: '2026-12-30 00:00:00',
        status: 'Active',
      },
      {
        id: 103,
        title: 'Indie Gem Forever Free',
        worth: '$9.99',
        thumbnail: 'https://gp.com/indie.jpg',
        open_giveaway_url: 'https://www.gamerpower.com/open/indie',
        giveaway_url: 'https://creator.itch.io/indie-gem',
        platforms: 'PC, itch.io',
        type: 'Game',
        end_date: 'N/A',
        status: 'Active',
      },
      {
        id: 104,
        title: 'Cool RPG DLC Pack',
        worth: '$4.99',
        thumbnail: 'https://gp.com/dlc.jpg',
        open_giveaway_url: 'https://www.gamerpower.com/open/rpg-dlc',
        giveaway_url: 'https://store.steampowered.com/app/777888/',
        platforms: 'PC, Steam',
        type: 'DLC',
        end_date: '2026-12-18 00:00:00',
        status: 'Active',
      },
      {
        id: 105,
        title: 'Closed Beta Access Key',
        worth: 'N/A',
        thumbnail: 'https://gp.com/beta.jpg',
        open_giveaway_url: 'https://www.gamerpower.com/open/beta',
        platforms: 'PC, Steam',
        type: 'Beta',
        end_date: '2026-12-20 00:00:00',
        status: 'Active',
      },
    ];

    const items = await fetchGamerPowerGiveaways(async () => jsonResponse(gpData));
    expect(items.map((i) => i.title)).toEqual([
      'Celeste',
      'Indie Gem Forever Free',
      'Cool RPG DLC Pack',
    ]);
    expect(items[0].store).toBe('epic');
    expect(items[0].kind).toBe('giveaway');
    expect(items[1].store).toBe('itch');
    expect(items[1].kind).toBe('notable_free');
    expect(items[2].isDlc).toBe(true);
  });

  it('detectStore does not misclassify titles containing "Steam" and prioritizes Prime over GOG keys', async () => {
    const gpData = [
      {
        id: 301,
        title: 'SteamWorld Dig (Epic Games) Giveaway',
        worth: '$9.99',
        thumbnail: 'https://gp.com/swd.jpg',
        open_giveaway_url: 'https://www.gamerpower.com/open/swd',
        giveaway_url: 'https://store.epicgames.com/en-US/p/steamworld-dig',
        platforms: 'PC, Epic Games Store',
        type: 'Game',
        end_date: '2026-12-20 00:00:00',
        status: 'Active',
      },
      {
        id: 302,
        title: 'Classic RPG (Prime Gaming / GOG) Giveaway',
        worth: '$14.99',
        thumbnail: 'https://gp.com/rpg.jpg',
        open_giveaway_url: 'https://www.gamerpower.com/open/rpg-prime',
        giveaway_url: 'https://gaming.amazon.com/claims/classic-rpg',
        platforms: 'PC, Prime Gaming, GOG',
        type: 'Game',
        end_date: '2026-12-22 00:00:00',
        status: 'Active',
      },
    ];

    const items = await fetchGamerPowerGiveaways(async () => jsonResponse(gpData));
    expect(items.map((i) => i.store)).toEqual(['epic', 'prime']);
  });

  it('supports IndieGala store detection and filters DLCs or low Steam review scores when configured', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('steampowered.com')) {
        return jsonResponse({
          success: 1,
          results_html: `
            <a href="https://store.steampowered.com/app/111/" data-ds-appid="111">
              <span class="title">Great Steam Game</span>
              <span class="search_review_summary" data-tooltip-html="Very Positive&lt;br&gt;92% of the 500 user reviews"></span>
            </a>
            <a href="https://store.steampowered.com/app/222/" data-ds-appid="222">
              <span class="title">Bad Steam Game</span>
              <span class="search_review_summary" data-tooltip-html="Mostly Negative&lt;br&gt;30% of the 100 user reviews"></span>
            </a>
          `,
        });
      }
      if (url.includes('gamerpower.com')) {
        return jsonResponse([
          {
            id: 701,
            title: 'IndieGala Freebie',
            worth: '$4.99',
            thumbnail: '',
            open_giveaway_url: 'https://www.gamerpower.com/open/ig',
            giveaway_url: 'https://freebies.indiegala.com/free-game',
            platforms: 'PC, IndieGala',
            type: 'Game',
            end_date: '2026-12-25 00:00:00',
            status: 'Active',
          },
          {
            id: 702,
            title: 'Some DLC Pack',
            worth: '$9.99',
            thumbnail: '',
            open_giveaway_url: 'https://www.gamerpower.com/open/dlc',
            giveaway_url: 'https://store.epicgames.com/en-US/p/some-dlc',
            platforms: 'Epic Games Store',
            type: 'DLC',
            end_date: '2026-12-25 00:00:00',
            status: 'Active',
          },
        ]);
      }
      return new Response('{}', { status: 200 });
    };

    const res = await refreshDiscoveryFeeds({
      enabledStores: ['steam', 'indiegala', 'epic'],
      includeNotableFree: true,
      skipDlcs: true,
      minSteamReviewPercent: 70,
      fetchFn: fakeFetch,
      now,
    });

    expect(res.primary.map((i) => i.title)).toEqual(['Great Steam Game', 'IndieGala Freebie']);
    expect(res.primary.find((i) => i.title === 'IndieGala Freebie')?.store).toBe('indiegala');
  });

  it('deduplicates across feeds, prunes expired items, respects settings, and separates F2P catalog', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('epicgames.com')) {
        return jsonResponse({
          data: {
            Catalog: {
              searchStore: {
                elements: [
                  {
                    id: 'epic-1',
                    title: 'Celeste',
                    productSlug: 'celeste',
                    keyImages: [{ type: 'Thumbnail', url: 'https://epic.cdn/celeste.png' }],
                    price: { totalPrice: { discountPrice: 0, fmtPrice: { originalPrice: '$19.99' } } },
                    promotions: {
                      promotionalOffers: [
                        {
                          promotionalOffers: [
                            {
                              startDate: '2026-12-10T00:00:00.000Z',
                              endDate: '2026-12-17T00:00:00.000Z',
                              discountSetting: { discountType: 'PERCENTAGE', discountPercentage: 0 },
                            },
                          ],
                        },
                      ],
                    },
                  },
                ],
              },
            },
          },
        });
      }
      if (url.includes('steampowered.com')) {
        return jsonResponse({ success: 1, results_html: '' });
      }
      if (url.includes('gog.com')) {
        return new Response('<html></html>', { status: 200 });
      }
      return jsonResponse([
        {
          id: 201,
          title: 'Celeste (Epic Games) Giveaway',
          worth: '$19.99',
          thumbnail: 'https://gp.com/celeste.jpg',
          open_giveaway_url: 'https://www.gamerpower.com/open/celeste',
          giveaway_url: 'https://store.epicgames.com/en-US/p/celeste',
          platforms: 'Epic Games Store',
          type: 'Game',
          end_date: '2026-12-17 00:00:00',
          status: 'Active',
        },
        {
          id: 202,
          title: 'Expired Bundle Game',
          worth: '$9.99',
          thumbnail: 'https://gp.com/expired.jpg',
          open_giveaway_url: 'https://www.gamerpower.com/open/expired',
          giveaway_url: 'https://www.humblebundle.com/store/expired-game',
          platforms: 'Humble',
          type: 'Game',
          end_date: '2026-12-01 00:00:00',
          status: 'Active',
        },
        {
          id: 203,
          title: 'Permanent Indie Freebie',
          worth: '$5.00',
          thumbnail: 'https://gp.com/perm.jpg',
          open_giveaway_url: 'https://www.gamerpower.com/open/perm',
          giveaway_url: 'https://dev.itch.io/perm-free',
          platforms: 'itch.io',
          type: 'Game',
          end_date: 'N/A',
          status: 'Active',
        },
      ]);
    };

    const resultWithNotable = await refreshDiscoveryFeeds({
      enabledStores: ['epic', 'steam', 'gog', 'prime', 'itch', 'humble'],
      includeNotableFree: true,
      fetchFn: fakeFetch,
      now,
    });

    expect(resultWithNotable.primary).toHaveLength(2);
    expect(resultWithNotable.primary.find((i) => i.title === 'Celeste')?.imageUrl).toBe(
      'https://epic.cdn/celeste.png',
    );
    expect(resultWithNotable.f2p.length).toBeGreaterThanOrEqual(10);
    expect(resultWithNotable.f2p.every((i) => i.kind === 'f2p')).toBe(true);

    const resultWithoutNotable = await refreshDiscoveryFeeds({
      enabledStores: ['epic', 'itch'],
      includeNotableFree: false,
      fetchFn: fakeFetch,
      now,
    });
    expect(resultWithoutNotable.primary).toHaveLength(1);
    expect(resultWithoutNotable.primary[0].title).toBe('Celeste');

    expect(getF2PVaultCatalog().length).toBeGreaterThanOrEqual(10);
  });
});
