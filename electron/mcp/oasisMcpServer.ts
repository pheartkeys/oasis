import http from 'node:http';
import readline from 'node:readline';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const OASIS_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'set_axes',
    description: 'Bind the 4D spatial mosaic X and Y axes.',
    inputSchema: {
      type: 'object',
      required: ['x', 'y'],
      properties: {
        x: {
          type: 'string',
          enum: ['price', 'effectiveCost', 'rating', 'durationHours', 'avgTempF', 'distanceToCenterMi'],
        },
        y: {
          type: 'string',
          enum: ['price', 'effectiveCost', 'rating', 'durationHours', 'avgTempF', 'distanceToCenterMi'],
        },
      },
    },
  },
  {
    name: 'pan_to_region',
    description: 'Smoothly glide the camera to a world coordinate or named destination region.',
    inputSchema: {
      type: 'object',
      properties: {
        worldX: { type: 'number' },
        worldY: { type: 'number' },
        scale: { type: 'number' },
        region: { type: 'string' },
      },
    },
  },
  {
    name: 'zoom_to_lod',
    description: 'Zoom and focus a specific mosaic item to a discrete semantic zoom tier (LOD 0-4).',
    inputSchema: {
      type: 'object',
      required: ['itemId', 'lod'],
      properties: {
        itemId: { type: 'string' },
        lod: { type: 'integer', minimum: 0, maximum: 4 },
      },
    },
  },
  {
    name: 'search_mosaic',
    description: 'Execute a 4D natural-language search across the Oasis spatial mosaic.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string' },
        mode: { type: 'string', enum: ['reflow', 'spotlight'] },
      },
    },
  },
  {
    name: 'pin_to_trip',
    description: 'Pin a mosaic item into the active Trip Dock.',
    inputSchema: {
      type: 'object',
      required: ['itemId'],
      properties: {
        itemId: { type: 'string' },
      },
    },
  },
  {
    name: 'guide_highlight',
    description: 'Display non-mutating Guide Mode spotlight rings and callout labels on recommended tiles.',
    inputSchema: {
      type: 'object',
      required: ['callouts'],
      properties: {
        callouts: {
          type: 'array',
          items: {
            type: 'object',
            required: ['itemId', 'label', 'note'],
            properties: {
              itemId: { type: 'string' },
              label: { type: 'string' },
              note: { type: 'string' },
            },
          },
        },
      },
    },
  },
  {
    name: 'clear_guide',
    description: 'Clear active Guide Mode spotlight overlays.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_visible_tiles',
    description: 'Return structured metadata for tiles currently intersecting the viewport.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'set_trip_dna',
    description: 'Update the canonical Trip DNA vector (velocityMode, scarcityAnchor, activeTraits, partnerOverlays, tripConstitution).',
    inputSchema: {
      type: 'object',
      required: ['tripDna'],
      properties: {
        tripDna: { type: 'object' },
      },
    },
  },
  {
    name: 'zoom_to_stage',
    description: 'Zoom directly to a 6-stage semantic zoom level (LOD 0, LOD 1, LOD 2A, LOD 2B, LOD 3, LOD 4).',
    inputSchema: {
      type: 'object',
      required: ['stage'],
      properties: {
        itemId: { type: 'string' },
        stage: { type: 'string', enum: ['LOD 0', 'LOD 1', 'LOD 2A', 'LOD 2B', 'LOD 3', 'LOD 4'] },
      },
    },
  },
  {
    name: 'cast_vote',
    description: 'Cast an upvote, veto, or clear vote on a mosaic card in the CRDT multiplayer room.',
    inputSchema: {
      type: 'object',
      required: ['itemId', 'voteType'],
      properties: {
        itemId: { type: 'string' },
        voteType: { type: 'string', enum: ['upvote', 'veto', 'clear'] },
      },
    },
  },
  {
    name: 'add_card_comment',
    description: 'Append a card-anchored comment to a mosaic item in Yjs CRDT state.',
    inputSchema: {
      type: 'object',
      required: ['itemId', 'text'],
      properties: {
        itemId: { type: 'string' },
        text: { type: 'string' },
      },
    },
  },
  {
    name: 'submit_private_constraint',
    description: 'Whisper an anonymous personal budget cap or pacing need to the Neutral Group Mediator.',
    inputSchema: {
      type: 'object',
      properties: {
        maxPerNightUsd: { type: 'number' },
        maxTotalBudgetUsd: { type: 'number' },
        restWindowNote: { type: 'string' },
      },
    },
  },
  {
    name: 'mediate_group_split',
    description: 'Generate Pareto Bridge highlights and a Split-and-Rejoin parallel timeline block.',
    inputSchema: {
      type: 'object',
      properties: {
        campADesire: { type: 'string' },
        campBDesire: { type: 'string' },
      },
    },
  },
  {
    name: 'set_agent_execution_mode',
    description: 'Switch Skydive/Freefall agent execution between non-mutating Guide Mode and Drive Mode.',
    inputSchema: {
      type: 'object',
      required: ['mode'],
      properties: {
        mode: { type: 'string', enum: ['guide', 'drive'] },
      },
    },
  },
  {
    name: 'stage_outbound_comms',
    description: 'Stage or execute a Tier 1-3 outbound voice/SMS/email concierge action (Tier 3 always blocks for human modal confirmation).',
    inputSchema: {
      type: 'object',
      required: ['itemId', 'channel', 'actionKind', 'recipient', 'subject', 'body'],
      properties: {
        itemId: { type: 'string' },
        channel: { type: 'string', enum: ['voice', 'sms', 'email'] },
        actionKind: { type: 'string' },
        recipient: { type: 'string' },
        subject: { type: 'string' },
        body: { type: 'string' },
      },
    },
  },
  {
    name: 'approve_tier3_gate',
    description: 'Inspect Tier 3 confirmation gate status (autonomous approval is strictly prohibited; human UI click required).',
    inputSchema: {
      type: 'object',
      properties: {
        approved: { type: 'boolean' },
      },
    },
  },
  {
    name: 'compare_items',
    description: 'Open the LOD 3 Head-to-Head Compare Workbench for 2 or 3 travel item IDs.',
    inputSchema: {
      type: 'object',
      required: ['itemIds'],
      properties: {
        itemIds: {
          type: 'array',
          minItems: 2,
          maxItems: 3,
          items: { type: 'string' },
        },
      },
    },
  },
  {
    name: 'clear_compare',
    description: 'Close the Head-to-Head Compare Workbench and clear queued compare tray items.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_salience_policy',
    description: 'Return the active privacy-sanitized SaliencePolicyVector (runway mode, quotas, feature & widget weights).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'nudge_salience_weight',
    description: 'Apply a bounded explicit steering nudge (+ boost or - de-emphasize) to a salience dimension.',
    inputSchema: {
      type: 'object',
      required: ['dimension', 'delta'],
      properties: {
        dimension: {
          type: 'string',
          enum: [
            'effectiveCost',
            'rating',
            'durationHours',
            'avgTempF',
            'distanceToCenterMi',
            'perkValue',
            'pointEfficiency',
            'wifiMbps',
            'refundability',
            'groupConsensus',
          ],
        },
        delta: { type: 'number', minimum: -0.45, maximum: 0.45 },
      },
    },
  },
  {
    name: 'explain_tile_salience',
    description: 'Return deterministic top-3 signed AttributionChips and MMR portfolioRole for a laid-out tile.',
    inputSchema: {
      type: 'object',
      required: ['itemId'],
      properties: {
        itemId: { type: 'string' },
      },
    },
  },
  {
    name: 'set_view_mode',
    description: 'Switch Oasis between planning, on_trip, and advisor_pro (optionally opening mission_control).',
    inputSchema: {
      type: 'object',
      required: ['mode'],
      properties: {
        mode: { type: 'string', enum: ['planning', 'on_trip', 'advisor_pro'] },
        advisorSubView: { type: 'string', enum: ['closing_room', 'mission_control'] },
      },
    },
  },
  {
    name: 'toggle_vector_map',
    description: 'Morph On-Trip Execution Mode between Timeline Mosaic and Live Vector Route Map.',
    inputSchema: {
      type: 'object',
      required: ['enabled'],
      properties: {
        enabled: { type: 'boolean' },
      },
    },
  },
  {
    name: 'set_now_locked',
    description: 'Toggle mobile/one-handed Now-Locked camera mode centered on the active On-Trip anchor.',
    inputSchema: {
      type: 'object',
      required: ['enabled'],
      properties: {
        enabled: { type: 'boolean' },
      },
    },
  },
  {
    name: 'simulate_disruption',
    description: 'Trigger a live or simulated On-Trip disruption and synthesize 2 pre-solved recovery Audibles.',
    inputSchema: {
      type: 'object',
      required: ['kind'],
      properties: {
        kind: {
          type: 'string',
          enum: ['flight_delay_2h45', 'storm_charter', 'venue_closure', 'group_behind_40m'],
        },
      },
    },
  },
  {
    name: 'apply_audible',
    description: 'Attempt to apply Audible A or B (always enforces Tier 3 human modal confirmation on paid fare deltas).',
    inputSchema: {
      type: 'object',
      required: ['audibleId'],
      properties: {
        audibleId: { type: 'string', enum: ['audible_a', 'audible_b'] },
      },
    },
  },
  {
    name: 'toggle_advisor_backstage',
    description: 'Toggle Advisor Pro Backstage HUD vs. sanitized White-Label Client Frontstage preview.',
    inputSchema: {
      type: 'object',
      required: ['enabled'],
      properties: {
        enabled: { type: 'boolean' },
      },
    },
  },
  {
    name: 'decode_gds_pnr',
    description: 'Decode raw Sabre, Amadeus, or Travelport PNR text into structured flight/hotel segments.',
    inputSchema: {
      type: 'object',
      required: ['rawText'],
      properties: {
        rawText: { type: 'string' },
        importToDock: { type: 'boolean' },
      },
    },
  },
  {
    name: 'get_mission_control_alerts',
    description: 'Return active Duty of Care Mission Control client trips ordered by disruption urgency.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'approve_supervised_autopilot',
    description: 'Inspect/stage Supervised Autopilot approval (strictly requires human Advisor UI sign-off; blocks autonomous client dispatch).',
    inputSchema: {
      type: 'object',
      required: ['tripId', 'audibleChoice'],
      properties: {
        tripId: { type: 'string' },
        audibleChoice: { type: 'string', enum: ['audible_a', 'audible_b'] },
      },
    },
  },
  {
    name: 'send_room_message',
    description: 'Send a message to a group channel, cohort channel, or private 1:1 DM (supports @oasis, @scout, @concierge).',
    inputSchema: {
      type: 'object',
      required: ['channelId', 'text'],
      properties: {
        channelId: { type: 'string' },
        text: { type: 'string' },
        senderId: { type: 'string' },
      },
    },
  },
  {
    name: 'ingest_shared_media',
    description: 'Ingest shared AI-chat text, video reels, screenshots, or URLs via Tier X (gem2/jev) multi-venue fan-out.',
    inputSchema: {
      type: 'object',
      required: ['kind'],
      properties: {
        kind: { type: 'string', enum: ['ai_chat_text', 'video_reel', 'image_screenshot', 'url_link'] },
        rawText: { type: 'string' },
        url: { type: 'string' },
        fileName: { type: 'string' },
        senderName: { type: 'string' },
        targetChannelId: { type: 'string' },
      },
    },
  },
  {
    name: 'trigger_scout_audit',
    description: 'Trigger the sandboxed Scout Workbot to audit visible shortlist or specified item IDs for hidden fees & physical specs.',
    inputSchema: {
      type: 'object',
      properties: {
        itemIds: { type: 'array', items: { type: 'string' } },
      },
    },
  },
];

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export type McpToolExecutor = (
  toolName: string,
  args: Record<string, unknown>,
) => Promise<unknown>;

export class OasisMcpServer {
  private readonly executeTool: McpToolExecutor;
  private httpServer: http.Server | null = null;
  private sseClients = new Set<http.ServerResponse>();
  private port = 0;

  constructor(executeTool: McpToolExecutor) {
    this.executeTool = executeTool;
  }

  public async handleJsonRpc(req: JsonRpcRequest): Promise<JsonRpcResponse | null> {
    const id = req.id ?? null;

    if (req.method === 'notifications/initialized') {
      return null;
    }

    if (req.method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (req.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'oasis-local-mcp', version: '1.0.0' },
        },
      };
    }

    if (req.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: OASIS_MCP_TOOLS },
      };
    }

    if (req.method === 'tools/call') {
      const name = String(req.params?.name ?? '');
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
      const toolExists = OASIS_MCP_TOOLS.some((t) => t.name === name);
      if (!toolExists) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Unknown Oasis MCP tool: ${name}` },
        };
      }

      try {
        const output = await this.executeTool(name, args);
        this.broadcastSse('tool_result', { tool: name, result: output });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(output) }],
            isError: false,
          },
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ ok: false, error: message }) }],
            isError: true,
          },
        };
      }
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${req.method}` },
    };
  }

  public startStdio(): void {
    const rl = readline.createInterface({
      input: process.stdin,
      crlfDelay: Infinity,
    });

    rl.on('line', async (line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('Content-Length:')) return;
      try {
        const req = JSON.parse(trimmed) as JsonRpcRequest;
        const resp = await this.handleJsonRpc(req);
        if (resp) {
          process.stdout.write(`${JSON.stringify(resp)}\n`);
        }
      } catch (err) {
        const errResp: JsonRpcResponse = {
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32700,
            message: `Parse error: ${err instanceof Error ? err.message : String(err)}`,
          },
        };
        process.stdout.write(`${JSON.stringify(errResp)}\n`);
      }
    });
  }

  public async startHttp(preferredPort = 3847): Promise<{ url: string; port: number }> {
    if (this.httpServer) {
      return { url: `http://127.0.0.1:${this.port}`, port: this.port };
    }

    const server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === 'GET' && req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, server: 'oasis-local-mcp', tools: OASIS_MCP_TOOLS.map((t) => t.name) }));
        return;
      }

      if (req.method === 'GET' && req.url === '/sse') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(`event: endpoint\ndata: /mcp\n\n`);
        this.sseClients.add(res);
        req.on('close', () => this.sseClients.delete(res));
        return;
      }

      if (req.method === 'POST' && req.url === '/mcp') {
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', async () => {
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as JsonRpcRequest;
            const resp = await this.handleJsonRpc(payload);
            if (!resp) {
              res.writeHead(204);
              res.end();
              return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(resp));
          } catch (err) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                jsonrpc: '2.0',
                id: null,
                error: {
                  code: -32700,
                  message: err instanceof Error ? err.message : 'Invalid JSON',
                },
              }),
            );
          }
        });
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', () => {
        // Fallback to ephemeral loopback port if preferredPort is busy
        server.listen(0, '127.0.0.1', () => resolve());
      });
      server.listen(preferredPort, '127.0.0.1', () => resolve());
      server.once('close', () => reject(new Error('Server closed during startup')));
    });

    const address = server.address();
    this.port = typeof address === 'object' && address ? address.port : preferredPort;
    this.httpServer = server;
    return { url: `http://127.0.0.1:${this.port}`, port: this.port };
  }

  private broadcastSse(event: string, data: unknown): void {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.write(msg);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  public async stop(): Promise<void> {
    for (const client of this.sseClients) {
      client.end();
    }
    this.sseClients.clear();
    if (this.httpServer) {
      await new Promise<void>((resolve) => this.httpServer!.close(() => resolve()));
      this.httpServer = null;
    }
  }
}
