import type { Data } from '#generated/data';

import { KeyIdentityFields } from '~/components/key-identity-fields';
import { KeyMetadataFields } from '~/components/key-metadata-fields';
import { Button } from '~/components/ui/button';
import { FieldGroup } from '~/components/ui/field';
import type { FormErrors } from '~/types';

export function KeyFormFields({
	keyItem,
	errors,
	processing,
	readOnly,
	canRename,
	canEditMetadata,
	canSave,
	showSourceText = true,
}: {
	keyItem: Data.SourceItems.Key;
	errors: FormErrors;
	processing: boolean;
	readOnly: boolean;
	canRename: boolean;
	canEditMetadata: boolean;
	canSave: boolean;
	showSourceText?: boolean;
}) {
	return (
		<FieldGroup>
			<KeyIdentityFields
				keyItem={keyItem}
				errors={errors}
				readOnly={readOnly}
				canRename={canRename}
				canEditMetadata={canEditMetadata}
				showSourceText={showSourceText}
			/>

			<KeyMetadataFields keyItem={keyItem} errors={errors} readOnly={readOnly} canEditMetadata={canEditMetadata} />

			{canSave && (
				<div className="flex justify-end">
					<Button type="submit" disabled={processing}>
						Save changes
					</Button>
				</div>
			)}
		</FieldGroup>
	);
}
