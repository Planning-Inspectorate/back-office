import {
	getExaminationLibraryCategories,
	getExaminationLibraryDocumentsByCategory
} from './applications-examination-library.service.js';
import { getExaminationLibrarySectionViewModel } from './applications-examination-library-section.view-model.js';
import { DEFAULT_SECTION_STATUS } from './examination-library.constants.js';
import {
	getExaminationLibraryPagination,
	resolveExaminationLibraryCategory
} from './applications-examination-library-utils.js';
import { buildQueryString } from '../../common/components/build-query-string.js';
import { url } from '../../../lib/nunjucks-filters/index.js';

/**
 * @typedef {import('./applications-examination-library-utils.js').ExaminationLibrarySectionDocument} ExaminationLibrarySectionDocument
 */

/** @param {ExaminationLibrarySectionDocument} doc */
const isAwaitingELPublication = (doc) =>
	!doc?.isDeleted &&
	doc?.latestDocumentVersion?.publishedStatus?.toLowerCase() === 'published' &&
	!doc?.latestDocumentVersion?.examinationLibraryReferenceLocked;

/**
 * Resolve effective Examination Library category status for the section page.
 *
 * @param {Array<{ categoryCode: string, publishedStatus?: string }>} categoriesResponse
 * @param {string} categoryCode
 * @param {Record<string, any>} query
 * @returns {string}
 */
function resolveSectionStatus(categoriesResponse, categoryCode, query) {
	if (query.published === 'true') return 'published';
	if (query.unpublished === 'true') return 'unpublished';

	const matchingCategory = categoriesResponse?.find((c) => c.categoryCode === categoryCode);
	return matchingCategory?.publishedStatus || DEFAULT_SECTION_STATUS;
}

/**
 * Build the toggle link between published EL items and items waiting to be added.
 *
 * @param {{
 *   isPublishedOrUnpublished: boolean,
 *   isWaitingView: boolean,
 *   sectionUrl: string,
 *   publishedItemsCount: number,
 *   waitingItemsCount: number
 * }} params
 * @returns {{ text: string, href: string } | null}
 */
function buildAwaitingPublishToggleLink({
	isPublishedOrUnpublished,
	isWaitingView,
	sectionUrl,
	publishedItemsCount,
	waitingItemsCount
}) {
	if (!isPublishedOrUnpublished) return null;

	if (isWaitingView) {
		return {
			text: `View items in the examination library (${publishedItemsCount})`,
			href: sectionUrl
		};
	}

	if (waitingItemsCount > 0) {
		return {
			text: `View items waiting to be added to the examination library (${waitingItemsCount})`,
			href: `${sectionUrl}?view=waiting`
		};
	}

	return null;
}

/**
 * Get Examination Library section data.
 * Resolves the category and status, fetches locked and waiting items (or all items when in progress),
 * checks for pending updates, and builds the toggle link and view model.
 *
 * @param {number} caseId
 * @param {string} itemSlug
 * @param {Record<string, any>} [query={}]
 * @param {{ categoriesResponse?: any[], documentsResponse?: any, waitingDocumentsResponse?: any, sectionSlug?: string }} [prefetchedData={}]
 * @param {string} [caseTitle='']
 * @returns {Promise<{
 *   sectionViewModel: any,
 *   documentsResponse: any,
 *   sectionUrl: string,
 *   publishUrl: string,
 *   updateUrl: string,
 *   hasUpdatesToPublish: boolean,
 *   unpublishUrl: string,
 *   awaitingPublishToggleLink: { text: string, href: string } | null,
 *   sectionStatus: string,
 *   isPublishedQuery: boolean
 * } | null>}
 */
export async function getExaminationLibrarySectionData(
	caseId,
	itemSlug,
	query = {},
	prefetchedData = {},
	caseTitle = ''
) {
	const { sortBy, pageSize = 25, page = 1 } = query;
	const pageNumber = Number(page) || 1;
	const pageSizeNumber = Number(pageSize) || 25;

	const { sectionSlug } = prefetchedData;
	const categoriesResponse =
		prefetchedData.categoriesResponse || (await getExaminationLibraryCategories(caseId));
	const resolvedCategory = resolveExaminationLibraryCategory(
		itemSlug,
		sectionSlug,
		categoriesResponse
	);
	if (!resolvedCategory) {
		return null;
	}
	const { section, categoryCode: sectionCategoryCode } = resolvedCategory;

	const isPublishedQuery = query.published === 'true';
	const sectionStatus = resolveSectionStatus(categoriesResponse, sectionCategoryCode, query);

	const categorySlug = sectionSlug ? `${sectionSlug}/${itemSlug}` : itemSlug;
	const sectionUrl = url('examination-library-section', {
		caseId,
		slug: categorySlug
	});
	const publishUrl = url('examination-library-publish', { caseId, slug: categorySlug });
	const updateUrl = url('examination-library-update', { caseId, slug: categorySlug });
	const unpublishUrl = url('examination-library-unpublish', { caseId, slug: categorySlug });

	const normalizedStatus = sectionStatus.toLowerCase();
	const isPublishedSection = normalizedStatus === 'published';
	const isPublishedOrUnpublished = isPublishedSection || normalizedStatus === 'unpublished';
	// In-progress categories already show draft items, so the waiting view only applies once published or unpublished.
	const isWaitingView = isPublishedOrUnpublished && query.view === 'waiting';

	/** @param {Record<string, any>} params */
	const fetchDocuments = (params) =>
		getExaminationLibraryDocumentsByCategory(caseId, sectionCategoryCode, buildQueryString(params));

	const listQuery = { sortBy, pageSize: pageSizeNumber, page: pageNumber };
	const countQuery = { pageSize: 1, page: 1 };

	// Fetch locked and waiting lists in parallel for published/unpublished categories, using a 1-item page for the inactive list count.
	const [documentsResponse, waitingDocumentsResponse] = isPublishedOrUnpublished
		? await Promise.all([
				prefetchedData.documentsResponse ||
					fetchDocuments({
						...(isWaitingView ? countQuery : listQuery),
						examinationLibraryReferenceLocked: 'true'
					}),
				prefetchedData.waitingDocumentsResponse ||
					fetchDocuments({
						...(isWaitingView ? listQuery : countQuery),
						examinationLibraryReferenceLocked: 'false'
					})
			])
		: [prefetchedData.documentsResponse || (await fetchDocuments(listQuery)), null];

	const waitingItems = waitingDocumentsResponse?.items ?? [];
	const waitingItemsCount = waitingDocumentsResponse?.itemCount ?? 0;
	const publishedItemsCount = documentsResponse?.itemCount ?? 0;

	let hasUpdatesToPublish = false;
	if (isPublishedSection && waitingItemsCount > 0) {
		hasUpdatesToPublish = waitingItems.some(isAwaitingELPublication);

		// waitingDocumentsResponse only holds a 1-item slice on the default view, so check all waiting items if none matched locally.
		if (!hasUpdatesToPublish && waitingItems.length < waitingItemsCount) {
			const waitingPublishedResponse = await fetchDocuments({
				...countQuery,
				publishedStatus: 'published',
				examinationLibraryReferenceLocked: 'false'
			});

			hasUpdatesToPublish = (waitingPublishedResponse?.itemCount ?? 0) > 0;
		}
	}

	const activeDocumentsResponse =
		isWaitingView && waitingDocumentsResponse ? waitingDocumentsResponse : documentsResponse;
	const activeSectionDocuments = activeDocumentsResponse?.items ?? [];

	const awaitingPublishToggleLink = buildAwaitingPublishToggleLink({
		isPublishedOrUnpublished,
		isWaitingView,
		sectionUrl,
		publishedItemsCount,
		waitingItemsCount
	});

	const sectionViewModel = getExaminationLibrarySectionViewModel({
		section,
		sectionDocuments: activeSectionDocuments,
		sectionStatus,
		itemSlug,
		query,
		sectionUrl,
		caseTitle,
		isWaitingView
	});

	if (!sectionViewModel) {
		return null;
	}

	return {
		sectionViewModel,
		documentsResponse: activeDocumentsResponse,
		sectionUrl,
		publishUrl,
		updateUrl,
		hasUpdatesToPublish,
		unpublishUrl,
		awaitingPublishToggleLink,
		sectionStatus,
		isPublishedQuery
	};
}

/**
 * Render the Examination Library category section template with shared view model and action links.
 *
 * @param {import('express').Response} response
 * @param {NonNullable<Awaited<ReturnType<typeof getExaminationLibrarySectionData>>>} sectionData
 * @param {number} caseId
 * @param {Record<string, any>} query
 * @param {Record<string, any>} [extraContext={}]
 * @returns {void}
 */
export function renderExaminationLibrarySection(
	response,
	sectionData,
	caseId,
	query,
	extraContext = {}
) {
	return response.render('applications/case-examination-library/examination-library-section.njk', {
		...sectionData.sectionViewModel,
		caseId,
		publishUrl: sectionData.publishUrl,
		updateUrl: sectionData.updateUrl,
		hasUpdatesToPublish: sectionData.hasUpdatesToPublish,
		unpublishUrl: sectionData.unpublishUrl,
		awaitingPublishToggleLink: sectionData.awaitingPublishToggleLink,
		pagination: getExaminationLibraryPagination(
			query,
			sectionData.documentsResponse,
			sectionData.sectionUrl
		),
		...extraContext
	});
}

/**
 * Get Examination Library section detail page.
 * Loads the section data for the requested category slug, returns 404 if it cannot be resolved,
 * and renders the section template with action links and pagination.
 *
 * @param {import('express').Request<{ caseId: string, slug: string, sectionSlug?: string }>} request
 * @param {import('express').Response<any, { case: { title: string }, caseId?: number }>} response
 * @returns {Promise<void>}
 */
export async function getExaminationLibrarySection(request, response) {
	const { slug: itemSlug, sectionSlug } = request.params;
	const caseId = response.locals?.caseId || Number(request.params?.caseId);
	const caseTitle = response.locals?.case?.title || '';

	const sectionData = await getExaminationLibrarySectionData(
		caseId,
		itemSlug,
		request.query,
		{ sectionSlug },
		caseTitle
	);

	if (!sectionData) {
		return response.status(404).render('app/404');
	}

	return renderExaminationLibrarySection(response, sectionData, caseId, request.query);
}
