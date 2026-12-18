export function KeyNamespace({ namespace }: { namespace: string }) {
	if (!namespace) {
		return null;
	}

	return (
		<span className="text-muted-foreground block text-xs wrap-anywhere">
			<span className="sr-only">Namespace: </span>
			{namespace}
		</span>
	);
}
