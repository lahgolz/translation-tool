import { HistoryIcon, MessageSquareIcon, PencilIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';

export function EditorTabs({
	activeTab,
	onTabChange,
	showActivity,
	children,
	comments,
	history,
}: {
	activeTab: string;
	onTabChange: (tab: string) => void;
	showActivity: boolean;
	children: ReactNode;
	comments: ReactNode;
	history: ReactNode;
}) {
	const [visitedTabs, setVisitedTabs] = useState(() => new Set([activeTab]));
	const panelClass =
		'min-h-0 min-w-0 overflow-y-auto overscroll-contain p-4 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-6';
	return (
		<Tabs
			value={activeTab}
			onValueChange={(value) => {
				if (typeof value !== 'string') return;
				onTabChange(value);
				setVisitedTabs((visited) => new Set(visited).add(value));
			}}
			className="min-h-0 min-w-0 flex-1 gap-0"
		>
			<div className="shrink-0 border-b px-4 pt-3 sm:px-6">
				<TabsList variant="line" aria-label="Translation views" className="w-full sm:w-fit">
					<TabsTrigger value="editor">
						<PencilIcon aria-hidden="true" className="hidden min-[360px]:block" />
						Editor
					</TabsTrigger>

					{showActivity && (
						<>
							<TabsTrigger value="comments">
								<MessageSquareIcon aria-hidden="true" className="hidden min-[360px]:block" />
								Comments
							</TabsTrigger>

							<TabsTrigger value="history">
								<HistoryIcon aria-hidden="true" className="hidden min-[360px]:block" />
								History
							</TabsTrigger>
						</>
					)}
				</TabsList>
			</div>

			<TabsContent value="editor" keepMounted className={panelClass}>
				{children}
			</TabsContent>

			{showActivity && (
				<>
					<TabsContent value="comments" keepMounted className={panelClass}>
						{visitedTabs.has('comments') && comments}
					</TabsContent>

					<TabsContent value="history" keepMounted className={panelClass}>
						{visitedTabs.has('history') && history}
					</TabsContent>
				</>
			)}
		</Tabs>
	);
}
