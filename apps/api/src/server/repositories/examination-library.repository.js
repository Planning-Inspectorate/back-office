import { databaseConnector } from '#utils/database-connector.js';
import { EXAM_LIBRARY_STATIC_CATEGORIES } from '../applications/constants.js';

/**
 * @typedef {import('#database-client').ExaminationLibraryCategory} ExaminationLibraryCategory
 * @typedef {import('#database-client').Prisma.ExaminationLibraryCategoryCreateInput} ExaminationLibraryCategoryCreateInput
 * @typedef {import('#database-client').Prisma.ExaminationLibraryCategoryUncheckedCreateInput} ExaminationLibraryCategoryUncheckedCreateInput
 */

/**
 * Get Examination Library Categories for a case.
 * Optionally filter by id or categoryCode.
 *
 * @param {number} caseId
 * @param {{id?: number, categoryCode?: string, includeTimetableDates?: string}} [filters]
 * @returns {import('#database-client').PrismaPromise<ExaminationLibraryCategory[]>}
 */
export const getCategories = (caseId, filters = {}) => {
	/** @type {Record<string, any>} */
	const where = { caseId };

	if (filters.id) {
		where.id = filters.id;
	}
	if (filters.categoryCode) {
		where.categoryCode = filters.categoryCode;
	}

	return databaseConnector.examinationLibraryCategory.findMany({
		where,
		...(filters.includeTimetableDates && {
			include: {
				ExaminationTimetableItem: {
					select: {
						date: true,
						startDate: true
					}
				}
			}
		}),
		orderBy: {
			id: 'asc'
		}
	});
};

/**
 * Create one or multiple Examination Library Categories for a case.
 *
 * @param {number} caseId
 * @param {Omit<ExaminationLibraryCategoryUncheckedCreateInput, 'caseId'>[]} categoriesData
 * @returns {import('#database-client').PrismaPromise<import('#database-client').Prisma.BatchPayload>}
 */
export const createCategories = (caseId, categoriesData) => {
	const dataToInsert = categoriesData.map((category) => ({
		...category,
		source: category.source ?? 'STATIC',
		caseId
	}));

	// Note: We cannot use `skipDuplicates: true` here because Prisma does not support it
	// on Microsoft SQL Server. If used, it throws the following error during transaction execution:
	// "Unknown argument skipDuplicates. Available options are marked with ?"
	return databaseConnector.examinationLibraryCategory.createMany({
		data: dataToInsert
	});
};

/**
 * Get all Examination Library documents with their assigned category for a given case.
 * Optionally filter by categoryCode and/or publishedStatus.
 *
 * @param {number} caseId
 * @param {{categoryCode?: string, publishedStatus?: string, examinationRefNo?: string, examinationLibraryReferenceLocked?: boolean}} [filters]
 * @returns {import('#database-client').PrismaPromise<import('#database-client').Document[]>}
 */
export const getDocuments = (caseId, filters = {}) => {
	// The frontend requires documents linked to a category for this case.
	// Since documents are linked to categories via their latestDocumentVersion
	// Deleted files are included as they need to be displayed on category subpages

	/** @type {Record<string, any>} */
	const versionWhere = {
		examinationLibraryCategoryId: { not: null }
	};

	if (filters.categoryCode) {
		versionWhere.ExaminationLibraryCategory = {
			categoryCode: filters.categoryCode
		};
	}

	if (filters.publishedStatus) {
		versionWhere.publishedStatus = filters.publishedStatus;
	}

	if (filters.examinationRefNo) {
		versionWhere.examinationRefNo = { not: null };
	}

	if (filters.examinationLibraryReferenceLocked !== undefined) {
		versionWhere.examinationLibraryReferenceLocked = filters.examinationLibraryReferenceLocked;
	}

	return databaseConnector.document.findMany({
		where: {
			caseId,
			latestDocumentVersion: versionWhere
		},
		include: {
			latestDocumentVersion: {
				include: {
					ExaminationLibraryCategory: true
				}
			}
		}
	});
};

/**
 * Creates the static initial Examination Library Categories for a newly started case.
 *
 * @param {number} caseId
 * @returns {import('#database-client').PrismaPromise<import('#database-client').Prisma.BatchPayload>}
 */
export const createStaticCategories = (caseId) => {
	return createCategories(caseId, EXAM_LIBRARY_STATIC_CATEGORIES);
};

/**
 * Get a document in a case whose latest version has the given
 * published Examination Library reference.
 *
 * @param {number} caseId
 * @param {string} examinationRefNo
 * @returns {import('#database-client').PrismaPromise<import('#database-client').Document | null>}
 */
export const getLockedDocumentByExaminationReference = (caseId, examinationRefNo) => {
	return databaseConnector.document.findFirst({
		where: {
			caseId,
			latestDocumentVersion: {
				examinationRefNo,
				examinationLibraryReferenceLocked: true
			}
		}
	});
};

/**
 * Marks the Examination Library category as published
 * Sets the Examination Library reference for each category document
 * Returns the updated Examination Library category document data for broadcast
 *
 * @param {number} caseId
 * @param {string} categoryCode
 * @param {Array} [documents]
 * @returns {Promise<{caseReference: string, documents: any[]}>}
 */
export const publishCategory = async (caseId, categoryCode, documents = []) => {
	return databaseConnector.$transaction(async (tx) => {
		await tx.examinationLibraryCategory.updateMany({
			where: {
				caseId,
				categoryCode
			},
			data: { publishedStatus: 'published' }
		});

		for (const document of documents) {
			if (document.latestDocumentVersion?.examinationLibraryReferenceLocked) {
				continue;
			}

			const examinationRefNo = document.latestDocumentVersion?.draftExaminationLibraryReference;
			if (!examinationRefNo) continue;

			await tx.documentVersion.update({
				where: {
					documentGuid_version: {
						documentGuid: document.guid,
						version: document.latestDocumentVersion.version
					}
				},
				data: {
					examinationLibraryReferenceLocked: true,
					examinationRefNo
				}
			});
		}

		const caseData = await tx.case.findUnique({
			where: { id: caseId },
			select: { reference: true }
		});

		if (!caseData) {
			throw new Error(`Case reference not found for case ${caseId}`);
		}

		const publishedCategoryDocuments = await tx.document.findMany({
			where: {
				caseId,
				latestDocumentVersion: {
					examinationLibraryCategoryId: { not: null },
					examinationLibraryReferenceLocked: true,
					ExaminationLibraryCategory: { categoryCode }
				}
			},
			include: {
				latestDocumentVersion: {
					include: {
						ExaminationLibraryCategory: true
					}
				}
			}
		});

		return {
			caseId,
			caseReference: caseData.reference,
			documents: publishedCategoryDocuments
		};
	});
};

/**
 * Marks the Examination Library category as unpublished
 * Returns category data for broadcast
 *
 * @param {number} caseId
 * @param {string | string[]} categoryCode
 * @returns {Promise<{caseReference: string, categories: string[]}>}
 */
export const unpublishCategory = async (caseId, categoryCode) => {
	const categoryCodes = Array.isArray(categoryCode) ? categoryCode : [categoryCode];

	return databaseConnector.$transaction(async (tx) => {
		await tx.examinationLibraryCategory.updateMany({
			where: {
				caseId,
				categoryCode: { in: categoryCodes }
			},
			data: {
				publishedStatus: 'unpublished'
			}
		});

		const caseData = await tx.case.findUnique({
			where: { id: caseId },
			select: { reference: true }
		});

		if (!caseData) {
			throw new Error(`Case reference not found for case ${caseId}`);
		}

		return {
			caseId,
			caseReference: caseData.reference,
			categories: categoryCodes
		};
	});
};

/**
 * Checks whether a case has any static examination library categories.
 *
 * @param {number} caseId
 * @param {import('#database-client').Prisma.TransactionClient} [db]
 * @returns {Promise<boolean>}
 */
export const hasStaticCategories = async (caseId, db = databaseConnector) => {
	const category = await db.examinationLibraryCategory.findFirst({
		where: {
			caseId,
			source: 'STATIC'
		},
		select: {
			id: true
		}
	});
	return category !== null;
};
/**
 * Gets existing examination library category codes created from timetable items.
 *
 * @param {number} caseId
 * @param {import('#database-client').Prisma.TransactionClient} [db]
 * @returns {Promise<string[]>}
 */
export const getTimetableCategoryCodes = async (caseId, db = databaseConnector) => {
	const categories = await db.examinationLibraryCategory.findMany({
		where: {
			caseId,
			source: 'TIMETABLE'
		},
		select: {
			categoryCode: true
		}
	});
	return categories.map(({ categoryCode }) => categoryCode);
};
/**
 * Creates an examination library category.
 *
 * @param {import('#database-client').Prisma.ExaminationLibraryCategoryUncheckedCreateInput} category
 * @param {import('#database-client').Prisma.TransactionClient} [db]
 * @returns {Promise<import('#database-client').ExaminationLibraryCategory>}
 */
export const createCategory = (category, db = databaseConnector) => {
	return db.examinationLibraryCategory.create({
		data: category
	});
};

/**
 * Get paginated published Examination Library documents eligible for CSV link export.
 * Excludes deleted documents/versions, unlocked or unpublished documents, and documents
 * whose Examination Library category is not currently published.
 *
 * @param {number} caseId
 * @param {number} skip
 * @param {number} take
 * @returns {import('#database-client').PrismaPromise<Array<{
 *   guid: string,
 *   latestDocumentVersion: {
 *     examinationRefNo: string | null,
 *     publishedBlobContainer: string | null,
 *     publishedBlobPath: string | null
 *   } | null
 * }>>}
 */
export const getPublishedDocumentsForDownload = (caseId, skip, take) => {
	return databaseConnector.document.findMany({
		take,
		skip,
		where: {
			caseId,
			isDeleted: false,
			latestDocumentVersion: {
				isDeleted: false,
				publishedStatus: 'published',
				examinationLibraryReferenceLocked: true,
				examinationRefNo: { not: null },
				publishedBlobContainer: { not: null },
				publishedBlobPath: { not: null },
				ExaminationLibraryCategory: {
					publishedStatus: 'published'
				}
			}
		},
		select: {
			guid: true,
			latestDocumentVersion: {
				select: {
					examinationRefNo: true,
					publishedBlobContainer: true,
					publishedBlobPath: true
				}
			}
		},
		orderBy: [
			{
				latestDocumentVersion: {
					examinationRefNo: 'asc'
				}
			},
			{ guid: 'asc' }
		]
	});
};
