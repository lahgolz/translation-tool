import type { Page } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { HistoryIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { EditorVersion } from '#source_items/lib/editor_version';
import type { TranslationFilters } from '#source_items/validators/translations';

import { Button } from '~/components/ui/button';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { EDITOR_MUTATION_OPTIONS } from '~/lib/source-items/editor-navigation';

import { HistoryVersionRow, type HistoryVersion } from './history-version-row';

type History = { versions: HistoryVersion[]; page: number; hasMore: boolean };

export function HistoryPanel({
	projectId,
	itemId,
	language,
	filters,
	version,
	canEdit,
	disabled,
	onStart,
	onFinish,
	onSuccess,
}: {
	projectId: number;
	itemId: number;
	language: string;
	filters: TranslationFilters;
	version: EditorVersion;
	canEdit: boolean;
	disabled: boolean;
	onStart: () => void;
	onFinish: () => void;
	onSuccess: (page: Page) => void;
}) {
	const [page, setPage] = useState(1);
	const [data, setData] = useState<History | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [attempt, setAttempt] = useState(0);

	const base = `/projects/${projectId}/keys/${itemId}/translations/${encodeURIComponent(language)}/history`;

	useEffect(() => {
		const controller = new AbortController();

		async function load() {
			try {
				const response = await fetch(`${base}?page=${page}&attempt=${attempt}`, {
					headers: { Accept: 'application/json' },
					signal: controller.signal,
				});

				if (response.ok) {
					const result = (await response.json()) as History;

					if (!controller.signal.aborted) {
						setData(result);
					}
				} else if (!controller.signal.aborted) {
					setError('Could not load history. Try again.');
				}
			} catch {
				if (!controller.signal.aborted) {
					setError('Could not load history. Try again.');
				}
			}

			if (!controller.signal.aborted) {
				setLoading(false);
			}
		}

		void load();

		return () => controller.abort();
	}, [page, base, attempt]);

	const reload = (nextPage: number, nextAttempt = attempt) => {
		setLoading(true);
		setError(null);
		setPage(nextPage);
		setAttempt(nextAttempt);
	};

	const restore = (entry: HistoryVersion) => {
		const qs = new URLSearchParams(filters);

		router.post(`${base}/${entry.id}/restore?${qs}`, version, {
			...EDITOR_MUTATION_OPTIONS,
			onStart,
			onFinish,
			onSuccess,
		});
	};

	return (
		<section className="mx-auto flex max-w-2xl min-w-0 flex-col gap-4" aria-label="History">
			{loading && <output className="text-muted-foreground text-sm">Loading history...</output>}

			{error && (
				<div role="alert">
					{error}{' '}
					<Button type="button" variant="outline" onClick={() => reload(page, attempt + 1)}>
						Retry
					</Button>
				</div>
			)}

			{!loading && !error && data?.versions.length === 0 && (
				<Empty className="border p-6">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HistoryIcon aria-hidden="true" />
						</EmptyMedia>
						<EmptyTitle>No history yet.</EmptyTitle>
					</EmptyHeader>
				</Empty>
			)}

			{data && (data.hasMore || page > 1) && (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={loading || page <= 1}
						onClick={() => reload(page - 1)}
					>
						Previous
					</Button>

					<output className="text-muted-foreground text-xs">Page {page}</output>

					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={loading || !data.hasMore}
						onClick={() => reload(page + 1)}
					>
						Next
					</Button>
				</div>
			)}

			{!loading && !error && data && data.versions.length > 0 && (
				<div className="divide-y rounded-lg border">
					{data.versions.map((entry) => (
						<HistoryVersionRow
							key={entry.id}
							entry={entry}
							language={language}
							canRestore={canEdit && entry.canRestoreState}
							disabled={disabled}
							onRestore={() => restore(entry)}
						/>
					))}
				</div>
			)}
		</section>
	);
}
