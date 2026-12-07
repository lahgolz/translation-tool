import type { Data } from '#generated/data';

import { Field, FieldDescription, FieldError, FieldLabel } from '~/components/ui/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';

interface RoleSelectFieldProps {
	roleOptions: Data.Memberships.AssignableRole[];
	selectedRole: Data.Memberships.AssignableRole | null;
	onSelect: (role: Data.Memberships.AssignableRole | null) => void;
	error?: string;
}

export function RoleSelectField({ roleOptions, selectedRole, onSelect, error }: RoleSelectFieldProps) {
	return (
		<Field data-invalid={error ? true : undefined}>
			<FieldLabel htmlFor="roleId">Role</FieldLabel>

			<Select
				name="roleId"
				value={selectedRole}
				onValueChange={onSelect}
				itemToStringLabel={(role: Data.Memberships.AssignableRole) => role.title ?? role.slug}
				itemToStringValue={(role: Data.Memberships.AssignableRole) => String(role.id)}
			>
				<SelectTrigger id="roleId" aria-invalid={error ? true : undefined}>
					<SelectValue placeholder="Select a role" />
				</SelectTrigger>

				<SelectContent>
					<SelectGroup>
						{roleOptions.map((role) => (
							<SelectItem key={role.id} value={role}>
								{role.title}
							</SelectItem>
						))}
					</SelectGroup>
				</SelectContent>
			</Select>

			{selectedRole?.description && <FieldDescription>{selectedRole.description}</FieldDescription>}

			{error && <FieldError>{error}</FieldError>}
		</Field>
	);
}
