import { diffWordsWithSpace } from 'diff';
import { memo } from 'react';

const MAX_EDIT_LENGTH = 200;
const DIFF_TIMEOUT_MS = 10;

type Props = { before: string | null; after: string };

export const ImportTextDiff = memo(function ImportTextDiff({ before, after }: Props) {
	const previous = before ?? '';

	if (previous === after) {
		return after === '' ? (
			<span className="text-muted-foreground italic">(empty)</span>
		) : (
			<span className="whitespace-pre-wrap">{after}</span>
		);
	}

	const parts = diffWordsWithSpace(previous, after, { maxEditLength: MAX_EDIT_LENGTH, timeout: DIFF_TIMEOUT_MS }) ?? [
		{ value: previous, removed: true, added: false },
		{ value: after, added: true, removed: false },
	];

	const changes = [];
	let offset = 0;

	for (const part of parts) {
		if (part.added) {
			changes.push(
				<ins key={offset} className="rounded-sm bg-green-500/20 text-green-800 no-underline dark:text-green-300">
					{part.value}
				</ins>,
			);
		} else if (part.removed) {
			changes.push(
				<del key={offset} className="rounded-sm bg-red-500/20 text-red-800 dark:text-red-300">
					{part.value}
				</del>,
			);
		} else {
			changes.push(<span key={offset}>{part.value}</span>);
		}

		offset += part.value.length;
	}

	return <span className="whitespace-pre-wrap">{changes}</span>;
});
