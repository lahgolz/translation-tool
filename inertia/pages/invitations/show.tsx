import { Form } from '@adonisjs/inertia/react';

import { urlFor } from '~/client';
import { Button } from '~/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	token: string;
	email: string;
	scope: string;
	mode: 'confirm' | 'login' | 'register';
}>;

export default function InvitationsShow({ token, email, scope, mode }: PageProps) {
	return (
		<div className="flex min-h-svh items-center justify-center p-6">
			<div className="w-full max-w-sm">
				<Card>
					<CardHeader>
						<CardTitle>You've been invited</CardTitle>
						<CardDescription>
							{email} has been invited to {scope}.{mode === 'register' && ' Create an account to accept.'}
							{mode === 'login' && ' Log in to accept.'}
						</CardDescription>
					</CardHeader>

					<CardContent>
						<Form action={{ url: urlFor('invitations.accept', { token }), method: 'post' }}>
							{({ errors, processing }) => (
								<FieldGroup>
									<input type="hidden" name="mode" value={mode} />

									{mode === 'register' && (
										<Field data-invalid={errors.name ? true : undefined}>
											<FieldLabel htmlFor="name">Name</FieldLabel>
											<Input id="name" name="name" aria-invalid={errors.name ? true : undefined} />

											{errors.name && <FieldError>{errors.name}</FieldError>}
										</Field>
									)}

									{mode !== 'confirm' && (
										<Field data-invalid={errors.password ? true : undefined}>
											<FieldLabel htmlFor="password">Password</FieldLabel>
											<Input
												id="password"
												name="password"
												type="password"
												autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
												aria-invalid={errors.password ? true : undefined}
											/>

											{errors.password && <FieldError>{errors.password}</FieldError>}
										</Field>
									)}

									{mode === 'register' && (
										<Field data-invalid={errors.password_confirmation ? true : undefined}>
											<FieldLabel htmlFor="password_confirmation">Confirm password</FieldLabel>
											<Input
												id="password_confirmation"
												name="password_confirmation"
												type="password"
												autoComplete="new-password"
												aria-invalid={errors.password_confirmation ? true : undefined}
											/>

											{errors.password_confirmation && <FieldError>{errors.password_confirmation}</FieldError>}
										</Field>
									)}

									<Button type="submit" disabled={processing}>
										{mode === 'register' && 'Create account and accept'}
										{mode === 'login' && 'Log in and accept'}
										{mode === 'confirm' && 'Accept invitation'}
									</Button>
								</FieldGroup>
							)}
						</Form>
					</CardContent>
				</Card>
			</div>
		</div>
	);
}
