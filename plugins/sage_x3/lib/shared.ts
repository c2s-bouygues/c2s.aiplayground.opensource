/**
 * runTool: the wrapper every Sage X3 tool executes in.
 *
 * It resolves the calling user's token, builds the client, turns any thrown error into the
 * shared envelope, and writes one structured log line per call. The log line never carries
 * business values: only who called which tool, with which parameters, and how it went.
 */

import type { PluginContext } from '../../../src/types';
import { failureResult, noDataResult, okResult, type X3ToolResult } from './envelope';
import {
	MSG_AUTH_REJECTED,
	MSG_ERROR,
	MSG_INSUFFICIENT_RIGHTS,
	MSG_INVALID_CRITERION,
	MSG_INVALID_CURSOR,
	MSG_INVALID_KEY,
	MSG_MORE_ROWS,
	MSG_NO_ROWS,
	MSG_NOT_CONNECTED,
	MSG_ROWS_RETURNED,
	MSG_TIMEOUT,
	msg
} from './messages';
import { X3InvalidCriterionError } from './where';
import {
	X3Client,
	X3HttpError,
	X3InvalidCursorError,
	X3InvalidKeyError,
	X3TimeoutError,
	type X3QueryResult,
	type X3Record
} from './x3-client';

function toFailure(err: unknown, ctx: PluginContext): X3ToolResult<never> {
	const { locale } = ctx;
	if (err instanceof X3HttpError) {
		if (err.status === 401) return failureResult('insufficient_rights', msg(MSG_AUTH_REJECTED, locale));
		if (err.status === 403) {
			return failureResult('insufficient_rights', msg(MSG_INSUFFICIENT_RIGHTS, locale));
		}
	}
	if (err instanceof X3TimeoutError) {
		return failureResult(
			'error',
			msg(MSG_TIMEOUT, locale, { seconds: Math.round(err.timeoutMs / 1000) })
		);
	}
	if (err instanceof X3InvalidKeyError) {
		return failureResult('error', msg(MSG_INVALID_KEY, locale, { key: err.key }));
	}
	if (err instanceof X3InvalidCriterionError) {
		return failureResult('error', msg(MSG_INVALID_CRITERION, locale, { value: err.value }));
	}
	if (err instanceof X3InvalidCursorError) {
		return failureResult('error', msg(MSG_INVALID_CURSOR, locale));
	}
	const message = err instanceof Error ? err.message : String(err);
	return failureResult('error', msg(MSG_ERROR, locale, { message }));
}

function countRows(result: X3ToolResult<unknown>): number {
	if (!result.success || result.reason === 'no_data') return 0;
	return Array.isArray(result.data) ? result.data.length : 1;
}

export async function runTool<T>(
	ctx: PluginContext,
	toolName: string,
	params: Record<string, unknown>,
	fn: (client: X3Client) => Promise<X3ToolResult<T>>
): Promise<X3ToolResult<T>> {
	const startedAt = Date.now();
	let result: X3ToolResult<T>;
	let errorDetail: string | undefined;

	try {
		const token = await ctx.tokens.get();
		if (!token?.accessToken) {
			result = failureResult('error', msg(MSG_NOT_CONNECTED, ctx.locale));
			errorDetail = 'not connected';
		} else {
			result = await fn(new X3Client(ctx.pluginConfig, token.accessToken));
		}
	} catch (err) {
		result = toFailure(err, ctx);
		errorDetail = err instanceof Error ? err.message : String(err);
	}

	const entry: Record<string, unknown> = {
		user: ctx.userEmail ?? ctx.userId ?? null,
		tool: toolName,
		params,
		status: result.success ? (result.reason ?? 'ok') : result.reason,
		rows: countRows(result),
		durationMs: Date.now() - startedAt
	};
	if (errorDetail) {
		ctx.logger.warn('sage_x3 tool call', { ...entry, error: errorDetail });
	} else {
		ctx.logger.info('sage_x3 tool call', entry);
	}

	return result;
}

/** Shared `cursor` input property of every list tool. */
export const CURSOR_PROPERTY = {
	type: 'string',
	description:
		'Pagination: the "cursor" value returned by the previous call, to get the next page. Keep every other parameter identical. Omit for the first page.'
} as const;

/** Wrap one page of rows in the shared envelope. */
export function pageResult(ctx: PluginContext, page: X3QueryResult): X3ToolResult<X3Record[]> {
	if (page.records.length === 0) return noDataResult(page.source, msg(MSG_NO_ROWS, ctx.locale));
	return okResult(
		page.records,
		page.source,
		msg(page.truncated ? MSG_MORE_ROWS : MSG_ROWS_RETURNED, ctx.locale, {
			count: page.records.length
		}),
		{ truncated: page.truncated, total: page.total, cursor: page.cursor }
	);
}
