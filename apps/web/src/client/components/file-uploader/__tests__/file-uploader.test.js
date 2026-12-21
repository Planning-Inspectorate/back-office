/**
 * @jest-environment jsdom
 */

// TODO: check why jset functions are not recognised by ESLINT
// @ts-nocheck
/* eslint-disable no-undef */
import { jest } from '@jest/globals';
import { fireEvent, waitFor } from '@testing-library/dom';
import '@testing-library/jest-dom';
import initFileUploaderModule from '../file-uploader.module.js';
import clientActions from '../_client-actions.js';
import { relevantRepresentationsAttachmentUpload } from '../_relevant_representations_attachment.js';
import { webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';

const DOM = `<div class="govuk-grid-row pins-file-upload" data-next-page-url="/applications-service/case/437/project-documentation/13/project-management/" data-case-id="437" data-folder-id="13" data-allowed-types=".pdf,application/pdf,.doc,application/msword,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.ppt,application/vnd.ms-powerpoint,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation,.xls,application/vnd.ms-excel,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.jpg,image/jpeg,.jpeg,image/jpeg,.msg,application/vnd.ms-outlook,.mpeg,video/mpeg,.mp3,audio/mpeg,.mp4,video/mp4,.mov,video/quicktime,.png,image/png,.tif,image/tiff,.tiff,image/tiff,.prj,application/x-anjuta-project,.dbf,application/dbf,.shp,application/vnd.shp,.shx,application/vnd.shx">
<div class="top-errors-hook"></div>
<h2 class="govuk-heading-m govuk-grid-column-full">Upload files in Project management folder</h2>
<form class="govuk-grid-column-two-thirds">
   <div class="pins-file-upload--container">
	  <div class="govuk-body colour--secondary pins-file-upload--instructions">
		 <label for="upload-file-1">Choose a single or multiple files to upload.</label>
		 <span>
		 Your file must be
		 PDF,
		 DOC,
		 DOCX,
		 PPT,
		 PPTX,
		 XLS,
		 XLSX,
		 JPG,
		 JPEG,
		 MSG,
		 MPEG,
		 MP3,
		 MP4,
		 MOV,
		 PNG,
		 TIF,
     TIFF,
     PRJ,
     DBF,
     SHP
     or SHX
		 .
		 </span>
		 <span>The total of your uploaded files must be smaller than 1 GB.</span>
		 <div class="middle-errors-hook"></div>
	  </div>
	  <div class="display--flex">
		 <input class="display--none" id="upload-file-1" accept=".pdf,application/pdf,.doc,application/msword,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.ppt,application/vnd.ms-powerpoint,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation,.xls,application/vnd.ms-excel,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.jpg,image/jpeg,.msg,application/vnd.ms-outlook,.mpeg,video/mpeg,.mp3,audio/mpeg,.mp4,video/mp4,.mov,video/quicktime,.png,image/png,.tif,image/tiff,.tiff,image/tiff,.prj,application/x-anjuta-project,.dbf,application/dbf,.shp,application/vnd.shp,.shx,application/vnd.shx" type="file" name="files" value="Choose file" aria-controls="file-list-1" multiple="">
		 <button type="button" class="pins-file-upload--button govuk-button">Choose file</button>
		 <span role="status" aria-live="assertive" class="govuk-body pins-file-upload--counter">No file chosen</span>
	  </div>
	  <div id="file-list-1">
		 <h3 class="display--sr-only" id="file-list-title-1">List of files to upload</h3>
		 <ul class="pins-file-upload--files-rows" aria-describedby="file-list-title-1" aria-live="polite"></ul>
	  </div>
   </div>
   <div class="govuk-inset-text">
	  Saving files will default then to "Unredacted" and "Not checked"
   </div>
   <div class="display--flex">
	  <button class="govuk-button pins-file-upload--submit" data-module="govuk-button" id="submit-button-1">
	  Save and continue
	  </button>
	  <div class="progress-hook"></div>
   </div>
</form>
</div>`;

document.body.innerHTML = DOM;

initFileUploaderModule();

const uploadForm = document.querySelectorAll('.pins-file-upload');
const uploadInput = uploadForm[0].querySelector('input[name="files"]');
// const filesRows = uploadForm[0].querySelector('.pins-file-upload--files-rows');

const files = [
	new File(['hello'], 'hello.png', { type: 'image/png' }),
	new File(['there'], 'there.png', { type: 'image/png' })
];

describe('file upload', () => {
	// TODO: [WIP ]test cases to be expanded

	test('should find one file upload form', () => {
		expect(uploadForm).toHaveLength(1);
	});

	test('should select a single file', async () => {
		await waitFor(() => {
			fireEvent.change(uploadInput, {
				target: {
					files: [files[0]]
				}
			});
		});

		expect(uploadInput.files).toHaveLength(1);
	});

	test('should select multiple files', async () => {
		await waitFor(() => {
			fireEvent.change(uploadInput, {
				target: {
					files: [...files]
				}
			});
		});

		expect(uploadInput.files).toHaveLength(2);
	});

	describe('file upload count validation', () => {
		let form;
		let actions;

		beforeAll(() => {
			global.DataTransfer = class {
				constructor() {
					this.files = [];
					this.items = {
						add: (file) => this.files.push(file),
						remove: (index) => this.files.splice(index, 1)
					};
				}
			};

			global.TextEncoder = TextEncoder;
			Object.defineProperty(global.crypto, 'subtle', {
				value: webcrypto.subtle,
				configurable: true
			});
		});

		afterAll(() => {
			delete global.DataTransfer;
			delete global.TextEncoder;
			delete global.crypto.subtle;
		});

		beforeEach(() => {
			document.body.innerHTML = DOM;
			form = document.querySelector('.pins-file-upload');
			form.dataset.multiple = 'true';
			form.dataset.maxFiles = '50';
			actions = clientActions(form);
		});

		const selectFiles = async (count) => {
			const selectedFiles = Array.from(
				{ length: count },
				(_, index) =>
					new File(['test content'], `file-${index}.png`, {
						type: 'image/png'
					})
			);
			await actions.onFileSelect({
				target: {
					files: selectedFiles
				}
			});
		};

		test.each([
			[0, 49],
			[0, 50],
			[45, 4],
			[45, 5],
			[49, 1]
		])(
			'should allow uploads with %i existing attachments and %i new files',
			async (existingCount, selectedCount) => {
				form.dataset.existingFileCount = String(existingCount);
				await selectFiles(selectedCount);
				const result = await actions.onSubmitValidation();
				expect(result).toHaveLength(selectedCount);
			}
		);
		test.each([
			[0, 51],
			[45, 6],
			[50, 1]
		])(
			'should reject uploads with %i existing attachments and %i new files',
			async (existingCount, selectedCount) => {
				form.dataset.existingFileCount = String(existingCount);
				await selectFiles(selectedCount);
				await expect(actions.onSubmitValidation()).rejects.toEqual({
					message: 'FILE_COUNT_EXCEEDED',
					details: [{ message: '50' }]
				});
			}
		);
		test.each([undefined, ''])(
			'should allow uploads when the maximum file count is not configured (%s)',
			async (maxFiles) => {
				if (maxFiles === undefined) {
					delete form.dataset.maxFiles;
				} else {
					form.dataset.maxFiles = maxFiles;
				}
				delete form.dataset.existingFileCount;
				await selectFiles(51);
				const result = await actions.onSubmitValidation();
				expect(result).toHaveLength(51);
			}
		);
	});

	describe('representation attachment count', () => {
		let form;
		const originalFetch = global.fetch;
		const originalUrl = window.location.href;
		beforeEach(() => {
			document.body.innerHTML = DOM;
			form = document.querySelector('.pins-file-upload');
			form.dataset.existingFileCount = '45';
			window.history.replaceState(
				{},
				'',
				'/applications-service/case/437/relevant-representations/attachment-upload?repId=1'
			);
			global.fetch = jest.fn();
		});
		afterEach(() => {
			global.fetch = originalFetch;
			window.history.replaceState({}, '', originalUrl);
		});
		test('should increment the existing file count when an attachment is created', async () => {
			global.fetch.mockResolvedValue({
				ok: true,
				json: async () => ({ attachmentId: 1 })
			});
			await relevantRepresentationsAttachmentUpload({ documents: [{ GUID: '1' }] }, form);
			expect(form.dataset.existingFileCount).toBe('46');
		});
		test('should not increment the existing file count when attachment creation fails', async () => {
			const json = jest.fn();
			global.fetch.mockResolvedValue({
				ok: false,
				json
			});
			await relevantRepresentationsAttachmentUpload({ documents: [{ GUID: '1' }] }, form);
			expect(form.dataset.existingFileCount).toBe('45');
			expect(json).not.toHaveBeenCalled();
		});
		test('should only increment the existing file count for successful attachments', async () => {
			global.fetch
				.mockResolvedValueOnce({
					ok: true,
					json: async () => ({ attachmentId: 1 })
				})
				.mockResolvedValueOnce({
					ok: false
				})
				.mockResolvedValueOnce({
					ok: true,
					json: async () => ({ attachmentId: 2 })
				});
			await relevantRepresentationsAttachmentUpload(
				{
					documents: [{ GUID: '1' }, { GUID: '2' }, { GUID: '3' }]
				},
				form
			);
			expect(form.dataset.existingFileCount).toBe('47');
			expect(global.fetch).toHaveBeenCalledTimes(3);
		});
		test('should not increment the existing file count when no attachment ID is returned', async () => {
			global.fetch.mockResolvedValue({
				ok: true,
				json: async () => ({
					error: 'failed to create a representation attachment'
				})
			});
			await relevantRepresentationsAttachmentUpload({ documents: [{ GUID: '1' }] }, form);
			expect(form.dataset.existingFileCount).toBe('45');
		});
	});
});
