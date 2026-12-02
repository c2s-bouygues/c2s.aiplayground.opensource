/**
 * GLPI stores rich text (ticket content, followups, solutions) as HTML — entity-encoded
 * (`&lt;p&gt;`) by older versions, raw by newer ones. The model gets plain text.
 */

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	eacute: 'é',
	egrave: 'è',
	ecirc: 'ê',
	agrave: 'à',
	acirc: 'â',
	ccedil: 'ç',
	ocirc: 'ô',
	ucirc: 'û',
	ugrave: 'ù',
	icirc: 'î',
	iuml: 'ï',
	euml: 'ë',
	laquo: '«',
	raquo: '»',
	rsquo: '’',
	lsquo: '‘',
	hellip: '…',
	euro: '€'
};

function decodeEntities(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
		if (code[0] === '#') {
			const value =
				code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
			return Number.isFinite(value) ? String.fromCodePoint(value) : match;
		}
		return NAMED_ENTITIES[code.toLowerCase()] ?? match;
	});
}

/** Convert GLPI rich text to readable plain text (paragraphs and list items kept as lines). */
export function htmlToText(value: unknown): string {
	if (value === null || value === undefined) return '';
	let html = String(value);
	// Entity-encoded HTML: decode once so the tags become real tags
	if (/&lt;\/?[a-z]/i.test(html)) {
		html = decodeEntities(html);
	}
	const text = html
		.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
		.replace(/<\s*br\s*\/?>/gi, '\n')
		.replace(/<\s*li[^>]*>/gi, '\n- ')
		.replace(/<\s*\/\s*(p|div|h[1-6]|tr|ul|ol|table|blockquote)\s*>/gi, '\n')
		.replace(/<[^>]+>/g, '');
	return decodeEntities(text)
		.replace(/[ \t ]+/g, ' ')
		.replace(/ *\n */g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Escape plain text for GLPI rich-text fields, keeping line breaks as paragraphs. */
export function textToHtml(text: string): string {
	const escape = (s: string) =>
		s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	return text
		.split(/\n{2,}/)
		.map((paragraph) => `<p>${escape(paragraph).replace(/\n/g, '<br>')}</p>`)
		.join('');
}
