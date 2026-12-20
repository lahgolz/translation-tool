import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';

type Choice = { value: string; label: string };

export function EditorMultiFilter({
	label,
	id,
	choices,
	value,
	onChange,
	disabled,
	showCodes = false,
}: {
	label: string;
	id: string;
	choices: Choice[];
	value: string[];
	onChange: (value: string[]) => void;
	disabled: boolean;
	showCodes?: boolean;
}) {
	let selectionLabel = `${value.length} selected`;
	if (showCodes) selectionLabel = value.join(', ');
	if (value.length === 0) selectionLabel = 'None selected';

	return (
		<Select multiple items={choices} value={value} onValueChange={onChange} disabled={disabled || choices.length === 0}>
			<SelectTrigger id={id} aria-label={label} className="w-full">
				<SelectValue>{selectionLabel}</SelectValue>
			</SelectTrigger>

			<SelectContent>
				<SelectGroup>
					{choices.map((choice) => (
						<SelectItem key={choice.value} value={choice.value}>
							{choice.label}
						</SelectItem>
					))}
				</SelectGroup>
			</SelectContent>
		</Select>
	);
}
