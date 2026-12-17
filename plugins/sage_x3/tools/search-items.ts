/**
 * sage_x3_search_items — one page of items (products) matching typed criteria, read from
 * Sage X3 under the calling user's own permissions.
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import type { X3ToolResult } from '../lib/envelope';
import { CURSOR_PROPERTY, pageResult, runTool } from '../lib/shared';
import { buildWhere, conditions } from '../lib/where';
import type { X3Record } from '../lib/x3-client';

interface SearchItemsParams {
	itemCode?: string;
	description?: string;
	category?: string;
	cursor?: string;
}

// Standard Sage X3 field names of the item record.
const FIELD_CODE = 'ITMREF';
const FIELD_DESCRIPTION = 'DES1AXX';
const FIELD_CATEGORY = 'TCLCOD';

export function createSearchItemsTool(ctx: PluginContext) {
	return tool({
		description:
			'Searches items (products) in Sage X3. All criteria are optional and combined with AND. Returns one page of items; when "truncated" is true, call again with the same criteria and the returned "cursor" to get the next page. Use the returned item code with the item detail tool to read a full record. When nothing matches, the answer says so (reason "no_data"): never invent items.',
		inputSchema: jsonSchema<SearchItemsParams>({
			type: 'object',
			properties: {
				itemCode: {
					type: 'string',
					description: 'Beginning of the item code (prefix match).'
				},
				description: {
					type: 'string',
					description: 'Text contained in the item description.'
				},
				category: {
					type: 'string',
					description: 'Exact item category code.'
				},
				cursor: CURSOR_PROPERTY
			}
		}),
		execute: async ({ itemCode, description, category, cursor }): Promise<X3ToolResult<X3Record[]>> =>
			runTool<X3Record[]>(
				ctx,
				'search_items',
				{ itemCode, description, category, cursor },
				async (client) => {
					const where = buildWhere(
						conditions(
							[FIELD_CODE, 'startsWith', itemCode],
							[FIELD_DESCRIPTION, 'contains', description],
							[FIELD_CATEGORY, 'eq', category]
						)
					);
					return pageResult(ctx, await client.query('item', { where, cursor }));
				}
			)
	});
}
