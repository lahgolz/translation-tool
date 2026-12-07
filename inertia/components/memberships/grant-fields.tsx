import { useMemo } from 'react';

import type { Data } from '#generated/data';

import { LanguageMultiSelect } from '~/components/memberships/language-multi-select';
import { RoleSelectField } from '~/components/memberships/role-select-field';
import { PermissionPicker } from '~/components/permissions/permission-picker';
import { Button } from '~/components/ui/button';
import { Field, FieldError, FieldLabel } from '~/components/ui/field';
import { findLanguage, type LanguageOption } from '~/lib/languages';

export interface GrantValue {
	mode: 'role' | 'permissions';
	roleId: number | null;
	permissions: string[];
	languages: string[];
}

interface GrantFieldsProps {
	value: GrantValue;
	onValueChange: (next: GrantValue) => void;
	roleOptions: Data.Memberships.AssignableRole[];
	permissionOptions: Data.Permissions.Permission[];
	projectLanguages: string[] | null;
	errors?: Partial<Record<'roleId' | 'permissions' | 'languages', string>>;
}

function toLanguageOption(code: string): LanguageOption {
	return (
		findLanguage(code) ?? {
			code,
			name: code,
			nativeName: code,
			countryCode: '',
			countryName: '',
			nativeCountryName: '',
		}
	);
}

export function GrantFields({
	value,
	onValueChange,
	roleOptions,
	permissionOptions,
	projectLanguages,
	errors,
}: GrantFieldsProps) {
	const selectedRole = useMemo(
		() => roleOptions.find((role) => role.id.toString() === value.roleId?.toString()) ?? null,
		[roleOptions, value.roleId],
	);
	const languageChoices = useMemo(
		() => (projectLanguages ?? []).map((language) => toLanguageOption(language)),
		[projectLanguages],
	);
	const selectedLanguages = useMemo(
		() => value.languages.map((language) => toLanguageOption(language)),
		[value.languages],
	);

	const showLanguages = projectLanguages !== null && (selectedRole?.isLanguageScoped ?? false);

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap gap-2">
				<Button
					type="button"
					variant={value.mode === 'role' ? 'default' : 'outline'}
					onClick={() => onValueChange({ ...value, mode: 'role' })}
				>
					Predefined role
				</Button>

				<Button
					type="button"
					variant={value.mode === 'permissions' ? 'default' : 'outline'}
					onClick={() => onValueChange({ ...value, mode: 'permissions' })}
				>
					Specific permissions
				</Button>
			</div>

			<input type="hidden" name="mode" value={value.mode} />

			{value.mode === 'role' ? (
				<>
					<RoleSelectField
						roleOptions={roleOptions}
						selectedRole={selectedRole}
						onSelect={(role) =>
							onValueChange({
								...value,
								roleId: role ? Number(role.id) : null,
								languages: role?.isLanguageScoped ? value.languages : [],
							})
						}
						error={errors?.roleId}
					/>

					{showLanguages && (
						<LanguageMultiSelect
							languageChoices={languageChoices}
							value={selectedLanguages}
							onValueChange={(languages) =>
								onValueChange({ ...value, languages: languages.map((language) => language.code) })
							}
							error={errors?.languages}
						/>
					)}
				</>
			) : (
				<Field data-invalid={errors?.permissions ? true : undefined}>
					<FieldLabel htmlFor="permissions">Permissions</FieldLabel>
					<PermissionPicker
						permissions={permissionOptions}
						value={value.permissions}
						onValueChange={(permissions) => onValueChange({ ...value, permissions })}
					/>

					{errors?.permissions && <FieldError>{errors.permissions}</FieldError>}
				</Field>
			)}
		</div>
	);
}
