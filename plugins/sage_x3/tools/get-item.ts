/**
 * sage_x3_get_item — one item (product) record, read from Sage X3 under the calling
 * user's own permissions.
 */

import type { PluginContext } from '../../../src/types';
import { createDetailTool } from '../lib/detail-tool';

export function createGetItemTool(ctx: PluginContext) {
	return createDetailTool(ctx, {
		kind: 'item',
		toolId: 'get_item',
		keyParam: 'itemCode',
		keyDescription: 'Exact Sage X3 item code (e.g. "BMS001").',
		description:
			'Retrieves one item (product) record from Sage X3 by its exact item code. Use the item search tool first when the exact code is unknown.',
		noun: { fr: 'Article', en: 'Item' }
	});
}
