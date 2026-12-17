import BackOfficeAppError from '#utils/app-error.js';
import config from '#config/config.js';
import * as examinationLibraryRepository from '#repositories/examination-library.repository.js';
import {
	sortExaminationLibraryDocuments,
	addDraftExaminationLibraryReferences,
	mapExaminationLibraryDocumentsToCsv
} from './examination-library.utils.js';
import { NO_EXAMINATION_LIBRARY_CATEGORY_CODE } from './examination-library.constants.js';
import {
	broadcastExaminationLibraryPublishEvent,
	broadcastExaminationLibraryUnpublishEvent
} from '#infrastructure/event-broadcasters.js';

/**
 * @typedef {import('#database-client').ExaminationLibraryCategory} ExaminationLibraryCategory
 * @typedef {import('#database-client').Prisma.ExaminationLibraryCategoryUncheckedCreateInput} ExaminationLibraryCategoryUncheckedCreateInput
 */

/**
 * Get Examination Library Categories for a case.
 * Optionally filter by id or categoryCode.
 *
 * @param {number} caseId
 * @param {{id?: number, categoryCode?: string}} [filters]
 * @returns {Promise<ExaminationLibraryCategory[]>}
 */
export const getExaminationLibraryCategories = async (caseId, filters) => {
	return examinationLibraryRepository.getCategories(caseId, filters);
};

/**
 * Create one or multiple Examination Library Categories for a case.
 *
 * @param {number} caseId
 * @param {Omit<ExaminationLibraryCategoryUncheckedCreateInput, 'caseId'>[]} categoriesData
 * @returns {Promise<import('#database-client').Prisma.BatchPayload>}
 */
export const createExaminationLibraryCategories = async (caseId, categoriesData) => {
	return examinationLibraryRepository.createCategories(caseId, categoriesData);
};

/**
 * Get Examination Library documents with their assigned category for a given case.
 * Optionally filters by categoryCode, publishedStatus, examinationRefNo, and examinationLibraryReferenceLocked.
 * Locked-only queries sort directly, while unlocked queries compute draft references across all category
 * documents first so numbering continues after the highest locked reference.
 *
 * @param {number} caseId
 * @param {{categoryCode?: string, publishedStatus?: string, examinationRefNo?: string, examinationLibraryReferenceLocked?: string}} filters
 * @param {{page: number, pageSize: number}} pagination
 * @param {Object<string, string>[] | undefined} sort
 * @returns {Promise<{
 *   count: number,
 *   items: import('#database-client').Document[]
 * }>}
 */
export const getExaminationLibraryDocuments = async (caseId, filters, pagination, sort) => {
	const { examinationLibraryReferenceLocked, publishedStatus, ...baseFilters } = filters;
	const isLockedOnly = examinationLibraryReferenceLocked === 'true';
	const isUnlockedOnly = examinationLibraryReferenceLocked === 'false';

	/** @type {{categoryCode?: string, publishedStatus?: string, examinationRefNo?: string, examinationLibraryReferenceLocked?: boolean}} */
	const repoFilters = {
		...baseFilters,
		...(isLockedOnly ? { examinationLibraryReferenceLocked: true } : {}),
		// Skip publishedStatus in SQL so addDraftExaminationLibraryReferences can still see
		// locked documents (including unpublished ones) and avoid resetting draft numbers to -001;
		// publishedStatus is applied after numbering below.
		...(!isUnlockedOnly && publishedStatus ? { publishedStatus } : {})
	};

	const documents = await examinationLibraryRepository.getDocuments(caseId, repoFilters);

	let processedDocuments;
	if (isLockedOnly) {
		processedDocuments = sortExaminationLibraryDocuments(documents, sort);
	} else {
		const documentsWithDraftReferences = addDraftExaminationLibraryReferences(documents);
		const filteredDocuments = isUnlockedOnly
			? documentsWithDraftReferences.filter(
					(document) =>
						!document.latestDocumentVersion?.examinationLibraryReferenceLocked &&
						(!publishedStatus ||
							document.latestDocumentVersion?.publishedStatus === publishedStatus)
				)
			: documentsWithDraftReferences;

		processedDocuments = sort
			? sortExaminationLibraryDocuments(filteredDocuments, sort)
			: filteredDocuments;
	}

	const startIndex = (pagination.page - 1) * pagination.pageSize;
	const endIndex = startIndex + pagination.pageSize;

	return {
		count: processedDocuments.length,
		items: processedDocuments.slice(startIndex, endIndex)
	};
};

/**
 * Get the draft Examination Library reference for a document.
 *
 * @param {number} caseId
 * @param {string} documentGuid
 * @param {string} categoryCode
 * @returns {Promise<string | null>}
 */
export const getExaminationLibraryDocumentDraftReference = async (
	caseId,
	documentGuid,
	categoryCode
) => {
	if (categoryCode === NO_EXAMINATION_LIBRARY_CATEGORY_CODE) {
		return null;
	}

	const documents = await examinationLibraryRepository.getDocuments(caseId, {
		categoryCode
	});

	const documentsWithDraftReferences = addDraftExaminationLibraryReferences(documents);

	const document = documentsWithDraftReferences.find((document) => document.guid === documentGuid);

	return document?.latestDocumentVersion?.draftExaminationLibraryReference ?? null;
};

/**
 * Check if an Examination Library reference number is already locked by another document.
 *
 * @param {number} caseId
 * @param {string} documentGuid
 * @param {string} examinationRefNo
 * @returns {Promise<boolean>}
 */
export const isExaminationLibraryReferenceLocked = async (
	caseId,
	documentGuid,
	examinationRefNo
) => {
	const document = await examinationLibraryRepository.getLockedDocumentByExaminationReference(
		caseId,
		examinationRefNo
	);

	return document !== null && document.guid !== documentGuid;
};

/**
 * Check if a document is eligible to be included when publishing an Examination Library category.
 * Eligible documents are either already locked, or active (non-deleted) with published status.
 *
 * @param {import('#database-client').Document} document
 * @returns {boolean}
 */
const isDocumentEligibleForCategoryPublication = (document) => {
	const version = document.latestDocumentVersion;

	if (version?.examinationLibraryReferenceLocked) {
		return true;
	}

	const isDeleted = document.isDeleted || version?.isDeleted;
	return !isDeleted && version?.publishedStatus === 'published';
};

/**
 * Publishes an Examination Library category
 * Maps Examination Library category document data for broadcast
 *
 * @param {number} caseId
 * @param {string | { categoryCode?: string }} [categoryData]
 * @returns {Promise<any>}
 */
export const publishExaminationLibraryCategory = async (caseId, categoryData) => {
	const categoryCode = typeof categoryData === 'string' ? categoryData : categoryData?.categoryCode;
	if (!categoryCode) {
		throw new Error(
			`Category code is required to publish examination library category for case ${caseId}`
		);
	}

	const [category] = await examinationLibraryRepository.getCategories(caseId, {
		categoryCode
	});

	if (!category) {
		throw new Error(`Category not found for case ${caseId} and code ${categoryCode}`);
	}

	const categoryDocuments = await examinationLibraryRepository.getDocuments(caseId, {
		categoryCode
	});

	const eligibleDocuments = categoryDocuments.filter(isDocumentEligibleForCategoryPublication);
	const isAlreadyPublished = category.publishedStatus?.toLowerCase() === 'published';
	const hasNewDocumentsToPublish = eligibleDocuments.some(
		(doc) => !doc.latestDocumentVersion?.examinationLibraryReferenceLocked
	);

	if (!eligibleDocuments.length || (isAlreadyPublished && !hasNewDocumentsToPublish)) {
		throw new BackOfficeAppError(
			'Examination library category does not contain any new published documents',
			400
		);
	}

	const documentsWithDraftReferences = addDraftExaminationLibraryReferences(eligibleDocuments);

	const publishedCategory = await examinationLibraryRepository.publishCategory(
		caseId,
		categoryCode,
		documentsWithDraftReferences
	);

	if (!publishedCategory?.documents?.length) {
		return null;
	}

	return broadcastExaminationLibraryPublishEvent(publishedCategory);
};

/**
 * Unpublishes an Examination Library category
 *
 * @param {number} caseId
 * @param {string} categoryCode
 * @returns {Promise<any>}
 */
export const unpublishExaminationLibraryCategory = async (caseId, categoryCode) => {
	if (!categoryCode) {
		throw new Error(
			`Category code is required to unpublish examination library category for case ${caseId}`
		);
	}

	const [category] = await examinationLibraryRepository.getCategories(caseId, {
		categoryCode
	});

	if (!category) {
		throw new Error(`Category not found for case ${caseId} and code ${categoryCode}`);
	}

	if (category.publishedStatus?.toLowerCase() !== 'published') {
		throw new BackOfficeAppError(
			'This examination library category is not published, so cannot be unpublished',
			400
		);
	}

	const unpublishedCategory = await examinationLibraryRepository.unpublishCategory(
		caseId,
		categoryCode
	);

	return broadcastExaminationLibraryUnpublishEvent(unpublishedCategory);
};

const CSV_DOWNLOAD_BATCH_SIZE = 100;

/**
 * Stream published Examination Library document links as CSV chunks in batches.
 *
 * @param {number} caseId
 * @returns {AsyncGenerator<string, void, unknown>}
 */
export async function* streamExaminationLibraryDocumentsCsv(caseId) {
	if (!config.blobStorageUrl) {
		throw new Error('Azure blob storage host is not configured');
	}

	let skip = 0;
	let hasMoreDocumentsForDownload = true;

	while (hasMoreDocumentsForDownload) {
		const documents = await examinationLibraryRepository.getPublishedDocumentsForDownload(
			caseId,
			skip,
			CSV_DOWNLOAD_BATCH_SIZE
		);

		const csvChunk = mapExaminationLibraryDocumentsToCsv(documents, {
			includeHeader: skip === 0
		});

		if (csvChunk) {
			yield csvChunk;
		}

		skip += CSV_DOWNLOAD_BATCH_SIZE;
		hasMoreDocumentsForDownload = documents.length === CSV_DOWNLOAD_BATCH_SIZE;
	}
}
