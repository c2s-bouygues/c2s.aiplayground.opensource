/**
 * GLPI 11 native forms (Assistance > Forms), read through the legacy REST API.
 *
 * The agent uses them as a guide: it lists the forms the user may answer, reads a form's
 * questions, asks them to the user, then creates the ticket with the answers. The form
 * itself is never submitted through the API.
 *
 * Access: the API session is a shared service account, so the form access controls are
 * evaluated here for the calling user, following GLPI's FormAccessControlManager: a form
 * needs at least one active control that grants access. Only the allow list can grant
 * (users / "all users" / groups — with their parent groups — / profiles); a direct-access
 * link needs a token the agent does not have. Any read failure hides the form (fail closed).
 * Approximation: GLPI checks the session's ACTIVE profile, here any profile of the user.
 */

import { htmlToText } from './html';
import { GlpiApiError, type GlpiClient } from './glpi-client';
import type { PluginLogger } from '../../../src/types';

const FORM = 'Glpi\\Form\\Form';
const SECTION = 'Glpi\\Form\\Section';
const QUESTION = 'Glpi\\Form\\Question';
const ACCESS_CONTROL = 'Glpi\\Form\\AccessControl\\FormAccessControl';
const ALLOW_LIST = 'Glpi\\Form\\AccessControl\\ControlType\\AllowList';
/** AbstractRightsDropdown::ALL_USERS */
const ALL_USERS = 'all';

interface RawForm {
	id: number | string;
	name?: string;
	header?: unknown;
	description?: unknown;
	is_active?: number | string;
	is_deleted?: number | string;
	is_draft?: number | string;
	forms_categories_id?: unknown;
}

interface RawSection {
	id: number | string;
	name?: string;
	description?: unknown;
	rank?: number | string;
}

interface RawQuestion {
	id: number | string;
	name?: string;
	type?: string;
	is_mandatory?: number | string;
	description?: unknown;
	default_value?: unknown;
	extra_data?: unknown;
	vertical_rank?: number | string;
	horizontal_rank?: number | string | null;
}

interface RawAccessControl {
	strategy?: string;
	config?: unknown;
	is_active?: number | string;
}

export interface FormSummary {
	id: number;
	name: string;
	category?: string;
	description?: string;
}

export interface FormQuestion {
	name: string;
	type: string;
	mandatory: boolean;
	description?: string;
	options?: string[];
	defaultValue?: unknown;
}

export interface FormDetails extends FormSummary {
	sections: Array<{ name?: string; description?: string; questions: FormQuestion[] }>;
}

function parseJson(value: unknown): unknown {
	if (typeof value !== 'string') return value ?? undefined;
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	for (const candidate of [trimmed, decodeJsonEntities(trimmed)]) {
		try {
			return JSON.parse(candidate);
		} catch {
			// try the next spelling
		}
	}
	return undefined;
}

/** JSON columns may come back HTML-entity-encoded (`&quot;`). */
function decodeJsonEntities(value: string): string {
	return value.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
}

function ids(value: unknown): Array<number | string> {
	return Array.isArray(value) ? value.map((v) => (typeof v === 'string' && v !== ALL_USERS ? Number(v) : v)) : [];
}

/** `Glpi\Form\QuestionType\QuestionTypeShortText` → `ShortText` */
function questionTypeName(type: string | undefined): string {
	const last = (type ?? '').split('\\').pop() ?? '';
	return last.replace(/^QuestionType/, '') || 'Unknown';
}

export class GlpiForms {
	constructor(
		private readonly client: GlpiClient,
		private readonly logger: PluginLogger
	) {}

	/** Active, published forms the user identified by `userEmail` may answer. */
	async listForms(userEmail?: string): Promise<FormSummary[]> {
		const subject = await this.resolveSubject(userEmail);
		if (!subject) return [];

		const forms = await this.client.get<RawForm[]>(
			`/apirest.php/${encode(FORM)}?expand_dropdowns=true&range=0-499`
		);

		const candidates = (Array.isArray(forms) ? forms : []).filter(isPublished);
		const allowed = await Promise.all(candidates.map((f) => this.canAnswer(Number(f.id), subject)));

		return candidates
			.filter((_, i) => allowed[i])
			.map((f) => ({
				id: Number(f.id),
				name: String(f.name ?? ''),
				category: optionalText(f.forms_categories_id),
				description: optionalText(f.description) ?? optionalText(f.header)
			}))
			.sort((a, b) => a.name.localeCompare(b.name));
	}

	/** One form with its ordered sections and questions; null when not accessible. */
	async getForm(formId: number, userEmail?: string): Promise<FormDetails | null> {
		const subject = await this.resolveSubject(userEmail);
		if (!subject) return null;

		let form: RawForm;
		try {
			form = await this.client.get<RawForm>(
				`/apirest.php/${encode(FORM)}/${formId}?expand_dropdowns=true`
			);
		} catch (error) {
			if (error instanceof GlpiApiError && (error.status === 404 || error.status === 400)) {
				return null;
			}
			throw error;
		}
		if (!isPublished(form) || !(await this.canAnswer(formId, subject))) {
			return null;
		}

		const sections = (await this.client.getSubItems<RawSection>(FORM, formId, SECTION)).sort(
			(a, b) => Number(a.rank ?? 0) - Number(b.rank ?? 0)
		);

		const sectionDetails = await Promise.all(
			sections.map(async (section) => {
				const questions = (
					await this.client.getSubItems<RawQuestion>(SECTION, Number(section.id), QUESTION)
				).sort(
					(a, b) =>
						Number(a.vertical_rank ?? 0) - Number(b.vertical_rank ?? 0) ||
						Number(a.horizontal_rank ?? 0) - Number(b.horizontal_rank ?? 0)
				);
				return {
					name: optionalText(section.name),
					description: optionalText(section.description),
					questions: questions.map(toQuestion)
				};
			})
		);

		return {
			id: Number(form.id),
			name: String(form.name ?? ''),
			category: optionalText(form.forms_categories_id),
			description: optionalText(form.description) ?? optionalText(form.header),
			sections: sectionDetails
		};
	}

	/** The user's GLPI id, groups (with ancestors) and profiles. */
	private async resolveSubject(
		userEmail?: string
	): Promise<{ userId: number; groupIds: Set<number>; profileIds: Set<number> } | null> {
		if (!userEmail) {
			this.logger.warn('GLPI forms requested without userEmail');
			return null;
		}
		const userId = await this.client.getUserByEmail(userEmail);
		if (!userId) {
			this.logger.warn('No GLPI user found for email', { userEmail });
			return null;
		}

		const [groupLinks, profileLinks] = await Promise.all([
			this.rawSubItems<{ groups_id?: number | string }>('User', userId, 'Group_User'),
			this.rawSubItems<{ profiles_id?: number | string }>('User', userId, 'Profile_User')
		]);

		const groupIds = new Set<number>();
		for (const link of groupLinks) {
			const groupId = Number(link.groups_id);
			if (!groupId) continue;
			groupIds.add(groupId);
			for (const ancestor of await this.groupAncestors(groupId)) groupIds.add(ancestor);
		}
		const profileIds = new Set(profileLinks.map((p) => Number(p.profiles_id)).filter(Boolean));

		return { userId, groupIds, profileIds };
	}

	/** Sub-items with raw ids (no expand_dropdowns): we compare ids, not names. */
	private async rawSubItems<T>(itemtype: string, id: number, sub: string): Promise<T[]> {
		try {
			const rows = await this.client.get<T[]>(
				`/apirest.php/${encode(itemtype)}/${id}/${encode(sub)}?range=0-199`
			);
			return Array.isArray(rows) ? rows : [];
		} catch (error) {
			this.logger.warn(`GLPI ${sub} of ${itemtype} not readable`, {
				id,
				status: error instanceof GlpiApiError ? error.status : undefined
			});
			return [];
		}
	}

	private async groupAncestors(groupId: number): Promise<number[]> {
		try {
			const group = await this.client.get<{ ancestors_cache?: unknown }>(
				`/apirest.php/Group/${groupId}`
			);
			const ancestors = parseJson(group.ancestors_cache);
			if (Array.isArray(ancestors)) return ancestors.map(Number).filter(Boolean);
			if (ancestors && typeof ancestors === 'object') {
				return Object.keys(ancestors).map(Number).filter(Boolean);
			}
			return [];
		} catch {
			return [];
		}
	}

	private async canAnswer(
		formId: number,
		subject: { userId: number; groupIds: Set<number>; profileIds: Set<number> }
	): Promise<boolean> {
		let controls: RawAccessControl[];
		try {
			controls = await this.client.getSubItems<RawAccessControl>(FORM, formId, ACCESS_CONTROL);
		} catch (error) {
			this.logger.warn('GLPI form access controls not readable, form hidden', {
				formId,
				status: error instanceof GlpiApiError ? error.status : undefined
			});
			return false;
		}

		const active = controls.filter((c) => Number(c.is_active) === 1);
		return active.some((control) => {
			if (control.strategy !== ALLOW_LIST) return false;
			const config = parseJson(control.config) as
				| { user_ids?: unknown; group_ids?: unknown; profile_ids?: unknown }
				| undefined;
			if (!config) return false;
			const users = ids(config.user_ids);
			return (
				users.includes(ALL_USERS) ||
				users.includes(subject.userId) ||
				ids(config.group_ids).some((g) => subject.groupIds.has(Number(g))) ||
				ids(config.profile_ids).some((p) => subject.profileIds.has(Number(p)))
			);
		});
	}
}

function encode(itemtype: string): string {
	return itemtype.replace(/\\/g, '%5C');
}

function isPublished(form: RawForm): boolean {
	return (
		Number(form.is_active) === 1 && !Number(form.is_deleted) && !Number(form.is_draft ?? 0)
	);
}

function optionalText(value: unknown): string | undefined {
	if (value === null || value === undefined) return undefined;
	const text = htmlToText(value);
	return text && text !== '0' ? text : undefined;
}

function toQuestion(question: RawQuestion): FormQuestion {
	const extra = parseJson(question.extra_data) as { options?: unknown } | undefined;
	const options =
		extra && extra.options && typeof extra.options === 'object'
			? Object.values(extra.options as Record<string, unknown>)
					.map((o) => htmlToText(o))
					.filter(Boolean)
			: undefined;
	const defaultValue = parseJson(question.default_value) ?? optionalText(question.default_value);

	return {
		name: htmlToText(question.name),
		type: questionTypeName(question.type),
		mandatory: Number(question.is_mandatory) === 1,
		description: optionalText(question.description),
		...(options && options.length > 0 && { options }),
		...(defaultValue !== undefined && defaultValue !== '' && { defaultValue })
	};
}
