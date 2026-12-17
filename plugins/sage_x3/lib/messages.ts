/**
 * Localized user-facing messages for the Sage X3 tools (fr/en; other locales get French,
 * the plugin's default locale).
 */

import type { Locale } from '../../../src/types';

type Messages = { fr: string; en: string };

export const MSG_NOT_CONNECTED: Messages = {
	fr: 'Sage X3 non connecté. Clique sur « Connecter » dans la catégorie Sage X3 du sélecteur d\'outils.',
	en: 'Sage X3 not connected. Click "Connect" in the Sage X3 category of the tool selector.'
};

export const MSG_AUTH_REJECTED: Messages = {
	fr: "Sage X3 a refusé l'authentification de l'utilisateur. Reconnecte-toi à Sage X3 ; si le problème persiste, contacte l'administrateur.",
	en: "Sage X3 rejected the user's authentication. Reconnect to Sage X3; if the problem persists, contact the administrator."
};

export const MSG_INSUFFICIENT_RIGHTS: Messages = {
	fr: "L'utilisateur n'a pas les droits Sage X3 nécessaires pour consulter cette donnée.",
	en: 'The user does not have the Sage X3 permissions required to read this data.'
};

export const MSG_TIMEOUT: Messages = {
	fr: "Sage X3 n'a pas répondu dans le délai de {seconds} s.",
	en: 'Sage X3 did not answer within {seconds} s.'
};

export const MSG_ERROR: Messages = {
	fr: 'Erreur Sage X3 : {message}',
	en: 'Sage X3 error: {message}'
};

export const MSG_INVALID_KEY: Messages = {
	fr: 'Identifiant invalide : « {key} ».',
	en: 'Invalid identifier: "{key}".'
};

export const MSG_INVALID_CRITERION: Messages = {
	fr: 'Critère de recherche invalide : « {value} ».',
	en: 'Invalid search criterion: "{value}".'
};

export const MSG_INVALID_CURSOR: Messages = {
	fr: "Curseur invalide : utilise la valeur « cursor » renvoyée par l'appel précédent, sans la modifier.",
	en: 'Invalid cursor: use the "cursor" value returned by the previous call, unchanged.'
};

export const MSG_ROWS_RETURNED: Messages = {
	fr: '{count} ligne(s) renvoyée(s).',
	en: '{count} row(s) returned.'
};

export const MSG_MORE_ROWS: Messages = {
	fr: "{count} ligne(s) renvoyée(s) ; d'autres existent. Rappelle l'outil avec les mêmes critères et le paramètre « cursor » pour la suite.",
	en: '{count} row(s) returned; more exist. Call the tool again with the same criteria and the "cursor" parameter for the next page.'
};

export const MSG_NO_ROWS: Messages = {
	fr: 'Aucune donnée ne correspond à ces critères dans Sage X3.',
	en: 'No data matches these criteria in Sage X3.'
};

export const MSG_RECORD_FOUND: Messages = {
	fr: '{noun} {id} : fiche trouvée.',
	en: '{noun} {id}: record found.'
};

export const MSG_RECORD_NOT_FOUND: Messages = {
	fr: '{noun} {id} : introuvable dans Sage X3.',
	en: '{noun} {id}: not found in Sage X3.'
};

export function msg(
	map: Messages,
	locale: Locale | undefined,
	params?: Record<string, string | number>
): string {
	let template = locale === 'en' ? map.en : map.fr;
	for (const [key, value] of Object.entries(params ?? {})) {
		template = template.split(`{${key}}`).join(String(value));
	}
	return template;
}
