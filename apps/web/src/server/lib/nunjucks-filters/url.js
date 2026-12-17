import slugify from 'slugify';

/** @typedef {import('../../applications/applications.types').DocumentationCategory} DocumentationCategory */

/**
 /**
  * @typedef {object} urlFilterArguments
  * @property {number=} caseId
  * @property {number=} folderId
  * @property {string=} folderName
  * @property {number=} representationId
  * @property {number=} projectUpdateId
  * @property {string=} documentGuid
  * @property {string=} step
  * @property {string=} query
  * @property {number=} feeId
  * @property {number=} meetingId
  * @property {number=} version
  * @property {boolean=} isPreviewActive
  * @property {Partial<DocumentationCategory>=} documentationCategory
 *  @property {string=} slug
  */
/**
 *
 * @param {string} argumentName
 * @param {Record<string, any>} filterArguments
 * @returns {string}
 */
const getArgument = (argumentName, filterArguments) => {
	const argument = filterArguments[argumentName];

	return argument ? `${argument}` : '';
};

/**
 *
 * @param {urlFilterArguments} filterArguments
 * @returns {string}
 */
const makeDocumentationCategoryPath = (filterArguments) => {
	const { documentationCategory } = filterArguments;
	const { id, displayNameEn } = documentationCategory || {};
	const documentationCategoryId = id ? `${id}/` : '';
	const documentationCategoryName = displayNameEn ? slugify(displayNameEn, { lower: true }) : '';

	return `${documentationCategoryId}${documentationCategoryName}`;
};

/**
 * Register the url filter
 *
 * @param {string} key
 * @param {urlFilterArguments} filterArguments
 * @returns {string}
 */
export const url = (key, filterArguments = {}) => {
	const domainUrl = '/applications-service';
	const { query } = filterArguments;

	const caseId = getArgument('caseId', filterArguments);
	const folderId = getArgument('folderId', filterArguments);
	const folderName = getArgument('folderName', filterArguments);
	const documentGuid = getArgument('documentGuid', filterArguments);
	const timetableId = getArgument('timetableId', filterArguments);
	const adviceId = getArgument('adviceId', filterArguments);
	const userId = getArgument('userId', filterArguments);
	const isPreviewActive = getArgument('isPreviewActive', filterArguments);
	const step = getArgument('step', filterArguments);
	const representationId = getArgument('representationId', filterArguments);
	const documentationCategory = makeDocumentationCategoryPath(filterArguments);
	const version = getArgument('version', filterArguments);
	const projectUpdateId = getArgument('projectUpdateId', filterArguments);
	const feeId = getArgument('feeId', filterArguments);
	const meetingId = getArgument('meetingId', filterArguments);
	const slug = getArgument('slug', filterArguments);

	switch (key) {
		case 'base-url':
			return `${domainUrl}`;
		case 'case-create':
			return `${domainUrl}/create-new-case/${caseId}/${step}`;
		case 'case-edit':
			return `${domainUrl}/case/${caseId}/edit/${step}`;
		case 'case-view':
			return `${domainUrl}/case/${caseId}/${step}`;
		case 'dashboard':
			return `${domainUrl}/`;
		case 'document':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/document/${documentGuid}/${step}`;
		case 'document-ai-redaction':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/document/${documentGuid}/ai-redaction`;
		case 'review-document-redaction':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/document/${documentGuid}/${step}`;
		case 'upload-redaction-amends':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/document/${documentGuid}/upload-amends`;
		case 'document-edit':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/document/${documentGuid}/edit/${step}`;
		case 'document-category':
			return `${domainUrl}/case/${caseId}/project-documentation/${documentationCategory}/${step}`;
		case 'document-download':
			return `/documents/${caseId}/download/${documentGuid}/version/${version}/${
				isPreviewActive ? 'preview' : ''
			}`;
		case 'documents-queue':
			return `${domainUrl}/case/${caseId}/project-documentation/publishing-queue`;
		case 'documents-search':
			return `${domainUrl}/case/${caseId}/project-documentation/search-results`;
		case 'move-documents':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/${folderName}/move-documents`;
		case 'folder-create':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/folder/create`;
		case 'folder-rename':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/folder/rename`;
		case 'folder-delete':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/folder/delete`;
		case 'project-updates':
			return `${domainUrl}/case/${caseId}/project-updates`;
		case 'project-updates-create':
			return `${domainUrl}/case/${caseId}/project-updates/create`;
		case 'project-updates-step':
			return `${domainUrl}/case/${caseId}/project-updates/${projectUpdateId}/${step}`;
		case 'project-team':
			return `${domainUrl}/case/${caseId}/project-team/${step}`;
		case 'project-team-member':
			return `${domainUrl}/case/${caseId}/project-team/${userId}/${step}`;
		case 'search-results':
			return `${domainUrl}/search-results/${step}${query ? `?q=${query}` : ''}`;
		case 's51-create':
			return `${domainUrl}/case/${caseId}/project-documentation/${documentationCategory}/create/${step}`;
		case 's51-item':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/s51-advice/${adviceId}/${step}`;
		case 's51-attachment':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/s51-advice/${adviceId}/attachments/${documentGuid}/${step}`;
		case 's51-edit':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/s51-advice/${adviceId}/edit/${step}`;
		case 's51-status':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/s51-advice/change-status`;
		case 's51-list':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/s51-advice/${step}`;
		case 's51-queue-remove':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/s51-advice/publishing-queue/remove/${adviceId}`;
		case 's51-unpublish':
			return `${domainUrl}/case/${caseId}/project-documentation/${folderId}/s51-advice/unpublish/${adviceId}`;
		case 'gs51':
			return `${domainUrl}/general-section-51`;
		case 'timetable':
			return `${domainUrl}/case/${caseId}/examination-timetable/${step}`;
		case 'timetable-item':
			return `${domainUrl}/case/${caseId}/examination-timetable/item/${step}/${timetableId}`;
		case 'representations':
			return `${domainUrl}/case/${caseId}/relevant-representations`;
		case 'representation-details':
			return `${domainUrl}/case/${caseId}/relevant-representations/${representationId}/representation-details`;
		case 'redact-representation':
			return `${domainUrl}/case/${caseId}/relevant-representations/${representationId}/representation-details/redact-representation`;
		case 'change-status':
			return `${domainUrl}/case/${caseId}/relevant-representations/${representationId}/representation-details/change-status`;
		case 'status-result':
			return `${domainUrl}/case/${caseId}/relevant-representations/${representationId}/representation-details/status-result`;
		case 'key-dates':
			return `${domainUrl}/case/${caseId}/key-dates/${step}${query ? `?showOnly=${query}` : ''}`;
		case 'fees-forecasting':
			return `${domainUrl}/case/${caseId}/fees-forecasting/${step}`;
		case 'fees-forecasting-edit':
			return `${domainUrl}/case/${caseId}/fees-forecasting/section/${step}`;
		case 'fees-forecasting-fee':
			return `${domainUrl}/case/${caseId}/fees-forecasting/section/manage-fee/id/${feeId}`;
		case 'fees-forecasting-project-meeting':
			return `${domainUrl}/case/${caseId}/fees-forecasting/section/manage-project-meeting/id/${meetingId}`;
		case 'fees-forecasting-evidence-plan-meeting':
			return `${domainUrl}/case/${caseId}/fees-forecasting/section/manage-evidence-plan-meeting/id/${meetingId}`;
		case 'examination-library':
			return `${domainUrl}/case/${caseId}/examination-library`;
		case 'examination-library-download':
			return `${domainUrl}/case/${caseId}/examination-library/documents/download`;
		case 'examination-library-section':
			return `${domainUrl}/case/${caseId}/examination-library/category/${slug}`;
		case 'examination-library-publish':
			return `${domainUrl}/case/${caseId}/examination-library/category/${slug}/publish`;
		case 'examination-library-update':
			return `${domainUrl}/case/${caseId}/examination-library/category/${slug}/update`;
		case 'examination-library-unpublish':
			return `${domainUrl}/case/${caseId}/examination-library/category/${slug}/unpublish`;
		default:
			return 'app/404';
	}
};
