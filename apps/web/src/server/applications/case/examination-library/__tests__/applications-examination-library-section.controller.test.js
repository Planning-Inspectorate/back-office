// @ts-nocheck
import nock from 'nock';
import { getExaminationLibrarySectionData } from '../applications-examination-library-section.controller.js';

describe('applications examination library section controller', () => {
	const caseId = 100000082;
	const categories = [
		{
			categoryCode: 'APP',
			categoryName: 'Application documents',
			publishedStatus: 'in progress',
			source: 'SYSTEM'
		},
		{
			categoryCode: 'EV1',
			categoryName: 'Open Floor Hearing 1',
			publishedStatus: 'in progress',
			source: 'TIMETABLE'
		},
		{
			categoryCode: 'PDA',
			categoryName: 'Procedural Deadline 1',
			publishedStatus: 'in progress',
			source: 'TIMETABLE'
		}
	];

	const documentsResponse = {
		items: [],
		totalItems: 0
	};

	const mockCategories = (response = categories) =>
		nock('http://test/').get(`/applications/${caseId}/examination-library`).reply(200, response);
	const mockDocuments = (categoryCode) =>
		nock('http://test/')
			.get(`/applications/${caseId}/examination-library/documents`)
			.query((query) => query.categoryCode === categoryCode)
			.reply(200, documentsResponse);

	beforeEach(() => {
		nock.cleanAll();
	});

	afterEach(() => {
		nock.cleanAll();
	});

	describe('#getExaminationLibrarySectionData', () => {
		it('should fetch documents using the static category code', async () => {
			mockCategories();

			const documentsRequest = mockDocuments('APP');
			const result = await getExaminationLibrarySectionData(caseId, 'application-documents');

			expect(documentsRequest.isDone()).toBe(true);
			expect(result.sectionViewModel.sectionHeading).toEqual('Application documents');
		});

		it('should fetch documents using the dynamic category code', async () => {
			mockCategories();

			const documentsRequest = mockDocuments('EV1');
			const result = await getExaminationLibrarySectionData(
				caseId,
				'open-floor-hearing-1',
				{},
				{ sectionSlug: 'events-and-hearings' }
			);

			expect(documentsRequest.isDone()).toBe(true);
			expect(result.sectionViewModel.sectionHeading).toEqual('Open Floor Hearing 1');
			expect(result.sectionUrl).toContain('/category/events-and-hearings/open-floor-hearing-1');
		});

		it('should resolve procedural deadline categories', async () => {
			mockCategories();

			const documentsRequest = mockDocuments('PDA');
			await getExaminationLibrarySectionData(
				caseId,
				'procedural-deadline-1',
				{},
				{ sectionSlug: 'procedural-deadlines' }
			);

			expect(documentsRequest.isDone()).toBe(true);
		});

		it('should resolve deadline categories', async () => {
			mockCategories([
				...categories,
				{
					categoryCode: 'REP1',
					categoryName: 'Deadline 1',
					publishedStatus: 'in progress',
					source: 'TIMETABLE'
				}
			]);

			const documentsRequest = mockDocuments('REP1');
			const result = await getExaminationLibrarySectionData(
				caseId,
				'deadline-1',
				{},
				{ sectionSlug: 'deadlines' }
			);

			expect(documentsRequest.isDone()).toBe(true);
			expect(result.sectionUrl).toContain('/category/deadlines/deadline-1');
		});

		it('should return null when the dynamic category does not exist', async () => {
			mockCategories();

			const result = await getExaminationLibrarySectionData(
				caseId,
				'unknown-hearing',
				{},
				{ sectionSlug: 'events-and-hearings' }
			);

			expect(result).toBeNull();
			expect(nock.isDone()).toBe(true);
		});

		it('should use prefetched categories and documents when provided', async () => {
			const result = await getExaminationLibrarySectionData(
				caseId,
				'application-documents',
				{},
				{
					categoriesResponse: categories,
					documentsResponse
				}
			);

			expect(result).not.toBeNull();
			expect(nock.isDone()).toBe(true);
		});

		it('should use the published status from the query string', async () => {
			mockCategories();
			nock('http://test/')
				.get(`/applications/${caseId}/examination-library/documents`)
				.query(
					(query) =>
						query.categoryCode === 'APP' && query.examinationLibraryReferenceLocked === 'true'
				)
				.reply(200, { ...documentsResponse, itemCount: 0 });
			nock('http://test/')
				.get(`/applications/${caseId}/examination-library/documents`)
				.query(
					(query) =>
						query.categoryCode === 'APP' && query.examinationLibraryReferenceLocked === 'false'
				)
				.reply(200, { ...documentsResponse, itemCount: 0 });

			const result = await getExaminationLibrarySectionData(caseId, 'application-documents', {
				published: 'true'
			});

			expect(result.sectionStatus).toEqual('published');
			expect(result.isPublishedQuery).toEqual(true);
			expect(nock.isDone()).toBe(true);
		});

		it('should query locked and waiting items separately when published and check waiting published items when count exceeds slice', async () => {
			mockCategories([{ ...categories[0], publishedStatus: 'published' }]);

			const lockedRequest = nock('http://test/')
				.get(`/applications/${caseId}/examination-library/documents`)
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						query.examinationLibraryReferenceLocked === 'true' &&
						query.pageSize === '25'
				)
				.reply(200, { page: 1, pageSize: 25, pageCount: 1, itemCount: 2, items: [] });

			const waitingSummaryRequest = nock('http://test/')
				.get(`/applications/${caseId}/examination-library/documents`)
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						query.examinationLibraryReferenceLocked === 'false' &&
						query.pageSize === '1' &&
						!query.publishedStatus
				)
				.reply(200, {
					page: 1,
					pageSize: 1,
					pageCount: 2,
					itemCount: 2,
					items: [
						{
							isDeleted: false,
							latestDocumentVersion: {
								publishedStatus: 'not_checked',
								examinationLibraryReferenceLocked: false
							}
						}
					]
				});

			const waitingPublishedCheckRequest = nock('http://test/')
				.get(`/applications/${caseId}/examination-library/documents`)
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						query.examinationLibraryReferenceLocked === 'false' &&
						query.publishedStatus === 'published' &&
						query.pageSize === '1'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 1, itemCount: 1, items: [] });

			const result = await getExaminationLibrarySectionData(caseId, 'application-documents');

			expect(lockedRequest.isDone()).toBe(true);
			expect(waitingSummaryRequest.isDone()).toBe(true);
			expect(waitingPublishedCheckRequest.isDone()).toBe(true);
			expect(result.hasUpdatesToPublish).toBe(true);
			expect(result.awaitingPublishToggleLink).toEqual({
				text: 'View items waiting to be added to the examination library (2)',
				href: `${result.sectionUrl}?view=waiting`
			});
		});

		it('should query full waiting page and locked count when ?view=waiting on published category', async () => {
			mockCategories([{ ...categories[0], publishedStatus: 'published' }]);

			const lockedCountRequest = nock('http://test/')
				.get(`/applications/${caseId}/examination-library/documents`)
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						query.examinationLibraryReferenceLocked === 'true' &&
						query.pageSize === '1'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 3, itemCount: 3, items: [] });

			const waitingDocsRequest = nock('http://test/')
				.get(`/applications/${caseId}/examination-library/documents`)
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						query.examinationLibraryReferenceLocked === 'false' &&
						query.pageSize === '50' &&
						query.page === '2' &&
						query.sortBy === 'description' &&
						!query.publishedStatus
				)
				.reply(200, { page: 2, pageSize: 50, pageCount: 2, itemCount: 55, items: [] });

			const waitingPublishedCheckRequest = nock('http://test/')
				.get(`/applications/${caseId}/examination-library/documents`)
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						query.examinationLibraryReferenceLocked === 'false' &&
						query.publishedStatus === 'published' &&
						query.pageSize === '1'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 1, itemCount: 0, items: [] });

			const result = await getExaminationLibrarySectionData(caseId, 'application-documents', {
				view: 'waiting',
				sortBy: 'description',
				pageSize: '50',
				page: '2'
			});

			expect(lockedCountRequest.isDone()).toBe(true);
			expect(waitingDocsRequest.isDone()).toBe(true);
			expect(waitingPublishedCheckRequest.isDone()).toBe(true);
			expect(result.awaitingPublishToggleLink).toEqual({
				text: 'View items in the examination library (3)',
				href: result.sectionUrl
			});
			expect(result.documentsResponse.itemCount).toBe(55);
			expect(result.sectionViewModel.sectionTable.caption).toBe(
				'Items waiting to be added to the examination library'
			);
			expect(result.sectionViewModel.sectionTable.head[0]).toEqual({ text: 'Draft reference' });
		});

		it('should return awaitingPublishToggleLink when unpublished category has waiting items', async () => {
			const result = await getExaminationLibrarySectionData(
				caseId,
				'application-documents',
				{},
				{
					categoriesResponse: [{ ...categories[0], publishedStatus: 'unpublished' }],
					documentsResponse: { ...documentsResponse, itemCount: 10 },
					waitingDocumentsResponse: { items: [], itemCount: 2 }
				}
			);

			expect(result.awaitingPublishToggleLink).toEqual({
				text: 'View items waiting to be added to the examination library (2)',
				href: `${result.sectionUrl}?view=waiting`
			});
		});

		it('should return null awaitingPublishToggleLink when category is in progress or waiting items count is 0', async () => {
			const inProgressResult = await getExaminationLibrarySectionData(
				caseId,
				'application-documents',
				{},
				{
					categoriesResponse: categories,
					documentsResponse: { ...documentsResponse, itemCount: 0 }
				}
			);

			expect(inProgressResult.awaitingPublishToggleLink).toBeNull();

			const emptyWaitingResult = await getExaminationLibrarySectionData(
				caseId,
				'application-documents',
				{},
				{
					categoriesResponse: [{ ...categories[0], publishedStatus: 'published' }],
					documentsResponse: { ...documentsResponse, itemCount: 10 },
					waitingDocumentsResponse: { items: [], itemCount: 0 }
				}
			);

			expect(emptyWaitingResult.awaitingPublishToggleLink).toBeNull();
		});
	});
});
