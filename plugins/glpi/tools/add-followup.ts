/**
 * glpi_add_followup — adds a public comment (followup) to one of the current user's tickets,
 * authored by the user's GLPI account.
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import { createGlpiClient } from '../lib/shared';
import { TicketClosedError } from '../lib/glpi-client';
import {
	MSG_FOLLOWUP_ADDED,
	MSG_TICKET_CLOSED,
	MSG_TICKET_NOT_FOUND,
	errorResult,
	msg,
	notConfiguredResult
} from '../lib/messages';
import type { GlpiToolResult } from '../lib/types';

interface AddFollowupParams {
	ticketId: number;
	content: string;
}

export function createAddFollowupTool(ctx: PluginContext) {
	const { locale, userEmail, logger } = ctx;

	return tool({
		description:
			"Adds a public comment (followup) to one of the current user's GLPI tickets, posted under the user's name and visible to the support team. Only tickets where the user is requester or observer are accessible; closed tickets refuse comments.",
		inputSchema: jsonSchema<AddFollowupParams>({
			type: 'object',
			properties: {
				ticketId: {
					type: 'number',
					description: 'The ID of the ticket to comment on'
				},
				content: {
					type: 'string',
					description:
						'The comment text, written as the user would write it to the support team (plain text, line breaks allowed)'
				}
			},
			required: ['ticketId', 'content']
		}),
		execute: async ({ ticketId, content }): Promise<GlpiToolResult> => {
			const client = createGlpiClient(ctx);
			if (!client) {
				return notConfiguredResult(locale);
			}
			if (!content?.trim()) {
				return errorResult(new Error('Empty comment'), locale);
			}

			try {
				const result = await client.addFollowup(ticketId, content.trim(), userEmail ?? undefined);
				if (!result) {
					return {
						success: false,
						message: msg(MSG_TICKET_NOT_FOUND, locale, { id: ticketId })
					};
				}
				return {
					success: true,
					data: { ticketId, followupId: result.id, ticketName: result.ticket.name },
					message: msg(MSG_FOLLOWUP_ADDED, locale, { id: ticketId })
				};
			} catch (error) {
				if (error instanceof TicketClosedError) {
					return { success: false, message: msg(MSG_TICKET_CLOSED, locale, { id: ticketId }) };
				}
				logger.error('Error adding GLPI followup', {
					ticketId,
					error: error instanceof Error ? error.message : String(error)
				});
				return errorResult(error, locale);
			}
		}
	});
}
