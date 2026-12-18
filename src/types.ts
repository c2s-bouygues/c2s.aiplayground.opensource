/**
 * MCP Plugin Types
 *
 * Shared types for external plugins. Keep in sync with the main project's types.
 */

import type { Tool } from 'ai';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTool = Tool<any, any>;

/** Any JSON-serializable value — the shape a plugin tool snapshot must take to be persisted. */
export type JsonValue =
	| string
	| number
	| boolean
	| null
	| JsonValue[]
	| { [key: string]: JsonValue };

export type Locale = 'fr' | 'en' | 'es' | 'zh' | 'de' | 'it' | 'pt';

export interface ToolConfigProperty {
	type: 'string' | 'number' | 'boolean' | 'array' | 'object';
	title?: string;
	description?: string;
	default?: unknown;
	enum?: (string | number)[];
	enumLabels?: Record<string, string>;
	minimum?: number;
	maximum?: number;
	items?: ToolConfigProperty;
	properties?: Record<string, ToolConfigProperty>;
	required?: string[];
	additionalProperties?: boolean | ToolConfigProperty;
	'x-ui-widget'?:
		| 'select'
		| 'radio'
		| 'checkbox'
		| 'slider'
		| 'textarea'
		| 'icon-select'
		| 'image-select';
	'x-ui-icon'?: string;
	'x-ui-preview'?: string;
	'x-ui-order'?: number;
	'x-ui-group'?: string;
}

export interface ToolConfigSchema {
	type: 'object';
	title?: string;
	description?: string;
	properties: Record<string, ToolConfigProperty>;
	required?: string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ToolConfigValues {
	[key: string]: any;
}

/**
 * Tool context passed from the main application
 */
export interface ToolContext {
	datasourceIds: string[];
	workspaceIds: string[];
	/**
	 * Set when the tools run for a Work task: the run that owns the workspace lease. Its
	 * fencing token travels with every workspace mutation; its absence marks an ordinary
	 * writer (chat, file explorer), which must yield to an active lease.
	 */
	workExecution?: { taskId: string; generation: number; fencingToken: number };
	/**
	 * Skills in use whose files (Agent Skills resources) the smolagent tools mount under
	 * /workspace/files/skills/<dir>/. Read it at execution time: in agentic chat a skill
	 * the model loads is pushed into this very array during the request.
	 */
	skillMounts?: { id: string; dir: string }[];
	conversationId: string | null;
	/**
	 * Agent ID when the conversation is linked to an agent. Used by smolagent tools
	 * to load agent attachments (files persisted at agent level) into /workspace/files/.
	 */
	agentId?: string | null;
	userId?: string | null;
	userEmail?: string | null;
	toolOptions?: Record<string, string>;
	locale?: Locale;
	/**
	 * AI provider ids the current user may use (from AuthContext.accessibleProviders).
	 * Lets tools offer a provider choice to the LLM (e.g. the sandpack AI bridge).
	 * Absent = unknown in this context; tools must degrade to a free-form field.
	 */
	accessibleProviders?: string[];
	/**
	 * Per-request citation numbers, shared by every tool that returns `sources`
	 * (documents, web, mail): `refOf(sourceId)` gives a stable `[Source N]`.
	 * Absent outside chat (e.g. a tool built on its own); tools then number locally.
	 */
	sourceRefs?: { refOf(sourceId: string): number };
	// Note: the core ToolContext also carries `alwaysApproveToolNames?: Set<string>`,
	// `isPrivateMode?: boolean` and `privateModeAllowedTools?: Set<string>`. They are
	// intentionally omitted here — core tool-orchestration concerns (`needsApproval`
	// wrapping, private-mode filtering in createAgenticTools), not part of the plugin contract.
}

/**
 * Logger interface for plugins
 */
export interface PluginLogger {
	debug(message: string, data?: Record<string, unknown>): void;
	info(message: string, data?: Record<string, unknown>): void;
	warn(message: string, data?: Record<string, unknown>): void;
	error(message: string, data?: Record<string, unknown>): void;
}

/**
 * Storage API for plugins to upload files to MinIO
 */
export interface PluginStorageAPI {
	uploadFile: (fileName: string, buffer: Buffer, contentType: string) => Promise<string>;
	getFileUrl: (fileName: string) => string;
	/** Download a file's bytes (scoped to the plugin prefix, like uploadFile). */
	downloadFile: (fileName: string) => Promise<{ buffer: Buffer; contentType: string }>;
	/**
	 * Download a file belonging to the CURRENT conversation (user upload, generated
	 * file, smolagent file). Source: `/api/files/<key>` URL or raw storage key;
	 * allowlisted prefixes only, scope must match the conversation — else throws.
	 */
	downloadConversationFile: (
		source: string
	) => Promise<{ buffer: Buffer; contentType: string; fileName: string }>;
}

/**
 * Token payload exchanged with the generic plugin token store (plaintext on both sides;
 * encryption is handled by the core).
 */
export interface PluginTokenPayload {
	accessToken: string;
	refreshToken?: string;
	expiresAt?: Date;
	scope?: string;
	metadata?: Record<string, unknown>;
}

/**
 * Generic OAuth token storage scoped to (userId, pluginId).
 * `get()` auto-refreshes via `PluginExport.oauthHandlers.refresh` when needed.
 * `providerKey` selects a per-provider token within the plugin (e.g. one per remote MCP
 * server); omit for the plugin-wide default provider ('').
 */
export interface PluginTokensAPI {
	save: (tokens: PluginTokenPayload, providerKey?: string) => Promise<void>;
	get: (providerKey?: string) => Promise<PluginTokenPayload | null>;
	delete: (providerKey?: string) => Promise<void>;
}

/**
 * Extended context passed to plugin tools
 */
export interface PluginContext extends ToolContext {
	pluginConfig: ToolConfigValues;
	env: Record<string, string | undefined>;
	logger: PluginLogger;
	storage: PluginStorageAPI;
	tokens: PluginTokensAPI;
}

/**
 * Web source metadata returned by search tools (kept in sync with the main app's Source type)
 */
export interface SourceMetadata {
	source: string;
	type: string;
	url?: string;
	domain?: string;
	age?: string;
}

/**
 * A structured source entry returned by search tools so the UI can render source citations
 */
export interface Source {
	id: string;
	content: string;
	metadata: SourceMetadata;
	similarity: number;
}

/**
 * Tool declaration in the manifest
 */
export interface PluginToolDeclaration {
	id: string;
	name: string;
	description: string;
	category?: string;
	/** Human-readable label for the category. Used by the UI when the category is dynamic and has no i18n entry. */
	categoryLabel?: string;
	icon?: string;
	requiresDatasource?: boolean;
	requiresWorkspace?: boolean;
	requiresMicrosoftAuth?: boolean;
	requiresGmailAuth?: boolean;
	requiresSharepointAuth?: boolean;
	/** Plugin-managed OAuth: value is the pluginId owning the OAuth flow. */
	requiresPluginOAuth?: string;
	/**
	 * Per-provider OAuth key within the owning `requiresPluginOAuth` plugin (e.g. a remote_mcp
	 * server id). Omitted/'' = the plugin-wide default provider.
	 */
	oauthProviderKey?: string;
	/**
	 * Tool reads files the user attached to the conversation (as storage bytes).
	 * The client uploads attachments at submit time when the tool is enabled and
	 * the server injects their `/api/files/...` URLs into the system prompt. The
	 * tool MUST accept a `file_url` input parameter and read the file through
	 * `storage.downloadConversationFile`.
	 */
	consumesConversationFiles?: boolean;
	/** Extra selection rule injected into the smart-tools prompt when this tool is eligible. */
	smartToolsHint?: string;
	/**
	 * How smart mode selects this tool: `individual` makes it selectable on its own,
	 * `group` enables its whole category at once. Defaults to the manifest's
	 * `smartSelection`, itself `individual`.
	 */
	smartSelection?: 'group' | 'individual';
	systemPromptInstructions: string | { [locale: string]: string };
}

/**
 * Plugin manifest
 */
export interface PluginManifest {
	id: string;
	name: string;
	version: string;
	description: string;
	author: string;
	license: string;
	icon?: string;
	category?: string;
	/**
	 * Smart-mode selection unit of this plugin's tools (a tool declaration may override it).
	 * `individual` (default): tools are picked one by one. `group`: the whole category is
	 * enabled at once — for tools that only make sense together.
	 */
	smartSelection?: 'group' | 'individual';
	homepage?: string;
	repository?: string;
	minCoreVersion?: string;
	requiredEnvVars?: string[];
	optionalEnvVars?: string[];
	configSchema?: ToolConfigSchema;
	tools: PluginToolDeclaration[];
	/**
	 * Build the plugin into the registry without listing it in ENABLED_PLUGINS.
	 * Tools stay hidden when required env vars are missing, so a default-on plugin
	 * whose backend is absent costs nothing. Opt out with DISABLED_PLUGINS.
	 */
	defaultEnabled?: boolean;
	/** Whether this plugin discovers tools dynamically at runtime (allows empty tools array) */
	dynamicTools?: boolean;
	/**
	 * Skip automatic tool discovery on app startup AND on config-save.
	 * Discovery is then only triggered manually (admin "Refresh tools" button).
	 */
	skipRefreshOnRestart?: boolean;
	i18n?: {
		supportedLocales: string[];
		defaultLocale: string;
	};
}

/**
 * Tool definition within a plugin
 */
export interface PluginToolDefinition {
	id: string;
	createTool: (context: PluginContext) => AnyTool;
	/**
	 * Optional availability check. `config` is the plugin's stored configuration (admin UI,
	 * `{}` when never saved), so a tool can be switched on/off from the plugin config.
	 */
	isAvailable?: (env: Record<string, string | undefined>, config: ToolConfigValues) => boolean;
}

/**
 * OAuth handlers a plugin can declare to enable the generic per-user OAuth flow.
 * Routes under /api/plugins/[pluginId]/oauth/* will call these hooks.
 */
export interface PluginOAuthHandlers {
	/**
	 * Build the provider authorization URL. `providerKey` selects the per-provider config for
	 * multi-provider plugins; `codeChallenge`/`codeChallengeMethod` carry the PKCE challenge
	 * (RFC 7636 S256) when the host initiates a PKCE flow.
	 */
	buildAuthUrl: (params: {
		redirectUri: string;
		state: string;
		config: ToolConfigValues;
		env: Record<string, string | undefined>;
		providerKey?: string;
		codeChallenge?: string;
		codeChallengeMethod?: 'S256';
	}) => string | Promise<string>;
	/** Exchange the authorization code for tokens. `codeVerifier` is the PKCE verifier. */
	exchangeCode: (params: {
		code: string;
		redirectUri: string;
		config: ToolConfigValues;
		env: Record<string, string | undefined>;
		providerKey?: string;
		codeVerifier?: string;
	}) => Promise<{
		accessToken: string;
		refreshToken?: string;
		expiresIn?: number;
		scope?: string;
		metadata?: Record<string, unknown>;
	}>;
	refresh?: (params: {
		refreshToken: string;
		config: ToolConfigValues;
		env: Record<string, string | undefined>;
		providerKey?: string;
	}) => Promise<{
		accessToken: string;
		refreshToken?: string;
		expiresIn?: number;
		scope?: string;
	}>;
}

/**
 * One discovered tool in a serializable form the core persists, so plugins with
 * `skipRefreshOnRestart` can rebuild their tools after a restart without re-contacting the
 * remote server. `declaration` is restored as-is; `inputSchema` + `meta` rebuild the executable
 * tool (`meta` is plugin-specific routing, e.g. server id + upstream tool name).
 */
export interface DiscoveredToolSnapshot {
	declaration: PluginToolDeclaration;
	inputSchema: JsonValue;
	meta: JsonValue;
}

/**
 * A prompt exposed by a plugin as an external "skill" (e.g. an MCP `prompts` entry
 * from a remote server). Fully serializable — doubles as its own snapshot; the prompt
 * CONTENT is always fetched live at invocation time via `getPromptContent`.
 */
export interface PluginPromptDeclaration {
	/** Globally unique skill id, e.g. '<pluginId>:<serverId>:<promptName>' */
	id: string;
	/** Display name (title if provided by the source, else the prompt name) */
	name: string;
	description?: string;
	/** Plugin-specific routing needed to fetch the content (e.g. `{ serverId, promptName }`) */
	meta: JsonValue;
}

/**
 * Content-Security-Policy domains an MCP App template declares (SEP-1865 `_meta.ui.csp`).
 * The host builds the iframe CSP from these; anything not declared is denied.
 */
export interface AppResourceCsp {
	/** Origins the template may fetch/XHR/WebSocket to (`connect-src`). Default: none. */
	connectDomains?: string[];
	/** Origins for scripts, styles, images, fonts (`script/style/img/font-src`). Default: none. */
	resourceDomains?: string[];
	/** Origins the template may embed in nested frames (`frame-src`). Default: none. */
	frameDomains?: string[];
}

/**
 * An MCP App UI template (SEP-1865) exposed by a plugin: a static HTML document
 * identified by a `ui://` URI, referenced by tools via `_meta.ui.resourceUri`.
 * Served with mimeType `text/html;profile=mcp-app` and rendered by the host in a
 * sandboxed iframe wired to the ext-apps postMessage bridge.
 */
export interface PluginAppResource {
	/** Template URI; must start with `ui://` (convention: `ui://<pluginId>/<name>`). */
	uri: string;
	/** Human-readable template name (admin/debug display). */
	title?: string;
	/**
	 * Returns the full static HTML document. Must NOT interpolate per-call data —
	 * data reaches the view via the `ui/notifications/tool-result` bridge notification.
	 */
	getHtml: () => string;
	meta?: {
		csp?: AppResourceCsp;
		/** Iframe permissions (spec `_meta.ui.permissions`), e.g. `{ clipboardWrite: {} }`. */
		permissions?: Record<string, unknown>;
		/** Hint that the host should draw a border around the view. */
		prefersBorder?: boolean;
	};
}

/**
 * Main plugin export interface
 */
export interface PluginExport {
	manifest: PluginManifest;
	tools: PluginToolDefinition[];
	onLoad?: () => Promise<void>;
	onUnload?: () => Promise<void>;
	validateConfig?: (config: ToolConfigValues) => boolean | string;
	/**
	 * Optional: MCP App UI templates (SEP-1865) this plugin exposes. Registered at load
	 * time in the app-resource registry and served via `/api/mcp-apps/resource`.
	 */
	appResources?: PluginAppResource[];
	/**
	 * Optional: Discover tools dynamically at runtime (e.g., from remote MCP servers).
	 * Called at startup and when plugin config changes. `context.tokens` is provided
	 * for user-scoped discovery (e.g. admin "Refresh tools"); absent at startup.
	 */
	discoverTools?: (
		config: ToolConfigValues,
		env: Record<string, string | undefined>,
		context?: { tokens?: PluginTokensAPI }
	) => Promise<{
		tools: PluginToolDefinition[];
		declarations: PluginToolDeclaration[];
		/** Optional serializable snapshot persisted by the core for restart restore. */
		snapshot?: DiscoveredToolSnapshot[];
	}>;
	/**
	 * Optional: rebuild previously-discovered tools from a serialized snapshot, without
	 * contacting the remote server. Used at startup for plugins with `skipRefreshOnRestart`.
	 */
	rehydrateTools?: (
		config: ToolConfigValues,
		env: Record<string, string | undefined>,
		snapshot: DiscoveredToolSnapshot[]
	) =>
		| { tools: PluginToolDefinition[]; declarations: PluginToolDeclaration[] }
		| Promise<{ tools: PluginToolDefinition[]; declarations: PluginToolDeclaration[] }>;
	/**
	 * Optional: discover prompts exposed by the plugin's sources (e.g. MCP `prompts/list`).
	 * Discovered prompts surface as external, read-only skills. Same trigger points and
	 * user-token semantics as `discoverTools`.
	 */
	discoverPrompts?: (
		config: ToolConfigValues,
		env: Record<string, string | undefined>,
		context?: { tokens?: PluginTokensAPI }
	) => Promise<{ prompts: PluginPromptDeclaration[] }>;
	/**
	 * Optional: fetch the current content of a discovered prompt at invocation time
	 * (e.g. MCP `prompts/get`). Should throw on failure — the caller degrades gracefully.
	 */
	getPromptContent?: (
		config: ToolConfigValues,
		env: Record<string, string | undefined>,
		meta: JsonValue,
		context?: { tokens?: PluginTokensAPI }
	) => Promise<string>;
	/** Optional: OAuth handlers for per-user authentication. */
	oauthHandlers?: PluginOAuthHandlers;
	/**
	 * Optional: enumerate the plugin's OAuth providers for the current config. Multi-provider
	 * plugins (e.g. remote_mcp: one provider per oauth server) return one entry per provider;
	 * absent = a single default provider with key ''.
	 */
	listOAuthProviders?: (config: ToolConfigValues) => Array<{ key: string; label: string }>;
}
