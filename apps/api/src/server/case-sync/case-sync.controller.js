import logger from '#utils/logger.js';
import { getCasesForBroadcast } from '#repositories/case.repository.js';
import { isTrainingCase } from '#utils/is-training-case.js';
import { broadcastNsipProjectEvent } from '#infrastructure/event-broadcasters.js';
import { EventType } from '@pins/event-client';

/**
 * Returns a promise that waits for the given time before resolving
 *
 * @param {number} ms
 * @returns {Promise<void>}
 */
const sleep = (ms) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

/**
 * Allows syncing of data for published cases in Front Office
 *
 * @type {import('express').RequestHandler}
 */
export const syncCases = async (req, res) => {
	logger.info('Received request to sync case data');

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

	let emittedCaseCount = 0;
	for (const eligibleCase of eligibleCases) {
		logger.info(`Broadcasting case with reference ${eligibleCase.reference}`);

		await broadcastNsipProjectEvent(eligibleCase, EventType.Publish);
		emittedCaseCount++;

		logger.info(`Case broadcast total: ${emittedCaseCount} out of ${eligibleCases.length}`);

		await sleep(500);
	}

	logger.info('Syncing of case data completed');

	res.status(200).json({
		message: 'Syncing of case data completed',
		foundCaseCount: casesForBroadcast.length,
		casesNotFound: caseReferencesNotFound,
		emptyCaseCount: emptyCases.length,
		trainingCaseCount: trainingCases.length,
		eligibleCaseCount: eligibleCases.length,
		emittedCaseCount: emittedCaseCount
	});
};
