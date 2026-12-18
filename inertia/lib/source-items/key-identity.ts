export function qualifiedKeyName({ keyName, namespace }: { keyName: string; namespace: string }) {
	return namespace ? `${namespace} / ${keyName}` : keyName;
}

export function namespaceLabel(namespace: string) {
	return namespace || 'No namespace';
}
