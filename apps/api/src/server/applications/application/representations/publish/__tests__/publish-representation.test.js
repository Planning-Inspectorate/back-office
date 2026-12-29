import { request } from '#app-test';
import { batchSendEvents } from '#infrastructure/event-batch-broadcaster.js';
import { jest } from '@jest/globals';
import { NSIP_REPRESENTATION, SERVICE_USER } from '#infrastructure/topics.js';
import { buildPayloadEventsForSchema } from '#utils/schema-test-utils.js';
import { featureFlagClient } from '#utils/feature-flags.js';
import { assignExaminationLibraryReferences } from '../publish.service.js';

const { databaseConnector } = await import('#utils/database-connector.js');

const representations = [
	{
		id: 6409,
		reference: 'BC0110001-55',
		caseId: 151,
		status: 'VALID',
		unpublishedUpdates: false,
		originalRepresentation: 'the original rep',
		editedRepresentation: null,
		editNotes: null,
		redactedRepresentation: 'the redacted rep',
		redacted: true,
		userId: null,
		received: new Date('2023-08-11T10:52:56.516Z'),
		type: 'Members of the public/businesses',
		user: null,
		attachments: [
			{
				id: 1,
				representationId: 6409,
				documentGuid: '8e706443-3404-4b89-9fda-280ab7fd6b68',
				Document: { latestDocumentVersion: { publishedStatus: 'published' } }
			}
		],
		case: {
			id: 151,
			reference: 'BC0110001',
			modifiedAt: '2023-08-11T10:53:00.660Z',
			createdAt: '2023-08-11T10:53:02.081Z',
			description: 'A description of test case 1 which is a case of subsector type Office Use',
			publishedAt: null,
			title: 'Office Use Test Application 1'
		},
		representedType: 'ORGANISATION',
		represented: {
			id: 10105,
			representationId: 6409,
			firstName: 'Joe',
			lastName: 'Bloggs',
			jobTitle: 'Head of Communications',
			under18: false,
			organisationName: 'Environment Agency',
			email: 'test@example.com',
			phoneNumber: '01234 567890',
			contactMethod: null,
			address: {
				id: 17058,
				addressLine1: '1 The Street',
				addressLine2: 'Somewhere',
				postcode: 'A1 9BB',
				county: 'The County',
				town: 'The Town',
				country: 'England'
			}
		},
		representationActions: [
			{
				id: 1346,
				representationId: 6409,
				type: 'REDACTION',
				status: null,
				previousStatus: null,
				redactStatus: true,
				previousRedactStatus: true,
				invalidReason: null,
				referredTo: null,
				actionBy: 'Bloggs, Joe',
				actionDate: '2023-07-04T12:10:02.410Z',
				notes: 'some redaction notes'
			}
		]
	},
	{
		id: 6579,
		reference: 'BC0110001-1533',
		caseId: 151,
		status: 'PUBLISHED',
		unpublishedUpdates: true,
		originalRepresentation: 'the original rep',
		editedRepresentation: null,
		editNotes: null,
		redactedRepresentation: null,
		redacted: false,
		userId: null,
		received: new Date('2023-08-11T10:52:56.516Z'),
		type: 'Members of the public/businesses',
		user: null,
		attachments: [],
		case: {
			id: 151,
			reference: 'BC0110001',
			modifiedAt: '2023-08-11T10:53:00.660Z',
			createdAt: '2023-08-11T10:53:02.081Z',
			description: 'A description of test case 1 which is a case of subsector type Office Use',
			publishedAt: null,
			title: 'Office Use Test Application 1'
		},
		representedType: 'AGENT',
		represented: {
			id: 10381,
			representationId: 6579,
			firstName: 'Mrs',
			lastName: 'Sue',
			jobTitle: null,
			under18: false,
			organisationName: null,
			email: 'sue@example.com',
			phoneNumber: '01234 567890',
			contactMethod: null,
			address: {
				id: 17059,
				addressLine1: '123 Some Street',
				addressLine2: 'Somewhere Else',
				postcode: 'B1 9BB',
				county: 'A County',
				town: 'Some Town',
				country: 'England'
			}
		},
		representative: {
			id: 10382,
			representationId: 6579,
			firstName: 'James',
			lastName: 'Bond',
			jobTitle: null,
			under18: false,
			organisationName: null,
			email: 'test-agent@example.com',
			phoneNumber: '01234 567890',
			contactMethod: null,
			address: {
				id: 17060,
				addressLine1: '1 Long Road',
				addressLine2: 'Smallville',
				postcode: 'P7 9LN',
				county: 'A County',
				town: 'Some Town',
				country: 'England'
			}
		},
		representationActions: []
	}
];

/**
 * This holds the array of obj with values after they have been mapped through the payload builder
 */
const expectedNsipRepresentationPayload = buildPayloadEventsForSchema(NSIP_REPRESENTATION, [
	{
		representationId: 6409,
		attachmentIds: ['8e706443-3404-4b89-9fda-280ab7fd6b68'],
		caseRef: 'BC0110001',
		caseId: 151,
		dateReceived: '2023-08-11T10:52:56.516Z',
		examinationLibraryRef: '',
		originalRepresentation: 'the original rep',
		editedRepresentation: null,
		editNotes: null,
		redactedRepresentation: 'the redacted rep',
		redacted: true,
		redactedBy: 'Bloggs, Joe',
		redactedNotes: 'some redaction notes',
		referenceId: 'BC0110001-55',
		representedId: '10105',
		status: 'published',
		useOfAI: null,
		registerFor: null,
		representationFrom: 'ORGANISATION',
		representationType: 'Members of the Public/Businesses'
	},
	{
		attachmentIds: [],
		caseRef: 'BC0110001',
		caseId: 151,
		dateReceived: '2023-08-11T10:52:56.516Z',
		examinationLibraryRef: '',
		redacted: false,
		originalRepresentation: 'the original rep',
		editedRepresentation: null,
		editNotes: null,
		referenceId: 'BC0110001-1533',
		representationId: 6579,
		representativeId: '10382',
		representedId: '10381',
		status: 'published',
		useOfAI: null,
		registerFor: null,
		representationFrom: 'AGENT',
		representationType: 'Members of the Public/Businesses'
	}
]);

const expectedServiceUserPayload = buildPayloadEventsForSchema(SERVICE_USER, [
	{
		id: '10105',
		firstName: 'Joe',
		lastName: 'Bloggs',
		addressLine1: '1 The Street',
		addressLine2: 'Somewhere',
		addressTown: 'The Town',
		addressCounty: 'The County',
		postcode: 'A1 9BB',
		addressCountry: 'England',
		caseReference: 'BC0110001',
		organisation: 'Environment Agency',
		role: 'Head of Communications',
		telephoneNumber: '01234 567890',
		emailAddress: 'test@example.com',
		serviceUserType: 'RepresentationContact',
		sourceSuid: '10105',
		sourceSystem: 'back-office-applications'
	},
	{
		id: '10381',
		firstName: 'Mrs',
		lastName: 'Sue',
		addressLine1: '123 Some Street',
		addressLine2: 'Somewhere Else',
		addressTown: 'Some Town',
		addressCounty: 'A County',
		postcode: 'B1 9BB',
		addressCountry: 'England',
		caseReference: 'BC0110001',
		telephoneNumber: '01234 567890',
		emailAddress: 'sue@example.com',
		serviceUserType: 'RepresentationContact',
		sourceSuid: '10381',
		sourceSystem: 'back-office-applications'
	},
	{
		id: '10382',
		firstName: 'James',
		lastName: 'Bond',
		addressLine1: '1 Long Road',
		addressLine2: 'Smallville',
		addressTown: 'Some Town',
		addressCounty: 'A County',
		postcode: 'P7 9LN',
		addressCountry: 'England',
		caseReference: 'BC0110001',
		telephoneNumber: '01234 567890',
		emailAddress: 'test-agent@example.com',
		serviceUserType: 'RepresentationContact',
		sourceSuid: '10382',
		sourceSystem: 'back-office-applications'
	}
]);

describe('Publish Representations', () => {
	jest.useFakeTimers({ doNotFake: ['performance'], now: 1_649_319_144_000 });

	/** @type {import('jest-mock').SpiedFunction<typeof featureFlagClient.isFeatureActive>} */
	let isFeatureActiveSpy;

	beforeEach(() => {
		isFeatureActiveSpy = jest.spyOn(featureFlagClient, 'isFeatureActive').mockReturnValue(false);
	});

	afterEach(() => {
		isFeatureActiveSpy.mockRestore();
		jest.clearAllMocks();
	});

	it('publishes representations with given ids', async () => {
		databaseConnector.representation.findMany.mockResolvedValue(representations);
		databaseConnector.case.findUnique.mockResolvedValue({ id: 1, reference: 'BC0110001' });

		const response = await request.patch('/applications/1/representations/publish').send({
			representationIds: [6409, 6579],
			actionBy: 'Joe Bloggs'
		});

		expect(response.status).toEqual(200);
		expect(response.body).toEqual({ publishedRepIds: [6409, 6579] });

		expect(batchSendEvents).toHaveBeenNthCalledWith(
			1,
			NSIP_REPRESENTATION,
			expectedNsipRepresentationPayload,
			'Publish'
		);
		expect(batchSendEvents).toHaveBeenNthCalledWith(
			2,
			SERVICE_USER,
			expectedServiceUserPayload,
			'Publish',
			{
				entityType: 'RepresentationContact'
			}
		);
		expect(databaseConnector.representation.updateMany).toHaveBeenCalledWith({
			where: {
				id: {
					in: [6409]
				}
			},
			data: {
				status: 'PUBLISHED'
			}
		});
		expect(databaseConnector.representationAction.createMany).toHaveBeenCalledWith({
			data: [
				{
					representationId: 6409,
					previousStatus: 'VALID',
					status: 'PUBLISHED',
					actionBy: 'Joe Bloggs',
					actionDate: new Date(1_649_319_144_000),
					type: 'STATUS'
				}
			]
		});
		expect(databaseConnector.representation.updateMany).toHaveBeenCalledWith({
			where: { id: { in: [6579] } },
			data: {
				unpublishedUpdates: false
			}
		});
	});

	it('returns 400 response if no publishable representations found', async () => {
		databaseConnector.representation.findMany.mockResolvedValue([]);

		const response = await request.patch('/applications/1/representations/publish').send({
			representationIds: [6409, 6579],
			actionBy: 'Joe Bloggs'
		});

		expect(response.status).toEqual(400);
		expect(response.body).toEqual({ errors: { message: 'unable to publish representations' } });

		expect(batchSendEvents).not.toHaveBeenCalled();
		expect(databaseConnector.representation.updateMany).not.toHaveBeenCalled();
		expect(databaseConnector.representationAction.createMany).not.toHaveBeenCalled();
	});

	it.each([
		{
			name: 'missing representationIds property',
			requestBody: { actionBy: 'foo' },
			expectedError: { representationIds: 'at least 1 id must be provided' }
		},
		{
			name: 'empty representationIds',
			requestBody: { representationIds: [], actionBy: 'foo' },
			expectedError: { representationIds: 'at least 1 id must be provided' }
		},
		{
			name: 'representationIds not numbers',
			requestBody: { representationIds: ['a'], actionBy: 'foo' },
			expectedError: { representationIds: 'Must be an array of numbers' }
		},
		{
			name: 'missing actionBy',
			requestBody: { representationIds: [1] },
			expectedError: { actionBy: 'is a mandatory field' }
		}
	])('$name', async ({ requestBody, expectedError }) => {
		const response = await request
			.patch('/applications/1/representations/publish')
			.send(requestBody);

		expect(response.status).toEqual(400);
		expect(response.body.errors).toEqual(expectedError);
	});

	describe('when idas-607-examination-library feature flag is active', () => {
		beforeEach(() => {
			isFeatureActiveSpy.mockImplementation((flag) => flag === 'idas-607-examination-library');
		});

		it('assigns sequential RR references ordered alphanumerically by IP name (ignoring agent) and persists them', async () => {
			const repAgentFirstAlphabetically = {
				...representations[0],
				id: 101,
				reference: 'BC0110001-101',
				status: 'VALID',
				examinationLibraryRefNo: null,
				representedType: 'AGENT',
				represented: {
					...representations[0].represented,
					id: 201,
					organisationName: null,
					firstName: 'Zara',
					lastName: 'Young'
				},
				representative: {
					...representations[0].represented,
					id: 301,
					organisationName: 'AAA Agent Co',
					firstName: 'Aaron',
					lastName: 'Agent'
				}
			};
			const repOrgAlpha = {
				...representations[1],
				id: 102,
				reference: 'BC0110001-102',
				status: 'VALID',
				unpublishedUpdates: false,
				examinationLibraryRefNo: null,
				representedType: 'ORGANISATION',
				represented: {
					...representations[1].represented,
					id: 202,
					organisationName: 'Alpha Council',
					firstName: 'Sam',
					lastName: 'Smith'
				},
				representative: null
			};
			const repAlreadyNumbered = {
				...representations[1],
				id: 103,
				reference: 'BC0110001-103',
				status: 'PUBLISHED',
				unpublishedUpdates: true,
				examinationLibraryRefNo: 'RR-004'
			};

			databaseConnector.representation.findMany
				.mockResolvedValueOnce([repAgentFirstAlphabetically, repOrgAlpha, repAlreadyNumbered])
				.mockResolvedValueOnce([
					{ examinationLibraryRefNo: 'RR-004' },
					{ examinationLibraryRefNo: 'RR-009' }
				]);
			databaseConnector.case.findUnique.mockResolvedValue({ id: 1, reference: 'BC0110001' });

			const response = await request.patch('/applications/1/representations/publish').send({
				representationIds: [101, 102, 103],
				actionBy: 'Joe Bloggs'
			});

			expect(response.status).toEqual(200);
			expect(response.body).toEqual({ publishedRepIds: [101, 102, 103] });

			expect(databaseConnector.representation.findMany).toHaveBeenNthCalledWith(2, {
				where: {
					caseId: 1,
					examinationLibraryRefNo: { not: null }
				},
				select: {
					examinationLibraryRefNo: true
				}
			});

			expect(databaseConnector.representation.update).toHaveBeenCalledWith({
				where: { id: 102 },
				data: {
					status: 'PUBLISHED',
					examinationLibraryRefNo: 'RR-010'
				}
			});
			expect(databaseConnector.representation.update).toHaveBeenCalledWith({
				where: { id: 101 },
				data: {
					status: 'PUBLISHED',
					examinationLibraryRefNo: 'RR-011'
				}
			});
			expect(databaseConnector.representation.updateMany).toHaveBeenCalledWith({
				where: { id: { in: [103] } },
				data: {
					unpublishedUpdates: false
				}
			});

			const sentRepEvents = batchSendEvents.mock.calls[0][1];
			expect(sentRepEvents).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						representationId: 102,
						examinationLibraryRef: 'RR-010',
						status: 'published'
					}),
					expect.objectContaining({
						representationId: 101,
						examinationLibraryRef: 'RR-011',
						status: 'published'
					}),
					expect.objectContaining({
						representationId: 103,
						examinationLibraryRef: 'RR-004',
						status: 'published'
					})
				])
			);
		});
	});
});

describe('assignExaminationLibraryReferences', () => {
	it('sorts alphanumerically by IP name, continues past 3 digits, and preserves existing refs', () => {
		const inputReps = [
			{
				id: 1,
				examinationLibraryRefNo: null,
				represented: { organisationName: 'Zone 10', firstName: 'A', lastName: 'B' }
			},
			{
				id: 2,
				examinationLibraryRefNo: 'RR-002',
				represented: { organisationName: 'Alpha', firstName: null, lastName: null }
			},
			{
				id: 3,
				examinationLibraryRefNo: null,
				represented: { organisationName: 'Zone 2', firstName: 'C', lastName: 'D' }
			},
			{
				id: 4,
				examinationLibraryRefNo: null,
				represented: { organisationName: null, firstName: 'beta', lastName: 'User' }
			}
		];

		const { representationsToPublish, newlyAssignedRefIds } = assignExaminationLibraryReferences(
			inputReps,
			[{ examinationLibraryRefNo: 'RR-002' }, { examinationLibraryRefNo: 'REP-999' }]
		);

		expect(newlyAssignedRefIds).toEqual(new Set([1, 3, 4]));
		expect(representationsToPublish.map((rep) => [rep.id, rep.examinationLibraryRefNo])).toEqual([
			[1, 'RR-1002'],
			[2, 'RR-002'],
			[3, 'RR-1001'],
			[4, 'RR-1000']
		]);
	});
});
