import { stringify } from 'csv-stringify/sync';
import { buildBlobUri } from '#infrastructure/payload-builders/nsip-document.js';

/**
 * @typedef {import('#database-client').Prisma.DocumentGetPayload<{
 * 	include: {
 * 		latestDocumentVersion: {
 * 			include: {
 * 				ExaminationLibraryCategory: true
 * 			}
 * 		}
 * 	}
 * }>} ExaminationLibraryDocument
 */

const PARTY_TYPE_ORDER = [
	'Applicant',
	'Local authority',
	'Other council',
	'Statutory body',
	'Interested organisation',
	'Individual',
	'Planning Inspectorate'
];

const SORTABLE_FIELDS = new Set(['description', 'author', 'publishedStatus', 'examinationRefNo']);

/**
 * Compare nullable strings alphabetically, placing missing values last.
 *
 * @param {string | null | undefined} firstValue
 * @param {string | null | undefined} secondValue
 * @returns {number}
 */
const compareNullableStrings = (firstValue, secondValue) => {
	if (!firstValue && !secondValue) {
		return 0;
	}

	if (!firstValue) {
		return 1;
	}

	if (!secondValue) {
		return -1;
	}

	return firstValue.localeCompare(secondValue);
};

/**
 * Compare party types using the Examination Library hierarchy.
 * Missing or unknown party types are placed last.
 *
 * @param {string | null | undefined} firstPartyType
 * @param {string | null | undefined} secondPartyType
 * @returns {number}
 */
const comparePartyTypes = (firstPartyType, secondPartyType) => {
	const firstPartyIndex = PARTY_TYPE_ORDER.indexOf(firstPartyType ?? '');
	const secondPartyIndex = PARTY_TYPE_ORDER.indexOf(secondPartyType ?? '');

	const firstPartyOrder = firstPartyIndex === -1 ? PARTY_TYPE_ORDER.length : firstPartyIndex;

	const secondPartyOrder = secondPartyIndex === -1 ? PARTY_TYPE_ORDER.length : secondPartyIndex;

	return firstPartyOrder - secondPartyOrder;
};

/**
 * Compare documents using the default Examination Library hierarchy:
 * type of party -> author -> description.
 *
 * @param {ExaminationLibraryDocument} firstDocument
 * @param {ExaminationLibraryDocument} secondDocument
 * @returns {number}
 */
const compareByDefaultOrder = (firstDocument, secondDocument) => {
	const firstVersion = firstDocument.latestDocumentVersion;
	const secondVersion = secondDocument.latestDocumentVersion;

	const partyTypeComparison = comparePartyTypes(
		firstVersion?.typeOfParty,
		secondVersion?.typeOfParty
	);

	if (partyTypeComparison !== 0) {
		return partyTypeComparison;
	}

	const authorComparison = compareNullableStrings(firstVersion?.author, secondVersion?.author);

	if (authorComparison !== 0) {
		return authorComparison;
	}

	const descriptionComparison = compareNullableStrings(
		firstVersion?.description,
		secondVersion?.description
	);

	if (descriptionComparison !== 0) {
		return descriptionComparison;
	}

	return firstDocument.guid.localeCompare(secondDocument.guid);
};

/**
 * Compare documents using user-selected sorting.
 *
 * @param {ExaminationLibraryDocument} firstDocument
 * @param {ExaminationLibraryDocument} secondDocument
 * @param {Object<string, string>[]} sort
 * @returns {number}
 */
const compareBySelectedSort = (firstDocument, secondDocument, sort) => {
	const firstVersion = firstDocument.latestDocumentVersion;
	const secondVersion = secondDocument.latestDocumentVersion;

	for (const sortObject of sort) {
		const [sortField, direction] = Object.entries(sortObject)[0];

		if (!SORTABLE_FIELDS.has(sortField)) {
			continue;
		}

		const comparison = compareNullableStrings(
			firstVersion?.[sortField],
			secondVersion?.[sortField]
		);

		if (comparison !== 0) {
			return direction === 'desc' ? -comparison : comparison;
		}
	}

	return firstDocument.guid.localeCompare(secondDocument.guid);
};

/**
 * Sort Examination Library documents.
 *
 * Uses the default EL hierarchy when no valid user-selected sort is supplied.
 *
 * @param {ExaminationLibraryDocument[]} documents
 * @param {Object<string, string>[] | null} [sort]
 * @returns {ExaminationLibraryDocument[]}
 */
export const sortExaminationLibraryDocuments = (documents, sort = null) => {
	const validSort = sort?.filter((sortObject) => {
		const sortField = Object.keys(sortObject)[0];
		return SORTABLE_FIELDS.has(sortField);
	});

	return [...documents].sort((firstDocument, secondDocument) => {
		if (!validSort?.length) {
			return compareByDefaultOrder(firstDocument, secondDocument);
		}

		return compareBySelectedSort(firstDocument, secondDocument, validSort);
	});
};

/**
 * Generate draft Examination Library references for documents.
 *
 * @param {ExaminationLibraryDocument[]} documents
 * @param {number} [startingReferenceNumber]
 * @returns {ExaminationLibraryDocument[]}
 */
export const generateDraftExaminationLibraryReferences = (
	documents,
	startingReferenceNumber = 1
) => {
	let draftReferenceIndex = startingReferenceNumber;

	return documents.map((document) => {
		const latestDocumentVersion = document.latestDocumentVersion;

		if (latestDocumentVersion?.examinationRefNo) {
			return document;
		}

		const categoryCode = latestDocumentVersion?.ExaminationLibraryCategory?.categoryCode;

		const draftExaminationLibraryReference = `${categoryCode}-${String(draftReferenceIndex).padStart(3, '0')}`;

		draftReferenceIndex++;

		return {
			...document,
			latestDocumentVersion: {
				...latestDocumentVersion,
				draftExaminationLibraryReference
			}
		};
	});
};

/**
 *
 * @param {ExaminationLibraryDocument[]} documents
 * @returns {ExaminationLibraryDocument[]}}
 */
export const addDraftExaminationLibraryReferences = (documents) => {
	const lockedDocuments = documents.filter(
		(document) => document.latestDocumentVersion?.examinationLibraryReferenceLocked
	);

	const unlockedDocuments = documents.filter(
		(document) => !document.latestDocumentVersion?.examinationLibraryReferenceLocked
	);

	const sortedLockedDocuments = sortExaminationLibraryDocuments(lockedDocuments);

	const sortedUnlockedDocuments = sortExaminationLibraryDocuments(unlockedDocuments);

	const nextReferenceNumber = getNextExaminationLibraryReferenceNumber(lockedDocuments);

	const documentsWithDraftReferences = generateDraftExaminationLibraryReferences(
		sortedUnlockedDocuments,
		nextReferenceNumber
	);

	return [...sortedLockedDocuments, ...documentsWithDraftReferences];
};

/**
 * Get the next available Examination Library reference number
 * after the existing locked references.
 *
 * @param {ExaminationLibraryDocument[]} documents
 * @returns {number}
 */
const getNextExaminationLibraryReferenceNumber = (documents) => {
	const referenceNumbers = documents
		.map((document) => document.latestDocumentVersion?.examinationRefNo)
		.filter(Boolean)
		.map((reference) => {
			const match = reference.match(/-(\d+)/);

			return match ? Number(match[1]) : 0;
		});

	return referenceNumbers.length ? Math.max(...referenceNumbers) + 1 : 1;
};

const EL_EVENT_TYPES = new Set([
	'preliminary-meeting',
	'open-floor-hearing',
	'issue-specific-hearing',
	'accompanied-site-inspection',
	'compulsory-acquisition-hearing',
	'unaccompanied-site-inspection'
]);

/**
 * Checks whether a timetable type requires an examination library category.
 *
 * @param {string} templateType
 * @returns {boolean}
 */
export const isExaminationLibraryTimetableType = (templateType) =>
	EL_EVENT_TYPES.has(templateType) ||
	templateType === 'procedural-deadline' ||
	templateType === 'deadline';

/**
 * Returns the next sequential event category code.
 *
 * @param {string[]} existingCodes
 * @returns {string}
 */
const getNextEventCode = (existingCodes) => {
	const highestNumber = existingCodes.reduce((highest, code) => {
		const match = /^EV(\d+)$/.exec(code);

		return match ? Math.max(highest, Number(match[1])) : highest;
	}, 0);

	return `EV${highestNumber + 1}`;
};

/**
 * Returns the next sequential procedural deadline category code.
 *
 * @param {string[]} existingCodes
 * @returns {string}
 */
const getNextProceduralDeadlineCode = (existingCodes) => {
	const highestIndex = existingCodes.reduce((highest, code) => {
		const match = /^PD([A-Z])$/.exec(code);

		return match ? Math.max(highest, match[1].charCodeAt(0) - 64) : highest;
	}, 0);

	if (highestIndex >= 26) {
		throw new Error('Procedural deadline category code limit reached');
	}

	return `PD${String.fromCharCode(65 + highestIndex)}`;
};

/**
 * Generates a category code for an eligible timetable item.
 * Returns null for ineligible types.
 *
 * @param {string} templateType
 * @param {string} name
 * @param {string[]} existingCodes
 * @returns {string | null}
 */
export const generateExaminationLibraryCategoryCode = (templateType, name, existingCodes) => {
	if (EL_EVENT_TYPES.has(templateType)) {
		return getNextEventCode(existingCodes);
	}

	if (templateType === 'procedural-deadline') {
		return getNextProceduralDeadlineCode(existingCodes);
	}

	if (templateType === 'deadline') {
		const match = /^Deadline (\d+[a-z]?)$/.exec(name);

		if (!match) {
			throw new Error(`Invalid deadline name: ${name}`);
		}

		return `REP${match[1]}`;
	}

	return null;
};

const CSV_COLUMNS = ['Examination library reference', 'Link'];

/**
 * Map Examination Library documents to CSV text for Word hyperlink auto-insertion.
 * Normalizes blob URLs without double-encoding already-encoded paths.
 *
 * @param {Array<{
 *   latestDocumentVersion: {
 *     examinationRefNo: string | null,
 *     publishedBlobContainer: string | null,
 *     publishedBlobPath: string | null
 *   } | null
 * }>} documents
 * @param {{ includeHeader?: boolean }} [options]
 * @returns {string}
 */
export const mapExaminationLibraryDocumentsToCsv = (documents, { includeHeader = false } = {}) => {
	const rows = documents.reduce((acc, doc) => {
		const version = doc.latestDocumentVersion;
		const reference = version?.examinationRefNo?.trim();
		const rawUrl = buildBlobUri(
			version?.publishedBlobContainer?.trim() || null,
			version?.publishedBlobPath?.trim() || null
		);

		if (reference && rawUrl) {
			acc.push({
				'Examination library reference': reference,
				Link: URL.canParse(rawUrl) ? new URL(rawUrl).href : encodeURI(rawUrl)
			});
		}

		return acc;
	}, /** @type {Array<{ 'Examination library reference': string, Link: string }>} */ ([]));

	if (!rows.length && !includeHeader) {
		return '';
	}

	return stringify(rows, {
		header: includeHeader,
		columns: CSV_COLUMNS,
		escape_formulas: true
	});
};
