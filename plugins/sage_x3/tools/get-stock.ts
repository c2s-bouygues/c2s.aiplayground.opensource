/**
 * sage_x3_get_stock — stock of one item on one site, read from Sage X3 under the calling
 * user's own permissions.
 *
 * The site is mandatory: a stock figure without its site is meaningless, and the model
 * must ask the user rather than guess one.
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import type { X3ToolResult } from '../lib/envelope';
import { CURSOR_PROPERTY, pageResult, runTool } from '../lib/shared';
import { buildWhere, conditions } from '../lib/where';
import type { X3Record } from '../lib/x3-client';

interface GetStockParams {
	itemCode: string;
	site: string;
	cursor?: string;
}

// Standard Sage X3 field names of the stock tables.
const FIELD_ITEM = 'ITMREF';
const FIELD_SITE = 'STOFCY';

export function createGetStockTool(ctx: PluginContext) {
	return tool({
		description:
			'Retrieves the stock of one item on one site from Sage X3. Both the exact item code and the site code are required: if the user did not name a site, ask them which one — never guess or pick a default. Returns the stock rows of that item on that site (depending on the Sage X3 setup, one row of totals or one row per lot/location/status). When "truncated" is true the rows are partial: get the next pages with "cursor" before computing any total. When no stock exists the answer says so (reason "no_data"): never invent quantities.',
		inputSchema: jsonSchema<GetStockParams>({
			type: 'object',
			properties: {
				itemCode: { type: 'string', description: 'Exact Sage X3 item code.' },
				site: {
					type: 'string',
					description: 'Exact Sage X3 stock site code. Ask the user when unknown.'
				},
				cursor: CURSOR_PROPERTY
			},
			required: ['itemCode', 'site']
		}),
		execute: async ({ itemCode, site, cursor }): Promise<X3ToolResult<X3Record[]>> =>
			runTool<X3Record[]>(ctx, 'get_stock', { itemCode, site, cursor }, async (client) => {
				const where = buildWhere(
					conditions([FIELD_ITEM, 'eq', itemCode], [FIELD_SITE, 'eq', site])
				);
				// Both criteria are mandatory: a blank one must not silently widen the read.
				if (!where || !itemCode?.trim() || !site?.trim()) {
					throw new Error('itemCode and site are both required');
				}
				return pageResult(ctx, await client.query('stock', { where, cursor, site: site.trim() }));
			})
	});
}
