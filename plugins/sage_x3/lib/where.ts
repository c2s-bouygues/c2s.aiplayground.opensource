/**
 * Builder for the `where` clause of a Sage X3 query.
 *
 * The model never writes a clause: tools expose typed criteria, and this module is the only
 * place where they become a clause. Field names come from the plugin's own code, values are
 * always quoted here.
 */

/** How a value is written in the clause: quoted text, `@YYYY-MM-DD@` date, or bare integer. */
export type X3ValueType = 'string' | 'date' | 'number';

export interface X3Condition {
	field: string;
	/** `startsWith` and `contains` apply to text only. */
	op: 'eq' | 'ge' | 'le' | 'startsWith' | 'contains';
	value: string;
	type?: X3ValueType;
}

const FIELD_PATTERN = /^[A-Za-z][A-Za-z0-9_.]*$/;

/** A value that cannot be safely quoted into a clause. */
export class X3InvalidCriterionError extends Error {
	constructor(public readonly value: string) {
		super(`Invalid search value: "${value}"`);
		this.name = 'X3InvalidCriterionError';
	}
}

function quote(value: string): string {
	if (/[\u0000-\u001f]/.test(value) || value.length > 200) throw new X3InvalidCriterionError(value);
	// A quote inside a literal is written twice.
	return `'${value.replace(/'/g, "''")}'`;
}

function literal(value: string, type: X3ValueType): string {
	if (type === 'date') {
		// A real calendar date, not just the right shape.
		const date = new Date(`${value}T00:00:00Z`);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime())) {
			throw new X3InvalidCriterionError(value);
		}
		if (date.toISOString().slice(0, 10) !== value) throw new X3InvalidCriterionError(value);
		return `@${value}@`;
	}
	if (type === 'number') {
		if (!/^\d{1,15}$/.test(value)) throw new X3InvalidCriterionError(value);
		return value;
	}
	return quote(value);
}

function render(condition: X3Condition): string {
	if (!FIELD_PATTERN.test(condition.field)) {
		throw new Error(`Invalid Sage X3 field name: "${condition.field}"`);
	}
	const value = condition.value.trim();
	switch (condition.op) {
		case 'startsWith':
		case 'contains': {
			// `%` and `_` are wildcards of `like`: the caller's text must not carry its own.
			if (/[%_]/.test(value)) throw new X3InvalidCriterionError(condition.value);
			const pattern = condition.op === 'contains' ? `%${value}%` : `${value}%`;
			return `(${condition.field} like ${quote(pattern)})`;
		}
		default:
			return `(${condition.field} ${condition.op} ${literal(value, condition.type ?? 'string')})`;
	}
}

/** All conditions combined with `and`; undefined when there is none. */
export function buildWhere(conditions: X3Condition[]): string | undefined {
	if (conditions.length === 0) return undefined;
	return conditions.map(render).join(' and ');
}

/** Turn optional typed criteria into conditions, skipping the absent or blank ones. */
export function conditions(
	...entries: Array<
		[field: string, op: X3Condition['op'], value: string | undefined, type?: X3ValueType]
	>
): X3Condition[] {
	const result: X3Condition[] = [];
	for (const [field, op, value, type] of entries) {
		if (typeof value !== 'string' || value.trim().length === 0) continue;
		result.push({ field, op, value, type });
	}
	return result;
}
