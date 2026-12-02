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

const TAG_STEPS: [RegExp, string][] = [
	[/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ''],
	[/<\s*br\s*\/?>/gi, '\n'],
	[/<\s*li[^>]*>/gi, '\n- '],
	[/<\s*\/\s*(p|div|h[1-6]|tr|ul|ol|table|blockquote)\s*>/gi, '\n'],
	[/<[^>]*>/g, '']
];

/**
 * Remove the tags, repeated until nothing changes: a single pass lets nested input such
 * as `<scr<script>ipt>` rebuild a tag once the inner one is removed.
 */
function stripTags(html: string): string {
	let previous: string;
	let current = html;
	do {
		previous = current;
		for (const [pattern, replacement] of TAG_STEPS) {
			current = current.replace(pattern, replacement);
		}
	} while (current !== previous);
	return current;
}

/**
 * Decoding the entities after the tags are gone can bring back markup that was text in
 * GLPI (`&lt;script&gt;`). Keep it readable but never parseable as a tag: an HTML tag name
 * must follow `<` immediately, so `< script>` is plain text wherever it is rendered.
 */
function neutralizeMarkup(text: string): string {
	return text.replace(/<(?=[a-z!/?])/gi, '< ');
}

/** Convert GLPI rich text to readable plain text (paragraphs and list items kept as lines). */
export function htmlToText(value: unknown): string {
	if (value === null || value === undefined) return '';
	let html = String(value);
	// Entity-encoded HTML: decode once so the tags become real tags
	if (/&lt;\/?[a-z]/i.test(html)) {
		html = decodeEntities(html);
	}
	return neutralizeMarkup(decodeEntities(stripTags(html)))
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
