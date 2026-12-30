import { Router as createRouter } from 'express';
import { asyncHandler } from '@pins/express';
import * as controller from './applications-examination-library.controller.js';
import * as sectionController from './applications-examination-library-section.controller.js';
import * as publishController from './applications-examination-library-publish.controller.js';
import * as unpublishController from './applications-examination-library-unpublish.controller.js';

const applicationsExamLibraryRouter = createRouter({ mergeParams: true });

applicationsExamLibraryRouter.route('/').get(asyncHandler(controller.getExaminationLibraryIndex));

applicationsExamLibraryRouter
	.route('/documents/download')
	.get(asyncHandler(controller.downloadExaminationLibraryDocuments));

applicationsExamLibraryRouter
	.route('/category/:slug')
	.get(asyncHandler(sectionController.getExaminationLibrarySection));

applicationsExamLibraryRouter
	.route('/category/:slug/publish')
	.get(asyncHandler(publishController.getExaminationLibraryPublish))
	.post(asyncHandler(publishController.postExaminationLibraryPublish));

applicationsExamLibraryRouter
	.route('/category/:slug/update')
	.get(asyncHandler(publishController.getExaminationLibraryUpdate))
	.post(asyncHandler(publishController.postExaminationLibraryUpdate));

applicationsExamLibraryRouter
	.route('/category/:slug/unpublish')
	.get(asyncHandler(unpublishController.getExaminationLibraryUnpublish))
	.post(asyncHandler(unpublishController.postExaminationLibraryUnpublish));

applicationsExamLibraryRouter
	.route('/category/:sectionSlug/:slug/publish')
	.get(asyncHandler(publishController.getExaminationLibraryPublish))
	.post(asyncHandler(publishController.postExaminationLibraryPublish));

applicationsExamLibraryRouter
	.route('/category/:sectionSlug/:slug/update')
	.get(asyncHandler(publishController.getExaminationLibraryUpdate))
	.post(asyncHandler(publishController.postExaminationLibraryUpdate));

applicationsExamLibraryRouter
	.route('/category/:sectionSlug/:slug/unpublish')
	.get(asyncHandler(unpublishController.getExaminationLibraryUnpublish))
	.post(asyncHandler(unpublishController.postExaminationLibraryUnpublish));

applicationsExamLibraryRouter
	.route('/category/:sectionSlug/:slug')
	.get(asyncHandler(sectionController.getExaminationLibrarySection));

export default applicationsExamLibraryRouter;
