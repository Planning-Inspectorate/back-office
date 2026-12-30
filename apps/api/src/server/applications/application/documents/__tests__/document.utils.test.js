import { jest } from '@jest/globals';
jest.unstable_mockModule('#infrastructure/event-broadcasters.js', () => ({
	broadcastNsipRepresentationEvent: jest.fn()
}));

const { broadcastNsipRepresentationEvent } = await import('#infrastructure/event-broadcasters.js');
const documentUtils = await import('../document.utils.js');
const { databaseConnector } = await import('#utils/database-connector.js');
import { EventType } from '@pins/event-client';

describe('Document utils', () => {
	describe('broadcastRepresentationEventsForAttachments', () => {
		beforeEach(() => {
			jest.clearAllMocks();
		});

		it('triggers a broadcast of associated representation data', async () => {
			databaseConnector.representationAttachment.findMany.mockResolvedValue([
				{
					id: 1,
					representationId: 1,
					documentGuid: 'mock-guid-1'
				},
				{
					id: 2,
					representationId: 2,
					documentGuid: 'mock-guid-2'
				}
			]);

			await documentUtils.broadcastRepresentationEventsForAttachments([
				'mock-guid-1',
				'mock-guid-2'
			]);

			expect(broadcastNsipRepresentationEvent).toHaveBeenCalledWith({ id: 1 }, EventType.Publish);
			expect(broadcastNsipRepresentationEvent).toHaveBeenCalledWith({ id: 2 }, EventType.Publish);
		});

		it('triggers one broadcast for a representation with multiple attachments', async () => {
			databaseConnector.representationAttachment.findMany.mockResolvedValue([
				{
					id: 1,
					representationId: 1,
					documentGuid: 'mock-guid-1'
				},
				{
					id: 2,
					representationId: 1,
					documentGuid: 'mock-guid-2'
				},
				{
					id: 3,
					representationId: 1,
					documentGuid: 'mock-guid-3'
				}
			]);

			await documentUtils.broadcastRepresentationEventsForAttachments([
				'mock-guid-1',
				'mock-guid-2',
				'mock-guid-3'
			]);

			expect(broadcastNsipRepresentationEvent).toHaveBeenCalledWith({ id: 1 }, EventType.Publish);
		});

		it('does not trigger a broadcast if guids are not representation attachments', async () => {
			databaseConnector.representationAttachment.findMany.mockResolvedValue([]);

			await documentUtils.broadcastRepresentationEventsForAttachments([
				'mock-guid-1',
				'mock-guid-2'
			]);

			expect(broadcastNsipRepresentationEvent).not.toHaveBeenCalled();
		});

		it('does not trigger a broadcast if the database returns null', async () => {
			databaseConnector.representationAttachment.findMany.mockResolvedValue(null);

			await documentUtils.broadcastRepresentationEventsForAttachments([
				'mock-guid-1',
				'mock-guid-2'
			]);

			expect(broadcastNsipRepresentationEvent).not.toHaveBeenCalled();
		});

		it('does not trigger a broadcast if the database returns undefined', async () => {
			databaseConnector.representationAttachment.findMany.mockResolvedValue(undefined);

			await documentUtils.broadcastRepresentationEventsForAttachments([
				'mock-guid-1',
				'mock-guid-2'
			]);

			expect(broadcastNsipRepresentationEvent).not.toHaveBeenCalled();
		});
	});
});
