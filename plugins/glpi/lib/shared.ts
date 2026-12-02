/**
 * Shared helpers for the GLPI tools.
 */

import type { PluginContext } from '../../../src/types';
import { resolveGlpiConfig } from './config';
import { GlpiClient } from './glpi-client';

/**
 * Build a client from the current configuration (resolved at execution time, so an admin
 * config change applies without a restart). Null when GLPI is not configured.
 */
export function createGlpiClient(ctx: PluginContext): GlpiClient | null {
	const config = resolveGlpiConfig(ctx.pluginConfig, ctx.env);
	return config ? new GlpiClient(config, ctx.logger) : null;
}

export const STATUS_FILTER_DESCRIPTION =
	'Optional status filter: 1=New, 2=Processing(Assigned), 3=Processing(Planned), 4=Pending, 5=Solved, 6=Closed. Omit this field to get tickets of all statuses.';
