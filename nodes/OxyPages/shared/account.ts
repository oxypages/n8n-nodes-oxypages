/**
 * Request building and answer mapping for the account API key routes on
 * api.oxypages.com (the REST twins of the MCP tools, 2026-12-11). Pure
 * functions, so the unit tests can check them without n8n.
 */

/**
 * The Authentication parameter: apiKey (the account API key; always for Project
 * and Domain), or databaseAccessKey / fileStorageAccessKey, the defaults of the
 * Database and File Storage resources, so workflows made before 0.2.0 (no value
 * stored) keep their access key.
 */
export function usesAccountApiKey(value: unknown): boolean {
	return value === 'apiKey';
}

/** The Update Fields collection of Project > Update. */
export interface ProjectUpdateFields {
	name?: unknown;
	subdomain?: unknown;
	password?: unknown;
	removePassword?: unknown;
	spaMode?: unknown;
	notFoundHome?: unknown;
	badge?: unknown;
}

/**
 * PATCH /v1/sites/:id body. Only what is set is sent. Changing the subdomain or
 * removing the password needs confirm: true; it is sent when the I Confirm
 * toggle is on, and without it the API answers confirm_required, which the node
 * relays as it is.
 */
export function buildProjectUpdate(
	fields: ProjectUpdateFields,
	confirm: boolean,
): { body: Record<string, unknown> } | { error: string } {
	const body: Record<string, unknown> = {};
	if (fields.name !== undefined) {
		const name = String(fields.name ?? '').trim();
		if (!name) return { error: 'Name is empty. Remove the field to keep the current name.' };
		body.name = name;
	}
	if (fields.subdomain !== undefined) {
		const subdomain = String(fields.subdomain ?? '')
			.trim()
			.toLowerCase();
		if (!subdomain)
			return { error: 'Subdomain is empty. Remove the field to keep the current one.' };
		body.subdomain = subdomain;
	}
	const hasPassword = fields.password !== undefined && String(fields.password ?? '') !== '';
	if (fields.password !== undefined && !hasPassword)
		return { error: 'Password is empty. Remove the field, or turn on Remove Password instead.' };
	if (hasPassword && fields.removePassword === true)
		return { error: 'Set a new password or remove the password, not both.' };
	if (hasPassword) body.password = String(fields.password);
	if (fields.removePassword === true) body.password = null;
	if (typeof fields.spaMode === 'boolean') body.spa_mode = fields.spaMode;
	if (typeof fields.notFoundHome === 'boolean') body.not_found_home = fields.notFoundHome;
	if (typeof fields.badge === 'boolean') body.badge = fields.badge;
	if (Object.keys(body).length === 0) return { error: 'Add at least one field to change.' };
	if (confirm) body.confirm = true;
	return { body };
}

/** A domain as typed by a person: trimmed, without a scheme or a path. */
export function cleanDomain(raw: unknown): string {
	return String(raw ?? '')
		.trim()
		.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
		.replace(/[/?#].*$/, '')
		.replace(/\.$/, '')
		.toLowerCase();
}

/** The first `limit` entries of a list (all of them when returnAll). */
export function limitList<T>(list: T[], returnAll: boolean, limit: number): T[] {
	if (returnAll) return list;
	const n = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : list.length;
	return list.slice(0, n);
}

/** body[field] when it is a list of objects, else []. */
export function listOf(body: unknown, field: string): Array<Record<string, unknown>> {
	const obj =
		body && typeof body === 'object' && !Array.isArray(body)
			? (body as Record<string, unknown>)
			: {};
	const list = obj[field];
	return Array.isArray(list)
		? (list.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) as Array<
				Record<string, unknown>
			>)
		: [];
}

/** POST /v1/buckets/:id/files takes up to 5 MB, sent as base64. */
export const INLINE_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

/** Seconds a download link may last (the API's own bounds). */
export const LINK_MIN_SECONDS = 60;
export const LINK_MAX_SECONDS = 604800;
