import { useRef, useState } from 'react';

import {
	applyImport,
	type ImportDecision,
	type ImportMode,
	type ImportPreview,
	type ImportRequestError,
	type ImportResult,
	type ImportSettings,
	previewImport,
} from './import-request';

export type ImportMapping = { language: string | null; namespace: string };
type Draft = {
	files: File[];
	mode: ImportMode;
	mappings: Partial<Record<string, ImportMapping>>;
	decisions: Record<string, ImportDecision>;
};

function settings(draft: Draft, detected: ImportPreview): ImportSettings {
	return {
		mode: draft.mode,
		mappings: detected.files.map(({ path }) => ({
			file: path,
			language: draft.mappings[path]?.language ?? null,
			namespace: draft.mappings[path]?.namespace ?? '',
		})),
		decisions: Object.entries(draft.decisions).map(([entry, decision]) => ({ entry, decision })),
	};
}

const BYTES_PER_KIB = 1024;
const MIB = BYTES_PER_KIB * BYTES_PER_KIB;

export function useImportSession(
	projectId: number,
	limits: { uploadBytes: number; files: number },
	onApplied: () => void,
) {
	const [step, setStep] = useState<'files' | 'preview'>('files');
	const [draft, setDraft] = useState<Draft>({ files: [], mode: 'upsert', mappings: {}, decisions: {} });
	const [detected, setDetected] = useState<ImportPreview | null>(null);
	const [reviewed, setReviewed] = useState<{ draft: Draft; preview: ImportPreview } | null>(null);
	const [isProcessing, setProcessing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const inFlight = useRef(false);

	const areFilesValid = detected?.errors.length === 0;
	const canPreview = areFilesValid && detected.files.every(({ path }) => Boolean(draft.mappings[path]?.language));
	const isCurrentPreview = reviewed?.draft === draft;
	const canApply = isCurrentPreview && Boolean(reviewed.preview.token);

	const run = async <T extends ImportResult>(
		request: () => Promise<T | ImportRequestError>,
		onSuccess: (result: T) => void,
	) => {
		if (inFlight.current) {
			return;
		}

		inFlight.current = true;

		setProcessing(true);
		setError(null);

		try {
			const result = await request();

			if (result.kind === 'error') {
				setError(result.message);
			} else {
				onSuccess(result);
			}
		} catch {
			setError('Could not reach the server. Check your connection and try again.');
		}

		inFlight.current = false;

		setProcessing(false);
	};

	const chooseFiles = async (files: File[]) => {
		if (inFlight.current) {
			return;
		}

		const next = { ...draft, files, mappings: {}, decisions: {} };

		setDraft(next);
		setDetected(null);
		setReviewed(null);
		setError(null);

		if (files.length === 0) {
			return;
		}

		if (files.reduce((total, file) => total + file.size, 0) > limits.uploadBytes) {
			setError(`Uploads must total ${limits.uploadBytes / MIB} MiB or less.`);

			return;
		}

		if (files.length > limits.files) {
			setError(`Upload at most ${limits.files} files.`);

			return;
		}

		await run(
			async () => previewImport(projectId, files, { mode: next.mode }),
			({ preview }) => {
				setDetected(preview);
				setDraft({
					...next,
					mappings: Object.fromEntries(
						preview.files.map(({ path, language, namespace }) => [path, { language, namespace }]),
					),
				});
			},
		);
	};

	const changeMode = (mode: ImportMode) => {
		setDraft((current) => (current.mode === mode ? current : { ...current, mode, decisions: {} }));
	};

	const mapFile = (path: string, mapping: ImportMapping) => {
		setDraft((current) => {
			const previous = current.mappings[path];

			return previous?.language === mapping.language && previous.namespace === mapping.namespace
				? current
				: { ...current, mappings: { ...current.mappings, [path]: mapping }, decisions: {} };
		});
	};

	const decide = (entry: string, decision: ImportDecision) => {
		setDraft((current) =>
			current.decisions[entry] === decision
				? current
				: { ...current, decisions: { ...current.decisions, [entry]: decision } },
		);
	};

	const refresh = async () => {
		if (!canPreview) {
			return;
		}

		await run(
			async () =>
				previewImport(projectId, draft.files, {
					...settings(draft, detected),
					reviewToken: reviewed?.preview.reviewToken ?? undefined,
				}),
			({ preview }) => {
				const next = preview.decisionsReset ? { ...draft, decisions: {} } : draft;

				setDraft(next);
				setReviewed({ draft: next, preview });
				setStep('preview');

				if (preview.decisionsReset) {
					setError(
						'Translations changed or the previous review expired. Review the refreshed conflicts before applying.',
					);
				}
			},
		);
	};

	const apply = async () => {
		const token = reviewed?.preview.token;

		if (!canApply || !detected || !token) {
			return;
		}

		await run(
			async () => applyImport({ projectId, files: draft.files, settings: settings(draft, detected), token }),
			(result) => {
				if (result.kind === 'applied') {
					onApplied();

					return;
				}

				const next = { ...draft, decisions: {} };

				setDraft(next);
				setReviewed({ draft: next, preview: result.preview });
				setError(result.message);
			},
		);
	};

	return {
		step,
		draft,
		detected,
		filesValid: areFilesValid,
		preview: reviewed?.preview,
		isCurrentPreview,
		isProcessing,
		canPreview,
		canApply,
		error,
		chooseFiles,
		changeMode,
		mapFile,
		decide,
		refresh,
		apply,
		back: () => setStep('files'),
	};
}
