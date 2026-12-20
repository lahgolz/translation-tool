import { Link } from '@adonisjs/inertia/react';
import { MessageSquareIcon } from 'lucide-react';

export function DiscussionLink({ href, count, label }: { href: string; count: number; label: string }) {
	return (
		<Link
			href={href}
			only={['modal']}
			preserveState
			preserveScroll
			className={
				'text-muted-foreground hover:text-foreground focus-visible:outline-ring absolute top-1 right-1 z-10 inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs focus-visible:outline-2 ' +
				(count === 0 ? 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100' : '')
			}
			aria-label={label + ' (' + count + ' open ' + (count === 1 ? 'thread' : 'threads') + ')'}
		>
			<MessageSquareIcon className="size-3.5" aria-hidden="true" />
			{count > 0 && <span>{count}</span>}
		</Link>
	);
}
