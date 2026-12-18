import { Link } from '@adonisjs/inertia/react';
import { ModalLink } from 'adonis-inertia-modal/react';
import { EllipsisVerticalIcon, SettingsIcon } from 'lucide-react';

import type { Data } from '#generated/data';

import { FlagIcon } from '~/components/shared/flag-icon';
import { Button } from '~/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '~/components/ui/empty';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip';
import { formatLanguageLabel, languageChoice, sortProjectLanguages } from '~/lib/languages';
import type { InertiaProps } from '~/types';

type PageProps = InertiaProps<{
	projects: Data.Projects.ProjectCard[];
	canCreate: boolean;
}>;

export default function ProjectsIndex({ projects, canCreate }: PageProps) {
	return (
		<div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
			<div className="flex flex-col items-center justify-between gap-3 sm:flex-row sm:gap-0">
				<div>
					<h1 className="font-heading text-2xl font-medium">Projects</h1>
				</div>

				{canCreate && (
					<ModalLink href="/projects/create" className="ml-auto" as={Button}>
						New project
					</ModalLink>
				)}
			</div>

			{projects.length === 0 ? (
				<Empty>
					<EmptyHeader>
						<EmptyTitle>{canCreate ? 'No projects yet' : 'No accessible projects'}</EmptyTitle>
						<EmptyDescription>
							{canCreate
								? 'Create your first project to start adding source content and translations.'
								: 'Projects appear here once you are granted access.'}
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<div className="flex flex-col gap-4">
					{projects.map((project) => (
						<div key={project.id} className="relative">
							<Card className="flex flex-col gap-3 sm:flex-row sm:gap-0">
								<div className="absolute inset-0 [&>a]:block [&>a]:size-full">
									<Link route={project.destination} routeParams={{ projectId: project.id }} aria-label={project.name} />
								</div>

								<CardHeader className="min-w-0 flex-1 gap-3">
									<div className="flex items-center gap-3">
										{project.pictureUrl ? (
											<img src={project.pictureUrl} alt="" className="size-14 rounded object-cover" />
										) : (
											<div className="bg-muted size-14 rounded" />
										)}

										<CardTitle className="min-w-0 truncate">{project.name}</CardTitle>
									</div>
								</CardHeader>

								<CardContent className="flex min-w-0 items-center gap-2 sm:max-w-1/2">
									<TooltipProvider>
										<div className="mr-8 flex flex-wrap items-center gap-2">
											{sortProjectLanguages(project.languages, project.defaultLanguage).map((code) => {
												const language = languageChoice(code);

												if (!('countryCode' in language)) {
													return (
														<span key={code} className="text-muted-foreground text-xs">
															{code}
														</span>
													);
												}

												const label = formatLanguageLabel(language).slice(0, -` (${code})`.length);

												return (
													<Tooltip key={code}>
														<TooltipTrigger
															render={
																<Link
																	route={project.destination}
																	routeParams={{ projectId: project.id }}
																	aria-label={`${project.name}: ${label}`}
																	className="relative z-10"
																/>
															}
														>
															<FlagIcon countryCode={language.countryCode} />
														</TooltipTrigger>
														<TooltipContent>{label}</TooltipContent>
													</Tooltip>
												);
											})}
										</div>
									</TooltipProvider>

									{project.showSettingsAction && (
										<div className="w-8 shrink-0">
											<div className="absolute top-4 right-4 z-10">
												<DropdownMenu>
													<DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
														<EllipsisVerticalIcon />
														<span className="sr-only">Project actions</span>
													</DropdownMenuTrigger>

													<DropdownMenuContent align="end">
														<DropdownMenuGroup>
															<DropdownMenuItem
																render={<Link route="projects.settings" routeParams={{ projectId: project.id }} />}
															>
																<SettingsIcon />
																Settings
															</DropdownMenuItem>
														</DropdownMenuGroup>
													</DropdownMenuContent>
												</DropdownMenu>
											</div>
										</div>
									)}
								</CardContent>
							</Card>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
