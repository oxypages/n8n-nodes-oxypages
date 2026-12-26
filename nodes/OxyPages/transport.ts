import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, sleep } from 'n8n-workflow';

import { describeApiError, isRefusal, parseBody, retryDelayMs } from './shared/errors';

export interface OxyResponse {
	statusCode: number;
	headers: IDataObject;
	body: unknown;
}

/**
 * Every call goes through here: the credential adds `Authorization: Bearer ...`,
 * HTTP errors are not thrown by n8n but read here, so a plan limit, a rate limit
 * or a paused database reaches the workflow as a NodeApiError carrying the
 * server's own sentence (and the upgrade link or Retry-After when there is one).
 */
export async function oxyRequest(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	credentialType: string,
	options: IHttpRequestOptions,
	itemIndex?: number,
): Promise<OxyResponse> {
	let response: { statusCode: number; headers: IDataObject; body: unknown };
	for (let attempt = 0; ; attempt++) {
		response = (await this.helpers.httpRequestWithAuthentication.call(this, credentialType, {
			...options,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		})) as { statusCode: number; headers: IDataObject; body: unknown };
		// A short burst limit (several items in a row with one access key): wait as asked, then retry.
		const wait = retryDelayMs(
			Number(response.statusCode ?? 0),
			response.body,
			response.headers,
			attempt,
		);
		if (wait === null) break;
		await sleep(wait);
	}

	const statusCode = Number(response.statusCode ?? 0);
	const headers = (response.headers ?? {}) as IDataObject;
	const expectsBinary = options.encoding === 'arraybuffer';
	if (isRefusal(statusCode, expectsBinary && statusCode < 400 ? null : response.body)) {
		const details = describeApiError(statusCode, response.body, headers);
		const parsed = parseBody(response.body);
		const errorResponse: JsonObject =
			parsed && !Array.isArray(parsed) ? (parsed as JsonObject) : { message: details.message };
		throw new NodeApiError(this.getNode(), errorResponse, {
			message: details.message,
			description: details.description,
			httpCode: details.httpCode,
			...(itemIndex !== undefined ? { itemIndex } : {}),
		});
	}
	return {
		statusCode,
		headers,
		body: expectsBinary ? response.body : (parseBody(response.body) ?? response.body),
	};
}
