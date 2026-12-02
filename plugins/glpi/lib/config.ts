/**
 * GLPI configuration resolution.
 *
 * Each setting can come from the plugin config (admin UI, stored in the database) or from
 * an environment variable. When the environment variable is set, it WINS over the database
 * value — an instance pinned by its deployment cannot be overridden from the admin UI.
 */

import type { ToolConfigValues } from '../../../src/types';

export interface GlpiPluginConfig {
	apiBaseUrl?: string;
	userToken?: string;
	appToken?: string;
	ignoreSsl?: boolean;
	formsEnabled?: boolean;
}

export interface GlpiConfig {
	baseUrl: string;
	userToken: string;
	appToken: string;
	ignoreSsl: boolean;
}

function pick(envValue: string | undefined, configValue: unknown): string | undefined {
	const fromEnv = envValue?.trim();
	if (fromEnv) return fromEnv;
	return typeof configValue === 'string' && configValue.trim() ? configValue.trim() : undefined;
}

function parseBoolean(value: string): boolean | undefined {
	const normalized = value.trim().toLowerCase();
	if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
	if (['false', '0', 'no', 'off'].includes(normalized)) return false;
	return undefined;
}

/**
 * Resolve the effective GLPI configuration (environment first, then plugin config).
 * Returns null when the base URL or one of the two tokens is missing.
 */
export function resolveGlpiConfig(
	pluginConfig: ToolConfigValues | undefined,
	env: Record<string, string | undefined>
): GlpiConfig | null {
	const config = (pluginConfig ?? {}) as GlpiPluginConfig;

	const baseUrl = pick(env.GLPI_API_BASE_URL, config.apiBaseUrl)?.replace(/\/+$/, '');
	const userToken = pick(env.GLPI_USER_TOKEN, config.userToken);
	const appToken = pick(env.GLPI_APP_TOKEN, config.appToken);

	if (!baseUrl || !userToken || !appToken) {
		return null;
	}

	const envIgnoreSsl = env.GLPI_IGNORE_SSL ? parseBoolean(env.GLPI_IGNORE_SSL) : undefined;
	const ignoreSsl = envIgnoreSsl ?? config.ignoreSsl === true;

	return { baseUrl, userToken, appToken, ignoreSsl };
}

/**
 * Whether the GLPI 11 forms tools (glpi_list_forms, glpi_get_form) are offered.
 * GLPI_FORMS_ENABLED (true/false) wins over the plugin config; off by default.
 */
export function resolveFormsEnabled(
	pluginConfig: ToolConfigValues | undefined,
	env: Record<string, string | undefined>
): boolean {
	const fromEnv = env.GLPI_FORMS_ENABLED ? parseBoolean(env.GLPI_FORMS_ENABLED) : undefined;
	if (fromEnv !== undefined) return fromEnv;
	return (pluginConfig as GlpiPluginConfig | undefined)?.formsEnabled === true;
}
