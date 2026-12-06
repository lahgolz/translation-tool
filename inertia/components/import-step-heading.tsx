import { useEffect, useRef } from 'react';

type Props = { children: React.ReactNode };

/**
 * Each import step renders its own heading; focusing it on mount tells keyboard
 * and screen-reader users that the step changed.
 */
export function ImportStepHeading({ children }: Props) {
	const ref = useRef<HTMLHeadingElement>(null);

	useEffect(() => ref.current?.focus(), []);

	return (
		<h2 id="import-step-heading" ref={ref} tabIndex={-1} className="text-lg font-medium outline-none">
			{children}
		</h2>
	);
}
