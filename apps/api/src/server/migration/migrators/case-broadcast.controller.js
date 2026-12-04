import logger from '#utils/logger.js';
import { getCasesForBroadcast } from '#repositories/case.repository.js';
import { isTrainingCase } from '#utils/is-training-case.js';
import { broadcastNsipProjectEventBatch } from '#infrastructure/event-broadcasters.js';
import { EventType } from '@pins/event-client';

/**
 * Broadcasts data for cases that are already published
 *
 * @type {import('express').RequestHandler}
 */
export const broadcastCases = async (req, res) => {
	logger.info('Received request to broadcast case data');

	const { caseReferences, includeUnpublishedChanges } = req.query;

	const caseReferencesArray =
		typeof caseReferences === 'string'
			? caseReferences
					.split(',')
					.map((caseReference) => caseReference.trim())
					.filter((caseReference) => caseReference)
			: [];

	logger.info('Fetching case data');

	const casesForBroadcast = await getCasesForBroadcast(
		caseReferencesArray,
		includeUnpublishedChanges
	);

	if (!casesForBroadcast || !casesForBroadcast.length) {
		logger.error('No case data found, skipping broadcast');
		return res.status(404).json('No case data found, skipping broadcast');
	}

	logger.info(`${casesForBroadcast.length} case(s) found`);

	let caseReferencesNotFound = [];

	if (caseReferencesArray.length) {
		const returnedCaseReferences = casesForBroadcast.map(({ reference }) => reference);
		const returnedCaseReferencesSet = new Set(returnedCaseReferences);
		caseReferencesNotFound = caseReferencesArray.filter(
			(reference) => !returnedCaseReferencesSet.has(reference)
		);
	}

	if (caseReferencesNotFound.length) {
		const formattedCaseReferences = caseReferencesNotFound.join(', ');
		logger.info(`No data returned for case(s) with reference(s) ${formattedCaseReferences}`);
	}

	logger.info('Removing training cases and empty case objects');

	const processedCases = {
		emptyCases: [],
		trainingCases: [],
		eligibleCases: []
	};

	for (const caseForBroadcast of casesForBroadcast) {
		const emptyCase = !caseForBroadcast || !Object.keys(caseForBroadcast).length;

		if (emptyCase) {
			processedCases.emptyCases.push(caseForBroadcast);
			continue;
		}

		const trainingCase = isTrainingCase(caseForBroadcast.reference, caseForBroadcast.sector);

		if (trainingCase) {
			processedCases.trainingCases.push(caseForBroadcast);
		} else {
			processedCases.eligibleCases.push(caseForBroadcast);
		}
	}

	const { eligibleCases, emptyCases, trainingCases } = processedCases;

	logger.info(`${emptyCases.length} empty cases removed`);
	logger.info(`${trainingCases.length} training cases removed`);
	logger.info(`Starting broadcast of ${eligibleCases.length} case(s)`);

	try {
		await broadcastNsipProjectEventBatch(eligibleCases, EventType.Publish);
		logger.info('Broadcast completed');
		res.status(200).json({
			message: 'Broadcast completed',
			foundCaseCount: casesForBroadcast.length,
			casesNotFound: caseReferencesNotFound,
			emptyCaseCount: emptyCases.length,
			trainingCaseCount: trainingCases.length,
			broadcastCaseCount: eligibleCases.length
		});
	} catch (error) {
		logger.error(`Broadcast failed: ${error.message}`);
		res.status(500).json({ error: `Broadcast failed: ${error.message}` });
	}
};
