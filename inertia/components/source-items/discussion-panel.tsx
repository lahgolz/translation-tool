import { usePage } from '@inertiajs/react';
import { MessageSquareIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

import type { DiscussionPanelData } from '#source_items/services/discussion_service';
import type { TranslationFilters } from '#source_items/validators/translations';

import { urlFor } from '~/client';
import { Button } from '~/components/ui/button';
import { loadDiscussion, saveDiscussion } from '~/lib/source-items/discussion-request';
import { applyEditorChange, type EditorWindow } from '~/lib/source-items/editor-navigation';

import { CommentForm } from './comment-form';
import { ThreadCard } from './discussion-thread-card';

type PanelProps = {
	projectId: number;
	itemId: number;
	languageCode: string | null;
	filters: TranslationFilters;
	initiallyOpen?: boolean;
};

export function DiscussionPanel({ projectId, itemId, languageCode, filters, initiallyOpen }: PanelProps) {
	const id = useId();
	const page = usePage();

	const [open, setOpen] = useState(initiallyOpen ?? false);
	const [data, setData] = useState<DiscussionPanelData | null>(null);
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(initiallyOpen ?? false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const controller = new AbortController();

		if (open) {
			void loadDiscussion({ projectId, itemId, languageCode, signal: controller.signal }).then((result) => {
				if (!controller.signal.aborted) {
					if (result.success) {
						setData(result.data);
					} else {
						setError(result.message);
					}

					setLoading(false);
				}

				return result;
			});
		}

		return () => controller.abort();
	}, [projectId, itemId, languageCode, open]);

	const retry = async () => {
		setError(null);
		setLoading(true);

		const result = await loadDiscussion({ projectId, itemId, languageCode });

		if (result.success) {
			setData(result.data);
		} else {
			setError(result.message);
		}

		setLoading(false);
	};

	const keys = page.props.keys as EditorWindow | undefined;

	const mutate = async (path: string, body: Record<string, unknown> = {}) => {
		setBusy(true);
		setError(null);

		const result = await saveDiscussion(path, body);

		setBusy(false);

		if (!result.success) {
			setError(result.message);

			return false;
		}

		setData(result.data.discussion);

		if (keys) {
			applyEditorChange(result.data.editorChange, keys);
		}

		return true;
	};

	const params = { projectId, id: itemId };

	return (
		<section className="min-w-0 space-y-3 border-t pt-3" aria-label="Comments">
			<Button
				type="button"
				variant="ghost"
				aria-expanded={open}
				aria-controls={id}
				disabled={busy}
				onClick={() => {
					setOpen(!open);
					setLoading(!open);
					setError(null);
				}}
			>
				<MessageSquareIcon /> Comments
			</Button>

			<div id={id} hidden={!open} className="space-y-4">
				{error && (
					<div role="alert" className="text-destructive space-y-2 text-sm">
						<p>{error}</p>

						{!data && (
							<Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void retry()}>
								Retry
							</Button>
						)}
					</div>
				)}

				{loading && <output className="text-muted-foreground text-sm">Loading discussions...</output>}

				{data && (
					<>
						{data.threads.length === 0 && <p className="text-muted-foreground text-sm">No discussions here yet.</p>}

						<div className="divide-y empty:hidden">
							{data.threads.map((thread) => {
								const threadParams = { ...params, threadId: thread.id };

								return (
									<ThreadCard
										key={thread.id}
										thread={thread}
										canComment={data.canComment}
										canResolve={data.canResolve}
										busy={busy || loading}
										onReply={async (body, parentCommentId) =>
											mutate(urlFor('projects.keys.discussions.reply', threadParams, { qs: filters }), {
												body,
												parentCommentId,
											})
										}
										onStatus={async (action) =>
											mutate(
												urlFor(
													action === 'resolve'
														? 'projects.keys.discussions.resolve'
														: 'projects.keys.discussions.reopen',
													threadParams,
													{ qs: filters },
												),
											)
										}
									/>
								);
							})}
						</div>

						{data.canComment && (
							<CommentForm
								label="New discussion"
								submitLabel="Post comment"
								busy={busy || loading}
								onSubmit={async (body) =>
									mutate(urlFor('projects.keys.discussions.store', params, { qs: filters }), {
										body,
										languageCode,
									})
								}
							/>
						)}
					</>
				)}
			</div>
		</section>
	);
}
