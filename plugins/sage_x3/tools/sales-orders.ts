/**
 * sage_x3_list_sales_orders / sage_x3_get_sales_order — sales orders, read from Sage X3
 * under the calling user's own permissions.
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import { createDetailTool } from '../lib/detail-tool';
import type { X3ToolResult } from '../lib/envelope';
import { CURSOR_PROPERTY, pageResult, runTool } from '../lib/shared';
import { buildWhere, conditions } from '../lib/where';
import type { X3Record } from '../lib/x3-client';

interface ListSalesOrdersParams {
	customerCode?: string;
	site?: string;
	orderDateFrom?: string;
	orderDateTo?: string;
	status?: 'open' | 'closed';
	cursor?: string;
}

// Standard Sage X3 field names of the sales order header.
const FIELD_CUSTOMER = 'BPCORD';
const FIELD_SITE = 'SALFCY';
const FIELD_ORDER_DATE = 'ORDDAT';
const FIELD_STATUS = 'ORDSTA';

// Standard values of the order status local menu.
const STATUS_CODES: Record<NonNullable<ListSalesOrdersParams['status']>, string> = {
	open: '1',
	closed: '2'
};

export function createListSalesOrdersTool(ctx: PluginContext) {
	return tool({
		description:
			'Lists sales orders from Sage X3. All criteria are optional and combined with AND; the sales site is an optional filter. Returns one page of orders; when "truncated" is true the list is partial: call again with the same criteria and the returned "cursor" to get the next page, and never present a partial list as complete. Use the returned order number with the sales order detail tool to read the lines of an order. When nothing matches, the answer says so (reason "no_data"): never invent an order.',
		inputSchema: jsonSchema<ListSalesOrdersParams>({
			type: 'object',
			properties: {
				customerCode: { type: 'string', description: 'Exact code of the ordering customer.' },
				site: { type: 'string', description: 'Exact code of the sales site.' },
				orderDateFrom: {
					type: 'string',
					description: 'Earliest order date, inclusive, as YYYY-MM-DD.'
				},
				orderDateTo: {
					type: 'string',
					description: 'Latest order date, inclusive, as YYYY-MM-DD.'
				},
				status: {
					type: 'string',
					enum: ['open', 'closed'],
					description: 'Order status. Omit to get orders of every status.'
				},
				cursor: CURSOR_PROPERTY
			}
		}),
		execute: async ({
			customerCode,
			site,
			orderDateFrom,
			orderDateTo,
			status,
			cursor
		}): Promise<X3ToolResult<X3Record[]>> =>
			runTool<X3Record[]>(
				ctx,
				'list_sales_orders',
				{ customerCode, site, orderDateFrom, orderDateTo, status, cursor },
				async (client) => {
					const where = buildWhere(
						conditions(
							[FIELD_CUSTOMER, 'eq', customerCode],
							[FIELD_SITE, 'eq', site],
							[FIELD_ORDER_DATE, 'ge', orderDateFrom, 'date'],
							[FIELD_ORDER_DATE, 'le', orderDateTo, 'date'],
							[FIELD_STATUS, 'eq', status ? STATUS_CODES[status] : undefined, 'number']
						)
					);
					return pageResult(
						ctx,
						await client.query('salesOrder', { where, cursor, site: site?.trim() || undefined })
					);
				}
			)
	});
}

export function createGetSalesOrderTool(ctx: PluginContext) {
	return createDetailTool(ctx, {
		kind: 'salesOrder',
		toolId: 'get_sales_order',
		keyParam: 'orderNumber',
		keyDescription: 'Exact Sage X3 sales order number.',
		description:
			'Retrieves one sales order from Sage X3 by its exact order number: header and order lines. Use the sales order list tool first when the exact number is unknown.',
		noun: { fr: 'Commande de vente', en: 'Sales order' }
	});
}
