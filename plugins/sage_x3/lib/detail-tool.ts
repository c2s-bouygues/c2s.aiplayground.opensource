/**
 * Factory for the "read one record by its key" tools (item, business partner, sales order).
 *
 * They all behave the same way: read the record, separate the site-specific custom fields
 * from the standard ones, attach the labels Sage X3 provides, and wrap it in the shared
 * envelope. Only the object, the wording and the input parameter differ.
 */

import { tool, jsonSchema } from 'ai';
import type { PluginContext } from '../../../src/types';
import type { X3ObjectKind } from './config';
import { noDataResult, okResult, type X3ToolResult } from './envelope';
import { MSG_RECORD_FOUND, MSG_RECORD_NOT_FOUND, msg } from './messages';
import { runTool } from './shared';
import type { X3Labels, X3Record } from './x3-client';

/** One custom (site-specific) field of a record. */
interface CustomField {
	name: string;
	/** Human-readable label, when Sage X3 provides one. */
	label?: string;
	value: unknown;
}

export interface RecordData {
	/** Standard fields of the record, by Sage X3 field name (nested lines included). */
	fields: X3Record;
	/** Fields added by the site (Sage reserves the X, Y and Z prefixes for them). */
	customFields: CustomField[];
	/** Labels of the standard fields, when Sage X3 provides them. */
	labels?: X3Labels;
}

// Sage X3 reserves field names starting with X, Y or Z for site-specific developments.
const CUSTOM_FIELD_PATTERN = /^[XYZ]/i;

function toRecordData(record: X3Record, labels: X3Labels | null): RecordData {
	const fields: X3Record = {};
	const customFields: CustomField[] = [];
	const fieldLabels: X3Labels = {};
	for (const [name, value] of Object.entries(record)) {
		const label = labels?.[name];
		if (CUSTOM_FIELD_PATTERN.test(name)) {
			customFields.push(label ? { name, label, value } : { name, value });
		} else {
			fields[name] = value;
			if (label) fieldLabels[name] = label;
		}
	}
	const data: RecordData = { fields, customFields };
	if (Object.keys(fieldLabels).length > 0) data.labels = fieldLabels;
	return data;
}

export interface DetailToolSpec {
	kind: X3ObjectKind;
	/** Tool id, as declared in the manifest (used in the log line). */
	toolId: string;
	/** Name of the single input parameter holding the record key. */
	keyParam: string;
	keyDescription: string;
	/** What the tool reads, completed by the shared explanation of the answer. */
	description: string;
	/** Name of the object in user-facing messages. */
	noun: { fr: string; en: string };
}

const ANSWER_DESCRIPTION =
	' Returns the standard fields of the record (`fields`, with their `labels` when available), the site-specific custom fields (`customFields`, each with its label when available) and the source of the data. The answer states explicitly when no such record exists (reason "no_data") or when the user lacks the permissions (reason "insufficient_rights"): never invent values in either case.';

export function createDetailTool(ctx: PluginContext, spec: DetailToolSpec) {
	const { locale } = ctx;
	const noun = locale === 'en' ? spec.noun.en : spec.noun.fr;

	return tool({
		description: spec.description + ANSWER_DESCRIPTION,
		inputSchema: jsonSchema<Record<string, string>>({
			type: 'object',
			properties: {
				[spec.keyParam]: { type: 'string', description: spec.keyDescription }
			},
			required: [spec.keyParam]
		}),
		execute: async (params): Promise<X3ToolResult<RecordData>> => {
			const key = String(params[spec.keyParam] ?? '');
			return runTool<RecordData>(ctx, spec.toolId, { [spec.keyParam]: key }, async (client) => {
				const { record, source, diagnoses } = await client.getDetails(spec.kind, key);
				const id = source.id ?? key;
				if (!record) {
					const notFound = msg(MSG_RECORD_NOT_FOUND, locale, { noun, id });
					return noDataResult(
						source,
						diagnoses.length > 0 ? `${notFound} (${diagnoses.join(' | ')})` : notFound
					);
				}
				const labels = await client.getLabels(spec.kind, '$details');
				return okResult(
					toRecordData(record, labels),
					source,
					msg(MSG_RECORD_FOUND, locale, { noun, id })
				);
			});
		}
	});
}
