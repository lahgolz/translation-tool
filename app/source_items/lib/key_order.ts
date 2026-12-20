export type EditorKeyPosition = { namespace: string; keyName: string };

const CURSOR_FIELD_COUNT = 2;

export function encodeEditorKeyPosition({ namespace, keyName }: EditorKeyPosition) {
	return JSON.stringify([namespace, keyName]);
}

export function decodeEditorKeyPosition(cursor: string): EditorKeyPosition | null {
	try {
		const parts: unknown = JSON.parse(cursor);

		if (
			Array.isArray(parts) &&
			parts.length === CURSOR_FIELD_COUNT &&
			typeof parts[0] === 'string' &&
			typeof parts[1] === 'string'
		) {
			return { namespace: parts[0], keyName: parts[1] };
		}
	} catch {
		return null;
	}

	return null;
}

const utf8 = new TextEncoder();

export function compareKeyText(a: string, b: string) {
	if (a === b) {
		return 0;
	}

	const left = utf8.encode(a);
	const right = utf8.encode(b);

	const firstDifference = left.subarray(0, right.length).findIndex((byte, index) => byte !== right[index]);

	return firstDifference === -1 ? left.length - right.length : left[firstDifference] - right[firstDifference];
}
