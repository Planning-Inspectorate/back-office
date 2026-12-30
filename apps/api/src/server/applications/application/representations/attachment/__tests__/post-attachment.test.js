import { request } from '#app-test';
import { jest } from '@jest/globals';

const { databaseConnector } = await import('#utils/database-connector.js');

const existingRepresentations = [
	{
		id: 1,
		caseId: 200,
		reference: 'BC0110001-2',
		status: 'VALID',
		redacted: true,
		received: '2023-03-14T14:28:25.704Z'
	},
	{
		id: 2,
		caseId: 200,
		reference: 'BC0110001-3',
		status: 'PUBLISHED',
		redacted: true,
		unpublishedUpdates: false,
		received: '2023-03-14T14:28:25.704Z'
	}
];

describe('Post Application Representation Attachment', () => {
	beforeEach(() => {
		jest.clearAllMocks();

		databaseConnector.representationAttachment.count.mockResolvedValue(0);
		databaseConnector.representation.findMany.mockResolvedValue(existingRepresentations);
		databaseConnector.representation.findUnique
			.mockResolvedValueOnce(existingRepresentations[0]) // addApplicationRepresentationAttachment
			.mockResolvedValueOnce({
				// updateLatestDocumentVersion
				represented: {
					organisationName: 'example organisation',
					firstName: 'John',
					lastName: 'Doe'
				}
			});
	});

	it('Post Representation Attachment', async () => {
		databaseConnector.representation.findFirst.mockResolvedValue(existingRepresentations[0]);
		databaseConnector.representationAttachment.create.mockResolvedValue({ id: '1' });

		const response = await request
			.post('/applications/1/representations/1/attachment')
			.send({
				documentId: '1'
			})
			.set('Content-Type', 'application/json')
			.set('Accept', 'application/json');

		expect(response.status).toEqual(200);
		expect(response.body).toEqual({
			attachmentId: '1'
		});
	});

	it('Post Published Representation Attachment', async () => {
		databaseConnector.representation.findFirst.mockResolvedValue(existingRepresentations[1]);
		databaseConnector.representationAttachment.create.mockResolvedValue({ id: '2' });

		const response = await request
			.post('/applications/1/representations/2/attachment')
			.send({
				documentId: '1'
			})
			.set('Content-Type', 'application/json')
			.set('Accept', 'application/json');

		expect(databaseConnector.representation.update).toHaveBeenCalledWith({
			where: { id: 2 },
			data: {
				unpublishedUpdates: true
			}
		});

		expect(response.status).toEqual(200);
		expect(response.body).toEqual({
			attachmentId: '2'
		});
	});

	it('should allow an attachment when the representation has 49 existing attachments', async () => {
		databaseConnector.representationAttachment.count.mockResolvedValue(49);
		databaseConnector.representation.findFirst.mockResolvedValue(existingRepresentations[0]);
		databaseConnector.representationAttachment.create.mockResolvedValue({ id: '1' });
		const response = await request
			.post('/applications/1/representations/1/attachment')
			.send({
				documentId: '1'
			})
			.set('Content-Type', 'application/json')
			.set('Accept', 'application/json');
		expect(response.status).toEqual(200);
		expect(response.body).toEqual({
			attachmentId: '1'
		});
	});

	it.each([50, 51])(
		'should reject an attachment when the representation has %i existing attachments',
		async (attachmentCount) => {
			databaseConnector.representationAttachment.count.mockResolvedValue(attachmentCount);
			const response = await request
				.post('/applications/1/representations/1/attachment')
				.send({
					documentId: '1'
				})
				.set('Content-Type', 'application/json')
				.set('Accept', 'application/json');
			expect(response.status).toEqual(400);
			expect(response.body).toEqual({
				errors: {
					attachment:
						'You can upload a total maximum of 50 files. Remove some files or combine them.'
				}
			});
			expect(databaseConnector.representationAttachment.create).not.toHaveBeenCalled();
			expect(databaseConnector.$transaction).toHaveBeenCalledWith(expect.any(Function), {
				isolationLevel: 'Serializable'
			});
		}
	);
});
