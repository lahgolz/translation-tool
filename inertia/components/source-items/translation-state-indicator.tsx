import { cn } from 'cn';

import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip';
import { translationStateIndicatorColorClass, translationStateLabel } from '~/lib/source-items/translation-state';

type Props = {
	state: string;
	className?: string;
};

export function TranslationStateIndicator({ state, className }: Props) {
	const label = translationStateLabel(state);

	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span
						aria-label={label}
						className={cn(
							'focus-visible:ring-ring block h-4 w-1 cursor-help rounded-full outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
							translationStateIndicatorColorClass(state),
							className,
						)}
					/>
				}
			/>
			<TooltipContent side="top">{label}</TooltipContent>
		</Tooltip>
	);
}
