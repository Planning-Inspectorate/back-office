import * as representationsRepository from '#repositories/representation.repository.js';
import { EventType } from '@pins/event-client';
import { broadcastNsipRepresentationPublishEventBatch } from '#infrastructure/event-broadcasters.js';
import { featureFlagClient } from '#utils/feature-flags.js';

const RR_REFERENCE_PREFIX = 'RR';
const NAME_SORT_OPTIONS = { numeric: true, sensitivity: 'base' };

/**
 * Extracts the Interested Party display name (excluding agent) for alphanumeric EL sorting.
 * @param {any} representation
 * @returns {string}
 */
const getRepresentedDisplayName = ({ represented } = {}) =>
	represented?.organisationName?.trim() ||
	[represented?.firstName, represented?.lastName].filter(Boolean).join(' ').trim();

/**
 * Compares representations alphanumerically by Interested Party name, placing missing names last.
 * @param {any} firstRep
 * @param {any} secondRep
 * @returns {number}
 */
const compareRepresentedNames = (firstRep, secondRep) => {
	const firstName = getRepresentedDisplayName(firstRep);
	const secondName = getRepresentedDisplayName(secondRep);

	if (!firstName && !secondName) return firstRep.id - secondRep.id;
	if (!firstName) return 1;
	if (!secondName) return -1;

	return (
		firstName.localeCompare(secondName, undefined, NAME_SORT_OPTIONS) || firstRep.id - secondRep.id
	);
};

/**
 * Finds the next sequential Examination Library number after existing case references.
 * Uses reduce instead of Math.max(...spread) to stay safe on large representation counts.
 * @param {Array<{ examinationLibraryRefNo?: string | null }>} existingRefs
 * @param {Array<{ examinationLibraryRefNo?: string | null }>} representations
 * @returns {number}
 */
const getNextExaminationLibraryRefNumber = (existingRefs, representations) =>
	[...existingRefs, ...representations].reduce((highest, item) => {
		const match = /-(\d+)$/.exec(item?.examinationLibraryRefNo?.trim() ?? '');
		return match ? Math.max(highest, Number(match[1])) : highest;
	}, 0) + 1;

/**
 * Assigns Examination Library references (e.g. RR-001) to representations that do not yet have one,
 * ordered alphanumerically by Interested Party name. Existing references are preserved.
 * @param {any[]} representations
 * @param {Array<{ examinationLibraryRefNo?: string | null }>} existingRefs
 * @returns {{ representationsToPublish: any[], newlyAssignedRefIds: Set<number> }}
 */
export const assignExaminationLibraryReferences = (representations, existingRefs = []) => {
	const unnumberedReps = representations
		.filter((rep) => !rep.examinationLibraryRefNo)
		.sort(compareRepresentedNames);

	if (!unnumberedReps.length) {
		return { representationsToPublish: representations, newlyAssignedRefIds: new Set() };
	}

	const nextStart = getNextExaminationLibraryRefNumber(existingRefs, representations);
	const assignedRefById = new Map(
		unnumberedReps.map((rep, index) => [
			rep.id,
			`${RR_REFERENCE_PREFIX}-${String(nextStart + index).padStart(3, '0')}`
		])
	);

	return {
		representationsToPublish: representations.map((rep) =>
			assignedRefById.has(rep.id)
				? { ...rep, examinationLibraryRefNo: assignedRefById.get(rep.id) }
				: rep
		),
		newlyAssignedRefIds: new Set(assignedRefById.keys())
	};
};

/**
 * @param {number} caseId
 * @param {number[]} representationIds
 * @param {string} actionBy
 * */
export const publishCaseRepresentations = async (caseId, representationIds, actionBy) => {
	const representations = await representationsRepository.getPublishableRepresentationsById(
		caseId,
		representationIds
	);

	if (!representations.length) {
		return [];
	}

	let representationsToPublish = representations;
	let newlyAssignedRefIds = new Set();

	if (
		featureFlagClient.isFeatureActive('idas-607-examination-library') &&
		representations.some((/** @type {any} */ rep) => !rep.examinationLibraryRefNo)
	) {
		const existingRefs = await representationsRepository.getExistingExaminationLibraryRefsByCaseId(
			Number(caseId)
		);
		({ representationsToPublish, newlyAssignedRefIds } = assignExaminationLibraryReferences(
			representations,
			existingRefs
		));
	}

	await broadcastNsipRepresentationPublishEventBatch(
		representationsToPublish,
		EventType.Publish,
		caseId
	);

	await representationsRepository.setRepresentationsAsPublishedBatch(
		representationsToPublish,
		actionBy,
		newlyAssignedRefIds
	);

	return representationsToPublish;
};
