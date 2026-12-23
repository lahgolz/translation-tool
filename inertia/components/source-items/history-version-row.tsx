import { diffWordsWithSpace } from 'diff';
import { ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import { translationStateLabel } from '~/lib/source-items/translation-state';

const PREVIEW_LENGTH = 120;

export type HistoryVersion = {
	canRestoreState: boolean;
	id: number;
	versionNumber: number;
	textBefore: string | null;
	textAfter: string;
	stateBefore: string | null;
	stateAfter: string;
	actor: string | null;
	changeSource: string;
	reason: string | null;
	importEventId: number | null;
	createdAt: string | null;
};

function stateChange(entry: HistoryVersion) {
	if (entry.stateBefore === null || entry.stateBefore === entry.stateAfter) return null;

	return `${translationStateLabel(entry.stateBefore)} → ${translationStateLabel(entry.stateAfter)}`;
}

export function HistoryVersionRow({
	entry,
	language,
	canRestore,
	disabled,
	onRestore,
}: {
	entry: HistoryVersion;
	language: string;
	canRestore: boolean;
	disabled: boolean;
	onRestore: () => void;
}) {
	const [expanded, setExpanded] = useState(false);

	const transition = stateChange(entry);
	const hasTextChanged = entry.textBefore !== entry.textAfter;
	const isStatePreview = !hasTextChanged && transition !== null;
	const preview = isStatePreview ? transition : entry.textAfter;
	const previewBoundary = new Intl.Segmenter().segment(preview).containing(PREVIEW_LENGTH);
	const previewText = previewBoundary ? `${preview.slice(0, previewBoundary.index)}…` : preview;
	const diff = expanded ? diffWordsWithSpace(entry.textBefore ?? '', entry.textAfter) : [];

	return (
		<Collapsible render={<article />} open={expanded} onOpenChange={setExpanded}>
			<div className="flex min-w-0 items-start gap-1 p-2">
				<CollapsibleTrigger className="hover:bg-muted/50 focus-visible:outline-ring flex min-w-0 flex-1 items-start gap-2 rounded-md p-1.5 text-left focus-visible:outline-2">
					<ChevronRightIcon
						className="text-muted-foreground mt-0.5 size-4 shrink-0 in-aria-expanded:rotate-90"
						aria-hidden="true"
					/>
					<span className="flex min-w-0 flex-1 flex-col gap-0.5">
						<span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
							<span className="text-sm font-medium">Version {entry.versionNumber}</span>
							<span className="text-muted-foreground text-xs wrap-anywhere">{entry.actor ?? 'System / unknown'}</span>

							{entry.createdAt && (
								<time className="text-muted-foreground text-xs" dateTime={entry.createdAt}>
									{new Date(entry.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
								</time>
							)}
						</span>

						{!expanded && (
							<span
								className="text-muted-foreground truncate text-sm"
								lang={isStatePreview || !previewText ? 'en' : language}
								dir="auto"
							>
								{previewText || 'Empty translation'}
							</span>
						)}
					</span>
				</CollapsibleTrigger>

				{canRestore && (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={disabled}
						onClick={onRestore}
						aria-label={`Restore version ${entry.versionNumber}`}
					>
						Restore
					</Button>
				)}
			</div>

			<CollapsibleContent className="flex flex-col gap-2 px-4 pb-3 pl-9">
				{transition && <p className="text-muted-foreground text-xs">{transition}</p>}

				{entry.reason && <p className="text-muted-foreground text-xs wrap-anywhere">{entry.reason}</p>}

				<p
					className="bg-muted/50 rounded-md p-2.5 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap"
					aria-label="Text changes"
				>
					<span lang={language} dir="auto">
						{diff.map((part, index, parts) => {
							const key = `${parts.slice(0, index).reduce((length, previous) => length + previous.value.length, 0)}-${part.value}`;

							if (part.added) {
								return (
									<ins key={key} className="bg-muted underline decoration-2 underline-offset-2">
										<span lang="en" className="sr-only">
											Added:{' '}
										</span>
										{part.value}
									</ins>
								);
							}

							if (part.removed) {
								return (
									<del key={key} className="text-destructive">
										<span lang="en" className="sr-only">
											Removed:{' '}
										</span>
										{part.value}
									</del>
								);
							}

							return <span key={key}>{part.value}</span>;
						})}
					</span>

					{expanded && diff.length === 0 && 'Empty translation'}
				</p>
			</CollapsibleContent>
		</Collapsible>
	);
}
