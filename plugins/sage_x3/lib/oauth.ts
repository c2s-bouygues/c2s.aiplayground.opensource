/**
 * Generic OAuth 2.0 for Sage X3 (authorization-code grant + PKCE S256,
 * confidential client).
 *
 * The plugin is identity-provider agnostic: the authorize and token endpoints,
 * the client credentials and the scope all come from the plugin config.
 * Microsoft Entra is the typical provider, but nothing here is specific to it.
 *
 * The access token is later sent as-is to Sage X3 (`Authorization: Bearer`),
 * which maps it to a Sage X3 user. Each user therefore acts under their own
 * Sage X3 permissions.
 *
 * Client credentials are sent in the form body (RFC 6749 §2.3.1,
 * `client_secret_post`).
 */

import type { ToolConfigValues, PluginOAuthHandlers } from '../../../src/types';
import {
	resolveAuthorizeUrl,
	resolveCredentials,
	resolveScope,
	resolveTokenUrl,
	resolveX3BaseUrl,
	resolveX3Folder
} from './config';

interface TokenResponse {
	access_token: string;
	refresh_token?: string;
	id_token?: string;
	expires_in?: number;
	scope?: string;
	token_type?: string;
}

/** Identity claims commonly found in ID or access tokens, across providers. */
interface IdentityClaims {
	preferred_username?: string;
	upn?: string;
	unique_name?: string;
	email?: string;
	name?: string;
	sub?: string;
}

/** Decode a JWT payload without verifying it — display metadata only, never trust. */
function decodeJwtClaims(token: string | undefined): IdentityClaims {
	if (!token) return {};
	const parts = token.split('.');
	if (parts.length < 2) return {};
	try {
		const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
		const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4);
		return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as IdentityClaims;
	} catch {
		return {};
	}
}

function resolveUsername(tokens: TokenResponse): string | null {
	for (const claims of [decodeJwtClaims(tokens.id_token), decodeJwtClaims(tokens.access_token)]) {
		const username =
			claims.preferred_username ?? claims.upn ?? claims.unique_name ?? claims.email ?? claims.sub;
		if (username) return username;
	}
	return null;
}

/**
 * The provider's error body can echo request parameters; keep only the standard
 * OAuth error fields so no credential ever reaches a log or a message.
 */
async function describeTokenError(res: Response): Promise<string> {
	const text = await res.text().catch(() => '');
	try {
		const body = JSON.parse(text) as { error?: unknown; error_description?: unknown };
		const parts = [body.error, body.error_description].filter(
			(part): part is string => typeof part === 'string' && part.length > 0
		);
		if (parts.length > 0) return parts.join(': ');
	} catch {
		// Not JSON: fall through to the status-only message.
	}
	return 'no error details';
}

async function postTokenForm(config: ToolConfigValues, body: URLSearchParams): Promise<TokenResponse> {
	const res = await fetch(resolveTokenUrl(config), {
		method: 'POST',
		headers: {
			'Content-Type': 'application/x-www-form-urlencoded',
			Accept: 'application/json'
		},
		body
	});
	if (!res.ok) {
		throw new Error(`Sage X3 OAuth token endpoint error (${res.status}): ${await describeTokenError(res)}`);
	}
	const tokens = (await res.json()) as TokenResponse;
	if (!tokens.access_token) {
		throw new Error('Sage X3 OAuth token endpoint returned no access_token');
	}
	return tokens;
}

export const sageX3OAuthHandlers: PluginOAuthHandlers = {
	buildAuthUrl: ({ redirectUri, state, config, codeChallenge, codeChallengeMethod }) => {
		const { clientId } = resolveCredentials(config);
		const params = new URLSearchParams({
			client_id: clientId,
			response_type: 'code',
			redirect_uri: redirectUri,
			scope: resolveScope(config),
			state
		});
		if (codeChallenge) {
			params.set('code_challenge', codeChallenge);
			params.set('code_challenge_method', codeChallengeMethod ?? 'S256');
		}
		const authorizeUrl = resolveAuthorizeUrl(config);
		// The configured endpoint may already carry a query string.
		const separator = authorizeUrl.includes('?') ? '&' : '?';
		return `${authorizeUrl}${separator}${params.toString()}`;
	},

	exchangeCode: async ({ code, redirectUri, config, codeVerifier }) => {
		const { clientId, clientSecret } = resolveCredentials(config);
		const body = new URLSearchParams({
			grant_type: 'authorization_code',
			code,
			redirect_uri: redirectUri,
			client_id: clientId,
			client_secret: clientSecret
		});
		if (codeVerifier) body.set('code_verifier', codeVerifier);
		const tokens = await postTokenForm(config, body);
		return {
			accessToken: tokens.access_token,
			refreshToken: tokens.refresh_token,
			expiresIn: tokens.expires_in,
			scope: tokens.scope,
			metadata: {
				username: resolveUsername(tokens),
				x3BaseUrl: resolveX3BaseUrl(config),
				x3Folder: resolveX3Folder(config)
			}
		};
	},

	refresh: async ({ refreshToken, config }) => {
		const { clientId, clientSecret } = resolveCredentials(config);
		const body = new URLSearchParams({
			grant_type: 'refresh_token',
			refresh_token: refreshToken,
			client_id: clientId,
			client_secret: clientSecret
		});
		const tokens = await postTokenForm(config, body);
		return {
			accessToken: tokens.access_token,
			refreshToken: tokens.refresh_token,
			expiresIn: tokens.expires_in,
			scope: tokens.scope
		};
	}
};
