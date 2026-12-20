import type { ImportCounts as Counts } from '~/lib/source-items/import-request';

type Props = { counts: Counts; includeConflicts?: boolean };

export function ImportCounts({ counts, includeConflicts = true }: Props) {
	const items = [
		{ label: 'Keys created', value: counts.keysCreated },
		{ label: 'Values created', value: counts.valuesCreated },
		{ label: 'Values updated', value: counts.valuesUpdated },
		{ label: 'Unchanged', value: counts.unchanged },
		{ label: 'Skipped', value: counts.skipped },
		...(includeConflicts ? [{ label: 'Unresolved conflicts', value: counts.conflicts }] : []),
		{ label: 'Review invalidations', value: counts.invalidations },
	];

	return (
		<dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" aria-label="Import counts">
			{items.map((item) => (
				<div key={item.label} className="rounded-md border p-2">
					<dt className="text-muted-foreground text-xs">{item.label}</dt>
					<dd className="text-lg font-medium">{item.value}</dd>
				</div>
			))}
		</dl>
	);
}
