export async function postFileRequest(url: string, body: FormData | string) {
	const token = document.cookie
		.split(';')
		.map((cookie) => cookie.trim())
		.find((cookie) => cookie.startsWith('XSRF-TOKEN='))
		?.slice('XSRF-TOKEN='.length);

	return fetch(url, {
		method: 'POST',
		credentials: 'same-origin',
		headers: {
			Accept: 'application/json',
			...(typeof body === 'string' && { 'Content-Type': 'application/json' }),
			...(token && { 'X-XSRF-TOKEN': token }),
		},
		body,
	});
}

export function asRecord(value: unknown): Record<string, unknown> | null {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

export async function readJsonResponse(response: Response) {
	try {
		return asRecord(await response.json());
	} catch {
		return null;
	}
}

export function fieldErrors(data: Record<string, unknown> | null) {
	const errors: unknown[] = Array.isArray(data?.errors) ? data.errors : [];

	return Object.fromEntries(
		errors.flatMap((value) => {
			const error = asRecord(value);

			return typeof error?.field === 'string' && typeof error.message === 'string'
				? [[error.field.split('.', 1)[0], error.message]]
				: [];
		}),
	) as Record<string, string>;
}
