//@ts-nocheck
import { jest } from '@jest/globals';
import nock from 'nock';
import {
	getExaminationLibraryPublish,
	postExaminationLibraryPublish,
	getExaminationLibraryUpdate,
	postExaminationLibraryUpdate
} from '../applications-examination-library-publish.controller.js';

describe('applications examination library publish controller', () => {
	let req;
	let res;

	beforeEach(() => {
		nock.cleanAll();
		req = {
			params: { caseId: '123', slug: 'application-documents' },
			query: { page: 1, pageSize: 25 },
			headers: {}
		};
		res = {
			locals: { case: { title: 'Test Case' } },
			status: jest.fn().mockReturnThis(),
			render: jest.fn(),
			redirect: jest.fn()
		};
	});

	afterEach(() => {
		nock.cleanAll();
	});

	describe('getExaminationLibraryPublish', () => {
		it('should return 404 if section does not exist', async () => {
			req.params.slug = 'unknown-slug';

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'in progress' }]);

			await getExaminationLibraryPublish(req, res);

			expect(res.status).toHaveBeenCalledWith(404);
			expect(res.render).toHaveBeenCalledWith('app/404');
		});

		it('should query published documents and total count, then render publish view', async () => {
			const mockPublishedDocs = {
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 20,
				items: [
					{
						caseId: 123,
						folderId: 10,
						isDeleted: false,
						latestDocumentVersion: {
							documentGuid: 'doc-1',
							fileName: 'app-form.pdf',
							description: 'Application Form',
							author: 'Applicant',
							draftExaminationLibraryReference: 'APP-001'
						}
					}
				]
			};

			const mockAllDocs = {
				page: 1,
				pageSize: 1,
				pageCount: 25,
				itemCount: 25,
				items: []
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.publishedStatus === 'published' && query.categoryCode === 'APP')
				.reply(200, mockPublishedDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => !query.publishedStatus && query.categoryCode === 'APP')
				.reply(200, mockAllDocs);

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'in progress' }]);

			await getExaminationLibraryPublish(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-publish.njk',
				expect.objectContaining({
					sectionHeading: 'Application documents',
					totalPublishedCount: 20,
					unpublishedCount: 5,
					hasUnpublishedItems: true,
					totalItemsText:
						'The Application documents category for the examination library will contain references for 20 items.',
					unpublishedInsetText:
						'5 items are not yet published and will not be assigned an examination library reference number. The other references have been adjusted to reflect this.',
					caseId: '123'
				})
			);
		});

		it('should render section page with error if unpublished category has 0 published documents or no documents', async () => {
			const mockEmptyDocs = {
				page: 1,
				pageSize: 25,
				pageCount: 0,
				itemCount: 0,
				items: []
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.publishedStatus === 'published' && query.categoryCode === 'APP')
				.reply(200, mockEmptyDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => !query.publishedStatus && query.categoryCode === 'APP')
				.reply(200, mockEmptyDocs);

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'unpublished' }]);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.categoryCode === 'APP' && !query.publishedStatus)
				.times(2)
				.reply(200, mockEmptyDocs);

			await getExaminationLibraryPublish(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-section.njk',
				expect.objectContaining({
					unpublishUrl:
						'/applications-service/case/123/examination-library/category/application-documents/unpublish',
					errors: 'Examination library category does not contain any new published documents'
				})
			);
		});

		it('should render section page with error if category is already published', async () => {
			const mockPublishedDocs = {
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 1,
				items: [{ guid: 'doc-1' }]
			};

			const mockAllDocs = {
				page: 1,
				pageSize: 1,
				pageCount: 1,
				itemCount: 1,
				items: [{ guid: 'doc-1' }]
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.publishedStatus === 'published' && query.categoryCode === 'APP')
				.reply(200, mockPublishedDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => !query.publishedStatus && query.categoryCode === 'APP')
				.reply(200, mockAllDocs);

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'published' }]);

			// Subsequent call from getExaminationLibrarySectionData (categoriesResponse is reused)
			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						!query.publishedStatus &&
						query.examinationLibraryReferenceLocked === 'true'
				)
				.reply(200, mockAllDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						!query.publishedStatus &&
						query.examinationLibraryReferenceLocked === 'false'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 1, itemCount: 0, items: [] });

			await getExaminationLibraryPublish(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-section.njk',
				expect.objectContaining({
					unpublishUrl:
						'/applications-service/case/123/examination-library/category/application-documents/unpublish',
					errors: 'Examination library category does not contain any new published documents'
				})
			);
		});

		it('should return 404 if section does not have a category code to publish', async () => {
			req.params.slug = 'deadlines-1';

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'in progress' }]);

			await getExaminationLibraryPublish(req, res);

			expect(res.status).toHaveBeenCalledWith(404);
			expect(res.render).toHaveBeenCalledWith('app/404');
		});

		it('should render publish view for a dynamic category', async () => {
			req.params.sectionSlug = 'events-and-hearings';
			req.params.slug = 'open-floor-hearing-1';

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [
					{
						categoryCode: 'EV1',
						categoryName: 'Open Floor Hearing 1',
						publishedStatus: 'in progress',
						source: 'TIMETABLE'
					}
				]);

			const documents = {
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 1,
				items: [
					{
						caseId: 123,
						folderId: 10,
						isDeleted: false,
						latestDocumentVersion: {
							documentGuid: 'doc-1',
							description: 'Hearing document',
							draftExaminationLibraryReference: 'EV1-001',
							author: 'Applicant'
						}
					}
				]
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.categoryCode === 'EV1' && query.publishedStatus === 'published')
				.reply(200, documents);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.categoryCode === 'EV1' && !query.publishedStatus)
				.reply(200, documents);

			await getExaminationLibraryPublish(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-publish.njk',
				expect.objectContaining({
					sectionHeading: 'Open Floor Hearing 1',
					categoryCode: 'EV1',
					publishUrl:
						'/applications-service/case/123/examination-library/category/events-and-hearings/open-floor-hearing-1/publish',
					backLink:
						'/applications-service/case/123/examination-library/category/events-and-hearings/open-floor-hearing-1'
				})
			);
		});
	});

	describe('postExaminationLibraryPublish', () => {
		it('should return 404 if section does not exist', async () => {
			req.params.slug = 'unknown-slug';

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'in progress' }]);

			await postExaminationLibraryPublish(req, res);

			expect(res.status).toHaveBeenCalledWith(404);
			expect(res.render).toHaveBeenCalledWith('app/404');
		});

		it('should publish static category and redirect with published=true', async () => {
			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'in progress' }]);

			nock('http://test/')
				.post('/applications/123/examination-library/publish', { categoryCode: 'APP' })
				.reply(200, { success: true });

			await postExaminationLibraryPublish(req, res);

			expect(res.redirect).toHaveBeenCalledWith(
				'/applications-service/case/123/examination-library/category/application-documents?published=true'
			);
		});

		it('should render section page with error when API returns 400 on publish', async () => {
			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'in progress' }]);

			nock('http://test/')
				.post('/applications/123/examination-library/publish', { categoryCode: 'APP' })
				.reply(400, {
					errors: 'Examination library category does not contain any new published documents'
				});

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.categoryCode === 'APP')
				.reply(200, { page: 1, pageSize: 25, pageCount: 0, itemCount: 0, items: [] });

			await postExaminationLibraryPublish(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-section.njk',
				expect.objectContaining({
					unpublishUrl:
						'/applications-service/case/123/examination-library/category/application-documents/unpublish',
					errors: 'Examination library category does not contain any new published documents'
				})
			);
		});

		it('should return 404 if section does not have a category code to publish', async () => {
			req.params.slug = 'deadlines-1';

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'in progress' }]);

			await postExaminationLibraryPublish(req, res);

			expect(res.status).toHaveBeenCalledWith(404);
			expect(res.render).toHaveBeenCalledWith('app/404');
		});

		it('should publish a dynamic category and redirect to its section', async () => {
			req.params.sectionSlug = 'events-and-hearings';
			req.params.slug = 'open-floor-hearing-1';

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [
					{
						categoryCode: 'EV1',
						categoryName: 'Open Floor Hearing 1',
						publishedStatus: 'in progress',
						source: 'TIMETABLE'
					}
				]);

			nock('http://test/')
				.post('/applications/123/examination-library/publish', { categoryCode: 'EV1' })
				.reply(200, { success: true });

			await postExaminationLibraryPublish(req, res);

			expect(res.redirect).toHaveBeenCalledWith(
				'/applications-service/case/123/examination-library/category/events-and-hearings/open-floor-hearing-1?published=true'
			);
		});
	});

	describe('getExaminationLibraryUpdate', () => {
		it('should render update view when category is published and has unlocked published documents', async () => {
			const mockPublishedDocs = {
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 2,
				items: [
					{
						caseId: 123,
						folderId: 10,
						isDeleted: false,
						latestDocumentVersion: {
							documentGuid: 'doc-1',
							fileName: 'app-form.pdf',
							description: 'Locked Form',
							author: 'Applicant',
							examinationRefNo: 'APP-001',
							examinationLibraryReferenceLocked: true
						}
					},
					{
						caseId: 123,
						folderId: 10,
						isDeleted: false,
						latestDocumentVersion: {
							documentGuid: 'doc-2',
							fileName: 'new-form.pdf',
							description: 'New Form',
							author: 'Applicant',
							draftExaminationLibraryReference: 'APP-002',
							examinationLibraryReferenceLocked: false
						}
					}
				]
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.publishedStatus === 'published' && query.categoryCode === 'APP')
				.reply(200, mockPublishedDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => !query.publishedStatus && query.categoryCode === 'APP')
				.reply(200, { page: 1, pageSize: 1, pageCount: 2, itemCount: 2, items: [] });

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'published' }]);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.publishedStatus === 'published' &&
						query.categoryCode === 'APP' &&
						query.examinationRefNo === 'true'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 1, itemCount: 1, items: [] });

			await getExaminationLibraryUpdate(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-publish.njk',
				expect.objectContaining({
					isUpdate: true,
					sectionHeading: 'Application documents',
					additionalCount: 1,
					hasAdditionalItems: true,
					additionalItemsText: '1 items on this page will be added to the library.',
					publishUrl:
						'/applications-service/case/123/examination-library/category/application-documents/update'
				})
			);
		});

		it('should render section page with error when published category has no unlocked published documents', async () => {
			const mockLockedDocs = {
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 1,
				items: [
					{
						caseId: 123,
						folderId: 10,
						isDeleted: false,
						latestDocumentVersion: {
							documentGuid: 'doc-1',
							examinationRefNo: 'APP-001',
							examinationLibraryReferenceLocked: true
						}
					}
				]
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.publishedStatus === 'published' && query.categoryCode === 'APP')
				.reply(200, mockLockedDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => !query.publishedStatus && query.categoryCode === 'APP')
				.reply(200, mockLockedDocs);

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'published' }]);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.publishedStatus === 'published' &&
						query.categoryCode === 'APP' &&
						query.examinationRefNo === 'true'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 1, itemCount: 1, items: [] });

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						!query.publishedStatus &&
						query.examinationLibraryReferenceLocked === 'true'
				)
				.reply(200, mockLockedDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.categoryCode === 'APP' &&
						!query.publishedStatus &&
						query.examinationLibraryReferenceLocked === 'false'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 1, itemCount: 0, items: [] });

			await getExaminationLibraryUpdate(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-section.njk',
				expect.objectContaining({
					unpublishUrl:
						'/applications-service/case/123/examination-library/category/application-documents/unpublish',
					errors: 'Examination library category does not contain any new published documents'
				})
			);
		});

		it('should render section page with error when category is not published', async () => {
			const mockUnlockedDocs = {
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 1,
				items: [
					{
						caseId: 123,
						folderId: 10,
						isDeleted: false,
						latestDocumentVersion: {
							documentGuid: 'doc-1',
							draftExaminationLibraryReference: 'APP-001',
							examinationLibraryReferenceLocked: false
						}
					}
				]
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.publishedStatus === 'published' && query.categoryCode === 'APP')
				.reply(200, mockUnlockedDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => !query.publishedStatus && query.categoryCode === 'APP')
				.reply(200, mockUnlockedDocs);

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'in progress' }]);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.publishedStatus === 'published' &&
						query.categoryCode === 'APP' &&
						query.examinationRefNo === 'true'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 1, itemCount: 0, items: [] });

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.categoryCode === 'APP' && !query.publishedStatus)
				.reply(200, mockUnlockedDocs);

			await getExaminationLibraryUpdate(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-section.njk',
				expect.objectContaining({
					unpublishUrl:
						'/applications-service/case/123/examination-library/category/application-documents/unpublish',
					errors: 'Examination library category does not contain any new published documents'
				})
			);
		});

		it('should propagate error if locked documents request fails', async () => {
			const mockDocs = {
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 1,
				items: [
					{
						caseId: 123,
						folderId: 10,
						isDeleted: false,
						latestDocumentVersion: {
							documentGuid: 'doc-1',
							draftExaminationLibraryReference: 'APP-001',
							examinationLibraryReferenceLocked: false
						}
					}
				]
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.publishedStatus === 'published' && query.categoryCode === 'APP')
				.reply(200, mockDocs);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => !query.publishedStatus && query.categoryCode === 'APP')
				.reply(200, mockDocs);

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'published' }]);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.publishedStatus === 'published' &&
						query.categoryCode === 'APP' &&
						query.examinationRefNo === 'true'
				)
				.reply(500, 'Internal Server Error');

			await expect(getExaminationLibraryUpdate(req, res)).rejects.toThrow();
		});

		it('should render update view for a dynamic category', async () => {
			req.params.sectionSlug = 'events-and-hearings';
			req.params.slug = 'open-floor-hearing-1';

			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [
					{
						categoryCode: 'EV1',
						categoryName: 'Open Floor Hearing 1',
						publishedStatus: 'published',
						source: 'TIMETABLE'
					}
				]);

			const documents = {
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 1,
				items: [
					{
						caseId: 123,
						folderId: 10,
						isDeleted: false,
						latestDocumentVersion: {
							documentGuid: 'doc-1',
							description: 'Hearing document',
							draftExaminationLibraryReference: 'EV1-001',
							author: 'Applicant'
						}
					}
				]
			};

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.categoryCode === 'EV1' &&
						query.publishedStatus === 'published' &&
						!query.examinationRefNo
				)
				.reply(200, documents);

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query((query) => query.categoryCode === 'EV1' && !query.publishedStatus)
				.reply(200, { page: 1, pageSize: 1, pageCount: 1, itemCount: 1, items: [] });

			nock('http://test/')
				.get('/applications/123/examination-library/documents')
				.query(
					(query) =>
						query.categoryCode === 'EV1' &&
						query.publishedStatus === 'published' &&
						query.examinationRefNo === 'true'
				)
				.reply(200, { page: 1, pageSize: 1, pageCount: 0, itemCount: 0, items: [] });

			await getExaminationLibraryUpdate(req, res);

			expect(res.render).toHaveBeenCalledWith(
				'applications/case-examination-library/examination-library-publish.njk',
				expect.objectContaining({
					isUpdate: true,
					categoryCode: 'EV1',
					publishUrl:
						'/applications-service/case/123/examination-library/category/events-and-hearings/open-floor-hearing-1/update',
					backLink:
						'/applications-service/case/123/examination-library/category/events-and-hearings/open-floor-hearing-1'
				})
			);
		});
	});

	describe('postExaminationLibraryUpdate', () => {
		it('should publish updates and redirect with published=true', async () => {
			nock('http://test/')
				.get('/applications/123/examination-library')
				.reply(200, [{ categoryCode: 'APP', publishedStatus: 'published' }]);

			nock('http://test/')
				.post('/applications/123/examination-library/publish', { categoryCode: 'APP' })
				.reply(200, { success: true });

			await postExaminationLibraryUpdate(req, res);

			expect(res.redirect).toHaveBeenCalledWith(
				'/applications-service/case/123/examination-library/category/application-documents?published=true'
			);
		});
	});
});
