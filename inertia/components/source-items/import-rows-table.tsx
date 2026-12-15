import { cn } from 'cn';
import { CheckIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

import { ImportTextDiff } from '~/components/source-items/import-text-diff';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import type { ImportDecision, ImportPreviewRow } from '~/lib/source-items/import-request';
import { qualifiedKeyName } from '~/lib/source-items/key-identity';
import { translationStateLabel } from '~/lib/source-items/translation-state';

const CONFLICT_LABELS: Record<string, string> = {
	source_changed: 'Source text changed',
	reviewed_changed: 'Reviewed translation changed',
	inactive: 'Inactive key',
};

const PAGE_SIZE = 200;

const DECISION_BUTTONS = [
	{
		choice: 'overwrite',
		Icon: CheckIcon,
		label: 'Overwrite',
		className:
			'border-green-600/40 text-green-700 hover:bg-green-600/10 hover:text-green-700 aria-pressed:border-green-600 aria-pressed:bg-green-600 aria-pressed:hover:bg-green-600/90 aria-pressed:hover:text-white dark:text-green-400',
	},
	{
		choice: 'skip',
		Icon: XIcon,
		label: 'Skip',
		className:
			'border-red-600/40 text-red-700 hover:bg-red-600/10 hover:text-red-700 aria-pressed:border-red-600 aria-pressed:bg-red-600 aria-pressed:hover:bg-red-600/90 aria-pressed:hover:text-white dark:text-red-400',
	},
] as const;

type Props = {
	rows: ImportPreviewRow[];
	decisions?: Partial<Record<string, ImportDecision>>;
	onDecide?: (entry: string, decision: ImportDecision) => void;
	disabled?: boolean;
};

export function ImportRowsTable({ rows, decisions, onDecide, disabled }: Props) {
	const [page, setPage] = useState(0);

	const lastPage = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1);
	const currentPage = Math.min(page, lastPage);
	const start = currentPage * PAGE_SIZE;

	return (
		<>
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead className="w-48">Key</TableHead>
						<TableHead>Language</TableHead>
						<TableHead>Diff</TableHead>
						<TableHead>Details</TableHead>
						{onDecide && <TableHead>Decision</TableHead>}
					</TableRow>
				</TableHeader>

				<TableBody>
					{rows.slice(start, start + PAGE_SIZE).map((row) => {
						const label = qualifiedKeyName(row);
						const decision = decisions?.[row.id];

						return (
							<TableRow key={row.id}>
								<TableCell className="align-top font-medium whitespace-normal">
									{row.namespace && <span className="text-muted-foreground">{row.namespace} / </span>}
									{row.keyName}
									{row.newKey && (
										<Badge variant="secondary" className="ml-1">
											New key
										</Badge>
									)}
								</TableCell>

								<TableCell className="align-top">
									{row.language}
									{row.isSource && <span className="text-muted-foreground"> (source)</span>}
								</TableCell>

								<TableCell className="align-top whitespace-normal">
									<ImportTextDiff before={row.before} after={row.after} />
									{row.stateBefore && (
										<span className="text-muted-foreground block text-xs">
											{translationStateLabel(row.stateBefore)}
										</span>
									)}
								</TableCell>

								<TableCell className="text-muted-foreground align-top text-xs whitespace-normal">
									{row.conflict && <span className="block">{CONFLICT_LABELS[row.conflict]}</span>}
									{row.reason && <span className="block">{row.reason}</span>}
									{row.invalidates.length > 0 && (
										<span className="block">
											Marks outdated:{' '}
											{row.invalidates
												.map((item) =>
													item.finalState
														? `${item.language} (${translationStateLabel(item.state)} → Outdated → ${translationStateLabel(item.finalState)})`
														: `${item.language} (${translationStateLabel(item.state)})`,
												)
												.join(', ')}
										</span>
									)}
								</TableCell>

								{onDecide && (
									<TableCell className="align-top">
										<fieldset className="flex gap-1" disabled={disabled}>
											<legend className="sr-only">
												Decision for {label} in {row.language}
											</legend>

											{DECISION_BUTTONS.map(({ choice, Icon, label: choiceLabel, className }) => {
												const isUnavailable = choice === 'overwrite' && row.conflict === 'inactive';
												const isSelected = decision === choice;

												return (
													<Button
														key={choice}
														type="button"
														variant="outline"
														size="icon-sm"
														aria-label={choiceLabel}
														aria-pressed={isSelected}
														title={choiceLabel}
														disabled={isUnavailable}
														onClick={() => onDecide(row.id, choice)}
														className={cn(className, isSelected && 'text-white')}
													>
														<Icon />
													</Button>
												);
											})}
										</fieldset>
									</TableCell>
								)}
							</TableRow>
						);
					})}
				</TableBody>
			</Table>

			{rows.length > PAGE_SIZE && (
				<nav className="mt-2 flex flex-wrap items-center justify-end gap-2" aria-label="Preview pages">
					<output className="text-muted-foreground text-sm">
						Showing {start + 1}/{Math.min(start + PAGE_SIZE, rows.length)} of {rows.length} entries
					</output>

					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={currentPage === 0 || disabled}
						onClick={() => setPage(currentPage - 1)}
					>
						Previous page
					</Button>

					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={currentPage === lastPage || disabled}
						onClick={() => setPage(currentPage + 1)}
					>
						Next page
					</Button>
				</nav>
			)}
		</>
	);
}
