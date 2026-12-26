/** The user's tables (the database's own sqlite_ and internal tables left out). */
export const TABLES_SQL =
	"SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite!_%' ESCAPE '!' AND name NOT LIKE '!_cf!_%' ESCAPE '!' ORDER BY name";

export type SqlValue = string | number | boolean | null;

/** "my table" -> "my table" quoted for SQLite ("" doubles a quote inside). */
export function quoteIdentifier(name: string): string {
	return `"${name.replace(/"/g, '""')}"`;
}

/**
 * Values the database API accepts for a ? placeholder: strings, numbers,
 * booleans and null. Objects and arrays are stored as JSON text, dates as
 * ISO strings.
 */
export function toSqlValue(value: unknown): SqlValue {
	if (value === undefined || value === null) return null;
	if (typeof value === 'string' || typeof value === 'boolean') return value;
	if (typeof value === 'number') return Number.isFinite(value) ? value : null;
	if (typeof value === 'bigint') return Number(value);
	if (value instanceof Date) return value.toISOString();
	return JSON.stringify(value);
}

/**
 * Reads the Query Parameters field: a JSON array (or an expression that gives
 * one). A single value that is not an array is treated as one parameter.
 */
export function parseQueryParameters(raw: unknown): { values: SqlValue[] } | { error: string } {
	if (raw === undefined || raw === null || raw === '') return { values: [] };
	let parsed: unknown = raw;
	if (typeof raw === 'string') {
		const text = raw.trim();
		if (!text) return { values: [] };
		try {
			parsed = JSON.parse(text) as unknown;
		} catch {
			return { error: 'Query Parameters must be a JSON array, for example ["Ada", 42].' };
		}
	}
	const list = Array.isArray(parsed) ? parsed : [parsed];
	return { values: list.map(toSqlValue) };
}

/** INSERT INTO "table" ("a", "b") VALUES (?, ?) [RETURNING *], with the values in column order. */
export function buildInsert(
	table: string,
	row: Record<string, unknown>,
	options: { returning?: boolean } = {},
): { sql: string; params: SqlValue[] } | { error: string } {
	const name = table.trim();
	if (!name) return { error: 'Table is required.' };
	const columns = Object.keys(row).filter((column) => column.trim() !== '');
	if (columns.length === 0) return { error: 'There are no columns to insert.' };
	const sql =
		`INSERT INTO ${quoteIdentifier(name)} (${columns.map(quoteIdentifier).join(', ')}) ` +
		`VALUES (${columns.map(() => '?').join(', ')})${options.returning ? ' RETURNING *' : ''}`;
	return { sql, params: columns.map((column) => toSqlValue(row[column])) };
}

export interface QueryMeta {
	rows_read?: number;
	rows_written?: number;
	changes?: number;
	last_row_id?: number;
	duration_ms?: number;
}

/**
 * db.myoxypages.com answers one statement as {results: rows[], meta}. Missing
 * pieces become an empty list and an empty meta, never undefined.
 */
export function normalizeQueryResponse(body: unknown): {
	rows: Array<Record<string, unknown>>;
	meta: QueryMeta;
} {
	const obj =
		body && typeof body === 'object' && !Array.isArray(body)
			? (body as Record<string, unknown>)
			: {};
	const rows = Array.isArray(obj.results)
		? (obj.results.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) as Array<
				Record<string, unknown>
			>)
		: [];
	const meta = obj.meta && typeof obj.meta === 'object' ? (obj.meta as QueryMeta) : {};
	return { rows, meta };
}

/**
 * POST /v1/databases/:id/query on api.oxypages.com (account API key) answers
 * {ok, ms, results: [{rows, truncated, rowsRead, rowsWritten, changes}]}, one
 * entry per statement. Mapped to the same {rows, meta} as the access-key API:
 * the rows of every statement in order, the counts added up.
 */
export function normalizeAccountQueryResponse(body: unknown): {
	rows: Array<Record<string, unknown>>;
	meta: QueryMeta & { statements?: number; truncated?: boolean };
} {
	const obj =
		body && typeof body === 'object' && !Array.isArray(body)
			? (body as Record<string, unknown>)
			: {};
	const results = Array.isArray(obj.results)
		? (obj.results.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) as Array<
				Record<string, unknown>
			>)
		: [];
	const rows: Array<Record<string, unknown>> = [];
	const meta: QueryMeta & { statements?: number; truncated?: boolean } = {};
	const add = (field: 'rows_read' | 'rows_written' | 'changes', value: unknown) => {
		if (typeof value === 'number' && Number.isFinite(value))
			meta[field] = (meta[field] ?? 0) + value;
	};
	for (const result of results) {
		if (Array.isArray(result.rows)) {
			for (const row of result.rows) {
				if (row && typeof row === 'object' && !Array.isArray(row))
					rows.push(row as Record<string, unknown>);
			}
		}
		add('rows_read', result.rowsRead);
		add('rows_written', result.rowsWritten);
		add('changes', result.changes);
		if (result.truncated === true) meta.truncated = true;
	}
	if (typeof obj.ms === 'number') meta.duration_ms = obj.ms;
	if (results.length > 1) meta.statements = results.length;
	return { rows, meta };
}
