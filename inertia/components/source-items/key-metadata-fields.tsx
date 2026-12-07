import type { Data } from '#generated/data';

import { Field, FieldError, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import type { FormErrors } from '~/types';

export function KeyMetadataFields({
	keyItem,
	errors,
	readOnly,
	canEditMetadata,
}: {
	keyItem: Data.SourceItems.Key;
	errors: FormErrors;
	readOnly: boolean;
	canEditMetadata: boolean;
}) {
	const metadataDisabled = readOnly || !canEditMetadata;

	return (
		<>
			<Field className="sm:col-span-2" data-invalid={errors.description ? true : undefined}>
				<FieldLabel htmlFor="description">Description</FieldLabel>
				<Textarea
					id="description"
					name="description"
					defaultValue={keyItem.description ?? ''}
					disabled={metadataDisabled}
					aria-invalid={errors.description ? true : undefined}
				/>

				{errors.description && <FieldError>{errors.description}</FieldError>}
			</Field>

			<Field data-invalid={errors.tags ? true : undefined}>
				<FieldLabel htmlFor="tags">Tags</FieldLabel>
				<Input
					id="tags"
					name="tags"
					defaultValue={keyItem.tags.join(', ')}
					disabled={metadataDisabled}
					placeholder="Comma-separated"
					aria-invalid={errors.tags ? true : undefined}
				/>

				{errors.tags && <FieldError>{errors.tags}</FieldError>}
			</Field>

			<Field data-invalid={errors.characterLimit ? true : undefined}>
				<FieldLabel htmlFor="characterLimit">Character limit</FieldLabel>
				<Input
					id="characterLimit"
					name="characterLimit"
					type="number"
					min={1}
					defaultValue={keyItem.characterLimit ?? ''}
					disabled={metadataDisabled}
					aria-invalid={errors.characterLimit ? true : undefined}
				/>

				{errors.characterLimit && <FieldError>{errors.characterLimit}</FieldError>}
			</Field>
		</>
	);
}
