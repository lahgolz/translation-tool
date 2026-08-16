import { Link } from '@adonisjs/inertia/react';
import { MailXIcon } from 'lucide-react';

import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{ message: string }>;

export default function InvitationsInvalid({ message }: PageProps) {
	return (
		<div className="flex min-h-svh items-center justify-center p-6">
			<Empty>
				<EmptyMedia variant="icon">
					<MailXIcon />
				</EmptyMedia>
				<EmptyTitle>Invitation unavailable</EmptyTitle>
				<EmptyDescription>
					{message} <Link route="session.create">Go to login</Link>
				</EmptyDescription>
			</Empty>
		</div>
	);
}
