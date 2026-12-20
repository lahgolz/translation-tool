import { useRouter } from '@adonisjs/inertia/react';
import type { RequestPayload } from '@inertiajs/core';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { FormErrors } from '~/types';

interface ConfirmedWriteRequest {
	href: string;
	method: 'post' | 'put' | 'patch' | 'delete';
	data?: RequestPayload | (() => Promise<RequestPayload>);
	onError?: (errors: FormErrors) => void;
	onPreparationError?: () => void;
}

const REQUEST_ERROR = 'Could not complete the request. Please try again.';

export function useConfirmedWrite(onClose?: () => void) {
	const router = useRouter();

	const [open, setOpen] = useState(false);
	const [pending, setPending] = useState(false);

	const inFlight = useRef<{ hasStarted: boolean } | null>(null);

	useEffect(
		() => () => {
			inFlight.current = null;
		},
		[],
	);

	const close = () => {
		setOpen(false);
		onClose?.();
	};

	const onOpenChange = (isOpen: boolean) => {
		if (inFlight.current) {
			return;
		}

		if (isOpen) {
			setOpen(true);
		} else {
			close();
		}
	};

	const submit = async ({ href, method, data, onError, onPreparationError }: ConfirmedWriteRequest) => {
		if (inFlight.current) {
			return;
		}

		const attempt = { hasStarted: false };

		inFlight.current = attempt;

		setPending(true);

		const isCurrent = () => inFlight.current === attempt;
		const finish = () => {
			if (!isCurrent()) {
				return;
			}

			inFlight.current = null;

			setPending(false);
		};

		let payload: RequestPayload | undefined;

		try {
			payload = typeof data === 'function' ? await data() : data;
		} catch {
			if (!isCurrent()) {
				return;
			}

			finish();

			if (onPreparationError) {
				onPreparationError();
			} else {
				toast.error(REQUEST_ERROR);
			}

			return;
		}

		if (!isCurrent()) {
			return;
		}

		try {
			router.visit(
				{ href },
				{
					method,
					...(payload !== undefined && { data: payload, forceFormData: payload instanceof FormData }),
					preserveScroll: true,
					preserveState: true,
					onStart: () => {
						attempt.hasStarted = true;
					},
					onSuccess: (page) => {
						if (isCurrent() && page.flash.success) {
							close();
						}
					},
					onError: (errors) => {
						if (!isCurrent()) {
							return;
						}

						if (onError) {
							onError(errors);
						} else {
							toast.error(Object.values(errors)[0] || REQUEST_ERROR);
						}
					},
					onNetworkError: () => {
						if (isCurrent()) {
							toast.error(REQUEST_ERROR);
						}

						return false;
					},
					onFinish: finish,
				},
			);
		} catch {
			toast.error(REQUEST_ERROR);
			finish();

			return;
		}

		if (!attempt.hasStarted) {
			finish();
		}
	};

	return { open, onOpenChange, pending, submit };
}
