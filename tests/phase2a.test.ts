import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OasisSqliteStore } from '../electron/db/sqliteStore';
import { OASIS_MCP_TOOLS, OasisMcpServer } from '../electron/mcp/oasisMcpServer';
import { createDefaultTripDna, validateTripDna } from '../src/core/tripDna';
import { createOasisMcpBridge } from '../src/core/mcpBridge';
import type { TripDnaState } from '../src/types/oasis';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 2A — trait-dna-schema.json Validation', () => {
  it('accepts valid TripDna with MVC Abound partner overlay matching trait-dna-schema.json', () => {
    const validDna: TripDnaState = {
      velocityMode: 'campaign',
      scarcityAnchor: 'club_or_villa_window',
      activeTraits: ['vacation_ownership', 'points_loyalty'],
      partnerOverlays: [
        {
          overlayId: 'partner:mvc_abound',
          memberTier: 'Executive',
          linkedHotelTier: 'Bonvoy_Platinum',
          useYearEnd: '2027-12-31',
          pointBuckets: {
            holdingAccount: 500,
            bankedExpiring: 1200,
            currentUseYear: 7500,
            borrowableNextYear: 4000,
            enrolledWeeksAvailable: 1,
            hotelLoyaltyPoints: 210000,
          },
          canvasScope: 'open_market_plus_member',
        },
      ],
      tripConstitution: {
        goals: ['Anniversary', 'Culinary'],
        pace: 0.35,
      },
    };

    const res = validateTripDna(validDna);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects duplicate traits, out-of-range pace, >3 goals, and negative buckets', () => {
    const invalid = {
      velocityMode: 'express',
      scarcityAnchor: 'standard_balanced',
      activeTraits: ['points_loyalty', 'points_loyalty'],
      partnerOverlays: [
        {
          overlayId: 'partner:mvc_abound',
          memberTier: 'Owner',
          canvasScope: 'open_market_plus_member',
          useYearEnd: 'invalid-date',
          pointBuckets: { currentUseYear: -100 },
        },
      ],
      tripConstitution: {
        goals: ['A', 'B', 'C', 'D'],
        pace: 1.5,
      },
    };

    const res = validateTripDna(invalid);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(4);
  });
});

describe('Phase 2A — Canonical node:sqlite Store CRUD', () => {
  it('enables WAL mode on disk and persists all 6 canonical tables cleanly', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-sqlite-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'oasis-v1.sqlite');
    const store = new OasisSqliteStore(dbPath);

    expect(store.getJournalMode().toLowerCase()).toBe('wal');

    const dna = createDefaultTripDna(['Anniversary', 'Digital Detox'], 0.3);
    store.upsertTripRoom({
      id: 'room-maui-2027',
      title: 'Maui Anniversary Escape',
      mode: 'planning',
      axisConfig: { xAxis: 'effectiveCost', yAxis: 'avgTempF', effectiveCostMode: true },
      sharedFilters: { searchQuery: 'maui', searchMode: 'reflow', scopedRegion: 'Pacific' },
      tripDna: dna,
      updatedAt: 1700000000000,
    });

    const loadedRoom = store.getTripRoom('room-maui-2027');
    expect(loadedRoom?.title).toBe('Maui Anniversary Escape');
    expect(loadedRoom?.tripDna.tripConstitution.pace).toBe(0.3);

    store.upsertTravelerProfile({
      userId: 'user-1',
      role: 'organizer',
      hardConstraints: { maxPerNight: 450 },
      softPreferences: { vibe: 'boutique' },
      loyaltyProfiles: {
        cards: ['Chase Sapphire Reserve'],
        hotelStatus: 'Bonvoy Titanium',
        airlineStatus: 'United 1K',
        freeNightAwards: 2,
        annualCreditsRemaining: 300,
        pointsBalance: 240000,
      },
      updatedAt: 1700000000001,
    });
    expect(store.getTravelerProfile('user-1')?.loyaltyProfiles.freeNightAwards).toBe(2);

    store.upsertTripSegment({
      segmentId: 'seg-1',
      roomId: 'room-maui-2027',
      itemId: 'hero-overwater-bungalow',
      type: 'resort',
      status: 'confirmed',
      pnr: 'OAS991X',
      pricing: {
        price: 2380,
        effectiveCost: 1720,
        tierName: 'Lagoon Overwater Villa',
        adults: 2,
        children: 0,
        checkIn: '2027-03-14',
        checkOut: '2027-03-19',
        refundable: true,
        title: 'Overwater Step-In Bungalow',
        location: 'Bora Bora',
        region: 'South Pacific',
        imageUrl: 'https://example.com/img.jpg',
      },
      commsLog: [{ timestamp: 1700000000002, channel: 'email', note: 'Confirmed' }],
      updatedAt: 1700000000002,
    });
    expect(store.listTripSegments('room-maui-2027')).toHaveLength(1);
    store.deleteTripSegment('seg-1');
    expect(store.listTripSegments('room-maui-2027')).toHaveLength(0);

    store.insertSavedInspiration({
      id: 'insp-1',
      roomId: 'room-maui-2027',
      source: 'TikTok',
      url: 'https://tiktok.com/@oasis/video/1',
      title: 'Amalfi Lemon Villa',
      payload: { region: 'Mediterranean' },
      createdAt: 1700000000003,
    });
    expect(store.listSavedInspirations('room-maui-2027')).toHaveLength(1);

    store.upsertProviderAccount({
      accountId: 'acc-claude-1',
      provider: 'claude',
      label: 'Personal Max',
      homeDir: '/tmp/provider-accounts/a1234',
      authMode: 'oauth',
      poolStrategy: 'fillFirst',
      rateLimits: { fiveHourRemainingPct: 82 },
      updatedAt: 1700000000004,
    });
    expect(store.listProviderAccounts('claude')).toHaveLength(1);

    store.upsertPipelineSession({
      sessionId: 'sess-1',
      roomId: 'room-maui-2027',
      role: 'deep_concierge',
      provider: 'claude',
      model: 'claude-sonnet',
      messages: [{ role: 'user', content: 'Optimize Maui split stay', timestamp: 1700000000005 }],
      updatedAt: 1700000000005,
    });
    expect(store.getPipelineSession('sess-1')?.messages).toHaveLength(1);

    store.close();
  });
});

describe('Phase 2A — Local JSON-RPC 2.0 MCP Server', () => {
  it('lists all 9 tools and dispatches tools/call to the renderer bridge including set_trip_dna', async () => {
    const bridge = createOasisMcpBridge();
    const executor = vi.fn(async (toolName: string, args: Record<string, unknown>) => {
      const fn = bridge[toolName as keyof typeof bridge] as (a: unknown) => unknown;
      return fn(args);
    });

    const server = new OasisMcpServer(executor);

    const listResp = await server.handleJsonRpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    });
    const tools = (listResp?.result as { tools: typeof OASIS_MCP_TOOLS }).tools;
    expect(tools.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        'set_axes',
        'pan_to_region',
        'zoom_to_lod',
        'search_mosaic',
        'pin_to_trip',
        'guide_highlight',
        'clear_guide',
        'get_visible_tiles',
        'set_trip_dna',
      ]),
    );

    const callResp = await server.handleJsonRpc({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'set_trip_dna',
        arguments: {
          tripDna: createDefaultTripDna(['Adventure'], 0.8),
        },
      },
    });

    expect(executor).toHaveBeenCalledWith(
      'set_trip_dna',
      expect.objectContaining({ tripDna: expect.any(Object) }),
    );
    const contentText = (callResp?.result as { content: Array<{ text: string }> }).content[0].text;
    expect(JSON.parse(contentText).ok).toBe(true);

    // Also test loopback HTTP server startup & POST /mcp
    const { url } = await server.startHttp(0);
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const httpRes = await fetch(`${url}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }),
    });
    expect(httpRes.status).toBe(200);
    const pingJson = (await httpRes.json()) as { result: Record<string, unknown> };
    expect(pingJson.result).toEqual({});
    await server.stop();
  });
});
