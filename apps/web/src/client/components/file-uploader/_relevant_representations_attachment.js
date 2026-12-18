/**
 * @typedef {{ GUID: string }} UploadInfo
 * */

/**
 * Adds the document id to a relevant representations attachment to link a document to a representation
 * @param {{ documents: UploadInfo[] }} uploadInfo
 * @param {HTMLElement} uploadForm
 */
export const relevantRepresentationsAttachmentUpload = async (uploadInfo, uploadForm) => {
	if (window.location.href.includes('relevant-representations')) {
		const { caseId } = uploadForm.dataset;
		const urlParams = new URLSearchParams(window.location.search);
		const repId = urlParams.get('repId');

		const listOfDocuments = Array.isArray(uploadInfo.documents)
			? uploadInfo.documents
			: [uploadInfo.documents];

		const url = `/applications-service/case/${caseId}/relevant-representations/${repId}/api/upload`;
		for (const document of listOfDocuments) {
			const response = await fetch(url, {
				method: 'POST',
				headers: {
					Accept: 'application/json',
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({ documentId: document.GUID })
			});

			if (response.ok) {
				const result = await response.json();

				if (result.attachmentId != null) {
					uploadForm.dataset.existingFileCount = String(
						Number(uploadForm.dataset.existingFileCount ?? 0) + 1
					);
				}
			}
		}
	}
};
