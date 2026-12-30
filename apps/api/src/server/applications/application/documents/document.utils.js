import { getRepresentationAttachmentsByGuid } from '#repositories/representation.repository.js';
import { broadcastNsipRepresentationEvent } from '#infrastructure/event-broadcasters.js';
import { EventType } from '@pins/event-client';

/**
 * Broadcast representation events for documents that are representation attachments
 *
 * @param guids
 * @returns {Promise<void>}
 */
export const broadcastRepresentationEventsForAttachments = async (guids) => {
	const representationAttachmentResults = (await getRepresentationAttachmentsByGuid(guids)) || [];
	const representationIds = representationAttachmentResults.map(
		(attachment) => attachment.representationId
	);
	let uniqueIds = [];

	if (representationIds.length > 0) {
		uniqueIds = representationIds.reduce((acc, representationId) => {
			if (!acc.includes(representationId)) acc.push(representationId);
			return acc;
		}, []);
	}

	if (uniqueIds.length > 0) {
		for (const uniqueId of uniqueIds) {
			await broadcastNsipRepresentationEvent({ id: uniqueId }, EventType.Publish);
		}
	}
};
