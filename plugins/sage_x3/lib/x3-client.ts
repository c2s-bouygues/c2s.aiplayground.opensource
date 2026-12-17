/**
 * Minimal read-only client for the Sage X3 REST web services (api1).
 *
 * Every request carries the calling user's own access token as a bearer token, plus the
 * `oauth2` parameter naming the OAuth2 server entity Sage X3 must validate it against
 * ("batch authentication"). Sage X3 then applies that user's permissions.
 */

import type { ToolConfigValues } from '../../../src/types';
import {
	resolveExcludedFields,
	resolvePageSize,
	resolveTimeoutMs,
	resolveX3BaseUrl,
	resolveX3Folder,
	resolveX3Language,
	resolveX3OAuthServerName,
	resolveX3Object,
	type X3ObjectKind
} from './config';
import type { X3Source } from './envelope';

/** Sage X3 answered with a non-2xx status. */
export class X3HttpError extends Error {
	constructor(
		public readonly status: number,
		detail: string
	) {
		super(`HTTP ${status}${detail ? `: ${detail}` : ''}`);
		this.name = 'X3HttpError';
	}
}

/** Sage X3 did not answer within the configured timeout. */
export class X3TimeoutError extends Error {
	constructor(public readonly timeoutMs: number) {
		super(`Sage X3 did not answer within ${Math.round(timeoutMs / 1000)} s`);
		this.name = 'X3TimeoutError';
	}
}

/** The record key cannot be safely placed in a Sage X3 URL. */
export class X3InvalidKeyError extends Error {
	constructor(public readonly key: string) {
		super(`Invalid Sage X3 key: "${key}"`);
		this.name = 'X3InvalidKeyError';
	}
}

/** The `cursor` value handed back by a tool does not come from a previous answer. */
export class X3InvalidCursorError extends Error {
	constructor() {
		super('Invalid cursor');
		this.name = 'X3InvalidCursorError';
	}
}

export type X3Record = Record<string, unknown>;

export interface X3QueryResult {
	records: X3Record[];
	source: X3Source;
	/** True when Sage X3 holds more rows after this page. */
	truncated: boolean;
	/** Total number of matching rows, when Sage X3 provides it. */
	total?: number;
	/** Opaque value giving the next page; absent on the last page. */
	cursor?: string;
}

// Sage X3 pages by key: the next page is requested with `key=gt.<last key>`. The cursor only
// carries that value — never a URL — so a tampered cursor cannot redirect the call.
const PAGE_KEY_PATTERN = /^[a-z]{2}\.[^\u0000-\u001f]{1,250}$/;

function encodeCursor(pageKey: string): string {
	return Buffer.from(pageKey, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): string {
	const pageKey = Buffer.from(cursor.trim(), 'base64url').toString('utf8');
	if (!PAGE_KEY_PATTERN.test(pageKey)) throw new X3InvalidCursorError();
	return pageKey;
}

/** The `key` parameter of the `$links.$next.$url` link Sage X3 returns, if any. */
function nextPageKey(body: X3Record): string | undefined {
	const next = (body.$links as { $next?: { $url?: unknown } } | undefined)?.$next?.$url;
	if (typeof next !== 'string') return undefined;
	try {
		const pageKey = new URL(next, 'http://placeholder.invalid').searchParams.get('key');
		return pageKey && PAGE_KEY_PATTERN.test(pageKey) ? pageKey : undefined;
	} catch {
		return undefined;
	}
}

export interface X3DetailsResult {
	/** Null when Sage X3 holds no such record. */
	record: X3Record | null;
	source: X3Source;
	/** Error messages Sage X3 attached to the answer, if any. */
	diagnoses: string[];
}

/** Field name -> human-readable label, in the configured Sage X3 language. */
export type X3Labels = Record<string, string>;

interface X3PrototypeProperty {
	$title?: unknown;
}

interface X3Prototype {
	$properties?: Record<string, X3PrototypeProperty>;
	/** Translations for `{@id}` placeholders used in titles. */
	$localization?: Record<string, unknown>;
}

const LABELS_TTL_MS = 60 * 60 * 1000;
const LABELS_FAILURE_TTL_MS = 5 * 60 * 1000;
// Labels are metadata of a representation, identical for every user: cached per
// (server, folder, representation, language). Failures are cached too, for a shorter time,
// so an instance that does not serve prototypes does not pay an extra call on every tool call.
const labelsCache = new Map<string, { expiresAt: number; labels: X3Labels | null }>();

/** Titles are either plain text or a `{@id}` placeholder resolved through $localization. */
function resolveTitle(title: unknown, localization: Record<string, unknown>): string | undefined {
	if (typeof title !== 'string' || title.length === 0) return undefined;
	const resolved = title.replace(/\{(@[^}]+)\}/g, (match, id: string) => {
		const text = localization[id];
		return typeof text === 'string' ? text : match;
	});
	// An unresolved placeholder is not a label.
	return /\{@[^}]+\}/.test(resolved) ? undefined : resolved;
}

function extractLabels(prototype: X3Prototype): X3Labels {
	const labels: X3Labels = {};
	const localization = prototype.$localization ?? {};
	for (const [name, property] of Object.entries(prototype.$properties ?? {})) {
		if (name.startsWith('$')) continue;
		const label = resolveTitle(property?.$title, localization);
		if (label) labels[name] = label;
	}
	return labels;
}

interface X3Diagnose {
	$severity?: string;
	$message?: string;
}

// A key is quoted inside the URL — CLASS('KEY') — so quotes and control characters are refused
// rather than escaped: no legitimate Sage X3 key contains them.
const KEY_PATTERN = /^[^'"\\\u0000-\u001f]{1,250}$/;

function errorDiagnoses(body: X3Record): string[] {
	const raw = body.$diagnoses;
	if (!Array.isArray(raw)) return [];
	return (raw as X3Diagnose[])
		.filter((d) => d?.$severity === 'error')
		.map((d) => (typeof d.$message === 'string' ? d.$message : ''))
		.filter((m) => m.length > 0);
}

/** Short, single-line excerpt of an error body, for messages and logs. */
function excerpt(text: string): string {
	return text.replace(/\s+/g, ' ').trim().slice(0, 300);
}

async function describeHttpError(res: Response): Promise<string> {
	const text = await res.text().catch(() => '');
	try {
		const messages = errorDiagnoses(JSON.parse(text) as X3Record);
		if (messages.length > 0) return excerpt(messages.join(' | '));
	} catch {
		// Not JSON (e.g. an HTML error page): fall through to the raw excerpt.
	}
	return excerpt(text);
}

export class X3Client {
	private readonly excludedFields: Set<string>;

	constructor(
		private readonly config: ToolConfigValues,
		private readonly accessToken: string
	) {
		this.excludedFields = resolveExcludedFields(config);
	}

	/** Read one record by key: CLASS('KEY')?representation=REP.$details */
	async getDetails(kind: X3ObjectKind, key: string): Promise<X3DetailsResult> {
		const trimmedKey = key.trim();
		if (!KEY_PATTERN.test(trimmedKey)) throw new X3InvalidKeyError(key);

		const { className, representation } = resolveX3Object(this.config, kind);
		const folder = resolveX3Folder(this.config);
		const source: X3Source = {
			object: className,
			representation,
			folder,
			id: trimmedKey,
			extractedAt: new Date().toISOString()
		};

		const path = `${encodeURIComponent(className)}('${encodeURIComponent(trimmedKey)}')`;
		let body: X3Record;
		try {
			body = await this.get(folder, path, { representation: `${representation}.$details` });
		} catch (err) {
			if (err instanceof X3HttpError && err.status === 404) {
				return { record: null, source, diagnoses: [] };
			}
			throw err;
		}

		// Sage X3 may answer 200 for a record that does not exist: the error is then only
		// reported through $diagnoses.
		const diagnoses = errorDiagnoses(body);
		if (diagnoses.length > 0) return { record: null, source, diagnoses };

		return { record: this.clean(body) as X3Record, source, diagnoses };
	}

	/**
	 * Read one page of records: CLASS?representation=REP.$query&count=N[&where=...][&key=...]
	 * The page size is the admin's; the caller cannot change it.
	 */
	async query(
		kind: X3ObjectKind,
		options: { where?: string; cursor?: string; site?: string } = {}
	): Promise<X3QueryResult> {
		const { className, representation } = resolveX3Object(this.config, kind);
		const folder = resolveX3Folder(this.config);
		const source: X3Source = {
			object: className,
			representation,
			folder,
			extractedAt: new Date().toISOString()
		};
		if (options.site) source.site = options.site;

		const query: Record<string, string> = {
			representation: `${representation}.$query`,
			count: String(resolvePageSize(this.config))
		};
		if (options.where) query.where = options.where;
		if (options.cursor) query.key = decodeCursor(options.cursor);

		const body = await this.get(folder, encodeURIComponent(className), query);
		const diagnoses = errorDiagnoses(body);
		if (diagnoses.length > 0) throw new Error(excerpt(diagnoses.join(' | ')));

		const resources = Array.isArray(body.$resources) ? (body.$resources as unknown[]) : [];
		const records = resources
			.filter((r): r is X3Record => !!r && typeof r === 'object' && !Array.isArray(r))
			.map((r) => this.clean(r) as X3Record);

		const pageKey = nextPageKey(body);
		const hasNext = !!(body.$links as { $next?: unknown } | undefined)?.$next;
		const result: X3QueryResult = { records, source, truncated: hasNext };
		if (typeof body.$totalResults === 'number') result.total = body.$totalResults;
		if (pageKey) result.cursor = encodeCursor(pageKey);
		return result;
	}

	/**
	 * Labels of the fields of a representation, read from its prototype (metadata).
	 * Best effort: null when the instance does not serve it — callers then fall back to the
	 * technical field names. Never throws.
	 */
	async getLabels(kind: X3ObjectKind, facet: '$details' | '$query'): Promise<X3Labels | null> {
		const { representation } = resolveX3Object(this.config, kind);
		const folder = resolveX3Folder(this.config);
		const cacheKey = [
			resolveX3BaseUrl(this.config),
			folder,
			representation,
			facet,
			resolveX3Language(this.config)
		].join('|');
		const cached = labelsCache.get(cacheKey);
		if (cached && cached.expiresAt > Date.now()) return this.withoutExcluded(cached.labels);

		let labels: X3Labels | null = null;
		try {
			const prototype = (await this.get(
				folder,
				`$prototypes('${encodeURIComponent(representation)}.${facet}')`,
				{}
			)) as X3Prototype;
			const extracted = extractLabels(prototype);
			labels = Object.keys(extracted).length > 0 ? extracted : null;
		} catch {
			labels = null;
		}
		labelsCache.set(cacheKey, {
			expiresAt: Date.now() + (labels ? LABELS_TTL_MS : LABELS_FAILURE_TTL_MS),
			labels
		});
		return this.withoutExcluded(labels);
	}

	private withoutExcluded(labels: X3Labels | null): X3Labels | null {
		if (!labels || this.excludedFields.size === 0) return labels;
		return Object.fromEntries(
			Object.entries(labels).filter(([name]) => !this.excludedFields.has(name.toUpperCase()))
		);
	}

	private async get(
		folder: string,
		path: string,
		query: Record<string, string>
	): Promise<X3Record> {
		const params = new URLSearchParams(query);
		const oauthServer = resolveX3OAuthServerName(this.config);
		if (oauthServer) params.set('oauth2', oauthServer);
		// Keep `$` literal (REP.$details), exactly as the Sage X3 documentation writes it.
		const queryString = params.toString().replace(/%24/g, '$');
		const url = `${resolveX3BaseUrl(this.config)}/api1/x3/erp/${encodeURIComponent(folder)}/${path}${queryString ? `?${queryString}` : ''}`;

		const timeoutMs = resolveTimeoutMs(this.config);
		let res: Response;
		try {
			res = await fetch(url, {
				method: 'GET',
				headers: {
					Authorization: `Bearer ${this.accessToken}`,
					Accept: 'application/json',
					'Accept-Language': resolveX3Language(this.config)
				},
				// Never follow a redirect: an unauthenticated call is redirected to the login
				// page, and the bearer token must not travel to another origin.
				redirect: 'manual',
				signal: AbortSignal.timeout(timeoutMs)
			});
		} catch (err) {
			if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
				throw new X3TimeoutError(timeoutMs);
			}
			throw err;
		}

		if (res.status >= 300 && res.status < 400) {
			// A redirect means Sage X3 did not accept the bearer token and wants an interactive login.
			throw new X3HttpError(401, 'redirected to interactive login');
		}
		if (!res.ok) {
			throw new X3HttpError(res.status, await describeHttpError(res));
		}

		const text = await res.text();
		try {
			const parsed = JSON.parse(text) as unknown;
			if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as X3Record;
		} catch {
			// Fall through.
		}
		throw new Error(`Unexpected non-JSON answer from Sage X3: ${excerpt(text)}`);
	}

	/**
	 * Strip Sage X3 technical properties (`$...`) and the fields the admin excluded,
	 * at every nesting level.
	 */
	private clean(value: unknown): unknown {
		if (Array.isArray(value)) return value.map((entry) => this.clean(entry));
		if (value && typeof value === 'object') {
			const out: X3Record = {};
			for (const [key, entry] of Object.entries(value as X3Record)) {
				if (key.startsWith('$')) continue;
				if (this.excludedFields.has(key.toUpperCase())) continue;
				out[key] = this.clean(entry);
			}
			return out;
		}
		return value;
	}
}
