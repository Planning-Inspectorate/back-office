import logger from '#utils/logger.js';
import { eventClient } from './event-client.js';
import {
	FOLDER,
	NSIP_PROJECT,
	SERVICE_USER,
	NSIP_S51_ADVICE,
	NSIP_REPRESENTATION,
	NSIP_DOCUMENT
} from './topics.js';
import {
	EXAMINATION_LIBRARY_PUBLISH_QUEUE,
	EXAMINATION_LIBRARY_UNPUBLISH_QUEUE
} from './queues.js';
import { sendToQueue } from './service-bus-queue-client.js';
import {
	buildExaminationLibraryPublishPayload,
	buildExaminationLibraryUnpublishPayload
} from '#infrastructure/payload-builders/examination-library.js';
import { verifyNotTraining } from '../applications/application/application.validators.js';
import { EventType } from '@pins/event-client';
import * as folderRepository from '#repositories/folder.repository.js';
import { filterAsync } from '#utils/async.js';

import { buildNsipProjectPayload } from '#infrastructure/payload-builders/nsip-project.js';
import { buildServiceUserPayload } from '#infrastructure/payload-builders/service-user.js';
import { buildFoldersPayload } from '#infrastructure/payload-builders/folder.js';
import { buildNsipS51AdvicePayload } from '#infrastructure/payload-builders/nsip-s51-advice.js';
import { buildNsipDocumentPayload } from '#infrastructure/payload-builders/nsip-document.js';
import {
	buildNsipRepresentationPayload,
	buildNsipRepresentationPayloadForPublish,
	buildNsipRepresentationPayloadForUnpublish,
	buildRepresentationServiceUserPayload
} from '#infrastructure/payload-builders/nsip-representation.js';

import { verifyNotTrainingS51 } from '../applications/s51advice/s51-advice.validators.js';
import { batchSendEvents } from './event-batch-broadcaster.js';
import { buildDocumentFolderPath } from '../applications/application/documents/document.service.js';
import * as representationRepository from '#repositories/representation.repository.js';
import { isTrainingCase } from '#utils/is-training-case.js';

const applicant = 'Applicant';

/**
 * @typedef {import('@pins/applications.api').Schema.S51Advice} S51Advice
 * @typedef {import('#database-client').Prisma.RepresentationGetPayload<{include: {case: true, user: true, represented: true, representative: true, attachments: true, representationActions: true} }>} RepresentationWithFullDetails
 * @typedef {import('#database-client').Prisma.DocumentVersionGetPayload<{include: {Document: {include: {folder: {include: {case: {include: {CaseStatus: true}}}}}}}}> } DocumentVersionWithDocumentAndFolder
 * @typedef {import('#database-client').Prisma.S51AdviceGetPayload<{include: {S51AdviceDocument: true}}>} S51AdviceWithS51AdviceDocuments
 */

/**
 * Broadcast events for an updated NSIP Project entity.
 *
 * This will always publish an update/publish/un-publish to the associated Applicant entity.
 * If we are starting a case, broadcast the folders create event.
 *
 * @param {import('@pins/applications.api').Schema.Case} project
 * @param {string} eventType
 * @param {object} [options]
 */
export const broadcastNsipProjectEvent = async (project, eventType, options = {}) => {
	try {
		await verifyNotTraining(project.id);
	} catch (/** @type {*} */ err) {
		logger.error({ error: err.message }, 'Aborted broadcasting event for project');
		return;
	}

	try {
		await eventClient.sendEvents(NSIP_PROJECT, [buildNsipProjectPayload(project)], eventType);
	} catch (/** @type {*} */ err) {
		logger.error(
			{ error: err.message },
			`Blocked sending event for nsip project with ID: ${project.id}`
		);
	}

	if (project.applicant && project.reference) {
		// We can't broadcast a service user until they have a role (i.e. there's a case reference)
		// This means that the consumers won't know about the applicant until the case creation has finished
		try {
			await eventClient.sendEvents(
				SERVICE_USER,
				[buildServiceUserPayload(project.applicant, project.reference, applicant)],
				eventType,
				{ entityType: applicant }
			);
		} catch (/** @type {*} */ err) {
			logger.error(
				{ error: err.message },
				`Blocked sending event for applicant with ID: ${applicant.id}`
			);
		}
	}

	if (options?.isCaseStart) {
		// We can safely call get all by case as it will only be the folders we have created.
		const caseFolders = await folderRepository.getAllByCaseId(project.id);
		try {
			await eventClient.sendEvents(
				FOLDER,
				buildFoldersPayload(caseFolders, project.reference),
				EventType.Create
			);
		} catch (/** @type {*} */ err) {
			logger.error(
				{ error: err.message },
				`Blocked sending event for folders with project ID: ${project.id}`
			);
		}
	}
};

/**
 * Broadcast events for multiple NSIP project entities
 *
 * @param projects
 * @param {EventType} eventType
 */
export const broadcastNsipProjectEventBatch = async (projects, eventType) => {
	const nsipProjectsPayload = projects.map((project) => buildNsipProjectPayload(project));

	try {
		await batchSendEvents(NSIP_PROJECT, nsipProjectsPayload, eventType);
	} catch (error) {
		logger.error({ error: error.message }, 'Blocked sending event for projects');
	}
};

/**
 * Broadcast events for an NSIP Document, works for single events or an array of docs
 *
 * @param {DocumentVersionWithDocumentAndFolder | DocumentVersionWithDocumentAndFolder[]} documents
 * @param {Object} additionalProperties
 * @param {EventType} eventType
 */
export const broadcastNsipDocumentEvent = async (
	documents,
	eventType,
	additionalProperties = {}
) => {
	// if a single event, make an array with that one in it
	const allDocuments = Array.isArray(documents) ? documents : [documents];

	// the events have already occurred, but we remove non-trainings from the list before broadcasting
	const eventPayloads = await Promise.all(
		(
			await filterAsync(async (doc) => {
				try {
					// @ts-ignore
					await verifyNotTraining(doc.Document.caseId);
					return true;
				} catch (/** @type {*} */ err) {
					logger.error(
						{ error: err.message },
						`Blocked sending event for document with guid: ${doc.documentGuid}`
					);
					return false;
				}
			}, allDocuments)
		).map(async (documentVersionWithDocumentFullInfo) => {
			// get the folder path and file name, needed for payload
			const filePath = await buildDocumentFolderPath(
				documentVersionWithDocumentFullInfo.Document.folderId,
				documentVersionWithDocumentFullInfo.Document.folder.case.reference,
				documentVersionWithDocumentFullInfo.fileName ?? ''
			);
			return buildNsipDocumentPayload(documentVersionWithDocumentFullInfo, filePath);
		})
	);

	if (eventPayloads.length) {
		try {
			await eventClient.sendEvents(NSIP_DOCUMENT, eventPayloads, eventType, additionalProperties);
		} catch (/** @type {*} */ err) {
			logger.error({ error: err.message }, `Blocked sending events for documents`);
		}
	}
};

/**
 * Broadcast events for an NSIP S51 Advice entity, works for single events or an array
 *
 * @param {S51AdviceWithS51AdviceDocuments | S51AdviceWithS51AdviceDocuments[]} s51Advice
 * @param {EventType} eventType
 */
export const broadcastNsipS51AdviceEvent = async (s51Advice, eventType) => {
	// if a single event, make an array with that one in it
	const s51AdviceEvents = Array.isArray(s51Advice) ? s51Advice : [s51Advice];

	// the events have already occurred, but we remove non-trainings from the list before broadcasting
	const eventPayloads = await Promise.all(
		(
			await filterAsync(async (advice) => {
				try {
					await verifyNotTrainingS51(advice.id);
					return true;
				} catch (/** @type {*} */ err) {
					logger.error(
						{ error: err.message },
						`Blocked sending event for S51 with ID: ${advice.id}`
					);
					return false;
				}
			}, s51AdviceEvents)
		).map(buildNsipS51AdvicePayload)
	);

	if (eventPayloads.length) {
		try {
			await eventClient.sendEvents(NSIP_S51_ADVICE, eventPayloads, eventType);
		} catch (/** @type {*} */ err) {
			logger.error({ error: err.message }, `Blocked sending events for S51 Advices`);
		}
	}
};

/**
 * Broadcast a create / update event message to Service Bus, for a representation, and any service users (reps contact or agent)
 *
 * @param {Object} representation
 * @param {EventType} eventType
 * @returns
 */
export const broadcastNsipRepresentationEvent = async (
	representation,
	eventType = EventType.Update
) => {
	const representationFullDetails = await representationRepository.getById(representation.id);
	// dont send events for TRAINING cases
	if (!isTrainingCase(representationFullDetails.case.reference)) {
		const nsipRepresentationPayload = buildNsipRepresentationPayload(representationFullDetails);
		const serviceUsersPayload = buildRepresentationServiceUserPayload(representationFullDetails);
		try {
			await eventClient.sendEvents(NSIP_REPRESENTATION, [nsipRepresentationPayload], eventType);
		} catch (/** @type {*} */ err) {
			logger.error(
				{ error: err.message },
				`Blocked sending event for Representation with ID: ${representation.id}`
			);
		}
		try {
			// and service users
			await eventClient.sendEvents(SERVICE_USER, serviceUsersPayload, eventType, {
				entityType: 'RepresentationContact'
			});
		} catch (/** @type {*} */ err) {
			logger.error(
				{ error: err.message },
				`Blocked sending events for Service users with representation ID: ${representation.id}`
			);
		}
	}
};

/**
 *
 * @param {RepresentationWithFullDetails[]} representations
 * @param {EventType} eventType
 * @param {number} caseId
 * @param {(rep: RepresentationWithFullDetails) => any} nsipRepresentationPayloadBuilder
 */
const broadcastNsipRepresentationEventBatch = async (
	representations,
	eventType,
	caseId,
	nsipRepresentationPayloadBuilder
) => {
	const representationIds = representations.map((rep) => rep.id);
	const nsipRepresentationsPayload = representations.map(nsipRepresentationPayloadBuilder);
	const serviceUsersPayload = representations.flatMap(buildRepresentationServiceUserPayload);

	try {
		await verifyNotTraining(caseId);

		await batchSendEvents(NSIP_REPRESENTATION, nsipRepresentationsPayload, eventType);

		await batchSendEvents(SERVICE_USER, serviceUsersPayload, eventType, {
			entityType: 'RepresentationContact'
		});
	} catch (/** @type {*} */ err) {
		logger.error(
			{ error: err.message },
			`Blocked sending event for representations: ${representationIds}`
		);
	}
};

/**
 *
 * @param {RepresentationWithFullDetails[]} representations
 * @param {EventType} eventType
 * @param {number} caseId
 */
export const broadcastNsipRepresentationPublishEventBatch = async (
	representations,
	eventType = EventType.Publish,
	caseId
) => {
	return broadcastNsipRepresentationEventBatch(
		representations,
		eventType,
		caseId,
		buildNsipRepresentationPayloadForPublish
	);
};

/**
 *
 * @param {RepresentationWithFullDetails[]} representations
 * @param {EventType} eventType
 * @param {number} caseId
 */
export const broadcastNsipRepresentationUnpublishEventBatch = async (
	representations,
	eventType = EventType.Unpublish,
	caseId
) => {
	return broadcastNsipRepresentationEventBatch(
		representations,
		eventType,
		caseId,
		buildNsipRepresentationPayloadForUnpublish
	);
};

/**
 * Dispatches an Examination Library category publish event to the Service Bus queue (not a topic).
 *
 * @param {{ caseId?: number, caseReference: string, documents: Array<any>, categoryCode?: string }} publishedCategory
 * @returns {Promise<any>}
 */
export const broadcastExaminationLibraryPublishEvent = async (publishedCategory) => {
	if (publishedCategory?.caseId) {
		try {
			await verifyNotTraining(publishedCategory.caseId);
		} catch (/** @type {*} */ err) {
			logger.error(
				{ error: err.message },
				'Aborted broadcasting event for examination library publish'
			);
			return buildExaminationLibraryPublishPayload(publishedCategory);
		}
	}

	const payload = buildExaminationLibraryPublishPayload(publishedCategory);
	try {
		await sendToQueue(EXAMINATION_LIBRARY_PUBLISH_QUEUE, payload);
	} catch (/** @type {*} */ err) {
		logger.error({ error: err.message }, 'Blocked sending event for examination library publish');
	}
	return payload;
};

/**
 * Dispatches an Examination Library category unpublish event to the Service Bus queue (not a topic).
 *
 * @param {{ caseId?: number, caseReference: string, categories: string[] }} unpublishedCategory
 * @returns {Promise<any>}
 */
export const broadcastExaminationLibraryUnpublishEvent = async (unpublishedCategory) => {
	if (unpublishedCategory?.caseId) {
		try {
			await verifyNotTraining(unpublishedCategory.caseId);
		} catch (/** @type {*} */ err) {
			logger.error(
				{ error: err.message },
				'Aborted broadcasting event for examination library unpublish'
			);
			return buildExaminationLibraryUnpublishPayload(unpublishedCategory);
		}
	}

	const payload = buildExaminationLibraryUnpublishPayload(unpublishedCategory);
	try {
		await sendToQueue(EXAMINATION_LIBRARY_UNPUBLISH_QUEUE, payload);
	} catch (/** @type {*} */ err) {
		logger.error({ error: err.message }, 'Blocked sending event for examination library unpublish');
	}
	return payload;
};
