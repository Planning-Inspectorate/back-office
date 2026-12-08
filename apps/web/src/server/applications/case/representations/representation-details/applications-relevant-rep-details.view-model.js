import { featureFlagClient } from '../../../../../common/feature-flags.js';
import { getSelectedOptionsText } from '../representation/utils/get-selected-options-text.js';
import { getPageTitles } from './utils/get-page-titles.js';
import { getPageLinks } from './utils/get-page-links.js';
import { getRepresentationWorkflowValues } from './utils/get-representation-workflow-values.js';
import { getOrganisationOrFullname } from './utils/get-organisation-or-fullname.js';
import { getRepModePageURLs } from './utils/get-rep-mode-page-urls.js';
import { getRepresentationExcerpts } from './utils/get-representation-excerpts.js';
import { getRelevantRepFolder } from './applications-relevant-rep-details.service.js';
import { repStatusMap } from './utils/representation-status-map.js';

/** @type {Record<string, string>} */
const aiDeclarationText = {
	YES: 'AI used',
	NO: 'AI not used',
	UNKNOWN: 'Unknown'
};

/**
 * @param {object|*} params
 * @param {object|*} locals
 * @param {object|*} query
 * @return {Promise<object>}
 */
export const getRepresentationDetailsViewModel = async (
	{ caseId, representationId },
	{ repMode, depublished },
	{ representation }
) => ({
	...getPageLinks(caseId, repMode, representationId, representation.status),
	...getPageTitles(representation.status),
	caseId,
	representationId,
	examinationLibraryReference:
		featureFlagClient.isFeatureActive('idas-607-examination-library') &&
		representation.status === repStatusMap.published &&
		representation.examinationLibraryRefNo
			? representation.examinationLibraryRefNo
			: null,
	selectedOptionsText: getSelectedOptionsText(representation),
	representationExcerpts: getRepresentationExcerpts(representation),
	representationWorkflowValues: getRepresentationWorkflowValues(representation),
	relevantRepDocumentFolder: await getRelevantRepFolder(Number(caseId)),
	organisationOrFullname: getOrganisationOrFullname(representation.represented),
	repModePageURLs: getRepModePageURLs(representation),
	depublishedRepresentation: depublished === 'true',
	aiDeclarationText: aiDeclarationText[representation.useOfAI] || 'Unknown'
});
