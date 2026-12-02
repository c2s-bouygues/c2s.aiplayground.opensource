/**
 * glpi_get_ticket — full view of one of the current user's tickets: description, actors
 * (assigned technicians and groups included), public followups and solutions.
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import { createGlpiClient } from '../lib/shared';
import { htmlToText } from '../lib/html';
import {
	MSG_TICKET_NOT_FOUND,
	MSG_TICKET_RETRIEVED,
	errorResult,
	getStatusLabel,
	getTypeLabel,
	getUrgencyLabel,
	msg,
	notConfiguredResult
} from '../lib/messages';
import type { GlpiToolResult } from '../lib/types';

interface GetTicketParams {
	ticketId: number;
}

/** With expand_dropdowns, a dropdown id becomes its name; '0' / empty means unset. */
function dropdown(value: unknown): string | undefined {
	if (value === null || value === undefined) return undefined;
	const text = htmlToText(value);
	return text && text !== '0' ? text : undefined;
}

export function createGetTicketTool(ctx: PluginContext) {
	const { locale, userEmail, logger } = ctx;

	return tool({
		description:
			"Retrieves one of the current user's tickets by its ID: description, status, assigned technicians and groups, public comments (followups) and solutions. Tickets of other users are not accessible.",
		inputSchema: jsonSchema<GetTicketParams>({
			type: 'object',
			properties: {
				ticketId: {
					type: 'number',
					description: 'The ID of the ticket to retrieve'
				}
			},
			required: ['ticketId']
		}),
		execute: async ({ ticketId }): Promise<GlpiToolResult> => {
			const client = createGlpiClient(ctx);
			if (!client) {
				return notConfiguredResult(locale);
			}

			const notFound = (): GlpiToolResult => ({
				success: false,
				message: msg(MSG_TICKET_NOT_FOUND, locale, { id: ticketId })
			});

			try {
				// Null when the ticket does not exist or the user is neither requester nor observer
				const details = await client.getTicketDetails(ticketId, userEmail ?? undefined);
				if (!details) {
					return notFound();
				}

				const { ticket } = details;
				return {
					success: true,
					data: {
						id: ticket.id,
						name: ticket.name,
						content: htmlToText(ticket.content),
						status: getStatusLabel(Number(ticket.status), locale),
						statusCode: Number(ticket.status),
						urgency: getUrgencyLabel(Number(ticket.urgency), locale),
						priority: getUrgencyLabel(Number(ticket.priority), locale),
						type: getTypeLabel(Number(ticket.type), locale),
						category: dropdown(ticket.itilcategories_id),
						entity: dropdown(ticket.entities_id),
						location: dropdown(ticket.locations_id),
						requesters: details.requesters,
						requesterGroups: details.requesterGroups,
						assignedTechnicians: details.assignedTechnicians,
						assignedGroups: details.assignedGroups,
						observers: details.observers,
						dateCreated: ticket.date_creation || ticket.date,
						dateModified: ticket.date_mod,
						dateSolved: ticket.solvedate,
						dateClosed: ticket.closedate,
						followups: details.followups,
						solutions: details.solutions
					},
					message: msg(MSG_TICKET_RETRIEVED, locale, { id: ticketId, name: ticket.name })
				};
			} catch (error) {
				logger.error('Error getting GLPI ticket', {
					ticketId,
					error: error instanceof Error ? error.message : String(error)
				});

				const errorMessage = error instanceof Error ? error.message : '';
				if (errorMessage.includes('404') || errorMessage.includes('not found')) {
					return notFound();
				}
				return errorResult(error, locale);
			}
		}
	});
}
