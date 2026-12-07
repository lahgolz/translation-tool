import type { Data } from '#generated/data';

import { KeyIdentityFields } from '~/components/source-items/key-identity-fields';
import { KeyMetadataFields } from '~/components/source-items/key-metadata-fields';
import { Button } from '~/components/ui/button';
import { DialogClose, DialogFooter } from '~/components/ui/dialog';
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
		<FieldGroup className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
			<KeyIdentityFields
				keyItem={keyItem}
				errors={errors}
				readOnly={readOnly}
				canRename={canRename}
				canEditMetadata={canEditMetadata}
				showSourceText={showSourceText}
			/>

			<KeyMetadataFields keyItem={keyItem} errors={errors} readOnly={readOnly} canEditMetadata={canEditMetadata} />

			<DialogFooter className="sm:col-span-2">
				<DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>
					{canSave ? 'Cancel' : 'Close'}
				</DialogClose>

				{canSave && (
					<Button type="submit" disabled={processing}>
						Save changes
					</Button>
				)}
			</DialogFooter>
		</FieldGroup>
	);
}
