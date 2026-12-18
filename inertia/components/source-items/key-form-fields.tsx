import type { ReactNode } from 'react';

import type { Data } from '#generated/data';

import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import type { FormErrors } from '~/types';

const EMPTY_KEY_FIELDS = { keyName: '', namespace: '', description: null, tags: [], characterLimit: null };

type KeyFormFieldsProps = {
	keyItem?: Pick<Data.SourceItems.Key, 'keyName' | 'namespace' | 'description' | 'tags' | 'characterLimit'>;
	errors: FormErrors;
	canRename?: boolean;
	canEditMetadata?: boolean;
	children?: ReactNode;
};

export function KeyFormFields({
	keyItem = EMPTY_KEY_FIELDS,
	errors,
	canRename = true,
	canEditMetadata = true,
	children,
}: KeyFormFieldsProps) {
	return (
		<FieldGroup className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
			<Field data-invalid={errors.keyName ? true : undefined}>
				<FieldLabel htmlFor="keyName">Key name</FieldLabel>
				<Input
					id="keyName"
					name="keyName"
					defaultValue={keyItem.keyName}
					disabled={!canRename}
					aria-invalid={Boolean(errors.keyName)}
				/>

				{errors.keyName && <FieldError>{errors.keyName}</FieldError>}
			</Field>

			<Field data-invalid={errors.namespace ? true : undefined}>
				<FieldLabel htmlFor="namespace">Namespace</FieldLabel>
				<Input
					id="namespace"
					name="namespace"
					defaultValue={keyItem.namespace}
					disabled={!canEditMetadata}
					aria-invalid={Boolean(errors.namespace)}
				/>

				{errors.namespace && <FieldError>{errors.namespace}</FieldError>}
			</Field>

			{children}

			<Field className="sm:col-span-2" data-invalid={errors.description ? true : undefined}>
				<FieldLabel htmlFor="description">Description</FieldLabel>
				<Textarea
					id="description"
					name="description"
					defaultValue={keyItem.description ?? ''}
					disabled={!canEditMetadata}
					aria-invalid={Boolean(errors.description)}
				/>

				{errors.description && <FieldError>{errors.description}</FieldError>}
			</Field>

			<Field data-invalid={errors.tags ? true : undefined}>
				<FieldLabel htmlFor="tags">Tags</FieldLabel>
				<Input
					id="tags"
					name="tags"
					defaultValue={keyItem.tags.join(', ')}
					disabled={!canEditMetadata}
					placeholder="Comma-separated"
					aria-invalid={Boolean(errors.tags)}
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
					disabled={!canEditMetadata}
					aria-invalid={Boolean(errors.characterLimit)}
				/>

				{errors.characterLimit && <FieldError>{errors.characterLimit}</FieldError>}
			</Field>
		</FieldGroup>
	);
}
