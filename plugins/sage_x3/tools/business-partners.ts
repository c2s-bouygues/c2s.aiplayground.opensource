/**
 * sage_x3_search_business_partners / sage_x3_get_business_partner — business partners
 * (customers, suppliers…), read from Sage X3 under the calling user's own permissions.
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import { createDetailTool } from '../lib/detail-tool';
import type { X3ToolResult } from '../lib/envelope';
import { CURSOR_PROPERTY, pageResult, runTool } from '../lib/shared';
import { buildWhere, conditions } from '../lib/where';
import type { X3Record } from '../lib/x3-client';

interface SearchBusinessPartnersParams {
	code?: string;
	name?: string;
	cursor?: string;
}

// Standard Sage X3 field names of the business partner record.
const FIELD_CODE = 'BPRNUM';
const FIELD_NAME = 'BPRNAM';

export function createSearchBusinessPartnersTool(ctx: PluginContext) {
	return tool({
		description:
			'Searches business partners (customers, suppliers and other third parties) in Sage X3. All criteria are optional and combined with AND. Returns one page of business partners; when "truncated" is true, call again with the same criteria and the returned "cursor" to get the next page. Use the returned code with the business partner detail tool to read a full record. When nothing matches, the answer says so (reason "no_data"): never invent a business partner.',
		inputSchema: jsonSchema<SearchBusinessPartnersParams>({
			type: 'object',
			properties: {
				code: {
					type: 'string',
					description: 'Beginning of the business partner code (prefix match).'
				},
				name: {
					type: 'string',
					description: 'Text contained in the company name.'
				},
				cursor: CURSOR_PROPERTY
			}
		}),
		execute: async ({ code, name, cursor }): Promise<X3ToolResult<X3Record[]>> =>
			runTool<X3Record[]>(
				ctx,
				'search_business_partners',
				{ code, name, cursor },
				async (client) => {
					const where = buildWhere(
						conditions([FIELD_CODE, 'startsWith', code], [FIELD_NAME, 'contains', name])
					);
					return pageResult(ctx, await client.query('businessPartner', { where, cursor }));
				}
			)
	});
}

export function createGetBusinessPartnerTool(ctx: PluginContext) {
	return createDetailTool(ctx, {
		kind: 'businessPartner',
		toolId: 'get_business_partner',
		keyParam: 'code',
		keyDescription: 'Exact Sage X3 business partner code.',
		description:
			'Retrieves one business partner record (customer, supplier or other third party) from Sage X3 by its exact code. Use the business partner search tool first when the exact code is unknown.',
		noun: { fr: 'Tiers', en: 'Business partner' }
	});
}
