/**
 * Typed access to the Sage X3 plugin configuration (admin UI).
 *
 * Everything instance-specific lives here: no Sage X3 folder, class, field or
 * identity-provider value is hard-coded anywhere else in the plugin.
 */

import type { ToolConfigValues } from '../../../src/types';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 200;
export const DEFAULT_TIMEOUT_SECONDS = 30;
export const MIN_TIMEOUT_SECONDS = 5;
export const MAX_TIMEOUT_SECONDS = 300;
export const DEFAULT_LANGUAGE = 'fr-FR';

/** Business objects the plugin reads, each mapped to a Sage X3 class + representation. */
export type X3ObjectKind = 'item' | 'stock' | 'businessPartner' | 'salesOrder';

const DEFAULT_CLASSES: Record<X3ObjectKind, string> = {
	item: 'ITMMASTER',
	stock: 'STOCK',
	businessPartner: 'BPARTNER',
	salesOrder: 'SORDER'
};

export function readString(config: ToolConfigValues, key: string): string | undefined {
	const raw = config?.[key];
	if (typeof raw !== 'string') return undefined;
	const trimmed = raw.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function requireString(config: ToolConfigValues, key: string): string {
	const value = readString(config, key);
	if (!value) throw new Error(`Sage X3 plugin: "${key}" config is required`);
	return value;
}

function requireHttpUrl(config: ToolConfigValues, key: string): string {
	const value = requireString(config, key);
	if (!/^https?:\/\//i.test(value)) {
		throw new Error(`Sage X3 plugin: "${key}" must start with http:// or https://`);
	}
	return value;
}

/** Number from config, falling back to `fallback` when absent or not a finite number. */
function readNumber(config: ToolConfigValues, key: string, fallback: number): number {
	const raw = config?.[key];
	if (raw === undefined || raw === null || raw === '') return fallback;
	const value = Number(raw);
	return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function resolveX3BaseUrl(config: ToolConfigValues): string {
	return requireHttpUrl(config, 'x3BaseUrl').replace(/\/+$/, '');
}

export function resolveX3Folder(config: ToolConfigValues): string {
	return requireString(config, 'x3Folder');
}

/** Name of the OAuth2 server entity in Sage X3; undefined = omit the `oauth2` parameter. */
export function resolveX3OAuthServerName(config: ToolConfigValues): string | undefined {
	return readString(config, 'x3OAuthServerName');
}

export function resolveX3Language(config: ToolConfigValues): string {
	return readString(config, 'x3Language') ?? DEFAULT_LANGUAGE;
}

export function resolveAuthorizeUrl(config: ToolConfigValues): string {
	return requireHttpUrl(config, 'oauthAuthorizeUrl');
}

export function resolveTokenUrl(config: ToolConfigValues): string {
	return requireHttpUrl(config, 'oauthTokenUrl');
}

export function resolveScope(config: ToolConfigValues): string {
	return requireString(config, 'oauthScope');
}

export function resolveCredentials(config: ToolConfigValues): {
	clientId: string;
	clientSecret: string;
} {
	return {
		clientId: requireString(config, 'oauthClientId'),
		clientSecret: requireString(config, 'oauthClientSecret')
	};
}

export function resolvePageSize(config: ToolConfigValues): number {
	return clamp(Math.floor(readNumber(config, 'pageSize', DEFAULT_PAGE_SIZE)), 1, MAX_PAGE_SIZE);
}

export function resolveTimeoutMs(config: ToolConfigValues): number {
	const seconds = clamp(
		readNumber(config, 'timeoutSeconds', DEFAULT_TIMEOUT_SECONDS),
		MIN_TIMEOUT_SECONDS,
		MAX_TIMEOUT_SECONDS
	);
	return Math.round(seconds * 1000);
}

/** Upper-cased Sage X3 field names that must never be returned. */
export function resolveExcludedFields(config: ToolConfigValues): Set<string> {
	const raw = readString(config, 'excludedFields');
	if (!raw) return new Set();
	return new Set(
		raw
			.split(/[,;\s]+/)
			.map((name) => name.trim().toUpperCase())
			.filter((name) => name.length > 0)
	);
}

/** Class + representation for a business object; the representation defaults to the class. */
export function resolveX3Object(
	config: ToolConfigValues,
	kind: X3ObjectKind
): { className: string; representation: string } {
	const className = readString(config, `${kind}Class`) ?? DEFAULT_CLASSES[kind];
	const representation = readString(config, `${kind}Representation`) ?? className;
	return { className, representation };
}
