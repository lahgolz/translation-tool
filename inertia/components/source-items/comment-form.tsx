import { useId, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Textarea } from '~/components/ui/textarea';

export function CommentForm({
	label,
	submitLabel,
	busy,
	onSubmit,
}: {
	label: string;
	submitLabel: string;
	busy: boolean;
	onSubmit: (body: string) => Promise<boolean>;
}) {
	const id = useId();

	const [body, setBody] = useState('');

	return (
		<form
			className="flex flex-col gap-2"
			onSubmit={async (event) => {
				event.preventDefault();
				if (await onSubmit(body)) setBody('');
			}}
		>
			<label htmlFor={id} className="text-sm font-medium">
				{label}
			</label>

			<Textarea
				id={id}
				value={body}
				onChange={(event) => setBody(event.target.value)}
				maxLength={10_000}
				disabled={busy}
				rows={3}
				dir="auto"
				className="max-h-[40dvh] overflow-y-auto"
			/>

			<Button className="self-end" size="sm" type="submit" disabled={busy || !body.trim()}>
				{submitLabel}
			</Button>
		</form>
	);
}
