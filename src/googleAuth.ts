import * as vscode from 'vscode';
import * as http from 'http';
import * as url from 'url';
import * as crypto from 'crypto';

const TOKEN_KEY = 'today-calendar.refreshToken';
const AUTH_URI = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const SCOPES = 'https://www.googleapis.com/auth/calendar.readonly';
const REDIRECT_PORT = 9876;

function getCredentials(): { clientId: string; clientSecret: string } {
  const config = vscode.workspace.getConfiguration('todayCalendar');
  const clientId = config.get<string>('clientId', '').trim();
  const clientSecret = config.get<string>('clientSecret', '').trim();
  if (!clientId || !clientSecret) {
    throw new Error(
      'Today Calendar: clientId and clientSecret must be set in VS Code settings (todayCalendar.clientId / todayCalendar.clientSecret).'
    );
  }
  return { clientId, clientSecret };
}

export async function getAccessToken(context: vscode.ExtensionContext): Promise<string> {
  const { clientId, clientSecret } = getCredentials();
  let refreshToken = await context.secrets.get(TOKEN_KEY);

  if (!refreshToken) {
    refreshToken = await runOAuthFlow(context, clientId, clientSecret);
  }

  try {
    return await exchangeRefreshToken(clientId, clientSecret, refreshToken);
  } catch {
    // Refresh token may be revoked — re-authenticate
    await context.secrets.delete(TOKEN_KEY);
    const newRefreshToken = await runOAuthFlow(context, clientId, clientSecret);
    return await exchangeRefreshToken(clientId, clientSecret, newRefreshToken);
  }
}

async function exchangeRefreshToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<string> {
  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const response = await fetch(TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Token refresh failed (${response.status}): ${body}`);
  }

  const data = await response.json() as { access_token: string };
  return data.access_token;
}

function runOAuthFlow(
  context: vscode.ExtensionContext,
  clientId: string,
  clientSecret: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const redirectUri = `http://localhost:${REDIRECT_PORT}/callback`;
    const state = crypto.randomBytes(16).toString('hex');

    const server = http.createServer(async (req, res) => {
      const parsed = url.parse(req.url || '', true);
      if (parsed.pathname !== '/callback') {
        res.writeHead(404);
        res.end();
        return;
      }

      const code = parsed.query.code as string | undefined;
      const returnedState = parsed.query.state as string | undefined;
      const errorParam = parsed.query.error as string | undefined;

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`
        <html><body style="font-family:system-ui;padding:2rem;background:#1e1e1e;color:#ccc">
          <h2 style="color:#3794ff">✓ Authorized</h2>
          <p>You can close this tab and return to VS Code.</p>
        </body></html>
      `);
      server.close();

      if (errorParam) {
        reject(new Error(`OAuth error: ${errorParam}`));
        return;
      }

      if (returnedState !== state || !code) {
        reject(new Error('OAuth state mismatch or missing code'));
        return;
      }

      try {
        const params = new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        });

        const response = await fetch(TOKEN_URI, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString(),
        });

        if (!response.ok) {
          const body = await response.text();
          reject(new Error(`Token exchange failed (${response.status}): ${body}`));
          return;
        }

        const data = await response.json() as { access_token: string; refresh_token: string };
        if (!data.refresh_token) {
          reject(new Error('No refresh_token returned. Ensure the OAuth app requests offline access.'));
          return;
        }
        await context.secrets.store(TOKEN_KEY, data.refresh_token);
        resolve(data.refresh_token);
      } catch (err) {
        reject(err);
      }
    });

    server.on('error', (err) => reject(err));

    server.listen(REDIRECT_PORT, () => {
      const authUrl = new URL(AUTH_URI);
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', SCOPES);
      authUrl.searchParams.set('state', state);
      authUrl.searchParams.set('access_type', 'offline');
      authUrl.searchParams.set('prompt', 'consent'); // force refresh_token issuance

      vscode.env.openExternal(vscode.Uri.parse(authUrl.toString()));
      vscode.window.showInformationMessage(
        'Today Calendar: Browser opened for Google sign-in. Authorize to continue.'
      );
    });
  });
}

export async function clearAuth(context: vscode.ExtensionContext): Promise<void> {
  await context.secrets.delete(TOKEN_KEY);
}
