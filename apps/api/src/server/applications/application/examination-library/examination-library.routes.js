import { Router as createRouter } from 'express';
import { asyncHandler } from '@pins/express';
import {
	getExaminationLibraryCategoriesHandler,
	createExaminationLibraryCategoriesHandler,
	getExaminationLibraryDocumentsHandler,
	getExaminationLibraryDocumentDraftReferenceHandler,
	publishExaminationLibraryCategoryHandler,
	unpublishExaminationLibraryCategoryHandler,
	downloadExaminationLibraryDocumentsHandler
} from './examination-library.controller.js';

import {
	validateApplicationId,
	validateGetCategories,
	validateCreateCategories,
	validateGetDocuments,
	validateCategoryCode
} from './examination-library.validators.js';

const router = createRouter({ mergeParams: true });

router.get(
	'/',
	/*
		#swagger.tags = ['Applications']
		#swagger.path = '/applications/{caseId}/examination-library'
		#swagger.description = 'Gets all examination library categories for an application, optionally filtered by category id or code'
		#swagger.parameters['caseId'] = {
			in: 'path',
			description: 'Application ID',
			required: true,
			type: 'integer'
		}
		#swagger.parameters['categoryId'] = {
			in: 'query',
			name: 'id',
			description: 'Filter by category ID',
			required: false,
			type: 'integer'
		}
		#swagger.parameters['categoryCode'] = {
			in: 'query',
			description: 'Filter by category code',
			required: false,
			type: 'string'
		}
		#swagger.parameters['includeTimetableDates'] = {
			in: 'query',
			description: 'Include timetable dates in the response',
			required: false,
			type: 'boolean'
		}
		#swagger.parameters['x-service-name'] = {
			in: 'header',
			type: 'string',
			description: 'Service name header',
			default: 'swagger'
		}
		#swagger.parameters['x-api-key'] = {
			in: 'header',
			type: 'string',
			description: 'API key header',
			default: '123'
		}
		#swagger.responses[200] = {
			description: 'List of examination library categories for the application',
			schema: [{
				id: 1,
				caseId: 1,
				categoryCode: 'APP',
				categoryName: 'Application form',
				publishedStatus: 'in progress',
				source: 'STATIC'
			}]
		}
		#swagger.responses[404] = {
			description: 'Application not found',
			schema: { errors: { id: "Must be an existing application" } }
		}
	*/
	validateApplicationId,
	validateGetCategories,
	asyncHandler(getExaminationLibraryCategoriesHandler)
);

router.post(
	'/',
	/*
		#swagger.tags = ['Applications']
		#swagger.path = '/applications/{caseId}/examination-library'
		#swagger.description = 'Creates one or multiple examination library categories for an application'
		#swagger.parameters['caseId'] = {
			in: 'path',
			description: 'Application ID',
			required: true,
			type: 'integer'
		}
		#swagger.parameters['body'] = {
			in: 'body',
			description: 'Category or array of categories to create',
			required: true,
			schema: [{ categoryCode: 'APP', categoryName: 'Application form' }]
		}
		#swagger.parameters['x-service-name'] = {
			in: 'header',
			type: 'string',
			description: 'Service name header',
			default: 'swagger'
		}
		#swagger.parameters['x-api-key'] = {
			in: 'header',
			type: 'string',
			description: 'API key header',
			default: '123'
		}
		#swagger.responses[200] = {
			description: 'Count of created categories',
			schema: { count: 1 }
		}
		#swagger.responses[400] = {
			description: 'Validation error or duplicate category',
			schema: { errors: { categoryCode: "Category code is required and must be a string" } }
		}
		#swagger.responses[404] = {
			description: 'Application not found',
			schema: { errors: { id: "Must be an existing application" } }
		}
	*/
	validateApplicationId,
	validateCreateCategories,
	asyncHandler(createExaminationLibraryCategoriesHandler)
);

router.get(
	'/documents',
	/*
		#swagger.tags = ['Applications']
		#swagger.path = '/applications/{caseId}/examination-library/documents'
		#swagger.description = 'Gets documents for an application that have an examination library category assigned'
		#swagger.parameters['caseId'] = {
			in: 'path',
			description: 'Application ID',
			required: true,
			type: 'integer'
		}
		#swagger.parameters['categoryCode'] = {
			in: 'query',
			description: 'Filter by category code',
			required: false,
			type: 'string'
		}
		#swagger.parameters['publishedStatus'] = {
			in: 'query',
			description: 'Filter by published status',
			required: false,
			type: 'string'
		}
		#swagger.parameters['x-service-name'] = {
			in: 'header',
			type: 'string',
			description: 'Service name header',
			default: 'swagger'
		}
		#swagger.parameters['x-api-key'] = {
			in: 'header',
			type: 'string',
			description: 'API key header',
			default: '123'
		}
		#swagger.responses[200] = {
			description: 'List of documents with examination library category details',
			schema: [{
				id: 1,
				guid: 'document-guid',
				documentReference: 'EN010001-000001',
				caseId: 1,
				latestDocumentVersion: {
					examinationLibraryCategoryId: 1,
					publishedStatus: 'published',
					ExaminationLibraryCategory: {
						id: 1,
						categoryCode: 'APP',
						categoryName: 'Application form'
					}
				}
			}]
		}
		#swagger.responses[404] = {
			description: 'Application not found',
			schema: { errors: { id: "Must be an existing application" } }
		}
	*/
	validateApplicationId,
	validateGetDocuments,
	asyncHandler(getExaminationLibraryDocumentsHandler)
);

router.get(
	'/documents/download',
	/*
		#swagger.tags = ['Applications']
		#swagger.path = '/applications/{caseId}/examination-library/documents/download'
		#swagger.description = 'Downloads a CSV mapping published Examination Library references to Front Office document URLs'
		#swagger.parameters['caseId'] = {
			in: 'path',
			description: 'Application ID',
			required: true,
			type: 'integer'
		}
		#swagger.parameters['x-service-name'] = {
			in: 'header',
			type: 'string',
			description: 'Service name header',
			default: 'swagger'
		}
		#swagger.parameters['x-api-key'] = {
			in: 'header',
			type: 'string',
			description: 'API key header',
			default: '123'
		}
		#swagger.produces = ['text/csv']
		#swagger.responses[200] = {
			description: 'Examination Library document links CSV'
		}
		#swagger.responses[404] = {
			description: 'Application not found',
			schema: { errors: { id: "Must be an existing application" } }
		}
	*/
	validateApplicationId,
	asyncHandler(downloadExaminationLibraryDocumentsHandler)
);

router.get(
	'/documents/:documentGuid/draft-reference',
	/*
	 #swagger.tags = ['Applications']
	 #swagger.path = '/applications/{caseId}/examination-library/documents/{documentGuid}/draft-reference'
	 #swagger.description = 'Gets the draft examination library reference for a document'
	 #swagger.parameters['caseId'] = {
	 in: 'path',
	 description: 'Application ID',
	 required: true,
	 type: 'integer'
	 }
	 #swagger.parameters['documentGuid'] = {
	 in: 'path',
	 description: 'Document GUID',
	 required: true,
	 type: 'string'
	 }
	 #swagger.parameters['x-service-name'] = {
	 in: 'header',
	 type: 'string',
	 description: 'Service name header',
	 default: 'swagger'
	 }
	 #swagger.parameters['x-api-key'] = {
	 in: 'header',
	 type: 'string',
	 description: 'API key header',
	 default: '123'
	 }
	 #swagger.responses[200] = {
	 description: 'Draft examination library reference for the document',
	 schema: {
		draftExaminationLibraryReference: 'APP-001'
	 }
	 }
	 #swagger.responses[404] = {
	 description: 'Application or document not found'
	 }
	*/
	validateApplicationId,
	asyncHandler(getExaminationLibraryDocumentDraftReferenceHandler)
);

router.post(
	'/publish',
	/*
		#swagger.tags = ['Applications']
		#swagger.path = '/applications/{caseId}/examination-library/publish'
		#swagger.description = 'Publishes an examination library category and locks document reference numbers'
		#swagger.parameters['caseId'] = {
			in: 'path',
			description: 'Application ID',
			required: true,
			type: 'integer'
		}
		#swagger.parameters['body'] = {
			in: 'body',
			description: 'Category code to publish or full category payload',
			required: true,
			schema: { categoryCode: 'APP' }
		}
		#swagger.parameters['x-service-name'] = {
			in: 'header',
			type: 'string',
			description: 'Service name header',
			default: 'swagger'
		}
		#swagger.parameters['x-api-key'] = {
			in: 'header',
			type: 'string',
			description: 'API key header',
			default: '123'
		}
		#swagger.responses[200] = {
			description: 'Published examination library category details',
			schema: {
				caseReference: 'EN010001',
				examinationDocuments: [{
					documentGuid: '123e4567-e89b-12d3-a456-426614174000',
					documentExaminationReference: 'APP-001',
					categoryCode: 'APP',
					categoryName: 'Application form'
				}]
			}
		}
		#swagger.responses[400] = {
			description: 'Validation error',
			schema: { errors: { categoryCode: 'Category code is required and must be a string' } }
		}
		#swagger.responses[404] = {
			description: 'Application or category not found',
			schema: { errors: 'Case 1 not found' }
		}
	*/
	validateApplicationId,
	validateCategoryCode,
	asyncHandler(publishExaminationLibraryCategoryHandler)
);

router.post(
	'/unpublish',
	/*
		#swagger.tags = ['Applications']
		#swagger.path = '/applications/{caseId}/examination-library/unpublish'
		#swagger.description = 'Unpublishes an examination library category'
		#swagger.parameters['caseId'] = {
			in: 'path',
			description: 'Application ID',
			required: true,
			type: 'integer'
		}
		#swagger.parameters['body'] = {
			in: 'body',
			description: 'Category code to unpublish',
			required: true,
			schema: { categoryCode: 'APP' }
		}
		#swagger.parameters['x-service-name'] = {
			in: 'header',
			type: 'string',
			description: 'Service name header',
			default: 'swagger'
		}
		#swagger.parameters['x-api-key'] = {
			in: 'header',
			type: 'string',
			description: 'API key header',
			default: '123'
		}
		#swagger.responses[200] = {
			description: 'Unpublished examination library category details',
			schema: {
				caseReference: 'EN010001',
				categories: ['APP']
			}
		}
		#swagger.responses[400] = {
			description: 'Validation error',
			schema: { errors: { categoryCode: 'Category code is required and must be a string' } }
		}
		#swagger.responses[404] = {
			description: 'Application or category not found',
			schema: { errors: 'Case 1 not found' }
		}
	*/
	validateApplicationId,
	validateCategoryCode,
	asyncHandler(unpublishExaminationLibraryCategoryHandler)
);

export { router as examinationLibraryRouter };
