import {
	addAttachmentRepresentation,
	deleteAttachmentRepresentation
} from './attachment.service.js';
import { Prisma } from '#database-client';

const prismaUniqueConstraintFailedCode = 'P2002';
/**
 *
 * @type {import("express").RequestHandler<{id: number}, ?, import("@pins/applications").AddRepresentationAttachment>}
 */
export const addRepresentationAttachment = async ({ params, body }, response) => {
	const { repId } = params;
	const { documentId } = body;

	try {
		const result = await addAttachmentRepresentation(Number(repId), documentId);

		if (result === null) {
			return response.status(400).json({
				errors: {
					attachment:
						'You can upload a total maximum of 50 files. Remove some files or combine them.'
				}
			});
		}

		return response.send({ attachmentId: result.id });
	} catch (error) {
		if (error instanceof Prisma.PrismaClientKnownRequestError) {
			if (error.code === prismaUniqueConstraintFailedCode) {
				return response
					.status(409)
					.json({ errors: { attachment: 'Attachment with document id already exists' } });
			}
			return response.status(404).json({ errors: { documentId: `Must be an existing document` } });
		}
		return response
			.status(500)
			.json({ errors: { contact: `Error creating attachment for representation document` } });
	}
};

/**
 *
 * @type {import("express").RequestHandler<{repId: number, attachmentId: number}, ?, import("@pins/applications").deleteRepresentationAttachment>}
 */
export const deleteRepresentationAttachment = async ({ params }, response) => {
	const { repId, attachmentId } = params;

	try {
		const { id } = await deleteAttachmentRepresentation(Number(repId), Number(attachmentId));
		return response.send({ attachmentId: id });
	} catch (error) {
		if (error instanceof Prisma.PrismaClientKnownRequestError) {
			return response.status(404).json({ errors: { attachmentId: `not found` } });
		}
		return response
			.status(500)
			.json({ errors: { contact: `Error deleting attachment for representation document` } });
	}
};
