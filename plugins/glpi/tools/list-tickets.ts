/**
 * glpi_get_my_tickets and glpi_search_tickets — the current user's tickets
 * (always scoped to tickets where the user is the requester).
 */

import { tool, jsonSchema } from 'ai';
import type { Locale, PluginContext } from '../../../src/types';
import { STATUS_FILTER_DESCRIPTION, createGlpiClient } from '../lib/shared';
import {
	MSG_NO_TICKETS_FOUND,
	MSG_TICKETS_FOUND,
	errorResult,
	getStatusLabel,
	getTypeLabel,
	getUrgencyLabel,
	msg,
	notConfiguredResult
} from '../lib/messages';
import type { GlpiTicket, GlpiToolResult, TicketStatus } from '../lib/types';

function formatTickets(tickets: GlpiTicket[], locale?: Locale) {
	return tickets.map((t) => ({
		id: t.id,
		name: t.name,
		status: getStatusLabel(t.status, locale),
		urgency: getUrgencyLabel(t.urgency, locale),
		priority: getUrgencyLabel(t.priority, locale),
		type: getTypeLabel(t.type, locale),
		dateCreated: t.date_creation || t.date,
		dateModified: t.date_mod,
		dateClosed: t.closedate,
		dateSolved: t.solvedate
	}));
}

interface GetMyTicketsParams {
	status?: number;
	limit?: number;
}

export function createGetMyTicketsTool(ctx: PluginContext) {
	const { locale, userEmail, logger } = ctx;

	return tool({
		description: 'Retrieves tickets for the current user, optionally filtered by status',
		inputSchema: jsonSchema<GetMyTicketsParams>({
			type: 'object',
			properties: {
				status: {
					type: 'number',
					minimum: 1,
					maximum: 6,
					description: STATUS_FILTER_DESCRIPTION
				},
				limit: {
					type: 'number',
					description: 'Maximum number of tickets to retrieve (default: 50)'
				}
			}
		}),
		execute: async ({ status, limit }): Promise<GlpiToolResult> => {
			const client = createGlpiClient(ctx);
			if (!client) {
				return notConfiguredResult(locale);
			}

			try {
				const tickets = await client.getMyTickets(userEmail ?? undefined, status, limit ?? 50);

				if (tickets.length === 0) {
					return {
						success: true,
						data: { tickets: [], count: 0 },
						message: msg(MSG_NO_TICKETS_FOUND, locale)
					};
				}

				const formatted = formatTickets(tickets, locale);
				return {
					success: true,
					data: { tickets: formatted, count: formatted.length },
					message: msg(MSG_TICKETS_FOUND, locale, { count: formatted.length })
				};
			} catch (error) {
				logger.error('Error getting GLPI tickets', {
					error: error instanceof Error ? error.message : String(error)
				});
				return errorResult(error, locale);
			}
		}
	});
}

interface SearchTicketsParams {
	searchText?: string;
	status?: number;
	limit?: number;
}

export function createSearchTicketsTool(ctx: PluginContext) {
	const { locale, userEmail, logger } = ctx;

	return tool({
		description:
			"Searches the current user's tickets in GLPI based on specified criteria. Only returns tickets where the user is the requester.",
		inputSchema: jsonSchema<SearchTicketsParams>({
			type: 'object',
			properties: {
				searchText: {
					type: 'string',
					description: 'Text to search for in ticket name/title'
				},
				status: {
					type: 'number',
					minimum: 1,
					maximum: 6,
					description: STATUS_FILTER_DESCRIPTION
				},
				limit: {
					type: 'number',
					description: 'Maximum number of tickets to retrieve (default: 50)'
				}
			}
		}),
		execute: async ({ searchText, status, limit }): Promise<GlpiToolResult> => {
			const client = createGlpiClient(ctx);
			if (!client) {
				return notConfiguredResult(locale);
			}

			const searchCriteria = {
				searchText: searchText || null,
				status: status !== undefined ? getStatusLabel(status, locale) : 'All'
			};

			try {
				const tickets = await client.searchTickets(
					{
						searchText,
						status: status !== undefined ? (status as TicketStatus) : undefined,
						limit: limit ?? 50
					},
					userEmail ?? undefined
				);

				if (tickets.length === 0) {
					return {
						success: true,
						data: { tickets: [], count: 0, searchCriteria },
						message: msg(MSG_NO_TICKETS_FOUND, locale)
					};
				}

				const formatted = formatTickets(tickets, locale);
				return {
					success: true,
					data: { tickets: formatted, count: formatted.length, searchCriteria },
					message: msg(MSG_TICKETS_FOUND, locale, { count: formatted.length })
				};
			} catch (error) {
				logger.error('Error searching GLPI tickets', {
					error: error instanceof Error ? error.message : String(error)
				});
				return errorResult(error, locale);
			}
		}
	});
}
