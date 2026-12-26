import { randomBytes } from 'crypto';

/** One binary input, as n8n describes it (no bytes needed to plan the deploy). */
export interface DeployInput {
	fileName?: string;
	mimeType?: string;
}

/** A file in the planned upload: either one of the inputs (by index) or generated text. */
export interface DeployEntry {
	path: string;
	inputIndex?: number;
	content?: string;
	contentType: string;
}

export type DeployPlan =
	| { kind: 'zip'; inputIndex: number; notes: string[] }
	| { kind: 'files'; entries: DeployEntry[]; notes: string[] }
	| { kind: 'error'; message: string; description?: string };

const ZIP_MIME = new Set(['application/zip', 'application/x-zip-compressed', 'application/x-zip']);

const EXT_MIME: Record<string, string> = {
	html: 'text/html',
	htm: 'text/html',
	css: 'text/css',
	js: 'text/javascript',
	mjs: 'text/javascript',
	json: 'application/json',
	txt: 'text/plain',
	svg: 'image/svg+xml',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	ico: 'image/x-icon',
	pdf: 'application/pdf',
	mp3: 'audio/mpeg',
	wav: 'audio/wav',
	ogg: 'audio/ogg',
	m4a: 'audio/mp4',
	mp4: 'video/mp4',
	webm: 'video/webm',
	zip: 'application/zip',
};

const MIME_EXT: Record<string, string> = {
	'text/html': 'html',
	'application/pdf': 'pdf',
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/gif': 'gif',
	'image/webp': 'webp',
	'image/svg+xml': 'svg',
	'application/zip': 'zip',
	'text/css': 'css',
	'text/plain': 'txt',
};

function extensionOf(name: string): string {
	const dot = name.lastIndexOf('.');
	return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

/** The MIME type to send for a file: n8n's own when it has one, else from the extension. */
export function contentTypeFor(fileName: string, mimeType?: string): string {
	const given = (mimeType ?? '').split(';')[0].trim().toLowerCase();
	if (given && given !== 'application/octet-stream') return given;
	return EXT_MIME[extensionOf(fileName)] ?? 'application/octet-stream';
}

export function isZip(input: DeployInput): boolean {
	const mime = (input.mimeType ?? '').split(';')[0].trim().toLowerCase();
	return ZIP_MIME.has(mime) || extensionOf(input.fileName ?? '') === 'zip';
}

export function isHtmlPath(path: string): boolean {
	const ext = extensionOf(path);
	return ext === 'html' || ext === 'htm';
}

/**
 * A safe file name inside the website: the base name only (no folders from the
 * input), no leading dots, and a name derived from the MIME type when n8n has none.
 */
export function sitePathFor(input: DeployInput, position: number): string {
	const raw = (input.fileName ?? '').split(/[\\/]/).pop() ?? '';
	const cleaned = stripControlCharacters(raw).replace(/^\.+/, '').trim();
	if (cleaned) return cleaned;
	const mime = (input.mimeType ?? '').split(';')[0].trim().toLowerCase();
	const ext = MIME_EXT[mime] ?? 'bin';
	return ext === 'html' && position === 0 ? 'index.html' : `file-${position + 1}.${ext}`;
}

/** Removes characters below space and DEL (file names from other systems can carry them). */
export function stripControlCharacters(text: string): string {
	let out = '';
	for (const ch of text) {
		const code = ch.charCodeAt(0);
		if (code >= 32 && code !== 127) out += ch;
	}
	return out;
}

export function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/** A relative link to a file of the site, each path segment encoded. */
export function encodePath(path: string): string {
	return path
		.split('/')
		.map((segment) => encodeURIComponent(segment))
		.join('/');
}

/**
 * A small page that shows the uploaded files, for uploads with no HTML page in
 * them (a PDF, an image, a recording). Every website needs an index.html.
 */
export function viewerPage(
	paths: Array<{ path: string; contentType: string }>,
	title: string,
): string {
	const safeTitle = escapeHtml(title);
	const body = paths
		.map(({ path, contentType }) => {
			const href = encodePath(path);
			const name = escapeHtml(path);
			if (contentType.startsWith('image/')) {
				return `<figure><img src="${href}" alt="${name}"><figcaption><a href="${href}" download>${name}</a></figcaption></figure>`;
			}
			if (contentType === 'application/pdf') {
				return `<object data="${href}" type="application/pdf" class="doc"><p><a href="${href}">Open ${name}</a></p></object><p><a href="${href}" download>Download ${name}</a></p>`;
			}
			if (contentType.startsWith('audio/')) {
				return `<figure><audio controls src="${href}"></audio><figcaption><a href="${href}" download>${name}</a></figcaption></figure>`;
			}
			if (contentType.startsWith('video/')) {
				return `<figure><video controls src="${href}"></video><figcaption><a href="${href}" download>${name}</a></figcaption></figure>`;
			}
			return `<p><a href="${href}" download>${name}</a></p>`;
		})
		.join('\n');
	return [
		'<!doctype html>',
		'<html lang="en">',
		'<head>',
		'<meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		`<title>${safeTitle}</title>`,
		'<style>body{margin:0;padding:24px 16px;font-family:system-ui,sans-serif;background:#fafafa;color:#111}main{max-width:960px;margin:0 auto}h1{font-size:1.4rem}img,video{max-width:100%;height:auto}audio{width:100%}.doc{width:100%;height:85vh;border:1px solid #ddd}figure{margin:0 0 24px}a{color:#036b7d}</style>',
		'</head>',
		'<body>',
		'<main>',
		`<h1>${safeTitle}</h1>`,
		body,
		'</main>',
		'</body>',
		'</html>',
		'',
	].join('\n');
}

/**
 * Decides how a set of binary inputs becomes a website.
 *
 *  - one ZIP: sent as is (the API unzips it; it needs index.html at its top)
 *  - HTML and other files: sent as files; a single HTML page that is not called
 *    index.html is renamed, since the home page must be index.html
 *  - no HTML at all (a PDF, an image...): a viewer index.html is added when
 *    addViewerPage is on, else the upload is refused before it is sent
 */
export function planDeploy(
	inputs: DeployInput[],
	options: { addViewerPage: boolean; pageTitle?: string },
): DeployPlan {
	if (inputs.length === 0) return { kind: 'error', message: 'No binary data to deploy.' };

	const zips = inputs.filter(isZip);
	if (zips.length > 0) {
		if (inputs.length > 1) {
			return {
				kind: 'error',
				message: 'Send a ZIP on its own, not together with other files.',
				description:
					'A ZIP replaces the whole website. Put every file inside the ZIP, or send the files without a ZIP.',
			};
		}
		return { kind: 'zip', inputIndex: 0, notes: [] };
	}

	const notes: string[] = [];
	const entries: DeployEntry[] = inputs.map((input, inputIndex) => {
		const path = sitePathFor(input, inputIndex);
		return { path, inputIndex, contentType: contentTypeFor(path, input.mimeType) };
	});

	const seen = new Set<string>();
	for (const entry of entries) {
		const key = entry.path.toLowerCase();
		if (seen.has(key)) {
			return {
				kind: 'error',
				message: `Two files are called ${entry.path}.`,
				description: 'Every file of a website needs its own name. Rename one of them first.',
			};
		}
		seen.add(key);
	}

	const hasIndex = entries.some((e) => e.path.toLowerCase() === 'index.html');
	const htmlEntries = entries.filter((e) => isHtmlPath(e.path));
	if (!hasIndex && htmlEntries.length === 1) {
		notes.push(`${htmlEntries[0].path} was published as index.html, the home page.`);
		htmlEntries[0].path = 'index.html';
	} else if (!hasIndex && htmlEntries.length > 1) {
		return {
			kind: 'error',
			message: 'One of the HTML files must be called index.html.',
			description: `index.html is the page visitors see first. Found: ${htmlEntries.map((e) => e.path).join(', ')}.`,
		};
	} else if (htmlEntries.length === 0) {
		if (!options.addViewerPage) {
			return {
				kind: 'error',
				message: 'There is no HTML page to publish.',
				description:
					'Turn on Add Viewer Page to publish a PDF, an image or other files with a simple page that shows them, or send an HTML file or a ZIP.',
			};
		}
		const title = options.pageTitle?.trim() || entries[0].path;
		entries.unshift({
			path: 'index.html',
			content: viewerPage(entries, title),
			contentType: 'text/html',
		});
		notes.push('A viewer page (index.html) was added to show the files.');
	}

	return { kind: 'files', entries, notes };
}

export interface MultipartPart {
	field: string;
	value?: string;
	fileName?: string;
	contentType?: string;
	data?: Buffer;
}

/** multipart/form-data without a dependency: the API reads it with the standard FormData parser. */
export function buildMultipart(
	parts: MultipartPart[],
	boundary?: string,
): { body: Buffer; contentType: string } {
	const mark = boundary ?? `----n8nOxyPages${randomBytes(12).toString('hex')}`;
	const quote = (s: string) => s.replace(/[\r\n"]/g, (c) => (c === '"' ? '%22' : ' '));
	const chunks: Buffer[] = [];
	for (const part of parts) {
		let head = `--${mark}\r\nContent-Disposition: form-data; name="${quote(part.field)}"`;
		if (part.data !== undefined) {
			head += `; filename="${quote(part.fileName ?? 'file')}"\r\nContent-Type: ${part.contentType ?? 'application/octet-stream'}`;
		}
		head += '\r\n\r\n';
		chunks.push(Buffer.from(head, 'utf8'));
		chunks.push(part.data !== undefined ? part.data : Buffer.from(part.value ?? '', 'utf8'));
		chunks.push(Buffer.from('\r\n', 'utf8'));
	}
	chunks.push(Buffer.from(`--${mark}--\r\n`, 'utf8'));
	return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${mark}` };
}
