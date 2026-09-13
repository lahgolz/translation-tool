import { Form } from '@adonisjs/inertia/react';
import { Modal } from 'adonis-inertia-modal/react';
import { XIcon } from 'lucide-react';

import type { Data } from '#generated/data';

import { Button } from '~/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import type { FormErrors, InertiaProps } from '~/types';

type PageProps = InertiaProps<{ project: Data.Projects.Project }>;

export default function KeysCreate({ project }: PageProps) {
	return (
		<Modal closeButton={false}>
			{({ close }) => (
				<Form route="projects.keys.store" routeParams={{ slug: project.slug }}>
					{({ errors, processing }: { errors: FormErrors; processing: boolean }) => (
						<div className="flex flex-col gap-6">
							<div>
								<h2 className="font-heading leading-none font-medium">New key</h2>
								<p className="text-muted-foreground mt-2 text-sm">Add a translation key to {project.name}.</p>
							</div>

							<FieldGroup>
								<Field data-invalid={errors.namespace ? true : undefined}>
									<FieldLabel htmlFor="namespace">Namespace</FieldLabel>
									<Input
										id="namespace"
										name="namespace"
										placeholder="Optional"
										aria-invalid={errors.namespace ? true : undefined}
									/>
									{errors.namespace && <FieldError>{errors.namespace}</FieldError>}
								</Field>

								<Field data-invalid={errors.keyName ? true : undefined}>
									<FieldLabel htmlFor="keyName">Key name</FieldLabel>
									<Input id="keyName" name="keyName" aria-invalid={errors.keyName ? true : undefined} />
									{errors.keyName && <FieldError>{errors.keyName}</FieldError>}
								</Field>

								<Field data-invalid={errors.sourceText ? true : undefined}>
									<FieldLabel htmlFor="sourceText">Source text</FieldLabel>
									<Textarea id="sourceText" name="sourceText" aria-invalid={errors.sourceText ? true : undefined} />
									{errors.sourceText && <FieldError>{errors.sourceText}</FieldError>}
								</Field>

								<Field data-invalid={errors.description ? true : undefined}>
									<FieldLabel htmlFor="description">Description</FieldLabel>
									<Textarea
										id="description"
										name="description"
										placeholder="Optional"
										aria-invalid={errors.description ? true : undefined}
									/>
									{errors.description && <FieldError>{errors.description}</FieldError>}
								</Field>

								<Field data-invalid={errors.tags ? true : undefined}>
									<FieldLabel htmlFor="tags">Tags</FieldLabel>
									<Input
										id="tags"
										name="tags"
										placeholder="Comma-separated, optional"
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
										placeholder="Optional"
										aria-invalid={errors.characterLimit ? true : undefined}
									/>
									{errors.characterLimit && <FieldError>{errors.characterLimit}</FieldError>}
								</Field>
							</FieldGroup>

							<div className="flex justify-end">
								<Button type="submit" disabled={processing}>
									Create key
								</Button>
							</div>

							<Button type="button" variant="ghost" size="icon-sm" className="absolute top-4 right-4" onClick={close}>
								<XIcon />
								<span className="sr-only">Close</span>
							</Button>
						</div>
					)}
				</Form>
			)}
		</Modal>
	);
}
