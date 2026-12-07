import { Checkbox } from '~/components/ui/checkbox';
import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from '~/components/ui/combobox';
import { Field, FieldError, FieldLabel } from '~/components/ui/field';

export function ExportSelectionField({
	name,
	label,
	choices,
	selected,
	onChange,
	error,
	disabled,
}: {
	name: string;
	label: string;
	choices: { value: string; label: string }[];
	selected: string[];
	onChange: (value: string[]) => void;
	error?: string;
	disabled?: boolean;
}) {
	return (
		<Field data-invalid={error ? true : undefined}>
			<FieldLabel htmlFor={name}>{label}</FieldLabel>

			<Combobox
				multiple
				items={choices}
				value={choices.filter((choice) => selected.includes(choice.value))}
				onValueChange={(values) => onChange(values.map((choice) => choice.value))}
				disabled={disabled || choices.length === 0}
			>
				<ComboboxInput
					id={name}
					placeholder={selected.length > 0 ? `${selected.length} selected` : `Select ${label.toLowerCase()}...`}
					aria-invalid={Boolean(error)}
					aria-describedby={error ? `${name}-error` : undefined}
					disabled={disabled || choices.length === 0}
				/>

				<ComboboxContent>
					<Field orientation="horizontal" className="px-3 py-2">
						<Checkbox
							id={`${name}-all`}
							checked={choices.length > 0 && selected.length === choices.length}
							indeterminate={selected.length > 0 && selected.length < choices.length}
							onCheckedChange={(checked) => onChange(checked ? choices.map((choice) => choice.value) : [])}
							disabled={disabled || choices.length === 0}
						/>
						<FieldLabel htmlFor={`${name}-all`}>Select all {label.toLowerCase()}</FieldLabel>
					</Field>

					<ComboboxEmpty>No matches found.</ComboboxEmpty>
					<ComboboxList>
						{(choice: { value: string; label: string }) => (
							<ComboboxItem key={choice.value} value={choice} className="pr-2 [&>span:last-child]:hidden">
								<Checkbox
									render={<span />}
									checked={selected.includes(choice.value)}
									tabIndex={-1}
									aria-hidden
									className="pointer-events-none"
								/>
								{choice.label}
							</ComboboxItem>
						)}
					</ComboboxList>
				</ComboboxContent>
			</Combobox>

			{error && <FieldError id={`${name}-error`}>{error}</FieldError>}
		</Field>
	);
}
