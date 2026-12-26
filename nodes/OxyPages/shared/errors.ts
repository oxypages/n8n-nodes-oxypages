import { APP_ORIGIN } from './constants';

export interface ApiErrorDetails {
	message: string;
	description?: string;
	code?: string;
	httpCode: string;
}

type Headers = Record<string, unknown> | undefined;

function header(headers: Headers, name: string): string | undefined {
	if (!headers) return undefined;
	const wanted = name.toLowerCase();
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === wanted && value !== undefined && value !== null) return String(value);
	}
	return undefined;
}

/** Turns a relative dashboard link ("/billing?...") into a full address. */
export function absoluteLink(href: unknown): string | undefined {
	if (typeof href !== 'string' || !href) return undefined;
	if (/^https?:\/\//i.test(href)) return href;
	if (href.startsWith('/')) return `${APP_ORIGIN}${href}`;
	return undefined;
}

/**
 * Parses a response body that may arrive as an object, a JSON string or a Buffer
 * (binary downloads that failed). Anything that is not JSON comes back as null.
 */
export function parseBody(body: unknown): Record<string, unknown> | unknown[] | null {
	if (body === null || body === undefined) return null;
	if (Buffer.isBuffer(body)) return parseBody(body.toString('utf8'));
	if (body instanceof ArrayBuffer) return parseBody(Buffer.from(body).toString('utf8'));
	if (typeof body === 'string') {
		const text = body.trim();
		if (!text) return null;
		try {
			return parseBody(JSON.parse(text) as unknown);
		} catch {
			return null;
		}
	}
	if (typeof body === 'object') return body as Record<string, unknown>;
	return null;
}

/**
 * The refusal OxyPages sent, in words a workflow builder can act on.
 *
 * Two shapes exist:
 *   api.oxypages.com      {ok: false, error: "<sentence>", code?, upgradeHref?}
 *   db. / files. gateways {error: "<code>", message: "<sentence>"}
 * Plan limits and rate limits keep the server's own sentence; the upgrade link
 * and the Retry-After header go into the description.
 */
export function describeApiError(
	statusCode: number,
	rawBody: unknown,
	headers?: Headers,
): ApiErrorDetails {
	const body = parseBody(rawBody);
	const obj = body && !Array.isArray(body) ? body : {};
	let message: string | undefined;
	let code: string | undefined;

	if (typeof obj.message === 'string' && obj.message && typeof obj.error === 'string') {
		// Gateway shape: error is the machine code, message the sentence.
		message = obj.message;
		code = obj.error;
	} else if (typeof obj.error === 'string' && obj.error) {
		message = obj.error;
		if (typeof obj.code === 'string') code = obj.code;
	} else if (typeof obj.message === 'string' && obj.message) {
		message = obj.message;
	}

	if (!message) {
		if (statusCode === 401)
			message = 'The key was not accepted. Check the credential, or create a new key in OxyPages.';
		else if (statusCode === 403)
			message =
				'This key is not allowed to do that, or the file is held or blocked by a safety check.';
		else if (statusCode === 404) message = 'Not found, or this key cannot open it.';
		else if (statusCode === 409)
			message =
				'Not ready yet: a new file is still being checked for safety. Try again in a minute.';
		else if (statusCode === 429) message = 'Too many requests. Wait a moment and try again.';
		else message = `OxyPages answered with HTTP ${statusCode}.`;
	}

	const notes: string[] = [];
	if (code) notes.push(`Code: ${code}.`);
	const upgrade = absoluteLink(obj.upgradeHref) ?? absoluteLink(obj.upgrade_url);
	if (upgrade) notes.push(`Upgrade: ${upgrade}`);
	const retryAfter = header(headers, 'retry-after');
	if (statusCode === 429 && retryAfter) notes.push(`Retry after ${retryAfter} seconds.`);
	const requestId = header(headers, 'x-oxy-request-id');
	if (requestId) notes.push(`Request ID: ${requestId} (include it if you contact support).`);
	if (Array.isArray(obj.problems)) notes.push(`Problems: ${JSON.stringify(obj.problems)}`);

	return {
		message,
		...(notes.length ? { description: notes.join(' ') } : {}),
		...(code ? { code } : {}),
		httpCode: String(statusCode),
	};
}

/** A 2xx answer can still be a refusal on api.oxypages.com ({ok: false}). */
export function isRefusal(statusCode: number, rawBody: unknown): boolean {
	if (statusCode >= 400) return true;
	const body = parseBody(rawBody);
	return !!body && !Array.isArray(body) && body.ok === false;
}

/** Retry a short burst limit at most this many times per request. */
export const MAX_RATE_LIMIT_RETRIES = 3;
/** Only waits this short are taken in-line; anything longer is reported to the workflow. */
const MAX_RETRY_AFTER_SECONDS = 10;

/**
 * How long to wait before trying again, or null to give up. Only a short burst
 * limit ("rate_limited" with a Retry-After of a few seconds, as the database and
 * File Storage APIs send when a workflow loops over many items) is retried. A
 * monthly limit, an hourly API budget or anything else goes straight back.
 */
export function retryDelayMs(
	statusCode: number,
	rawBody: unknown,
	headers: Headers,
	attempt: number,
): number | null {
	if (statusCode !== 429 || attempt >= MAX_RATE_LIMIT_RETRIES) return null;
	const body = parseBody(rawBody);
	const obj = body && !Array.isArray(body) ? body : {};
	const code =
		typeof obj.code === 'string' ? obj.code : typeof obj.error === 'string' ? obj.error : '';
	if (code !== 'rate_limited') return null;
	const seconds = Number(header(headers, 'retry-after'));
	if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_RETRY_AFTER_SECONDS) return null;
	return Math.max(1000, Math.ceil(seconds * 1000));
}
