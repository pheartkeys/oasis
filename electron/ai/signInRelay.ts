import http from 'node:http';
import { URL } from 'node:url';

export interface LoopbackRelayOptions {
  expectedState: string;
  callbackPath?: string;
  preferredPort?: number;
  timeoutMs?: number;
}

export interface CapturedCallback {
  callbackPath: string;
  queryString: string;
  code: string | null;
  state: string;
}

export interface LoopbackRelayHandle {
  port: number;
  redirectUri: string;
  waitForCallback: () => Promise<CapturedCallback>;
  close: () => Promise<void>;
}

/**
 * Starts a local `127.0.0.1` loopback OAuth callback server that mirrors a remote
 * Oasis host CLI's exact `localhost:<port>/<path>` redirect and verifies `state`.
 */
export async function startLoopbackCallbackServer(
  options: LoopbackRelayOptions,
): Promise<LoopbackRelayHandle> {
  const callbackPath = options.callbackPath ?? '/oauth/callback';
  const timeoutMs = options.timeoutMs ?? 120_000;

  let resolveCb!: (val: CapturedCallback) => void;
  let rejectCb!: (err: Error) => void;
  const promise = new Promise<CapturedCallback>((res, rej) => {
    resolveCb = res;
    rejectCb = rej;
  });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname !== callbackPath) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }

    const receivedState = reqUrl.searchParams.get('state') ?? '';
    if (receivedState !== options.expectedState) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('OAuth state mismatch');
      return;
    }

    const captured: CapturedCallback = {
      callbackPath,
      queryString: reqUrl.search.replace(/^\?/, ''),
      code: reqUrl.searchParams.get('code'),
      state: receivedState,
    };

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><body style="background:#07080a;color:#f4f4f5;font-family:system-ui;display:grid;place-items:center;height:100vh"><div><h2>Oasis Sign-In Verified</h2><p>You can close this tab and return to Oasis.</p></div></body></html>',
    );
    resolveCb(captured);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.preferredPort ?? 0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : options.preferredPort ?? 0;

  const timer = setTimeout(() => {
    rejectCb(new Error('Loopback OAuth relay timed out waiting for callback'));
    server.close();
  }, timeoutMs);

  const close = async () => {
    clearTimeout(timer);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };

  return {
    port,
    redirectUri: `http://127.0.0.1:${port}${callbackPath}`,
    waitForCallback: async () => {
      try {
        return await promise;
      } finally {
        await close();
      }
    },
    close,
  };
}

/**
 * Verifies the OAuth `state` inside `queryString` matches `expectedState` before
 * replaying the captured loopback callback to a remote or local Oasis host.
 */
export async function replaySignInCallback(params: {
  targetOrigin: string;
  callbackPath: string;
  queryString: string;
  expectedState: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; body: string }> {
  const qs = new URLSearchParams(params.queryString);
  const state = qs.get('state');
  if (!state || state !== params.expectedState) {
    throw new Error('Refusing to replay OAuth callback: state verification failed');
  }

  const targetUrl = `${params.targetOrigin.replace(/\/$/, '')}${params.callbackPath}?${qs.toString()}`;
  const f = params.fetchImpl ?? fetch;
  const resp = await f(targetUrl, { method: 'GET' });
  const body = await resp.text();
  return { ok: resp.ok, status: resp.status, body };
}
