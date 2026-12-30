import { getExaminationLibraryIndexViewModel } from './applications-examination-library-index.view-model.js';
import {
	getExaminationLibraryCategories,
	streamExaminationLibraryDocuments
} from './applications-examination-library.service.js';

/**
 * Get Examination Library index page
 *
 * @param {import('express').Request<{ caseId: string }>} request
 * @param {import('express').Response<any, { caseId: number }>} response
 */
export async function getExaminationLibraryIndex(request, response) {
	const caseId = response.locals?.caseId || Number(request.params?.caseId);

	const categories = await getExaminationLibraryCategories(caseId).catch(() => []);

	return response.render(
		`applications/case-examination-library/examination-library-index.njk`,
		getExaminationLibraryIndexViewModel({
			caseId,
			categories
		})
	);
}

/**
 * Proxy Examination Library published document links CSV download from the API.
 *
 * @param {import('express').Request<{ caseId: string }>} request
 * @param {import('express').Response<any, { caseId: number }>} response
 */
export async function downloadExaminationLibraryDocuments(request, response) {
	const caseId = response.locals?.caseId || Number(request.params?.caseId);
	const downloadStream = streamExaminationLibraryDocuments(caseId);

	await new Promise((resolve, reject) => {
		downloadStream.on('error', reject);
		response.on('error', reject);
		response.on('finish', () => resolve(undefined));
		response.on('close', () => {
			if (!response.writableFinished) {
				downloadStream.destroy();
				resolve(undefined);
			}
		});
		downloadStream.pipe(response);
	});
}
