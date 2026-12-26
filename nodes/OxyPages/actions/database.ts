import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { usesAccountApiKey, limitList, listOf } from '../shared/account';
import {
	API_BASE_URL,
	API_CREDENTIAL,
	DATABASE_BASE_URL,
	DATABASE_CREDENTIAL,
} from '../shared/constants';
import {
	buildInsert,
	normalizeAccountQueryResponse,
	normalizeQueryResponse,
	parseQueryParameters,
	TABLES_SQL,
	type SqlValue,
} from '../shared/sql';
import { oxyRequest } from '../transport';

function databaseIdOf(ctx: IExecuteFunctions, i: number): string {
	const id = String(ctx.getNodeParameter('databaseId', i, '', { extractValue: true }) ?? '').trim();
	if (!id) throw new NodeOperationError(ctx.getNode(), 'Choose a database.', { itemIndex: i });
	return id;
}

/**
 * One SQL statement. With an access key it goes to db.myoxypages.com (the key
 * picks the database); with the account API key to api.oxypages.com for the
 * database chosen in the node. Both answers come back as {rows, meta}.
 */
async function runQuery(ctx: IExecuteFunctions, i: number, sql: string, params: SqlValue[]) {
	if (usesAccountApiKey(ctx.getNodeParameter('authentication', i, ''))) {
		const id = databaseIdOf(ctx, i);
		const { body } = await oxyRequest.call(
			ctx,
			API_CREDENTIAL,
			{
				baseURL: API_BASE_URL,
				url: `/v1/databases/${encodeURIComponent(id)}/query`,
				method: 'POST',
				json: true,
				body: { sql, params },
			},
			i,
		);
		return normalizeAccountQueryResponse(body);
	}
	const { body } = await oxyRequest.call(
		ctx,
		DATABASE_CREDENTIAL,
		{
			baseURL: DATABASE_BASE_URL,
			url: '/v1/query',
			method: 'POST',
			json: true,
			body: { sql, params },
		},
		i,
	);
	return normalizeQueryResponse(body);
}

export async function executeDatabase(
	this: IExecuteFunctions,
	operation: string,
	i: number,
): Promise<INodeExecutionData[]> {
	if (operation === 'executeQuery') {
		const sql = String(this.getNodeParameter('query', i, '') ?? '').trim();
		if (!sql) throw new NodeOperationError(this.getNode(), 'Query is empty.', { itemIndex: i });
		const parsed = parseQueryParameters(this.getNodeParameter('queryParameters', i, '[]'));
		if ('error' in parsed)
			throw new NodeOperationError(this.getNode(), parsed.error, { itemIndex: i });
		const options = this.getNodeParameter('queryOptions', i, {}) as IDataObject;
		const { rows, meta } = await runQuery(this, i, sql, parsed.values);
		if (options.splitRows === false) {
			return [
				{
					json: { rows: rows as IDataObject[], ...(meta as IDataObject) },
					pairedItem: { item: i },
				},
			];
		}
		// A statement that returns no rows (UPDATE, CREATE TABLE...) still says what it did.
		if (rows.length === 0)
			return [{ json: { success: true, ...(meta as IDataObject) }, pairedItem: { item: i } }];
		return rows.map((row) => ({ json: row as IDataObject, pairedItem: { item: i } }));
	}

	if (operation === 'getAll') {
		if (!usesAccountApiKey(this.getNodeParameter('authentication', i, ''))) {
			throw new NodeOperationError(
				this.getNode(),
				'Get Many lists the databases of your account: set Authentication to Account API Key.',
				{ itemIndex: i },
			);
		}
		const { body } = await oxyRequest.call(
			this,
			API_CREDENTIAL,
			{ baseURL: API_BASE_URL, url: '/v1/databases', method: 'GET', json: true },
			i,
		);
		const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
		const limit = this.getNodeParameter('limit', i, 50) as number;
		return limitList(listOf(body, 'databases'), returnAll, limit).map((database) => ({
			json: database as IDataObject,
			pairedItem: { item: i },
		}));
	}

	if (operation === 'getTables') {
		const { rows } = await runQuery(this, i, TABLES_SQL, []);
		return rows.map((row) => ({ json: row as IDataObject, pairedItem: { item: i } }));
	}

	if (operation === 'insert') {
		const table = String(this.getNodeParameter('table', i, '') ?? '');
		const dataMode = this.getNodeParameter('dataMode', i, 'autoMapInputData') as string;
		const options = this.getNodeParameter('insertOptions', i, {}) as IDataObject;
		let row: Record<string, unknown> = {};
		if (dataMode === 'defineBelow') {
			const columns = this.getNodeParameter('columns.column', i, []) as Array<{
				name?: string;
				value?: unknown;
			}>;
			for (const column of columns) {
				const name = String(column.name ?? '').trim();
				if (name) row[name] = column.value;
			}
		} else {
			const skip = new Set(
				String(options.skipColumns ?? '')
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean),
			);
			row = Object.fromEntries(
				Object.entries(this.getInputData()[i].json).filter(([key]) => !skip.has(key)),
			);
		}
		const returning = options.returnRow !== false;
		const insert = buildInsert(table, row, { returning });
		if ('error' in insert)
			throw new NodeOperationError(this.getNode(), insert.error, { itemIndex: i });
		const { rows, meta } = await runQuery(this, i, insert.sql, insert.params);
		if (returning && rows.length > 0) {
			return rows.map((r) => ({ json: r as IDataObject, pairedItem: { item: i } }));
		}
		return [{ json: { success: true, ...(meta as IDataObject) }, pairedItem: { item: i } }];
	}

	throw new NodeOperationError(this.getNode(), `The operation "${operation}" is not supported.`, {
		itemIndex: i,
	});
}
