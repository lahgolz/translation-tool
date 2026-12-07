import { useState } from 'react';

import type { ImportDecision, ImportPreview } from '#source_items/types';

import { ImportCounts } from '~/components/source-items/import-counts';
import { ImportRowsTable } from '~/components/source-items/import-rows-table';
import { ImportStepHeading } from '~/components/source-items/import-step-heading';
import { Button } from '~/components/ui/button';

type Props = {
	preview: ImportPreview;
	decisions: Partial<Record<string, ImportDecision>>;
	processing: boolean;
	onDecide: (entry: string, decision: ImportDecision) => void;
	onBack: () => void;
	onRefresh: () => void;
	onApply: () => void;
};

export function ImportPreviewStep({ preview, decisions, processing, onDecide, onBack, onRefresh, onApply }: Props) {
	const [openGroups, setOpenGroups] = useState<Partial<Record<string, boolean>>>({});

	const { rows, counts } = preview;
	const conflictRows = rows.filter((row) => row.conflict);
	const decisionsChanged = conflictRows.some((row) => (decisions[row.id] ?? null) !== row.decision);
	const groups = [
		{ title: 'New', rows: rows.filter((row) => row.outcome === 'create' && !row.conflict) },
		{ title: 'Updated', rows: rows.filter((row) => row.outcome === 'update' && !row.conflict) },
		{ title: 'Unchanged', rows: rows.filter((row) => row.outcome === 'unchanged') },
		{ title: 'Skipped', rows: rows.filter((row) => row.outcome === 'skip' && !row.conflict) },
	].filter((group) => group.rows.length > 0);

	return (
		<section className="flex flex-col gap-4" aria-labelledby="import-step-heading">
			<ImportStepHeading>Review changes</ImportStepHeading>

			{decisionsChanged ? (
				<output className="text-sm">Refresh the preview to update counts before applying your decisions.</output>
			) : (
				<ImportCounts counts={counts} />
			)}

			{preview.errors.length > 0 && (
				<div role="alert" className="flex flex-col gap-1">
					<h3 className="text-destructive font-medium">Errors block this import</h3>
					<ul className="text-destructive ml-4 list-disc text-sm">
						{preview.errors.map((item) => (
							<li key={`${item.file}:${item.message}`}>{item.file ? `${item.file}: ${item.message}` : item.message}</li>
						))}
					</ul>
				</div>
			)}

			{!decisionsChanged && preview.warnings.length > 0 && (
				<div className="flex flex-col gap-1">
					<h3 className="font-medium">Warnings</h3>
					<ul className="text-muted-foreground ml-4 list-disc text-sm">
						{preview.warnings.map((warning) => (
							<li key={warning}>{warning}</li>
						))}
					</ul>
				</div>
			)}

			{conflictRows.length > 0 && (
				<div className="flex flex-col gap-2">
					<h3 className="font-medium">Conflicts ({conflictRows.length})</h3>
					<p className="text-muted-foreground text-sm">
						Use the check to overwrite or the cross to skip each entry. Inactive keys can only be skipped; restore them
						outside import and refresh the preview to update them.
					</p>
					<ImportRowsTable rows={conflictRows} decisions={decisions} disabled={processing} onDecide={onDecide} />
				</div>
			)}

			{groups.map((group) => (
				<details
					key={group.title}
					open={openGroups[group.title] ?? false}
					className="rounded-md border p-2"
					onToggle={(event) => {
						const open = event.currentTarget.open;
						setOpenGroups((current) => ({ ...current, [group.title]: open }));
					}}
				>
					<summary className="focus-visible:ring-ring cursor-pointer rounded-sm font-medium focus-visible:ring-2 focus-visible:outline-none">
						{group.title} ({group.rows.length})
					</summary>

					{openGroups[group.title] && (
						<div className="mt-2">
							<ImportRowsTable rows={group.rows} />
						</div>
					)}
				</details>
			))}

			<div className="flex flex-wrap justify-end gap-2">
				<Button type="button" variant="outline" disabled={processing} onClick={onBack}>
					Back
				</Button>

				<Button type="button" variant="outline" disabled={processing} onClick={onRefresh}>
					{processing ? 'Previewing...' : 'Refresh preview'}
				</Button>

				<Button type="button" disabled={!preview.token || decisionsChanged || processing} onClick={onApply}>
					{processing ? 'Applying...' : 'Apply import'}
				</Button>
			</div>
		</section>
	);
}
