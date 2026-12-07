/**
 * Runs `read` one at a time. A call made while a read is running gets one more read started
 * after it (several such calls share it), so what the caller holds always ends with a read that
 * began after the last call, and two reads never finish out of order. Measured on the blog on
 * 1 Dec 2026: a refresh asked by the CMS's webhook joined (or ran beside) a read begun before the
 * save committed, and the older read put back an article as it was before it was published or
 * withdrawn. Shared by the blog's snapshot, the article index and the offerings client.
 */
export function serialized<T>(read: () => Promise<T>): () => Promise<T> {
	let running: Promise<T> | null = null;
	let next: Promise<T> | null = null;
	const run = (): Promise<T> => {
		running = read().finally(() => {
			running = null;
		});
		return running;
	};
	return () => {
		if (running === null) return run();
		const after = (): Promise<T> => {
			next = null;
			return run();
		};
		next ??= running.then(after, after);
		return next;
	};
}
