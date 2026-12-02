/**
 * glpi_list_forms / glpi_get_form — GLPI 11 native forms, used by the agent as a guide to
 * collect the right information before creating a ticket.
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import { createGlpiClient } from '../lib/shared';
import { GlpiForms } from '../lib/forms';
import {
	MSG_FORMS_FOUND,
	MSG_FORM_NOT_FOUND,
	MSG_FORM_RETRIEVED,
	MSG_NO_FORMS,
	errorResult,
	msg,
	notConfiguredResult
} from '../lib/messages';
import type { GlpiToolResult } from '../lib/types';

export function createListFormsTool(ctx: PluginContext) {
	const { locale, userEmail, logger } = ctx;

	return tool({
		description:
			'Lists the GLPI forms the current user may use (name, category, description). Each form describes the information the support team needs for one kind of request or incident.',
		inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {} }),
		execute: async (): Promise<GlpiToolResult> => {
			const client = createGlpiClient(ctx);
			if (!client) {
				return notConfiguredResult(locale);
			}

			try {
				const forms = await new GlpiForms(client, logger).listForms(userEmail ?? undefined);
				return {
					success: true,
					data: { forms, count: forms.length },
					message:
						forms.length > 0
							? msg(MSG_FORMS_FOUND, locale, { count: forms.length })
							: msg(MSG_NO_FORMS, locale)
				};
			} catch (error) {
				logger.error('Error listing GLPI forms', {
					error: error instanceof Error ? error.message : String(error)
				});
				return errorResult(error, locale);
			}
		}
	});
}

interface GetFormParams {
	formId: number;
}

export function createGetFormTool(ctx: PluginContext) {
	const { locale, userEmail, logger } = ctx;

	return tool({
		description:
			'Reads a GLPI form: its sections and questions in order (label, type, mandatory, description, allowed options). Use it to know which questions to ask the user before creating the ticket.',
		inputSchema: jsonSchema<GetFormParams>({
			type: 'object',
			properties: {
				formId: {
					type: 'number',
					description: 'The form ID, as returned by glpi_list_forms'
				}
			},
			required: ['formId']
		}),
		execute: async ({ formId }): Promise<GlpiToolResult> => {
			const client = createGlpiClient(ctx);
			if (!client) {
				return notConfiguredResult(locale);
			}

			try {
				const form = await new GlpiForms(client, logger).getForm(formId, userEmail ?? undefined);
				if (!form) {
					return { success: false, message: msg(MSG_FORM_NOT_FOUND, locale, { id: formId }) };
				}
				const count = form.sections.reduce((n, s) => n + s.questions.length, 0);
				return {
					success: true,
					data: form,
					message: msg(MSG_FORM_RETRIEVED, locale, { name: form.name, count })
				};
			} catch (error) {
				logger.error('Error reading GLPI form', {
					formId,
					error: error instanceof Error ? error.message : String(error)
				});
				return errorResult(error, locale);
			}
		}
	});
}
