import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from '~/components/ui/combobox';

type Choice = { value: string; kind: 'existing' | 'batch' | 'typed' };

type Props = {
	label: string;
	value: string;
	/** Namespaces already in the project. */
	namespaces: string[];
	/** Namespaces used by files in this import, including ones that don't exist yet. */
	batchNamespaces: string[];
	maxLength: number;
	disabled?: boolean;
	onChange: (value: string) => void;
};

/**
 * Picks an existing namespace, one another file in the import is creating, or
 * creates a new one by typing it. The input text is the namespace, so there is
 * no separate "create" step.
 */
export function ImportNamespaceCombobox({
	label,
	value,
	namespaces,
	batchNamespaces,
	maxLength,
	disabled,
	onChange,
}: Props) {
	const typed = value.trim();
	const choices: Choice[] = [
		...namespaces.map((namespace): Choice => ({ value: namespace, kind: 'existing' })),
		...batchNamespaces
			.filter((namespace) => !namespaces.includes(namespace))
			.map((namespace): Choice => ({ value: namespace, kind: 'batch' })),
	];

	if (typed && !choices.some((choice) => choice.value === typed)) {
		choices.unshift({ value: typed, kind: 'typed' });
	}

	return (
		<Combobox
			items={choices}
			value={typed ? (choices.find((choice) => choice.value === typed) ?? null) : null}
			inputValue={value}
			onInputValueChange={onChange}
			onValueChange={(choice) => onChange(choice?.value ?? '')}
			itemToStringLabel={(choice) => choice.value}
			disabled={disabled}
		>
			<ComboboxInput
				aria-label={label}
				placeholder="No namespace"
				maxLength={maxLength}
				disabled={disabled}
				className="w-56"
			/>

			<ComboboxContent>
				<ComboboxEmpty>No namespaces yet. Type to create one.</ComboboxEmpty>

				<ComboboxList>
					{(choice: Choice) => (
						<ComboboxItem key={choice.value} value={choice}>
							{choice.kind === 'typed' ? (
								`Create “${choice.value}”`
							) : (
								<>
									{choice.value}
									{choice.kind === 'batch' && <span className="text-muted-foreground text-xs">New</span>}
								</>
							)}
						</ComboboxItem>
					)}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
