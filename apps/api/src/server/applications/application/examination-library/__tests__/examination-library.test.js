// @ts-nocheck
import { request } from '#app-test';
import { jest } from '@jest/globals';
import config from '#config/config.js';
import { databaseConnector } from '#utils/database-connector.js';
import { sendToQueue } from '#infrastructure/service-bus-queue-client.js';
import {
	EXAMINATION_LIBRARY_PUBLISH_QUEUE,
	EXAMINATION_LIBRARY_UNPUBLISH_QUEUE
} from '#infrastructure/queues.js';

describe('Examination Library Routes', () => {
	const caseId = 1;

	beforeEach(() => {
		sendToQueue.mockResolvedValue();
	});
	afterEach(() => {
		jest.clearAllMocks();
	});

	describe('GET /applications/:id/examination-library', () => {
		it('should fetch categories from the database', async () => {
			const mockCategories = [{ id: 1, categoryCode: 'APP', categoryName: 'Application' }];
			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue(mockCategories);

			const response = await request.get(
				`/applications/${caseId}/examination-library?categoryCode=APP`
			);

			expect(response.status).toBe(200);
			expect(response.body).toEqual(mockCategories);
			expect(databaseConnector.examinationLibraryCategory.findMany).toHaveBeenCalledWith({
				where: { caseId, categoryCode: 'APP' },
				orderBy: { id: 'asc' }
			});
		});

		it('should include examination timetable dates when requested', async () => {
			const mockCategories = [
				{
					id: 1,
					categoryCode: 'EV1',
					categoryName: 'Open Floor Hearing 1',
					source: 'TIMETABLE',
					ExaminationTimetableItem: {
						date: '2026-11-23T00:00:00.000Z',
						startDate: '2026-11-22T00:00:00.000Z'
					}
				}
			];
			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue(mockCategories);
			const response = await request.get(
				`/applications/${caseId}/examination-library?includeTimetableDates=true`
			);
			expect(response.status).toBe(200);
			expect(response.body).toEqual(mockCategories);
			expect(databaseConnector.examinationLibraryCategory.findMany).toHaveBeenCalledWith({
				where: { caseId },
				include: {
					ExaminationTimetableItem: {
						select: {
							date: true,
							startDate: true
						}
					}
				},
				orderBy: { id: 'asc' }
			});
		});
		it('should not include examination timetable dates when not requested', async () => {
			const mockCategories = [
				{
					id: 1,
					categoryCode: 'EV1',
					categoryName: 'Open Floor Hearing 1',
					source: 'TIMETABLE'
				}
			];
			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue(mockCategories);
			const response = await request.get(`/applications/${caseId}/examination-library`);
			expect(response.status).toBe(200);
			expect(response.body).toEqual(mockCategories);
			expect(databaseConnector.examinationLibraryCategory.findMany).toHaveBeenCalledWith({
				where: { caseId },
				orderBy: { id: 'asc' }
			});
		});
		it('should return 400 when includeTimetableDates is invalid', async () => {
			const response = await request.get(
				`/applications/${caseId}/examination-library?includeTimetableDates=invalid`
			);
			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors: {
					includeTimetableDates: 'Include timetable dates must be a boolean'
				}
			});
			expect(databaseConnector.examinationLibraryCategory.findMany).not.toHaveBeenCalled();
		});
	});

	describe('POST /applications/:id/examination-library', () => {
		it('should create category from single object payload in the database', async () => {
			const payload = { categoryCode: 'APP', categoryName: 'Application' };
			databaseConnector.examinationLibraryCategory.createMany.mockResolvedValue({ count: 1 });

			const response = await request
				.post(`/applications/${caseId}/examination-library`)
				.send(payload);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({ count: 1 });
			expect(databaseConnector.examinationLibraryCategory.createMany).toHaveBeenCalledWith({
				data: [{ categoryCode: 'APP', categoryName: 'Application', source: 'STATIC', caseId }]
			});
		});

		it('should create categories from an array payload in the database', async () => {
			const payload = [
				{ categoryCode: 'APP', categoryName: 'Application' },
				{ categoryCode: 'PLN', categoryName: 'Plans' }
			];
			databaseConnector.examinationLibraryCategory.createMany.mockResolvedValue({ count: 2 });

			const response = await request
				.post(`/applications/${caseId}/examination-library`)
				.send(payload);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({ count: 2 });
			expect(databaseConnector.examinationLibraryCategory.createMany).toHaveBeenCalledWith({
				data: [
					{ categoryCode: 'APP', categoryName: 'Application', source: 'STATIC', caseId },
					{ categoryCode: 'PLN', categoryName: 'Plans', source: 'STATIC', caseId }
				]
			});
		});

		it('should return flat validation errors when required fields are missing on single object', async () => {
			const response = await request
				.post(`/applications/${caseId}/examination-library`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors: {
					categoryName: 'Category name is required and must be a string'
				}
			});
		});

		it('should return flat validation errors when field types are invalid on single object', async () => {
			const response = await request
				.post(`/applications/${caseId}/examination-library`)
				.send({ categoryCode: 123, categoryName: '' });

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors: {
					categoryCode: 'Category code is required and must be a string',
					categoryName: 'Category name is required and must be a string'
				}
			});
		});

		it('should return 400 error when duplicate category is created (P2002)', async () => {
			const error = new Error('Unique constraint failed');
			// @ts-ignore
			error.code = 'P2002';
			databaseConnector.examinationLibraryCategory.createMany.mockRejectedValue(error);

			const response = await request
				.post(`/applications/${caseId}/examination-library`)
				.send({ categoryCode: 'APP', categoryName: 'Application' });

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors:
					'An examination library category with this code and name already exists for this case'
			});
		});
	});

	describe('GET /applications/:id/examination-library/documents', () => {
		it('should fetch and paginate documents from the database', async () => {
			const mockDocuments = [
				{
					guid: 'doc-1',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant A',
						description: 'Document A',
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				},
				{
					guid: 'doc-2',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant B',
						description: 'Document B',
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				}
			];

			databaseConnector.document.findMany.mockResolvedValue(mockDocuments);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents?categoryCode=APP&publishedStatus=published`
			);

			expect(response.status).toBe(200);

			expect(response.body).toEqual({
				page: 1,
				pageSize: 25,
				pageCount: 1,
				itemCount: 2,
				items: [
					{
						...mockDocuments[0],
						latestDocumentVersion: {
							...mockDocuments[0].latestDocumentVersion,
							draftExaminationLibraryReference: 'APP-001'
						}
					},
					{
						...mockDocuments[1],
						latestDocumentVersion: {
							...mockDocuments[1].latestDocumentVersion,
							draftExaminationLibraryReference: 'APP-002'
						}
					}
				]
			});

			expect(databaseConnector.document.findMany).toHaveBeenCalledWith({
				where: {
					caseId,
					latestDocumentVersion: {
						examinationLibraryCategoryId: { not: null },
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						},
						publishedStatus: 'published'
					}
				},
				include: {
					latestDocumentVersion: {
						include: {
							ExaminationLibraryCategory: true
						}
					}
				}
			});
		});
		it('should apply the default Examination Library sort when sortBy is not provided', async () => {
			const mockDocuments = [
				{
					guid: 'individual',
					latestDocumentVersion: {
						typeOfParty: 'Individual',
						author: 'Alpha',
						description: 'Document'
					}
				},
				{
					guid: 'local-authority',
					latestDocumentVersion: {
						typeOfParty: 'Local authority',
						author: 'Alpha',
						description: 'Document'
					}
				},
				{
					guid: 'applicant',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Alpha',
						description: 'Document'
					}
				}
			];

			databaseConnector.document.findMany.mockResolvedValue(mockDocuments);

			const response = await request.get(`/applications/${caseId}/examination-library/documents`);

			expect(response.body.items.map(({ guid }) => guid)).toEqual([
				'applicant',
				'local-authority',
				'individual'
			]);
		});

		it('should apply selected sort before pagination', async () => {
			const mockDocuments = [
				{
					guid: 'doc-6',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Foxtrot'
					}
				},
				{
					guid: 'doc-5',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Echo'
					}
				},
				{
					guid: 'doc-4',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Delta'
					}
				},
				{
					guid: 'doc-3',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Charlie'
					}
				},
				{
					guid: 'doc-2',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Bravo'
					}
				},
				{
					guid: 'doc-1',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Alpha'
					}
				}
			];

			databaseConnector.document.findMany.mockResolvedValue(mockDocuments);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents?sortBy=%2Bdescription&page=2&pageSize=2`
			);

			expect(response.status).toBe(200);

			expect(response.body).toEqual({
				page: 2,
				pageSize: 2,
				pageCount: 3,
				itemCount: 6,
				items: [
					expect.objectContaining({ guid: 'doc-3' }),
					expect.objectContaining({ guid: 'doc-4' })
				]
			});
		});

		it('should continue draft references after locked examination library references', async () => {
			const mockDocuments = [
				{
					guid: 'locked',
					latestDocumentVersion: {
						examinationRefNo: 'APP-012',
						examinationLibraryReferenceLocked: true,
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				},
				{
					guid: 'new',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'New document',
						examinationRefNo: null,
						examinationLibraryReferenceLocked: false,
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				}
			];

			databaseConnector.document.findMany.mockResolvedValue(mockDocuments);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents?categoryCode=APP`
			);

			const newDocument = response.body.items.find(({ guid }) => guid === 'new');

			expect(newDocument.latestDocumentVersion.draftExaminationLibraryReference).toBe('APP-013');
		});

		it('should filter by examinationLibraryReferenceLocked=true in the database query', async () => {
			databaseConnector.document.findMany.mockResolvedValue([
				{
					guid: 'locked',
					latestDocumentVersion: {
						examinationRefNo: 'APP-001',
						examinationLibraryReferenceLocked: true,
						ExaminationLibraryCategory: { categoryCode: 'APP' }
					}
				}
			]);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents?categoryCode=APP&examinationLibraryReferenceLocked=true`
			);

			expect(response.status).toBe(200);
			expect(response.body.itemCount).toBe(1);
			expect(databaseConnector.document.findMany).toHaveBeenCalledWith({
				where: {
					caseId,
					latestDocumentVersion: {
						examinationLibraryCategoryId: { not: null },
						ExaminationLibraryCategory: { categoryCode: 'APP' },
						examinationLibraryReferenceLocked: true
					}
				},
				include: {
					latestDocumentVersion: {
						include: {
							ExaminationLibraryCategory: true
						}
					}
				}
			});
		});

		it('should filter to unlocked items after computing draft references when examinationLibraryReferenceLocked=false', async () => {
			databaseConnector.document.findMany.mockResolvedValue([
				{
					guid: 'locked',
					latestDocumentVersion: {
						examinationRefNo: 'APP-012',
						examinationLibraryReferenceLocked: true,
						ExaminationLibraryCategory: { categoryCode: 'APP' }
					}
				},
				{
					guid: 'waiting',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Waiting document',
						examinationRefNo: null,
						examinationLibraryReferenceLocked: false,
						ExaminationLibraryCategory: { categoryCode: 'APP' }
					}
				}
			]);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents?categoryCode=APP&examinationLibraryReferenceLocked=false`
			);

			expect(response.status).toBe(200);
			expect(response.body.itemCount).toBe(1);
			expect(response.body.items).toHaveLength(1);
			expect(response.body.items[0].guid).toBe('waiting');
			expect(response.body.items[0].latestDocumentVersion.draftExaminationLibraryReference).toBe(
				'APP-013'
			);
			expect(databaseConnector.document.findMany).toHaveBeenCalledWith({
				where: {
					caseId,
					latestDocumentVersion: {
						examinationLibraryCategoryId: { not: null },
						ExaminationLibraryCategory: { categoryCode: 'APP' }
					}
				},
				include: {
					latestDocumentVersion: {
						include: {
							ExaminationLibraryCategory: true
						}
					}
				}
			});
		});

		it('should return 400 when examinationLibraryReferenceLocked has an invalid value', async () => {
			const response = await request.get(
				`/applications/${caseId}/examination-library/documents?examinationLibraryReferenceLocked=invalid`
			);

			expect(response.status).toBe(400);
		});

		it('should keep locked unpublished refs for draft numbering when filtering unlocked published items', async () => {
			databaseConnector.document.findMany.mockResolvedValue([
				{
					guid: 'locked-unpublished',
					latestDocumentVersion: {
						publishedStatus: 'unpublished',
						examinationRefNo: 'APP-005',
						examinationLibraryReferenceLocked: true,
						ExaminationLibraryCategory: { categoryCode: 'APP' }
					}
				},
				{
					guid: 'waiting-not-checked',
					latestDocumentVersion: {
						publishedStatus: 'not_checked',
						examinationRefNo: null,
						examinationLibraryReferenceLocked: false,
						ExaminationLibraryCategory: { categoryCode: 'APP' }
					}
				},
				{
					guid: 'waiting-published',
					latestDocumentVersion: {
						publishedStatus: 'published',
						examinationRefNo: null,
						examinationLibraryReferenceLocked: false,
						ExaminationLibraryCategory: { categoryCode: 'APP' }
					}
				}
			]);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents?categoryCode=APP&publishedStatus=published&examinationLibraryReferenceLocked=false`
			);

			expect(response.status).toBe(200);
			expect(response.body.itemCount).toBe(1);
			expect(response.body.items[0].guid).toBe('waiting-published');
			expect(response.body.items[0].latestDocumentVersion.draftExaminationLibraryReference).toBe(
				'APP-007'
			);
			expect(databaseConnector.document.findMany).toHaveBeenCalledWith({
				where: {
					caseId,
					latestDocumentVersion: {
						examinationLibraryCategoryId: { not: null },
						ExaminationLibraryCategory: { categoryCode: 'APP' }
					}
				},
				include: {
					latestDocumentVersion: {
						include: {
							ExaminationLibraryCategory: true
						}
					}
				}
			});
		});
	});

	describe('GET /applications/:id/examination-library/documents/:documentGuid/draft-reference', () => {
		it('should not generate a draft reference for no examination library category', async () => {
			const response = await request.get(
				`/applications/${caseId}/examination-library/documents/doc-1/draft-reference?categoryCode=NELC`
			);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				draftExaminationLibraryReference: null
			});

			expect(databaseConnector.document.findMany).not.toHaveBeenCalled();
		});

		it('should return the draft reference after existing locked references', async () => {
			const mockDocuments = [
				{
					guid: 'locked-1',
					latestDocumentVersion: {
						examinationRefNo: 'APP-011',
						examinationLibraryReferenceLocked: true,
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				},
				{
					guid: 'locked-2',
					latestDocumentVersion: {
						examinationRefNo: 'APP-012',
						examinationLibraryReferenceLocked: true,
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				},
				{
					guid: 'doc-1',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'New document',
						examinationRefNo: null,
						examinationLibraryReferenceLocked: false,
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				}
			];

			databaseConnector.document.findMany.mockResolvedValue(mockDocuments);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents/doc-1/draft-reference?categoryCode=APP`
			);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				draftExaminationLibraryReference: 'APP-013'
			});
		});

		it('should return the draft reference for the requested document', async () => {
			const mockDocuments = [
				{
					guid: 'doc-1',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Alpha',
						description: 'Document A',
						examinationRefNo: null,
						examinationLibraryReferenceLocked: false,
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				},
				{
					guid: 'doc-2',
					latestDocumentVersion: {
						typeOfParty: 'Applicant',
						author: 'Bravo',
						description: 'Document B',
						examinationRefNo: null,
						examinationLibraryReferenceLocked: false,
						ExaminationLibraryCategory: {
							categoryCode: 'APP'
						}
					}
				}
			];

			databaseConnector.document.findMany.mockResolvedValue(mockDocuments);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents/doc-2/draft-reference?categoryCode=APP`
			);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				draftExaminationLibraryReference: 'APP-002'
			});
		});

		it('should return null when the requested document is not found', async () => {
			databaseConnector.document.findMany.mockResolvedValue([]);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents/missing/draft-reference?categoryCode=APP`
			);

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				draftExaminationLibraryReference: null
			});
		});
	});

	describe('POST /applications/:id/examination-library/publish', () => {
		const validDocGuid = '3e9b11df-5527-4a0b-9df0-7d0891d4d812';

		it('should publish examination library category successfully given categoryCode', async () => {
			const mockCategory = { id: 10, categoryCode: 'APP', categoryName: 'Application form' };
			const mockCategoryDocs = [
				{
					guid: validDocGuid,
					latestDocumentVersion: {
						version: 1,
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Application document',
						publishedStatus: 'published',
						examinationLibraryCategoryId: 10,
						ExaminationLibraryCategory: mockCategory
					}
				}
			];
			const mockPublishedDocs = [
				{
					guid: validDocGuid,
					latestDocumentVersion: {
						version: 1,
						examinationRefNo: 'APP-001',
						ExaminationLibraryCategory: {
							categoryCode: 'APP',
							categoryName: 'Application form'
						}
					}
				}
			];

			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([mockCategory]);
			databaseConnector.document.findMany
				.mockResolvedValueOnce(mockCategoryDocs)
				.mockResolvedValueOnce(mockPublishedDocs);
			databaseConnector.examinationLibraryCategory.updateMany.mockResolvedValue({ count: 1 });
			databaseConnector.documentVersion.update.mockResolvedValue({});
			databaseConnector.case.findUnique.mockResolvedValue({ reference: 'EN010001' });

			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				caseReference: 'EN010001',
				examinationDocuments: [
					{
						documentGuid: validDocGuid,
						documentExaminationReference: 'APP-001',
						categoryCode: 'APP',
						categoryName: 'Application form'
					}
				]
			});
			expect(databaseConnector.examinationLibraryCategory.findMany).toHaveBeenCalledWith({
				where: { caseId, categoryCode: 'APP' },
				orderBy: { id: 'asc' }
			});
			expect(databaseConnector.examinationLibraryCategory.updateMany).toHaveBeenCalledWith({
				where: { caseId, categoryCode: 'APP' },
				data: { publishedStatus: 'published' }
			});
			expect(sendToQueue).toHaveBeenCalledWith(EXAMINATION_LIBRARY_PUBLISH_QUEUE, {
				caseReference: 'EN010001',
				examinationDocuments: [
					{
						documentGuid: validDocGuid,
						documentExaminationReference: 'APP-001',
						categoryCode: 'APP',
						categoryName: 'Application form'
					}
				]
			});
		});

		it('should not overwrite examinationRefNo for documents with locked reference numbers when republishing', async () => {
			const mockCategory = {
				id: 10,
				categoryCode: 'APP',
				categoryName: 'Application form',
				publishedStatus: 'unpublished'
			};
			const lockedDocGuid = 'locked-doc-guid-1';
			const newDocGuid = 'new-doc-guid-2';

			const mockCategoryDocs = [
				{
					guid: lockedDocGuid,
					latestDocumentVersion: {
						version: 1,
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Existing locked document',
						examinationRefNo: 'APP-001',
						examinationLibraryReferenceLocked: true,
						examinationLibraryCategoryId: 10,
						ExaminationLibraryCategory: mockCategory
					}
				},
				{
					guid: newDocGuid,
					latestDocumentVersion: {
						version: 1,
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'New published document',
						publishedStatus: 'published',
						examinationLibraryReferenceLocked: false,
						examinationLibraryCategoryId: 10,
						ExaminationLibraryCategory: mockCategory
					}
				}
			];

			const mockPublishedDocs = [
				{
					guid: lockedDocGuid,
					latestDocumentVersion: {
						version: 1,
						examinationRefNo: 'APP-001',
						ExaminationLibraryCategory: mockCategory
					}
				},
				{
					guid: newDocGuid,
					latestDocumentVersion: {
						version: 1,
						examinationRefNo: 'APP-002',
						ExaminationLibraryCategory: mockCategory
					}
				}
			];

			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([mockCategory]);
			databaseConnector.document.findMany
				.mockResolvedValueOnce(mockCategoryDocs)
				.mockResolvedValueOnce(mockPublishedDocs);
			databaseConnector.examinationLibraryCategory.updateMany.mockResolvedValue({ count: 1 });
			databaseConnector.documentVersion.update.mockResolvedValue({});
			databaseConnector.case.findUnique.mockResolvedValue({ reference: 'EN010001' });

			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(200);
			expect(databaseConnector.documentVersion.update).toHaveBeenCalledTimes(1);
			expect(databaseConnector.documentVersion.update).toHaveBeenCalledWith({
				where: {
					documentGuid_version: {
						documentGuid: newDocGuid,
						version: 1
					}
				},
				data: {
					examinationLibraryReferenceLocked: true,
					examinationRefNo: 'APP-002'
				}
			});
		});

		it('should return 400 when publish request body is empty', async () => {
			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({});

			expect(response.status).toBe(400);
			expect(response.body.errors).toBeDefined();
			expect(sendToQueue).not.toHaveBeenCalled();
		});

		it('should return 400 when categoryCode is missing or invalid', async () => {
			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({ categoryCode: 123 });

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors: {
					categoryCode: 'Category code is required and must be a string'
				}
			});
			expect(sendToQueue).not.toHaveBeenCalled();
		});

		it('should return 404 when category is not found to publish', async () => {
			databaseConnector.document.findMany.mockResolvedValue([]);
			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([]);

			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({ categoryCode: 'NONEXISTENT' });

			expect(response.status).toBe(404);
			expect(response.body).toEqual({ errors: `Case ${caseId} not found` });
			expect(sendToQueue).not.toHaveBeenCalled();
		});

		it('should return 400 when category has no published documents to publish', async () => {
			const mockCategory = { id: 10, categoryCode: 'APP', categoryName: 'Application form' };
			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([mockCategory]);
			databaseConnector.document.findMany.mockResolvedValue([]);

			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors: 'Examination library category does not contain any new published documents'
			});
			expect(sendToQueue).not.toHaveBeenCalled();
		});

		it('should return 400 when category is already published and has no new unlocked published documents', async () => {
			const mockCategory = {
				id: 10,
				categoryCode: 'APP',
				categoryName: 'Application form',
				publishedStatus: 'published'
			};
			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([mockCategory]);
			databaseConnector.document.findMany.mockResolvedValue([
				{
					guid: '1e9b11df-5527-4a0b-9df0-7d0891d4d810',
					isDeleted: false,
					latestDocumentVersion: {
						version: 1,
						publishedStatus: 'published',
						examinationRefNo: 'APP-001',
						examinationLibraryReferenceLocked: true
					}
				}
			]);

			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors: 'Examination library category does not contain any new published documents'
			});
			expect(sendToQueue).not.toHaveBeenCalled();
		});

		it('should return 200 and publish new unlocked documents when category is already published', async () => {
			const mockCategory = {
				id: 10,
				categoryCode: 'APP',
				categoryName: 'Application form',
				publishedStatus: 'published'
			};
			const lockedDocGuid = '1e9b11df-5527-4a0b-9df0-7d0891d4d810';
			const newDocGuid = '2e9b11df-5527-4a0b-9df0-7d0891d4d811';

			const mockCategoryDocs = [
				{
					guid: lockedDocGuid,
					isDeleted: false,
					latestDocumentVersion: {
						version: 1,
						publishedStatus: 'published',
						examinationRefNo: 'APP-001',
						examinationLibraryReferenceLocked: true,
						ExaminationLibraryCategory: mockCategory
					}
				},
				{
					guid: newDocGuid,
					isDeleted: false,
					latestDocumentVersion: {
						version: 1,
						publishedStatus: 'published',
						examinationRefNo: null,
						examinationLibraryReferenceLocked: false,
						ExaminationLibraryCategory: mockCategory
					}
				}
			];

			const mockPublishedDocs = [
				{
					guid: lockedDocGuid,
					latestDocumentVersion: {
						version: 1,
						examinationRefNo: 'APP-001',
						ExaminationLibraryCategory: mockCategory
					}
				},
				{
					guid: newDocGuid,
					latestDocumentVersion: {
						version: 1,
						examinationRefNo: 'APP-002',
						ExaminationLibraryCategory: mockCategory
					}
				}
			];

			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([mockCategory]);
			databaseConnector.document.findMany
				.mockResolvedValueOnce(mockCategoryDocs)
				.mockResolvedValueOnce(mockPublishedDocs);
			databaseConnector.examinationLibraryCategory.updateMany.mockResolvedValue({ count: 1 });
			databaseConnector.documentVersion.update.mockResolvedValue({});
			databaseConnector.case.findUnique.mockResolvedValue({ reference: 'EN010001' });

			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(200);
			expect(databaseConnector.documentVersion.update).toHaveBeenCalledTimes(1);
			expect(databaseConnector.documentVersion.update).toHaveBeenCalledWith({
				where: {
					documentGuid_version: {
						documentGuid: newDocGuid,
						version: 1
					}
				},
				data: {
					examinationLibraryReferenceLocked: true,
					examinationRefNo: 'APP-002'
				}
			});
			expect(sendToQueue).toHaveBeenCalledTimes(1);
		});

		it('should exclude unpublished and deleted documents from receiving EL references', async () => {
			const mockCategory = { id: 10, categoryCode: 'APP', categoryName: 'Application form' };
			const publishedDocGuid = '3e9b11df-5527-4a0b-9df0-7d0891d4d812';
			const unpublishedDocGuid = '4e9b11df-5527-4a0b-9df0-7d0891d4d813';
			const deletedDocGuid = '5e9b11df-5527-4a0b-9df0-7d0891d4d814';

			const mockCategoryDocs = [
				{
					guid: publishedDocGuid,
					isDeleted: false,
					latestDocumentVersion: {
						version: 1,
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Published document',
						publishedStatus: 'published',
						isDeleted: false,
						examinationLibraryCategoryId: 10,
						ExaminationLibraryCategory: mockCategory
					}
				},
				{
					guid: unpublishedDocGuid,
					isDeleted: false,
					latestDocumentVersion: {
						version: 1,
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Unpublished document',
						publishedStatus: 'not_checked',
						isDeleted: false,
						examinationLibraryCategoryId: 10,
						ExaminationLibraryCategory: mockCategory
					}
				},
				{
					guid: deletedDocGuid,
					isDeleted: true,
					latestDocumentVersion: {
						version: 1,
						typeOfParty: 'Applicant',
						author: 'Applicant',
						description: 'Deleted document',
						publishedStatus: 'published',
						isDeleted: true,
						examinationLibraryCategoryId: 10,
						ExaminationLibraryCategory: mockCategory
					}
				}
			];

			const mockPublishedDocs = [
				{
					guid: publishedDocGuid,
					latestDocumentVersion: {
						version: 1,
						examinationRefNo: 'APP-001',
						examinationLibraryReferenceLocked: true,
						ExaminationLibraryCategory: {
							categoryCode: 'APP',
							categoryName: 'Application form'
						}
					}
				}
			];

			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([mockCategory]);
			databaseConnector.document.findMany
				.mockResolvedValueOnce(mockCategoryDocs)
				.mockResolvedValueOnce(mockPublishedDocs);
			databaseConnector.examinationLibraryCategory.updateMany.mockResolvedValue({ count: 1 });
			databaseConnector.documentVersion.update.mockResolvedValue({});
			databaseConnector.case.findUnique.mockResolvedValue({ reference: 'EN010001' });

			const response = await request
				.post(`/applications/${caseId}/examination-library/publish`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(200);
			// Only the published, non-deleted document version was updated
			expect(databaseConnector.documentVersion.update).toHaveBeenCalledTimes(1);
			expect(databaseConnector.documentVersion.update).toHaveBeenCalledWith({
				where: {
					documentGuid_version: {
						documentGuid: publishedDocGuid,
						version: 1
					}
				},
				data: {
					examinationLibraryReferenceLocked: true,
					examinationRefNo: 'APP-001'
				}
			});
		});
	});

	describe('POST /applications/:id/examination-library/unpublish', () => {
		it('should unpublish examination library category successfully given categoryCode', async () => {
			const mockCategory = {
				id: 10,
				categoryCode: 'APP',
				categoryName: 'Application form',
				publishedStatus: 'published'
			};

			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([mockCategory]);
			databaseConnector.examinationLibraryCategory.updateMany.mockResolvedValue({ count: 1 });
			databaseConnector.case.findUnique.mockResolvedValue({ reference: 'EN010001' });

			const response = await request
				.post(`/applications/${caseId}/examination-library/unpublish`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(200);
			expect(response.body).toEqual({
				caseReference: 'EN010001',
				categories: ['APP']
			});
			expect(databaseConnector.examinationLibraryCategory.findMany).toHaveBeenCalledWith({
				where: { caseId, categoryCode: 'APP' },
				orderBy: { id: 'asc' }
			});
			expect(databaseConnector.examinationLibraryCategory.updateMany).toHaveBeenCalledWith({
				where: { caseId, categoryCode: { in: ['APP'] } },
				data: { publishedStatus: 'unpublished' }
			});
			expect(sendToQueue).toHaveBeenCalledWith(EXAMINATION_LIBRARY_UNPUBLISH_QUEUE, {
				caseReference: 'EN010001',
				categories: ['APP']
			});
		});

		it('should return 400 when categoryCode is missing or invalid', async () => {
			const response = await request
				.post(`/applications/${caseId}/examination-library/unpublish`)
				.send({ categoryCode: 123 });

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors: {
					categoryCode: 'Category code is required and must be a string'
				}
			});
			expect(sendToQueue).not.toHaveBeenCalled();
		});

		it('should return 404 when category is not found to unpublish', async () => {
			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([]);

			const response = await request
				.post(`/applications/${caseId}/examination-library/unpublish`)
				.send({ categoryCode: 'NONEXISTENT' });

			expect(response.status).toBe(404);
			expect(response.body).toEqual({ errors: `Case ${caseId} not found` });
			expect(sendToQueue).not.toHaveBeenCalled();
		});

		it('should return 400 when category is NOT published', async () => {
			const mockCategory = {
				id: 10,
				categoryCode: 'APP',
				categoryName: 'Application form',
				publishedStatus: 'unpublished'
			};
			databaseConnector.examinationLibraryCategory.findMany.mockResolvedValue([mockCategory]);

			const response = await request
				.post(`/applications/${caseId}/examination-library/unpublish`)
				.send({ categoryCode: 'APP' });

			expect(response.status).toBe(400);
			expect(response.body).toEqual({
				errors: 'This examination library category is not published, so cannot be unpublished'
			});
			expect(sendToQueue).not.toHaveBeenCalled();
		});
	});

	describe('GET /applications/:id/examination-library/documents/download', () => {
		const originalBlobStorageUrl = config.blobStorageUrl;

		beforeEach(() => {
			config.blobStorageUrl = 'https://blob.example.com';
		});

		afterEach(() => {
			config.blobStorageUrl = originalBlobStorageUrl;
		});

		it('streams a CSV of published EL documents in batches with expected headers and repository filters', async () => {
			const batchOne = Array.from({ length: 100 }, (_, index) => ({
				guid: `doc-${index + 1}`,
				latestDocumentVersion: {
					examinationRefNo: `APP-${String(index + 1).padStart(3, '0')}`,
					publishedBlobContainer: 'published-documents',
					publishedBlobPath: `published/doc ${index + 1}.pdf`
				}
			}));
			const batchTwo = [
				{
					guid: 'doc-101',
					latestDocumentVersion: {
						examinationRefNo: 'REP1-001',
						publishedBlobContainer: 'published-documents',
						publishedBlobPath: 'published/rep-101.pdf'
					}
				}
			];

			databaseConnector.document.findMany
				.mockResolvedValueOnce(batchOne)
				.mockResolvedValueOnce(batchTwo);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents/download`
			);

			expect(response.status).toBe(200);
			expect(response.headers['content-disposition']).toBe(
				'attachment; filename=examination-library-documents-links.csv'
			);
			expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');

			const lines = response.text.trimEnd().split('\n');
			expect(lines).toHaveLength(102);
			expect(lines[0]).toBe('Examination library reference,Link');
			expect(lines[1]).toBe(
				'APP-001,https://blob.example.com/published-documents/published/doc%201.pdf'
			);
			expect(lines[101]).toBe(
				'REP1-001,https://blob.example.com/published-documents/published/rep-101.pdf'
			);

			expect(databaseConnector.document.findMany).toHaveBeenNthCalledWith(1, {
				take: 100,
				skip: 0,
				where: {
					caseId,
					isDeleted: false,
					latestDocumentVersion: {
						isDeleted: false,
						publishedStatus: 'published',
						examinationLibraryReferenceLocked: true,
						examinationRefNo: { not: null },
						publishedBlobContainer: { not: null },
						publishedBlobPath: { not: null },
						ExaminationLibraryCategory: {
							publishedStatus: 'published'
						}
					}
				},
				select: {
					guid: true,
					latestDocumentVersion: {
						select: {
							examinationRefNo: true,
							publishedBlobContainer: true,
							publishedBlobPath: true
						}
					}
				},
				orderBy: [{ latestDocumentVersion: { examinationRefNo: 'asc' } }, { guid: 'asc' }]
			});
			expect(databaseConnector.document.findMany).toHaveBeenNthCalledWith(
				2,
				expect.objectContaining({
					take: 100,
					skip: 100
				})
			);
		});

		it('returns CSV header row when no eligible published EL documents exist', async () => {
			databaseConnector.document.findMany.mockResolvedValueOnce([]);

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents/download`
			);

			expect(response.status).toBe(200);
			expect(response.headers['content-disposition']).toBe(
				'attachment; filename=examination-library-documents-links.csv'
			);
			expect(response.text).toBe('Examination library reference,Link\n');
		});

		it('returns 500 when blobStorageUrl is not configured', async () => {
			config.blobStorageUrl = '';

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents/download`
			);

			expect(response.status).toBe(500);
			expect(databaseConnector.document.findMany).not.toHaveBeenCalled();
		});

		it('returns 500 when the initial repository query fails', async () => {
			databaseConnector.document.findMany.mockRejectedValueOnce(new Error('Database failure'));

			const response = await request.get(
				`/applications/${caseId}/examination-library/documents/download`
			);

			expect(response.status).toBe(500);
		});
	});
});
