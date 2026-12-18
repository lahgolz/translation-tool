import { ChevronRightIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { Button } from '~/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '~/components/ui/collapsible';
import { TableBody, TableCell, TableRow } from '~/components/ui/table';
import { namespaceLabel } from '~/lib/source-items/key-identity';

export function EditorNamespaceSection({
	namespace,
	columns,
	children,
}: {
	namespace: string;
	columns: number;
	children: ReactNode;
}) {
	return (
		<Collapsible
			defaultOpen
			render={(rootProps) => (
				<>
					<TableBody {...(rootProps as ComponentProps<'tbody'>)}>
						<TableRow data-editor-namespace-heading={namespace} className="sticky top-0 z-20">
							<TableCell colSpan={columns} className="bg-background p-0 whitespace-normal">
								<div className="border-b">
									<CollapsibleTrigger
										render={<Button variant="ghost" size="sm" className="w-full justify-start rounded-none" />}
									>
										<span className="sticky left-2 flex max-w-[calc(100vw-1rem)] min-w-0 items-center gap-1">
											<ChevronRightIcon data-icon="inline-start" className="in-aria-expanded:rotate-90" />
											<span className="min-w-0 truncate">{namespaceLabel(namespace)}</span>
										</span>
									</CollapsibleTrigger>
								</div>
							</TableCell>
						</TableRow>
					</TableBody>

					<CollapsibleContent render={<TableBody />} keepMounted>
						{children}
					</CollapsibleContent>
				</>
			)}
		/>
	);
}
