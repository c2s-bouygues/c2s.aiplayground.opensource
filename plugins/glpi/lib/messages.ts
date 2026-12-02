/**
 * Localized messages and labels for the GLPI tools.
 */

import type { Locale } from '../../../src/types';
import type { GlpiToolResult } from './types';

type Messages = Record<Locale, string>;

export const MSG_NOT_CONFIGURED: Messages = {
	fr: "GLPI n'est pas configuré. Contactez l'administrateur.",
	en: 'GLPI is not configured. Contact the administrator.',
	es: 'GLPI no está configurado. Contacte al administrador.',
	zh: 'GLPI 未配置。请联系管理员。',
	de: 'GLPI ist nicht konfiguriert. Kontaktieren Sie den Administrator.',
	it: "GLPI non è configurato. Contatta l'amministratore.",
	pt: 'O GLPI não está configurado. Contacte o administrador.'
};

export const MSG_ERROR: Messages = {
	fr: 'Erreur GLPI: {message}',
	en: 'GLPI Error: {message}',
	es: 'Error GLPI: {message}',
	zh: 'GLPI 错误：{message}',
	de: 'GLPI-Fehler: {message}',
	it: 'Errore GLPI: {message}',
	pt: 'Erro GLPI: {message}'
};

export const MSG_TICKET_CREATED: Messages = {
	fr: 'Ticket #{id} créé: "{name}"',
	en: 'Ticket #{id} created: "{name}"',
	es: 'Ticket #{id} creado: "{name}"',
	zh: '工单 #{id} 已创建："{name}"',
	de: 'Ticket #{id} erstellt: "{name}"',
	it: 'Ticket #{id} creato: "{name}"',
	pt: 'Ticket #{id} criado: "{name}"'
};

export const MSG_TICKETS_FOUND: Messages = {
	fr: '{count} ticket(s) trouvé(s).',
	en: '{count} ticket(s) found.',
	es: '{count} ticket(s) encontrado(s).',
	zh: '找到 {count} 个工单。',
	de: '{count} Ticket(s) gefunden.',
	it: '{count} ticket trovato/i.',
	pt: '{count} ticket(s) encontrado(s).'
};

export const MSG_NO_TICKETS_FOUND: Messages = {
	fr: 'Aucun ticket trouvé.',
	en: 'No tickets found.',
	es: 'No se encontraron tickets.',
	zh: '未找到工单。',
	de: 'Keine Tickets gefunden.',
	it: 'Nessun ticket trovato.',
	pt: 'Nenhum ticket encontrado.'
};

export const MSG_TICKET_RETRIEVED: Messages = {
	fr: 'Ticket #{id}: "{name}"',
	en: 'Ticket #{id}: "{name}"',
	es: 'Ticket #{id}: "{name}"',
	zh: '工单 #{id}："{name}"',
	de: 'Ticket #{id}: "{name}"',
	it: 'Ticket #{id}: "{name}"',
	pt: 'Ticket #{id}: "{name}"'
};

export const MSG_TICKET_NOT_FOUND: Messages = {
	fr: 'Ticket #{id} introuvable.',
	en: 'Ticket #{id} not found.',
	es: 'Ticket #{id} no encontrado.',
	zh: '未找到工单 #{id}。',
	de: 'Ticket #{id} nicht gefunden.',
	it: 'Ticket #{id} non trovato.',
	pt: 'Ticket #{id} não encontrado.'
};

export const MSG_FOLLOWUP_ADDED: Messages = {
	fr: 'Commentaire ajouté au ticket #{id}.',
	en: 'Comment added to ticket #{id}.',
	es: 'Comentario añadido al ticket #{id}.',
	zh: '已向工单 #{id} 添加评论。',
	de: 'Kommentar zu Ticket #{id} hinzugefügt.',
	it: 'Commento aggiunto al ticket #{id}.',
	pt: 'Comentário adicionado ao ticket #{id}.'
};

export const MSG_TICKET_CLOSED: Messages = {
	fr: "Le ticket #{id} est clos : il n'accepte plus de commentaire. Crée un nouveau ticket si le problème persiste.",
	en: 'Ticket #{id} is closed and no longer accepts comments. Create a new ticket if the problem persists.',
	es: 'El ticket #{id} está cerrado y ya no acepta comentarios. Crea un nuevo ticket si el problema persiste.',
	zh: '工单 #{id} 已关闭，不再接受评论。如果问题仍然存在，请创建新工单。',
	de: 'Ticket #{id} ist geschlossen und nimmt keine Kommentare mehr an. Erstelle ein neues Ticket, falls das Problem weiterhin besteht.',
	it: 'Il ticket #{id} è chiuso e non accetta più commenti. Crea un nuovo ticket se il problema persiste.',
	pt: 'O ticket #{id} está fechado e já não aceita comentários. Crie um novo ticket se o problema persistir.'
};

export const MSG_FORMS_FOUND: Messages = {
	fr: '{count} formulaire(s) disponible(s).',
	en: '{count} form(s) available.',
	es: '{count} formulario(s) disponible(s).',
	zh: '有 {count} 个可用表单。',
	de: '{count} Formular(e) verfügbar.',
	it: '{count} modulo/i disponibile/i.',
	pt: '{count} formulário(s) disponível(eis).'
};

export const MSG_NO_FORMS: Messages = {
	fr: 'Aucun formulaire GLPI disponible pour cet utilisateur.',
	en: 'No GLPI form available for this user.',
	es: 'Ningún formulario GLPI disponible para este usuario.',
	zh: '该用户没有可用的 GLPI 表单。',
	de: 'Für diesen Benutzer ist kein GLPI-Formular verfügbar.',
	it: 'Nessun modulo GLPI disponibile per questo utente.',
	pt: 'Nenhum formulário GLPI disponível para este utilizador.'
};

export const MSG_FORM_RETRIEVED: Messages = {
	fr: 'Formulaire "{name}" : {count} question(s).',
	en: 'Form "{name}": {count} question(s).',
	es: 'Formulario "{name}": {count} pregunta(s).',
	zh: '表单 "{name}"：{count} 个问题。',
	de: 'Formular "{name}": {count} Frage(n).',
	it: 'Modulo "{name}": {count} domanda/e.',
	pt: 'Formulário "{name}": {count} pergunta(s).'
};

export const MSG_FORM_NOT_FOUND: Messages = {
	fr: 'Formulaire #{id} introuvable ou non accessible.',
	en: 'Form #{id} not found or not accessible.',
	es: 'Formulario #{id} no encontrado o no accesible.',
	zh: '未找到表单 #{id} 或无权访问。',
	de: 'Formular #{id} nicht gefunden oder nicht zugänglich.',
	it: 'Modulo #{id} non trovato o non accessibile.',
	pt: 'Formulário #{id} não encontrado ou não acessível.'
};

export function msg(
	map: Messages,
	locale: Locale | undefined,
	params?: Record<string, string | number>
): string {
	let template = map[locale ?? 'fr'] ?? map.fr;
	for (const [key, value] of Object.entries(params ?? {})) {
		template = template.split(`{${key}}`).join(String(value));
	}
	return template;
}

export function notConfiguredResult(locale?: Locale): GlpiToolResult {
	return { success: false, message: msg(MSG_NOT_CONFIGURED, locale) };
}

export function errorResult(error: unknown, locale?: Locale): GlpiToolResult {
	const message = error instanceof Error ? error.message : 'Unknown error';
	return { success: false, message: msg(MSG_ERROR, locale, { message }), error: message };
}

type Labels = Record<number, { fr: string; en: string }>;

const STATUS_LABELS: Labels = {
	1: { fr: 'Nouveau', en: 'New' },
	2: { fr: 'En cours (attribué)', en: 'Processing (Assigned)' },
	3: { fr: 'En cours (planifié)', en: 'Processing (Planned)' },
	4: { fr: 'En attente', en: 'Pending' },
	5: { fr: 'Résolu', en: 'Solved' },
	6: { fr: 'Clos', en: 'Closed' }
};

const URGENCY_LABELS: Labels = {
	1: { fr: 'Très basse', en: 'Very Low' },
	2: { fr: 'Basse', en: 'Low' },
	3: { fr: 'Moyenne', en: 'Medium' },
	4: { fr: 'Haute', en: 'High' },
	5: { fr: 'Très haute', en: 'Very High' }
};

const TYPE_LABELS: Labels = {
	1: { fr: 'Incident', en: 'Incident' },
	2: { fr: 'Demande', en: 'Request' }
};

function label(labels: Labels, value: number, locale?: Locale): string {
	const entry = labels[value];
	if (!entry) return `Inconnu (${value})`;
	// Labels exist in fr/en only; every other locale gets the French one (as in the former core tools).
	return locale === 'en' ? entry.en : entry.fr;
}

export const getStatusLabel = (status: number, locale?: Locale) =>
	label(STATUS_LABELS, status, locale);
export const getUrgencyLabel = (urgency: number, locale?: Locale) =>
	label(URGENCY_LABELS, urgency, locale);
export const getTypeLabel = (type: number, locale?: Locale) => label(TYPE_LABELS, type, locale);
