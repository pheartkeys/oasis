import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { validateTripDna } from '../../src/core/tripDna';
import type {
  PersistedTravelerProfile,
  PersistedTripRoomRecord,
  PersistedTripSegmentRecord,
  TripDnaState,
} from '../../src/types/oasis';

export interface SavedInspirationRecord {
  id: string;
  roomId: string;
  source: string;
  url: string;
  title: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface ProviderAccountRecord {
  accountId: string;
  provider: string;
  label: string;
  homeDir: string;
  authMode: 'oauth' | 'device_code' | 'api_key' | 'local';
  poolStrategy: 'fillFirst' | 'spread';
  rateLimits: Record<string, unknown>;
  updatedAt: number;
}

export interface PipelineSessionRecord {
  sessionId: string;
  roomId: string;
  role: string;
  provider: string;
  model: string;
  messages: Array<{ role: string; content: string; timestamp: number }>;
  updatedAt: number;
}

export interface TelemetryEventRecord {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface TripWorkspaceRecord {
  tripId: string;
  userId: string;
  title: string;
  destination: string;
  dates: string;
  roomId: string;
  snapshot: Record<string, unknown>;
  updatedAt: number;
}

export class OasisSqliteStore {
  private readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS trip_rooms (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('planning', 'on_trip', 'advisor_pro')),
        axis_config_json TEXT NOT NULL,
        shared_filters_json TEXT NOT NULL,
        trip_dna_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS traveler_profiles (
        user_id TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        hard_constraints_json TEXT NOT NULL,
        soft_preferences_json TEXT NOT NULL,
        loyalty_profiles_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trip_segments (
        segment_id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        type TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pinned', 'held', 'confirmed', 'disrupted')),
        pnr TEXT,
        pricing_json TEXT NOT NULL,
        comms_log_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_trip_segments_room ON trip_segments(room_id);

      CREATE TABLE IF NOT EXISTS saved_inspirations (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        source TEXT NOT NULL,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_saved_inspirations_room ON saved_inspirations(room_id);

      CREATE TABLE IF NOT EXISTS provider_accounts (
        account_id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        label TEXT NOT NULL,
        home_dir TEXT NOT NULL,
        auth_mode TEXT NOT NULL,
        pool_strategy TEXT NOT NULL DEFAULT 'fillFirst',
        rate_limits_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_provider_accounts_provider ON provider_accounts(provider);

      CREATE TABLE IF NOT EXISTS pipeline_sessions (
        session_id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        role TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        messages_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_pipeline_sessions_room ON pipeline_sessions(room_id);

      CREATE TABLE IF NOT EXISTS room_crdt_snapshots (
        room_id TEXT PRIMARY KEY,
        snapshot_base64 TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS telemetry_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_telemetry_events_type_time ON telemetry_events(event_type, created_at DESC);

      CREATE TABLE IF NOT EXISTS trip_workspaces (
        trip_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        destination TEXT NOT NULL,
        dates TEXT NOT NULL,
        room_id TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_trip_workspaces_user ON trip_workspaces(user_id, updated_at DESC);
    `);
  }

  public getJournalMode(): string {
    const row = this.db.prepare('PRAGMA journal_mode;').get() as { journal_mode: string } | undefined;
    return row?.journal_mode ?? 'unknown';
  }

  // ---- trip_rooms ----
  public upsertTripRoom(room: PersistedTripRoomRecord): void {
    const validation = validateTripDna(room.tripDna);
    if (!validation.valid) {
      throw new Error(`Invalid TripDna: ${validation.errors.join('; ')}`);
    }

    const stmt = this.db.prepare(`
      INSERT INTO trip_rooms (id, title, mode, axis_config_json, shared_filters_json, trip_dna_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        mode = excluded.mode,
        axis_config_json = excluded.axis_config_json,
        shared_filters_json = excluded.shared_filters_json,
        trip_dna_json = excluded.trip_dna_json,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      room.id,
      room.title,
      room.mode,
      JSON.stringify(room.axisConfig),
      JSON.stringify(room.sharedFilters),
      JSON.stringify(room.tripDna),
      room.updatedAt || Date.now(),
    );
  }

  public getTripRoom(roomId: string): PersistedTripRoomRecord | null {
    const row = this.db
      .prepare('SELECT * FROM trip_rooms WHERE id = ? LIMIT 1')
      .get(roomId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      title: String(row.title),
      mode: row.mode as PersistedTripRoomRecord['mode'],
      axisConfig: JSON.parse(String(row.axis_config_json)),
      sharedFilters: JSON.parse(String(row.shared_filters_json)),
      tripDna: JSON.parse(String(row.trip_dna_json)) as TripDnaState,
      updatedAt: Number(row.updated_at),
    };
  }

  public listTripRooms(limit = 50): PersistedTripRoomRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM trip_rooms ORDER BY updated_at DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      mode: row.mode as PersistedTripRoomRecord['mode'],
      axisConfig: JSON.parse(String(row.axis_config_json)),
      sharedFilters: JSON.parse(String(row.shared_filters_json)),
      tripDna: JSON.parse(String(row.trip_dna_json)) as TripDnaState,
      updatedAt: Number(row.updated_at),
    }));
  }

  // ---- traveler_profiles ----
  public upsertTravelerProfile(profile: PersistedTravelerProfile): void {
    const stmt = this.db.prepare(`
      INSERT INTO traveler_profiles (user_id, role, hard_constraints_json, soft_preferences_json, loyalty_profiles_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        role = excluded.role,
        hard_constraints_json = excluded.hard_constraints_json,
        soft_preferences_json = excluded.soft_preferences_json,
        loyalty_profiles_json = excluded.loyalty_profiles_json,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      profile.userId,
      profile.role,
      JSON.stringify(profile.hardConstraints),
      JSON.stringify(profile.softPreferences),
      JSON.stringify(profile.loyaltyProfiles),
      profile.updatedAt || Date.now(),
    );
  }

  public getTravelerProfile(userId: string): PersistedTravelerProfile | null {
    const row = this.db
      .prepare('SELECT * FROM traveler_profiles WHERE user_id = ? LIMIT 1')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      userId: String(row.user_id),
      role: row.role as PersistedTravelerProfile['role'],
      hardConstraints: JSON.parse(String(row.hard_constraints_json)),
      softPreferences: JSON.parse(String(row.soft_preferences_json)),
      loyaltyProfiles: JSON.parse(String(row.loyalty_profiles_json)),
      updatedAt: Number(row.updated_at),
    };
  }

  // ---- trip_segments ----
  public upsertTripSegment(seg: PersistedTripSegmentRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO trip_segments (segment_id, room_id, item_id, type, status, pnr, pricing_json, comms_log_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(segment_id) DO UPDATE SET
        room_id = excluded.room_id,
        item_id = excluded.item_id,
        type = excluded.type,
        status = excluded.status,
        pnr = excluded.pnr,
        pricing_json = excluded.pricing_json,
        comms_log_json = excluded.comms_log_json,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      seg.segmentId,
      seg.roomId,
      seg.itemId,
      seg.type,
      seg.status,
      seg.pnr ?? null,
      JSON.stringify(seg.pricing),
      JSON.stringify(seg.commsLog),
      seg.updatedAt || Date.now(),
    );
  }

  public listTripSegments(roomId: string, limit = 100): PersistedTripSegmentRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM trip_segments WHERE room_id = ? ORDER BY updated_at ASC LIMIT ?')
      .all(roomId, limit) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      segmentId: String(row.segment_id),
      roomId: String(row.room_id),
      itemId: String(row.item_id),
      type: row.type as PersistedTripSegmentRecord['type'],
      status: row.status as PersistedTripSegmentRecord['status'],
      pnr: row.pnr ? String(row.pnr) : undefined,
      pricing: JSON.parse(String(row.pricing_json)),
      commsLog: JSON.parse(String(row.comms_log_json)),
      updatedAt: Number(row.updated_at),
    }));
  }

  public deleteTripSegment(segmentId: string): void {
    this.db.prepare('DELETE FROM trip_segments WHERE segment_id = ?').run(segmentId);
  }

  // ---- saved_inspirations ----
  public insertSavedInspiration(rec: SavedInspirationRecord): void {
    this.db
      .prepare(`
        INSERT OR REPLACE INTO saved_inspirations (id, room_id, source, url, title, payload_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        rec.id,
        rec.roomId,
        rec.source,
        rec.url,
        rec.title,
        JSON.stringify(rec.payload),
        rec.createdAt || Date.now(),
      );
  }

  public listSavedInspirations(roomId: string, limit = 100): SavedInspirationRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM saved_inspirations WHERE room_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(roomId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      roomId: String(r.room_id),
      source: String(r.source),
      url: String(r.url),
      title: String(r.title),
      payload: JSON.parse(String(r.payload_json)),
      createdAt: Number(r.created_at),
    }));
  }

  // ---- provider_accounts ----
  public upsertProviderAccount(acc: ProviderAccountRecord): void {
    this.db
      .prepare(`
        INSERT INTO provider_accounts (account_id, provider, label, home_dir, auth_mode, pool_strategy, rate_limits_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET
          provider = excluded.provider,
          label = excluded.label,
          home_dir = excluded.home_dir,
          auth_mode = excluded.auth_mode,
          pool_strategy = excluded.pool_strategy,
          rate_limits_json = excluded.rate_limits_json,
          updated_at = excluded.updated_at
      `)
      .run(
        acc.accountId,
        acc.provider,
        acc.label,
        acc.homeDir,
        acc.authMode,
        acc.poolStrategy,
        JSON.stringify(acc.rateLimits),
        acc.updatedAt || Date.now(),
      );
  }

  public listProviderAccounts(provider?: string): ProviderAccountRecord[] {
    const rows = (
      provider
        ? this.db
            .prepare('SELECT * FROM provider_accounts WHERE provider = ? ORDER BY updated_at ASC')
            .all(provider)
        : this.db.prepare('SELECT * FROM provider_accounts ORDER BY provider ASC, updated_at ASC').all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      accountId: String(r.account_id),
      provider: String(r.provider),
      label: String(r.label),
      homeDir: String(r.home_dir),
      authMode: r.auth_mode as ProviderAccountRecord['authMode'],
      poolStrategy: r.pool_strategy as ProviderAccountRecord['poolStrategy'],
      rateLimits: JSON.parse(String(r.rate_limits_json)),
      updatedAt: Number(r.updated_at),
    }));
  }

  // ---- pipeline_sessions ----
  public upsertPipelineSession(session: PipelineSessionRecord): void {
    this.db
      .prepare(`
        INSERT INTO pipeline_sessions (session_id, room_id, role, provider, model, messages_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session_id) DO UPDATE SET
          room_id = excluded.room_id,
          role = excluded.role,
          provider = excluded.provider,
          model = excluded.model,
          messages_json = excluded.messages_json,
          updated_at = excluded.updated_at
      `)
      .run(
        session.sessionId,
        session.roomId,
        session.role,
        session.provider,
        session.model,
        JSON.stringify(session.messages),
        session.updatedAt || Date.now(),
      );
  }

  public getPipelineSession(sessionId: string): PipelineSessionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM pipeline_sessions WHERE session_id = ? LIMIT 1')
      .get(sessionId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      sessionId: String(row.session_id),
      roomId: String(row.room_id),
      role: String(row.role),
      provider: String(row.provider),
      model: String(row.model),
      messages: JSON.parse(String(row.messages_json)),
      updatedAt: Number(row.updated_at),
    };
  }

  public saveRoomCrdtSnapshot(roomId: string, snapshot: Uint8Array): void {
    this.db
      .prepare(`
        INSERT INTO room_crdt_snapshots (room_id, snapshot_base64, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(room_id) DO UPDATE SET
          snapshot_base64 = excluded.snapshot_base64,
          updated_at = excluded.updated_at
      `)
      .run(roomId, Buffer.from(snapshot).toString('base64'), Date.now());
  }

  public getRoomCrdtSnapshot(roomId: string): Uint8Array | null {
    const row = this.db
      .prepare('SELECT snapshot_base64 FROM room_crdt_snapshots WHERE room_id = ? LIMIT 1')
      .get(roomId) as { snapshot_base64: string } | undefined;
    if (!row) return null;
    return new Uint8Array(Buffer.from(row.snapshot_base64, 'base64'));
  }

  public appendTelemetryEvent(event: TelemetryEventRecord, maxRetained = 2000): void {
    this.db
      .prepare(`
        INSERT OR REPLACE INTO telemetry_events (id, event_type, payload_json, created_at)
        VALUES (?, ?, ?, ?)
      `)
      .run(event.id, event.eventType, JSON.stringify(event.payload), event.createdAt || Date.now());

    // Enforce bounded local storage retention
    this.db
      .prepare(`
        DELETE FROM telemetry_events
        WHERE id NOT IN (
          SELECT id FROM telemetry_events ORDER BY created_at DESC LIMIT ?
        )
      `)
      .run(Math.max(100, maxRetained));
  }

  public listTelemetryEvents(limit = 200, eventType?: string): TelemetryEventRecord[] {
    const safeLimit = Math.max(1, Math.min(2000, limit));
    const rows = eventType
      ? (this.db
          .prepare(
            'SELECT * FROM telemetry_events WHERE event_type = ? ORDER BY created_at DESC LIMIT ?',
          )
          .all(eventType, safeLimit) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM telemetry_events ORDER BY created_at DESC LIMIT ?')
          .all(safeLimit) as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      id: String(r.id),
      eventType: String(r.event_type),
      payload: JSON.parse(String(r.payload_json)),
      createdAt: Number(r.created_at),
    }));
  }

  public upsertTripWorkspace(ws: TripWorkspaceRecord): void {
    this.db
      .prepare(`
        INSERT INTO trip_workspaces (trip_id, user_id, title, destination, dates, room_id, snapshot_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(trip_id) DO UPDATE SET
          user_id = excluded.user_id,
          title = excluded.title,
          destination = excluded.destination,
          dates = excluded.dates,
          room_id = excluded.room_id,
          snapshot_json = excluded.snapshot_json,
          updated_at = excluded.updated_at
      `)
      .run(
        ws.tripId,
        ws.userId,
        ws.title,
        ws.destination,
        ws.dates,
        ws.roomId,
        JSON.stringify(ws.snapshot),
        ws.updatedAt || Date.now(),
      );
  }

  public getTripWorkspace(tripId: string): TripWorkspaceRecord | null {
    const row = this.db
      .prepare('SELECT * FROM trip_workspaces WHERE trip_id = ? LIMIT 1')
      .get(tripId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      tripId: String(row.trip_id),
      userId: String(row.user_id),
      title: String(row.title),
      destination: String(row.destination),
      dates: String(row.dates),
      roomId: String(row.room_id),
      snapshot: JSON.parse(String(row.snapshot_json)),
      updatedAt: Number(row.updated_at),
    };
  }

  public listTripWorkspaces(userId?: string): TripWorkspaceRecord[] {
    const rows = userId
      ? (this.db
          .prepare('SELECT * FROM trip_workspaces WHERE user_id = ? ORDER BY updated_at DESC')
          .all(userId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM trip_workspaces ORDER BY updated_at DESC')
          .all() as Array<Record<string, unknown>>);
    return rows.map((row) => ({
      tripId: String(row.trip_id),
      userId: String(row.user_id),
      title: String(row.title),
      destination: String(row.destination),
      dates: String(row.dates),
      roomId: String(row.room_id),
      snapshot: JSON.parse(String(row.snapshot_json)),
      updatedAt: Number(row.updated_at),
    }));
  }

  public deleteTripWorkspace(tripId: string): void {
    this.db.prepare('DELETE FROM trip_workspaces WHERE trip_id = ?').run(tripId);
  }

  public close(): void {
    this.db.close();
  }
}
