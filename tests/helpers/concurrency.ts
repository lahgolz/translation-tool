import database from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { setTimeout as delay } from 'node:timers/promises';

import { normalizeAccountEmail } from '#users/lib/account_email';

const MAX_WAIT_ATTEMPTS = 100;
const POLL_INTERVAL_MS = 50;

type Lock = (transaction: TransactionClientContract) => Promise<unknown>;

export async function waitForBlocked(blocker: TransactionClientContract | number, count = 1): Promise<number[]> {
	let pid: number;

	if (typeof blocker === 'number') {
		pid = blocker;
	} else {
		const { rows } = await blocker.rawQuery<{ rows: { pid: number }[] }>('select pg_backend_pid() as pid');
		pid = rows[0].pid;
	}

	for (let attempt = 0; attempt < MAX_WAIT_ATTEMPTS; attempt += 1) {
		const { rows } = await database.rawQuery<{ rows: { pid: number }[] }>(
			`
			with recursive activity as materialized (
				select pid, pg_blocking_pids(pid) as blockers
				from pg_stat_activity
				where datname = current_database() and wait_event_type = 'Lock'
			), waiting(pid) as (
				select pid from activity where ? = any(blockers)
				union
				select activity.pid from activity join waiting on waiting.pid = any(activity.blockers)
			)
			select pid from waiting order by pid
		`,
			[pid],
		);

		if (rows.length >= count) {
			return rows.map((row) => row.pid);
		}

		await delay(POLL_INTERVAL_MS);
	}

	throw new Error(`Expected ${count} transactions blocked by PostgreSQL backend ${pid}.`);
}

export async function competeSettled<const T extends readonly Promise<unknown>[]>(
	lock: Lock,
	start: () => T,
): Promise<{ -readonly [K in keyof T]: PromiseSettledResult<Awaited<T[K]>> }> {
	if (database.connection().dialect.name !== 'postgres') {
		return Promise.allSettled(start());
	}

	const blocker = await database.transaction();
	let pending: Promise<{ -readonly [K in keyof T]: PromiseSettledResult<Awaited<T[K]>> }> | undefined;

	try {
		await lock(blocker);

		const writes = start();
		pending = Promise.allSettled(writes);

		await waitForBlocked(blocker, writes.length);
		await blocker.commit();

		return await pending;
	} finally {
		if (!blocker.isCompleted) {
			await blocker.rollback();
		}

		await pending;
	}
}

export async function compete<const T extends readonly Promise<unknown>[]>(
	lock: Lock,
	start: () => T,
): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
	const results = await competeSettled(lock, start);

	return results.map((result) => {
		if (result.status === 'rejected') {
			throw result.reason;
		}

		return result.value;
	}) as { -readonly [K in keyof T]: Awaited<T[K]> };
}

export function holdMembershipRecipient(email: string): Lock {
	return async (transaction) =>
		transaction.rawQuery('select pg_advisory_xact_lock(hashtextextended(?, 0))', [
			`memberships:${normalizeAccountEmail(email)}`,
		]);
}
