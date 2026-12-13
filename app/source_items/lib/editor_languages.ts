export function selectEditorLanguages(activeCodes: string[], requested?: string) {
	const active = new Set(activeCodes);
	const selected = new Set<string>();
	const segments = requested?.split(',') ?? [];

	for (const segment of segments) {
		const code = segment.trim();

		if (active.has(code)) {
			selected.add(code);
		}
	}

	return selected.size > 0 ? [...selected] : activeCodes;
}
