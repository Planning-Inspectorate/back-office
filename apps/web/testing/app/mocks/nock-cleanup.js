// Nock 14 patches Node's global HTTP client,
// and each Jest suite loads its own copy of Nock.
//
// Restore Nock after every Node suite so its hooks
// do not stack up and break later tests.
//
// Skip jsdom suites here because Nock expects
// the global Request API.
if (typeof window === 'undefined') {
	const { default: nock } = await import('nock');

	globalThis.afterAll?.(() => {
		nock.cleanAll();
		if (nock.isActive()) {
			nock.restore();
		}
	});
}

export {};
