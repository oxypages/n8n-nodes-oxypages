import { stripControlCharacters } from './deploy';

/**
 * A file key as it goes in the address: each folder level encoded on its own,
 * so "reports/2026 Q1.pdf" -> "reports/2026%20Q1.pdf". Returns an error for
 * keys the File Storage API refuses anyway.
 */
export function encodeFileKey(key: string): { path: string } | { error: string } {
	const trimmed = key.trim();
	if (!trimmed) return { error: 'File Path is required.' };
	if (trimmed.startsWith('/'))
		return { error: 'File Path cannot start with /. Use a path like reports/2026.pdf.' };
	const segments = trimmed.split('/');
	if (segments.some((s) => s === '.' || s === '..')) {
		return { error: 'File Path cannot contain . or .. as a folder name.' };
	}
	if (stripControlCharacters(trimmed) !== trimmed)
		return { error: 'File Path cannot contain control characters.' };
	return { path: segments.map((s) => encodeURIComponent(s)).join('/') };
}

export interface ListedFile {
	type: 'file';
	key: string;
	size: number | null;
	uploaded: string | null;
	etag: string | null;
	contentType: string | null;
	/** Account API key listings only: pending, clean, held, review or blocked. */
	scan?: string;
}

export interface ListedFolder {
	type: 'folder';
	key: string;
}

/**
 * A file listing, mapped to one item per file (and folder). Two shapes:
 *   files.myoxypages.com GET /v1/files          {files, folders, cursor}
 *   api.oxypages.com GET /v1/buckets/:id/files  {objects (with scan), folders, cursor}
 */
export function mapFileList(body: unknown): {
	files: ListedFile[];
	folders: ListedFolder[];
	cursor: string | null;
} {
	const obj =
		body && typeof body === 'object' && !Array.isArray(body)
			? (body as Record<string, unknown>)
			: {};
	const files = Array.isArray(obj.files)
		? obj.files
		: Array.isArray(obj.objects)
			? obj.objects
			: [];
	const folders = Array.isArray(obj.folders) ? obj.folders : [];
	return {
		files: files
			.filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
			.map((f) => ({
				type: 'file' as const,
				key: String(f.key ?? ''),
				size: typeof f.size === 'number' ? f.size : null,
				uploaded: typeof f.uploaded === 'string' ? f.uploaded : null,
				etag: typeof f.etag === 'string' ? f.etag : null,
				contentType:
					typeof f.content_type === 'string'
						? f.content_type
						: typeof f.contentType === 'string'
							? f.contentType
							: null,
				...(typeof f.scan === 'string' ? { scan: f.scan } : {}),
			})),
		folders: folders
			.filter((f): f is string => typeof f === 'string')
			.map((key) => ({ type: 'folder' as const, key })),
		cursor: typeof obj.cursor === 'string' && obj.cursor ? obj.cursor : null,
	};
}

function headerValue(headers: Record<string, unknown>, name: string): string | null {
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === name && value !== undefined && value !== null) return String(value);
	}
	return null;
}

/** HEAD /v1/files/<key> -> the file's details from its headers. */
export function fileDetailsFromHeaders(key: string, headers: Record<string, unknown>) {
	const length = headerValue(headers, 'content-length');
	const size = length === null ? null : Number(length);
	return {
		key,
		size: size !== null && Number.isFinite(size) ? size : null,
		contentType: headerValue(headers, 'content-type'),
		etag: headerValue(headers, 'etag'),
		lastModified: headerValue(headers, 'last-modified'),
	};
}

/** The file name for a download: the last part of the key. */
export function fileNameFromKey(key: string): string {
	const parts = key.split('/').filter(Boolean);
	return parts[parts.length - 1] ?? 'file';
}
