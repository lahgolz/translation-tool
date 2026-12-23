import { ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';

import type { DiscussionPanelData } from '#source_items/services/discussion_service';

import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';

import { CommentForm } from './comment-form';

type Thread = DiscussionPanelData['threads'][number];

export function ThreadCard({
	thread,
	canComment,
	canResolve,
	busy,
	onReply,
	onStatus,
}: {
	thread: Thread;
	canComment: boolean;
	canResolve: boolean;
	busy: boolean;
	onReply: (body: string, parentCommentId: number) => Promise<boolean>;
	onStatus: (status: 'resolve' | 'reopen') => Promise<boolean>;
}) {
	const [parent, setParent] = useState<number | null>(null);
	const [expanded, setExpanded] = useState(thread.status !== 'resolved');

	const isResolved = thread.status === 'resolved';
	const [rootComment] = thread.comments;
	const author = rootComment.author?.name ?? 'Former user';
	const metadata = (
		<>
			<span className="font-medium wrap-anywhere">{author}</span>
			{rootComment.createdAt && (
				<time className="text-muted-foreground" dateTime={rootComment.createdAt}>
					{new Date(rootComment.createdAt).toLocaleString()}
				</time>
			)}
		</>
	);

	const toggleResolution = async () => {
		const saved = await onStatus(isResolved ? 'reopen' : 'resolve');

		if (!saved) return;

		setExpanded(isResolved);
		setParent(null);
	};

	return (
		<Collapsible
			render={<article className="flex flex-col gap-3 rounded-lg border p-3" />}
			open={expanded}
			onOpenChange={setExpanded}
		>
			<div className="flex items-center justify-between gap-2">
				<CollapsibleTrigger
					className="hover:text-foreground text-muted-foreground focus-visible:outline-ring flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded text-left text-xs focus-visible:outline-2"
					aria-label={(isResolved ? 'Resolved thread by ' : 'Open thread by ') + author}
				>
					<ChevronRightIcon className="size-4 shrink-0 in-aria-expanded:rotate-90" aria-hidden="true" />
					{metadata}
					{isResolved && <Badge variant="secondary">Resolved</Badge>}
				</CollapsibleTrigger>

				{canResolve && expanded && (
					<Button type="button" size="xs" variant="ghost" disabled={busy} onClick={() => void toggleResolution()}>
						{isResolved ? 'Unresolve' : 'Resolve'}
					</Button>
				)}
			</div>

			<CollapsibleContent className="flex flex-col gap-3">
				{thread.comments.map((comment, index) => (
					<div
						key={comment.id}
						className={index > 0 ? 'flex flex-col items-start gap-1 border-l pl-3' : 'flex flex-col items-start gap-1'}
					>
						{index > 0 && (
							<div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
								<span className="font-medium">{comment.author?.name ?? 'Former user'}</span>

								{comment.createdAt && (
									<time className="text-muted-foreground" dateTime={comment.createdAt}>
										{new Date(comment.createdAt).toLocaleString()}
									</time>
								)}
							</div>
						)}

						{comment.parentCommentId && comment.parentCommentId !== rootComment.id && (
							<p className="text-muted-foreground text-xs">
								Reply to{' '}
								{thread.comments.find((entry) => entry.id === comment.parentCommentId)?.author?.name ?? 'comment'}
							</p>
						)}

						<p dir="auto" className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
							{comment.body}
						</p>

						{canComment && !isResolved && (
							<Button type="button" variant="ghost" size="xs" disabled={busy} onClick={() => setParent(comment.id)}>
								Reply
							</Button>
						)}
					</div>
				))}

				{isResolved && thread.resolvedAt && (
					<p className="text-muted-foreground text-xs">
						Resolved by {thread.resolver?.name ?? 'Former user'} · {new Date(thread.resolvedAt).toLocaleString()}
					</p>
				)}

				{parent !== null && canComment && !isResolved && (
					<div className="flex flex-col gap-2 border-t pt-3">
						<CommentForm
							label="Reply to comment"
							submitLabel="Send reply"
							busy={busy}
							onSubmit={async (body) => {
								const saved = await onReply(body, parent);
								if (saved) setParent(null);
								return saved;
							}}
						/>

						<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setParent(null)}>
							Cancel reply
						</Button>
					</div>
				)}
			</CollapsibleContent>
		</Collapsible>
	);
}
