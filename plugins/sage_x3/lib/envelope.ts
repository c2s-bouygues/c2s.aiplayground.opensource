/**
 * The single response envelope shared by every Sage X3 tool.
 *
 * `reason` makes the three non-nominal outcomes explicit so the model never has to guess:
 *  - `no_data`             the request succeeded but Sage X3 holds nothing matching it;
 *  - `insufficient_rights` Sage X3 refused the user (authentication or permissions);
 *  - `error`               anything else (timeout, network, unexpected answer).
 */

export type X3Reason = 'no_data' | 'insufficient_rights' | 'error';

/** Where the data comes from, so every answer can be traced back to Sage X3. */
export interface X3Source {
	/** Sage X3 class that was read. */
	object: string;
	representation: string;
	folder: string;
	/** Record identifier, for single-record reads. */
	id?: string;
	site?: string;
	/** ISO 8601 timestamp of the extraction. */
	extractedAt: string;
}

export interface X3ToolResult<T = unknown> {
	success: boolean;
	message: string;
	reason?: X3Reason;
	data?: T;
	source?: X3Source;
	/** True when more rows exist than were returned. */
	truncated?: boolean;
	/** Total number of matching rows, when Sage X3 provides it. */
	total?: number;
	/** Opaque value to pass back to get the next page. */
	cursor?: string;
}

export function okResult<T>(
	data: T,
	source: X3Source,
	message: string,
	paging?: { truncated: boolean; total?: number; cursor?: string }
): X3ToolResult<T> {
	return { success: true, message, data, source, ...paging };
}

/** Nothing to return is a valid, successful answer — not a failure. */
export function noDataResult(source: X3Source, message: string): X3ToolResult<never> {
	return { success: true, message, reason: 'no_data', source, truncated: false };
}

export function failureResult(
	reason: Exclude<X3Reason, 'no_data'>,
	message: string
): X3ToolResult<never> {
	return { success: false, message, reason };
}
