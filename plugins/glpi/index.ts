/**
 * GLPI Plugin
 *
 * IT ticketing through the GLPI Low-Level REST API (apirest.php): create tickets, read and
 * comment on the current user's own tickets, read GLPI 11 forms to guide ticket creation. The API session is a shared service account; every read
 * is scoped to tickets whose requester is the calling user (matched by e-mail).
 *
 * Configuration: plugin config (admin UI) or environment variables GLPI_API_BASE_URL,
 * GLPI_USER_TOKEN, GLPI_APP_TOKEN, GLPI_IGNORE_SSL, GLPI_FORMS_ENABLED — an environment variable, when set,
 * takes priority over the stored value. Enabled through ENABLED_PLUGINS.
 */

import type { PluginExport, PluginToolDefinition } from '../../src/types';
import manifest from './manifest.json';
import { createCreateTicketTool } from './tools/create-ticket';
import { createGetMyTicketsTool, createSearchTicketsTool } from './tools/list-tickets';
import { createGetTicketTool } from './tools/get-ticket';
import { createAddFollowupTool } from './tools/add-followup';
import { createGetFormTool, createListFormsTool } from './tools/forms';
import { resolveFormsEnabled } from './lib/config';

// Ticket tools have no isAvailable: a missing connection setting is reported at runtime
// ("not configured"). The forms tools are opt-in: offered only when formsEnabled (plugin
// config) or GLPI_FORMS_ENABLED says so.
const tools: PluginToolDefinition[] = [
	{ id: 'create_ticket', createTool: (ctx) => createCreateTicketTool(ctx) },
	{ id: 'get_my_tickets', createTool: (ctx) => createGetMyTicketsTool(ctx) },
	{ id: 'search_tickets', createTool: (ctx) => createSearchTicketsTool(ctx) },
	{ id: 'get_ticket', createTool: (ctx) => createGetTicketTool(ctx) },
	{ id: 'add_followup', createTool: (ctx) => createAddFollowupTool(ctx) },
	{
		id: 'list_forms',
		createTool: (ctx) => createListFormsTool(ctx),
		isAvailable: (env, config) => resolveFormsEnabled(config, env)
	},
	{
		id: 'get_form',
		createTool: (ctx) => createGetFormTool(ctx),
		isAvailable: (env, config) => resolveFormsEnabled(config, env)
	}
];

const plugin: PluginExport = {
	manifest: manifest as PluginExport['manifest'],
	tools,

	async onLoad() {
		console.log('[glpi] GLPI plugin loaded');
	},

	validateConfig(config) {
		const url = typeof config.apiBaseUrl === 'string' ? config.apiBaseUrl.trim() : '';
		if (url) {
			try {
				const parsed = new URL(url);
				if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
					return "apiBaseUrl doit etre une URL http(s)";
				}
			} catch {
				return "apiBaseUrl n'est pas une URL valide";
			}
		}
		if (config.ignoreSsl !== undefined && typeof config.ignoreSsl !== 'boolean') {
			return 'ignoreSsl doit etre un booleen';
		}
		if (config.formsEnabled !== undefined && typeof config.formsEnabled !== 'boolean') {
			return 'formsEnabled doit etre un booleen';
		}
		return true;
	}
};

export default plugin;
