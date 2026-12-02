/**
 * glpi_create_ticket — creates a ticket (incident or request) in GLPI
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import { createGlpiClient } from '../lib/shared';
import {
	MSG_ERROR,
	MSG_TICKET_CREATED,
	errorResult,
	getStatusLabel,
	getTypeLabel,
	getUrgencyLabel,
	msg,
	notConfiguredResult
} from '../lib/messages';
import type { GlpiToolResult } from '../lib/types';

interface CreateTicketParams {
	name: string;
	content: string;
	type?: number;
	urgency?: number;
	priority?: number;
	categoryId?: number;
}

export function createCreateTicketTool(ctx: PluginContext) {
	const { locale, userEmail, logger } = ctx;

	return tool({
		description:
			'Creates a new ticket in GLPI with the specified details. The ticket name should be clear, concise, and comprehensible - it should summarize the issue or request in a way that is immediately understandable to support staff.',
		inputSchema: jsonSchema<CreateTicketParams>({
			type: 'object',
			properties: {
				name: {
					type: 'string',
					description:
						'Clear and comprehensible title/name of the ticket that summarizes the issue or request'
				},
				content: {
					type: 'string',
					description:
						'Detailed description of the issue or request. Provide comprehensive information including context, steps to reproduce (for incidents), expected vs actual behavior, and any relevant technical details.'
				},
				type: {
					type: 'number',
					description:
						'Ticket type: 1=Incident (something broken/not working), 2=Request (new feature/service). Default is 1 (Incident).'
				},
				urgency: {
					type: 'number',
					description:
						'Urgency level: 1=Very Low, 2=Low, 3=Medium, 4=High, 5=Very High. Default is 3 (Medium).'
				},
				priority: {
					type: 'number',
					description:
						'Priority level: 1=Very Low, 2=Low, 3=Medium, 4=High, 5=Very High. Default is 3 (Medium).'
				},
				categoryId: {
					type: 'number',
					description: 'Optional ITIL category ID for the ticket'
				}
			},
			required: ['name', 'content']
		}),
		execute: async ({
			name,
			content,
			type,
			urgency,
			priority,
			categoryId
		}): Promise<GlpiToolResult> => {
			const client = createGlpiClient(ctx);
			if (!client) {
				return notConfiguredResult(locale);
			}

			try {
				const ticket = {
					name,
					content,
					type: type ?? 1,
					urgency: urgency ?? 3,
					priority: priority ?? 3,
					impact: urgency ?? 3,
					status: 1,
					...(categoryId && { itilcategories_id: categoryId })
				};

				const response = await client.createTicket(ticket, userEmail ?? undefined);

				if (!response.id) {
					return {
						success: false,
						message: msg(MSG_ERROR, locale, { message: 'No ticket ID returned' })
					};
				}

				const message = msg(MSG_TICKET_CREATED, locale, { id: response.id, name });

				try {
					const created = await client.getTicket(response.id);
					return {
						success: true,
						data: {
							id: created.id,
							name: created.name,
							status: getStatusLabel(created.status, locale),
							urgency: getUrgencyLabel(created.urgency, locale),
							priority: getUrgencyLabel(created.priority, locale),
							type: getTypeLabel(created.type, locale),
							dateCreated: created.date_creation
						},
						message
					};
				} catch {
					// Details unavailable: return what we sent
					return {
						success: true,
						data: {
							id: response.id,
							name,
							type: getTypeLabel(type ?? 1, locale),
							urgency: getUrgencyLabel(urgency ?? 3, locale),
							priority: getUrgencyLabel(priority ?? 3, locale)
						},
						message
					};
				}
			} catch (error) {
				logger.error('Error creating GLPI ticket', {
					error: error instanceof Error ? error.message : String(error)
				});
				return errorResult(error, locale);
			}
		}
	});
}
