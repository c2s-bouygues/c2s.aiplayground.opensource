/**
 * GLPI API client (Low-Level REST API, apirest.php).
 *
 * Built from a resolved configuration (environment first, then plugin config), so a change
 * of the plugin config in the admin UI takes effect without a restart. Sessions and the
 * TLS agent are cached per (base URL, tokens): a new configuration never reuses a session
 * opened with the previous one.
 */

import { Agent, fetch } from 'undici';
import type { PluginLogger } from '../../../src/types';
import type { GlpiConfig } from './config';
import { htmlToText, textToHtml } from './html';
import type {
	CachedSession,
	CreateTicketResponse,
	GlpiSearchResponse,
	GlpiTicket,
	TicketSearchCriteria
} from './types';

/** Refresh the session 5 minutes before it expires */
const TOKEN_REFRESH_BUFFER_MS = 300 * 1000;
/** GLPI session duration assumed by the cache (8 hours) */
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

export class GlpiApiError extends Error {
	constructor(
		readonly status: number,
		readonly body: string
	) {
		super(`GLPI API error: ${status}`);
	}
}

/** Namespaced itemtypes (`Glpi\Form\Form`) go in the URL with their backslashes encoded. */
export function encodeItemtype(itemtype: string): string {
	return itemtype.replace(/\\/g, '%5C');
}

const sessions = new Map<string, CachedSession>();
let insecureAgent: Agent | undefined;

function cacheKey(config: GlpiConfig): string {
	return `${config.baseUrl}|${config.userToken}|${config.appToken}`;
}

export class GlpiClient {
	constructor(
		private readonly config: GlpiConfig,
		private readonly logger: PluginLogger
	) {}

	private fetchOptions(): { dispatcher?: Agent } {
		if (!this.config.ignoreSsl) return {};
		insecureAgent ??= new Agent({ connect: { rejectUnauthorized: false } });
		return { dispatcher: insecureAgent };
	}

	private async initSession(): Promise<string> {
		const key = cacheKey(this.config);
		const cached = sessions.get(key);
		if (cached && Date.now() < cached.expiresAt - TOKEN_REFRESH_BUFFER_MS) {
			return cached.token;
		}

		const response = await fetch(`${this.config.baseUrl}/apirest.php/initSession`, {
			method: 'GET',
			headers: {
				'App-Token': this.config.appToken,
				Authorization: `user_token ${this.config.userToken}`,
				Accept: 'application/json'
			},
			...this.fetchOptions()
		});

		if (!response.ok) {
			const errorText = await response.text();
			this.logger.error('GLPI session init failed', { status: response.status, body: errorText });
			throw new Error(`Failed to initialize GLPI session: ${response.status}`);
		}

		const data = (await response.json()) as { session_token?: string };
		if (!data.session_token) {
			throw new Error('No session token in GLPI response');
		}

		await this.widenActiveEntities(data.session_token);

		sessions.set(key, { token: data.session_token, expiresAt: Date.now() + SESSION_DURATION_MS });
		return data.session_token;
	}

	/**
	 * A new API session only sees the service account's default entity. Tickets created in
	 * another entity (directly in GLPI, by mail…) were then invisible to every read tool.
	 * Switch the session to all the profile's entities, recursively. Non-fatal: on failure
	 * the session keeps its default scope and the reason is logged.
	 */
	private async widenActiveEntities(sessionToken: string): Promise<void> {
		try {
			const response = await fetch(`${this.config.baseUrl}/apirest.php/changeActiveEntities`, {
				method: 'POST',
				headers: {
					'App-Token': this.config.appToken,
					'Session-Token': sessionToken,
					'Content-Type': 'application/json',
					Accept: 'application/json'
				},
				body: JSON.stringify({ entities_id: 'all', is_recursive: true }),
				...this.fetchOptions()
			});
			if (!response.ok) {
				this.logger.warn('GLPI changeActiveEntities failed, session keeps its default entity', {
					status: response.status,
					body: await response.text()
				});
			}
		} catch (error) {
			this.logger.warn('GLPI changeActiveEntities failed, session keeps its default entity', {
				error: error instanceof Error ? error.message : String(error)
			});
		}
	}

	private async request<T>(method: 'GET' | 'POST', endpoint: string, body?: unknown): Promise<T> {
		const url = `${this.config.baseUrl}${endpoint}`;

		for (let attempt = 0; ; attempt++) {
			const sessionToken = await this.initSession();
			const response = await fetch(url, {
				method,
				headers: {
					'App-Token': this.config.appToken,
					'Session-Token': sessionToken,
					Accept: 'application/json',
					...(body !== undefined && { 'Content-Type': 'application/json' })
				},
				...(body !== undefined && { body: JSON.stringify(body) }),
				...this.fetchOptions()
			});

			// Session closed server-side before our cache expired: open a new one, once
			if (response.status === 401 && attempt === 0) {
				sessions.delete(cacheKey(this.config));
				await response.text();
				continue;
			}

			if (!response.ok) {
				const errorText = await response.text();
				this.logger.error(`GLPI ${method} failed`, { url, status: response.status, body: errorText });
				throw new GlpiApiError(response.status, errorText);
			}

			return response.json() as Promise<T>;
		}
	}

	get<T>(endpoint: string): Promise<T> {
		return this.request<T>('GET', endpoint);
	}

	post<T>(endpoint: string, body: unknown): Promise<T> {
		return this.request<T>('POST', endpoint, body);
	}

	/**
	 * Sub-items of an item (`/Ticket/12/ITILFollowup`). Dropdown ids are expanded to names
	 * unless `expand` is false — a user id then stays an id, where the expansion would give
	 * the login.
	 */
	async getSubItems<T>(
		itemtype: string,
		id: number,
		subItemtype: string,
		expand = true
	): Promise<T[]> {
		const result = await this.get<T[] | Record<string, unknown>>(
			`/apirest.php/${encodeItemtype(itemtype)}/${id}/${encodeItemtype(subItemtype)}?${expand ? 'expand_dropdowns=true&' : ''}range=0-199`
		);
		return Array.isArray(result) ? result : [];
	}

	/** Users whose e-mail contains `value`, with all their e-mails (field 5) and id (field 2). */
	private async searchUsersByEmail(value: string): Promise<Array<{ id: number; emails: string[] }>> {
		const params = new URLSearchParams();
		params.append('criteria[0][field]', '5');
		params.append('criteria[0][searchtype]', 'contains');
		params.append('criteria[0][value]', value);
		params.append('forcedisplay[0]', '2');
		params.append('forcedisplay[1]', '5');
		params.append('range', '0-49');

		const response = await this.get<GlpiSearchResponse>(
			`/apirest.php/search/User?${params.toString()}`
		);

		return (response.data ?? [])
			.map((row) => ({
				id: parseInt(String(row['2'] ?? ''), 10),
				// A user with several addresses comes back as one string joined by `$$##$$`
				emails: String(row['5'] ?? '')
					.split(/\$\$##\$\$|[\s,;]+/)
					.map((e) => e.trim().toLowerCase())
					.filter(Boolean)
			}))
			.filter((user) => Number.isFinite(user.id) && user.id > 0);
	}

	/**
	 * Find the GLPI user id of an e-mail address. An exact address match wins; otherwise a
	 * single user with the same local part (before @) is accepted, so a domain change does not
	 * break the lookup. Several candidates without an exact match → null (never guess: the
	 * read tools would show another person's tickets). Null when not found or on error.
	 */
	async getUserByEmail(email: string): Promise<number | null> {
		try {
			const address = email.trim().toLowerCase();
			const localPart = address.includes('@') ? address.split('@')[0] : address;

			const exact = (await this.searchUsersByEmail(address)).filter((u) =>
				u.emails.includes(address)
			);
			if (exact.length > 0) {
				if (exact.length > 1) {
					this.logger.warn('Several GLPI users share this e-mail, using the first', {
						email: address,
						ids: exact.map((u) => u.id)
					});
				}
				return exact[0].id;
			}

			const sameLocalPart = (await this.searchUsersByEmail(localPart)).filter((u) =>
				u.emails.some((e) => e.split('@')[0] === localPart)
			);
			if (sameLocalPart.length === 1) {
				this.logger.info('GLPI user matched on the e-mail local part only', {
					email: address,
					glpiUserId: sameLocalPart[0].id
				});
				return sameLocalPart[0].id;
			}
			if (sameLocalPart.length > 1) {
				this.logger.warn('Ambiguous GLPI user for e-mail local part, no match used', {
					email: address,
					ids: sameLocalPart.map((u) => u.id)
				});
			}
			return null;
		} catch (error) {
			this.logger.error('Error searching for GLPI user by email', {
				email,
				error: error instanceof Error ? error.message : String(error)
			});
			return null;
		}
	}

	/**
	 * Create a ticket. With `userEmail`, the ticket is attributed to that user (requester +
	 * "written by") instead of the shared API service account.
	 */
	async createTicket(ticket: GlpiTicket, userEmail?: string): Promise<CreateTicketResponse> {
		const input: Record<string, unknown> = {
			name: ticket.name,
			content: ticket.content,
			type: ticket.type ?? 1,
			urgency: ticket.urgency ?? 3,
			priority: ticket.priority ?? 3,
			impact: ticket.urgency ?? 3,
			...(ticket.itilcategories_id && { itilcategories_id: ticket.itilcategories_id })
		};

		if (userEmail) {
			const glpiUserId = await this.getUserByEmail(userEmail);

			if (glpiUserId !== null) {
				input.users_id_recipient = glpiUserId;
				input._users_id_requester = glpiUserId;
				input._users_id_requester_notif = { use_notification: 1 };
				this.logger.info('Adding requester to GLPI ticket', { glpiUserId, userEmail });
			} else {
				// Unknown in GLPI: anonymous requester, notified through alternative_email
				input._users_id_requester = 0;
				input._users_id_requester_notif = {
					use_notification: 1,
					alternative_email: userEmail
				};
				this.logger.info('GLPI user not found, using alternative_email', { userEmail });
			}
		}

		return this.post<CreateTicketResponse>('/apirest.php/Ticket', { input });
	}

	async getTicket(ticketId: number): Promise<GlpiTicket> {
		return this.get<GlpiTicket>(`/apirest.php/Ticket/${ticketId}?expand_dropdowns=true`);
	}

	/**
	 * Search the tickets of a GLPI user: those where they are requester or observer, as GLPI's
	 * own self-service "my tickets" does. Every read tool goes through this, so a user only
	 * ever sees their own tickets — the API session itself is a shared service account with
	 * broad visibility.
	 */
	private async searchTicketsAsRequester(options: {
		requesterId: number;
		status?: number;
		searchText?: string;
		ticketId?: number;
		limit?: number;
	}): Promise<GlpiTicket[]> {
		const params = new URLSearchParams();
		const userId = options.requesterId.toString();
		// (requester = user OR observer = user), grouped so the AND criteria below apply to both
		params.append('criteria[0][link]', 'AND');
		params.append('criteria[0][criteria][0][field]', '4'); // Requester user
		params.append('criteria[0][criteria][0][searchtype]', 'equals');
		params.append('criteria[0][criteria][0][value]', userId);
		params.append('criteria[0][criteria][1][link]', 'OR');
		params.append('criteria[0][criteria][1][field]', '66'); // Observer user
		params.append('criteria[0][criteria][1][searchtype]', 'equals');
		params.append('criteria[0][criteria][1][value]', userId);

		let i = 1;
		// Some models send status 0 for "all statuses"; GLPI statuses are 1-6
		if (options.status !== undefined && options.status >= 1 && options.status <= 6) {
			params.append(`criteria[${i}][link]`, 'AND');
			params.append(`criteria[${i}][field]`, '12'); // Status
			params.append(`criteria[${i}][searchtype]`, 'equals');
			params.append(`criteria[${i}][value]`, options.status.toString());
			i++;
		}

		if (options.searchText) {
			params.append(`criteria[${i}][link]`, 'AND');
			params.append(`criteria[${i}][field]`, '1'); // Title
			params.append(`criteria[${i}][searchtype]`, 'contains');
			params.append(`criteria[${i}][value]`, options.searchText);
			i++;
		}

		if (options.ticketId !== undefined) {
			params.append(`criteria[${i}][link]`, 'AND');
			params.append(`criteria[${i}][field]`, '2'); // ID
			params.append(`criteria[${i}][searchtype]`, 'equals');
			params.append(`criteria[${i}][value]`, options.ticketId.toString());
			i++;
		}

		// ID, name, status, urgency, priority, type, creation, modification, close, solve, content
		['2', '1', '12', '10', '3', '14', '15', '19', '16', '17', '21'].forEach((field, index) =>
			params.append(`forcedisplay[${index}]`, field)
		);

		const limit = options.limit ?? 50;
		params.append('range', `0-${limit - 1}`);
		params.append('sort', '19'); // Last update, most recent first
		params.append('order', 'DESC');

		const response = await this.get<GlpiSearchResponse>(
			`/apirest.php/search/Ticket?${params.toString()}`
		);

		if (!response.data || !Array.isArray(response.data)) {
			return [];
		}

		return response.data.map((item) => ({
			id: Number(item['2']) || 0,
			name: String(item['1'] || ''),
			status: Number(item['12']) || 1,
			urgency: Number(item['10']) || 3,
			priority: Number(item['3']) || 3,
			impact: Number(item['10']) || 3,
			type: Number(item['14']) || 1,
			date_creation: item['15'] ? String(item['15']) : undefined,
			date_mod: item['19'] ? String(item['19']) : undefined,
			closedate: item['16'] ? String(item['16']) : undefined,
			solvedate: item['17'] ? String(item['17']) : undefined,
			content: item['21'] ? String(item['21']) : ''
		}));
	}

	/** Tickets of the user identified by `userEmail` (empty without e-mail or GLPI user). */
	async getMyTickets(userEmail?: string, status?: number, limit = 50): Promise<GlpiTicket[]> {
		if (!userEmail) {
			this.logger.warn('getMyTickets called without userEmail, returning empty list');
			return [];
		}

		try {
			const requesterId = await this.getUserByEmail(userEmail);
			if (!requesterId) {
				this.logger.warn('No GLPI user found for email', { userEmail });
				return [];
			}
			return await this.searchTicketsAsRequester({ requesterId, status, limit });
		} catch (error) {
			this.logger.error('Error getting tickets for user', {
				userEmail,
				error: error instanceof Error ? error.message : String(error)
			});
			return [];
		}
	}

	/** Search the user's own tickets by text / status — never platform-wide. */
	async searchTickets(criteria: TicketSearchCriteria, userEmail?: string): Promise<GlpiTicket[]> {
		if (!userEmail) {
			this.logger.warn('searchTickets called without userEmail, returning empty list');
			return [];
		}

		try {
			const requesterId = await this.getUserByEmail(userEmail);
			if (!requesterId) {
				this.logger.warn('No GLPI user found for email', { userEmail });
				return [];
			}
			return await this.searchTicketsAsRequester({
				requesterId,
				status: criteria.status,
				searchText: criteria.searchText,
				limit: criteria.limit ?? 50
			});
		} catch (error) {
			this.logger.error('Error searching tickets for user', {
				userEmail,
				error: error instanceof Error ? error.message : String(error)
			});
			return [];
		}
	}

	/**
	 * A ticket by id, only when the user is its requester. Null when it does not exist or
	 * belongs to someone else (indistinguishable on purpose: no leak of ticket existence).
	 */
	async getTicketForUser(ticketId: number, userEmail?: string): Promise<GlpiTicket | null> {
		const access = await this.resolveTicketAccess(ticketId, userEmail);
		return access ? this.getTicket(ticketId) : null;
	}

	/**
	 * The calling user's GLPI id when they may see this ticket (requester or observer), else
	 * null. A refusal is logged with what the service account sees of the ticket, so an admin
	 * can tell "not this user's ticket" from "invisible to the API account" (entity, rights).
	 */
	private async resolveTicketAccess(
		ticketId: number,
		userEmail?: string
	): Promise<{ glpiUserId: number } | null> {
		if (!userEmail) {
			this.logger.warn('Ticket access checked without userEmail, denying access', { ticketId });
			return null;
		}

		const glpiUserId = await this.getUserByEmail(userEmail);
		if (!glpiUserId) {
			this.logger.warn('No GLPI user found for email', { userEmail, ticketId });
			return null;
		}

		const matches = await this.searchTicketsAsRequester({
			requesterId: glpiUserId,
			ticketId,
			limit: 1
		});
		if (matches.length > 0) {
			return { glpiUserId };
		}

		await this.logAccessDiagnostic(ticketId, glpiUserId);
		return null;
	}

	private async logAccessDiagnostic(ticketId: number, glpiUserId: number): Promise<void> {
		try {
			// The service account can read the ticket: the user is simply not among its
			// requesters / observers (or was matched to another GLPI account).
			const actors = await this.getSubItems<{ type?: number | string }>(
				'Ticket',
				ticketId,
				'Ticket_User'
			);
			this.logger.warn('GLPI ticket not accessible to this user', {
				ticketId,
				glpiUserId,
				visibleToServiceAccount: true,
				requesterCount: actors.filter((a) => Number(a.type) === 1).length,
				observerCount: actors.filter((a) => Number(a.type) === 3).length
			});
		} catch (error) {
			this.logger.warn('GLPI ticket not accessible to this user', {
				ticketId,
				glpiUserId,
				visibleToServiceAccount: false,
				status: error instanceof GlpiApiError ? error.status : undefined
			});
		}
	}

	/**
	 * Full view of one of the user's tickets: the ticket, its actors (requesters, assigned
	 * technicians / groups, observers), its PUBLIC followups and its solutions. Private
	 * followups are support-internal notes and never reach the user. Null when not accessible.
	 */
	async getTicketDetails(ticketId: number, userEmail?: string): Promise<TicketDetails | null> {
		const access = await this.resolveTicketAccess(ticketId, userEmail);
		if (!access) return null;

		const ticket = await this.get<GlpiTicket & Record<string, unknown>>(
			`/apirest.php/Ticket/${ticketId}?expand_dropdowns=true`
		);

		// Each part degrades on its own: a profile without the right to one sub-item still
		// gets the rest of the ticket.
		// The rows naming a user are read with their raw user id: expanded, GLPI gives the
		// login (the sAMAccountName with an LDAP directory), not the person's name.
		const [users, groups, allFollowups, solutions] = await Promise.all([
			this.subItemsOrEmpty<RawActor>(ticketId, 'Ticket_User', false),
			this.subItemsOrEmpty<RawActor>(ticketId, 'Group_Ticket'),
			this.subItemsOrEmpty<RawFollowup>(ticketId, 'ITILFollowup', false),
			this.subItemsOrEmpty<RawSolution>(ticketId, 'ITILSolution', false)
		]);
		const followups = allFollowups.filter((f) => !Number(f.is_private));

		const userNames = await this.resolveUserNames(ticketId, {
			Ticket_User: users,
			ITILFollowup: followups,
			ITILSolution: solutions
		});
		const userName = (value: unknown): string => userNames.get(userIdOf(value)) ?? '';

		const actors = (type: number) =>
			users
				.filter((r) => Number(r.type) === type)
				.map(
					(r) => userName(r.users_id) || (r.alternative_email ? String(r.alternative_email) : '')
				)
				.filter(Boolean);
		const groupNames = (type: number) =>
			groups
				.filter((r) => Number(r.type) === type)
				.map((r) => displayName(r.groups_id))
				.filter(Boolean);

		return {
			ticket,
			requesters: actors(1),
			assignedTechnicians: actors(2),
			observers: actors(3),
			requesterGroups: groupNames(1),
			assignedGroups: groupNames(2),
			followups: followups
				.sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')))
				.map((f) => ({
					id: Number(f.id),
					author: userName(f.users_id),
					date: f.date ? String(f.date) : undefined,
					content: htmlToText(f.content)
				})),
			solutions: solutions.map((s) => ({
				id: Number(s.id),
				author: userName(s.users_id),
				date: s.date_creation ? String(s.date_creation) : undefined,
				status: Number(s.status) || undefined,
				content: htmlToText(s.content)
			}))
		};
	}

	/**
	 * "First name Last name" of every user named by these ticket rows, keyed by GLPI user id.
	 * A user whose record cannot be read (profile without the right, deleted account) or
	 * holds no name falls back to the login, read from the same rows with dropdowns expanded.
	 */
	private async resolveUserNames(
		ticketId: number,
		rowsByItemtype: Record<string, RawUserRow[]>
	): Promise<Map<number, string>> {
		const names = new Map<number, string>();
		const ids = new Set<number>();
		for (const rows of Object.values(rowsByItemtype)) {
			for (const row of rows) {
				const id = userIdOf(row.users_id);
				if (id > 0) ids.add(id);
			}
		}

		await Promise.all(
			[...ids].map(async (id) => {
				try {
					const user = await this.get<RawUser>(`/apirest.php/User/${id}`);
					const fullName = [user.firstname, user.realname]
						.map((part) => (part ? htmlToText(part).trim() : ''))
						.filter(Boolean)
						.join(' ');
					const name = fullName || (user.name ? htmlToText(user.name).trim() : '');
					if (name) names.set(id, name);
				} catch (error) {
					this.logger.warn('GLPI user not readable, falling back to the login', {
						glpiUserId: id,
						status: error instanceof GlpiApiError ? error.status : undefined
					});
				}
			})
		);

		if (names.size === ids.size) return names;

		// The expanded rows carry the login but no user id: pair them by row id
		await Promise.all(
			Object.entries(rowsByItemtype).map(async ([subItemtype, rows]) => {
				const missing = rows.filter((row) => {
					const id = userIdOf(row.users_id);
					return id > 0 && !names.has(id);
				});
				if (missing.length === 0) return;

				const expanded = await this.subItemsOrEmpty<RawUserRow>(ticketId, subItemtype);
				const loginByRow = new Map(
					expanded.map((row) => [Number(row.id), displayName(row.users_id)])
				);
				for (const row of missing) {
					const login = loginByRow.get(Number(row.id));
					if (login) names.set(userIdOf(row.users_id), login);
				}
			})
		);
		return names;
	}

	private async subItemsOrEmpty<T>(
		ticketId: number,
		subItemtype: string,
		expand = true
	): Promise<T[]> {
		try {
			return await this.getSubItems<T>('Ticket', ticketId, subItemtype, expand);
		} catch (error) {
			this.logger.warn(`GLPI ${subItemtype} of ticket not readable`, {
				ticketId,
				status: error instanceof GlpiApiError ? error.status : undefined
			});
			return [];
		}
	}

	/**
	 * Add a public followup (comment) to one of the user's tickets, authored by the user's
	 * GLPI account (GLPI keeps a supplied users_id instead of the session's service account).
	 * Null when the ticket is not accessible; throws `TicketClosedError` on a closed ticket.
	 */
	async addFollowup(
		ticketId: number,
		content: string,
		userEmail?: string
	): Promise<{ id: number; ticket: GlpiTicket } | null> {
		const access = await this.resolveTicketAccess(ticketId, userEmail);
		if (!access) return null;

		const ticket = await this.getTicket(ticketId);
		if (Number(ticket.status) === 6) {
			throw new TicketClosedError(ticketId);
		}

		const response = await this.post<{ id?: number } | Array<{ id?: number }>>(
			'/apirest.php/ITILFollowup',
			{
				input: {
					itemtype: 'Ticket',
					items_id: ticketId,
					content: textToHtml(content),
					is_private: 0,
					users_id: access.glpiUserId
				}
			}
		);
		const id = Array.isArray(response) ? response[0]?.id : response.id;
		if (!id) {
			throw new Error('No followup ID returned');
		}
		return { id, ticket };
	}
}

export class TicketClosedError extends Error {
	constructor(readonly ticketId: number) {
		super(`Ticket ${ticketId} is closed`);
	}
}

/** A ticket row that names a user: an actor link, a followup, a solution. */
interface RawUserRow {
	id?: number | string;
	users_id?: unknown;
}

interface RawUser {
	name?: unknown;
	realname?: unknown;
	firstname?: unknown;
}

interface RawActor extends RawUserRow {
	type?: number | string;
	groups_id?: unknown;
	alternative_email?: unknown;
}

interface RawFollowup extends RawUserRow {
	date?: unknown;
	content?: unknown;
	is_private?: number | string;
}

interface RawSolution extends RawUserRow {
	date_creation?: unknown;
	status?: number | string;
	content?: unknown;
}

export interface TicketDetails {
	ticket: GlpiTicket & Record<string, unknown>;
	requesters: string[];
	assignedTechnicians: string[];
	observers: string[];
	requesterGroups: string[];
	assignedGroups: string[];
	followups: Array<{ id: number; author: string; date?: string; content: string }>;
	solutions: Array<{
		id: number;
		author: string;
		date?: string;
		status?: number;
		content: string;
	}>;
}

/** A raw `users_id` as a number; 0 for "nobody" (anonymous requester) or anything else. */
function userIdOf(value: unknown): number {
	const id = Number(value);
	return Number.isInteger(id) && id > 0 ? id : 0;
}

/** With expand_dropdowns, a user / group id becomes its display name; 0 means "nobody". */
function displayName(value: unknown): string {
	if (value === null || value === undefined) return '';
	const text = htmlToText(value);
	return text === '0' ? '' : text;
}
