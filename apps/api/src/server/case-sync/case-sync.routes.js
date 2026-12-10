import { Router as createRouter } from 'express';
import { asyncHandler } from '@pins/express';
import { syncCases } from './case-sync.controller.js';

const router = createRouter();

router.post(
	'/',
	/*
	#swagger.tags = ['Case sync']
	#swagger.path = '/case-sync'
	#swagger.description = 'Sync data for published cases'
	#swagger.parameters['caseReferences'] = {
		in: 'query',
		type: 'string',
		required: false,
	}
	#swagger.parameters['includeUnpublishedChanges'] = {
		in: 'query',
		type: 'boolean',
		required: false,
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
	#swagger.responses[404] = {
		description: 'No case data found'
	}
	#swagger.responses[200] = {
		description: 'Syncing successfully completed'
	}
	#swagger.responses[207] = {
		description: 'Syncing completed with some failures'
	}
 */
	asyncHandler(syncCases)
);

export { router as caseSyncRoutes };
