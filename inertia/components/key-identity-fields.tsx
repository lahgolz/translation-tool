import type { Data } from '#generated/data';

import { Checkbox } from '~/components/ui/checkbox';
import { Field, FieldError, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import type { FormErrors } from '~/types';

export function KeyIdentityFields({
	keyItem,
	errors,
	readOnly,
	canRename,
	canEditMetadata,
	showSourceText = true,
}: {
	keyItem: Data.SourceItems.Key;
	errors: FormErrors;
	readOnly: boolean;
	canRename: boolean;
	canEditMetadata: boolean;
	showSourceText?: boolean;
}) {
	const metadataDisabled = readOnly || !canEditMetadata;

	return (
		<>
			<Field data-invalid={errors.keyName ? true : undefined}>
				<FieldLabel htmlFor="keyName">Key name</FieldLabel>
				<Input
					id="keyName"
					name="keyName"
					defaultValue={keyItem.keyName}
					disabled={readOnly || !canRename}
					aria-invalid={errors.keyName ? true : undefined}
				/>

				{errors.keyName && <FieldError>{errors.keyName}</FieldError>}
			</Field>

			<Field data-invalid={errors.namespace ? true : undefined}>
				<FieldLabel htmlFor="namespace">Namespace</FieldLabel>
				<Input
					id="namespace"
					name="namespace"
					defaultValue={keyItem.namespace}
					disabled={metadataDisabled}
					aria-invalid={errors.namespace ? true : undefined}
				/>

				{errors.namespace && <FieldError>{errors.namespace}</FieldError>}
			</Field>

			{showSourceText && (
				<>
					<Field className="sm:col-span-2" data-invalid={errors.sourceText ? true : undefined}>
						<FieldLabel htmlFor="sourceText">Source text</FieldLabel>
						<Textarea
							id="sourceText"
							name="sourceText"
							defaultValue={keyItem.sourceText}
							disabled={metadataDisabled}
							aria-invalid={errors.sourceText ? true : undefined}
						/>

						{errors.sourceText && <FieldError>{errors.sourceText}</FieldError>}
					</Field>

					<Field orientation="horizontal" className="sm:col-span-2">
						<Checkbox id="minorChange" name="minorChange" disabled={metadataDisabled} />
						<FieldLabel htmlFor="minorChange" className="font-normal">
							Minor change (don&apos;t flag reviewed translations for re-review)
						</FieldLabel>
					</Field>
				</>
			)}
		</>
	);
}
