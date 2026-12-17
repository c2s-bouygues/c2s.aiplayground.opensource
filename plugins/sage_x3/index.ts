/**
 * Sage X3 Plugin
 *
 * Read-only access to Sage X3 through its REST web services (api1).
 *
 * Authentication is per-user OAuth 2.0 (authorization code + PKCE) against the
 * identity provider configured by the admin. The resulting access token is
 * sent as a bearer token to Sage X3, so every call runs under the calling
 * user's own Sage X3 permissions — the plugin holds no service account.
 *
 * Everything instance-specific (URLs, folder, classes, representations,
 * identity provider) lives in the plugin config; nothing is hard-coded.
 */

import type { PluginExport, PluginToolDefinition, ToolConfigValues } from '../../src/types';
import manifest from './manifest.json';
import { sageX3OAuthHandlers } from './lib/oauth';
import { createGetItemTool } from './tools/get-item';
import { createSearchItemsTool } from './tools/search-items';
import { createGetStockTool } from './tools/get-stock';
import {
	createGetBusinessPartnerTool,
	createSearchBusinessPartnersTool
} from './tools/business-partners';
import { createGetSalesOrderTool, createListSalesOrdersTool } from './tools/sales-orders';
import {
	MAX_PAGE_SIZE,
	MAX_TIMEOUT_SECONDS,
	MIN_TIMEOUT_SECONDS,
	readString
} from './lib/config';

// A missing connection is reported at runtime ("not connected"), so tools have no isAvailable.
const tools: PluginToolDefinition[] = [
	{ id: 'search_items', createTool: (ctx) => createSearchItemsTool(ctx) },
	{ id: 'get_item', createTool: (ctx) => createGetItemTool(ctx) },
	{ id: 'get_stock', createTool: (ctx) => createGetStockTool(ctx) },
	{
		id: 'search_business_partners',
		createTool: (ctx) => createSearchBusinessPartnersTool(ctx)
	},
	{ id: 'get_business_partner', createTool: (ctx) => createGetBusinessPartnerTool(ctx) },
	{ id: 'list_sales_orders', createTool: (ctx) => createListSalesOrdersTool(ctx) },
	{ id: 'get_sales_order', createTool: (ctx) => createGetSalesOrderTool(ctx) }
];

const REQUIRED_URLS = ['x3BaseUrl', 'oauthAuthorizeUrl', 'oauthTokenUrl'] as const;
const REQUIRED_STRINGS = ['x3Folder', 'oauthClientId', 'oauthClientSecret', 'oauthScope'] as const;

function validateRange(
	config: ToolConfigValues,
	key: string,
	min: number,
	max: number
): string | undefined {
	const raw = config?.[key];
	if (raw === undefined || raw === null || raw === '') return undefined;
	const value = Number(raw);
	if (!Number.isFinite(value) || value < min || value > max) {
		return `${key} must be a number between ${min} and ${max}`;
	}
	return undefined;
}

const plugin: PluginExport = {
	manifest: manifest as PluginExport['manifest'],
	tools,
	oauthHandlers: sageX3OAuthHandlers,

	validateConfig(config: ToolConfigValues): boolean | string {
		for (const key of REQUIRED_URLS) {
			const value = readString(config, key);
			if (!value) return `${key} is required`;
			let url: URL;
			try {
				url = new URL(value);
			} catch {
				return `${key} is not a valid URL: "${value}"`;
			}
			if (url.protocol !== 'http:' && url.protocol !== 'https:') {
				return `${key} must start with http:// or https://`;
			}
		}
		for (const key of REQUIRED_STRINGS) {
			if (!readString(config, key)) return `${key} is required`;
		}
		return (
			validateRange(config, 'pageSize', 1, MAX_PAGE_SIZE) ??
			validateRange(config, 'timeoutSeconds', MIN_TIMEOUT_SECONDS, MAX_TIMEOUT_SECONDS) ??
			true
		);
	},

	async onLoad() {
		console.log('[sage_x3] Plugin loaded — per-user OAuth 2.0 (authorization code + PKCE)');
	}
};

export default plugin;
