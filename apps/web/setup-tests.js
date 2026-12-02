// Install mocks for third-party integration
import './testing/app/mocks/msal.js';
import { jest } from '@jest/globals';
import * as htmlparser2 from 'htmlparser2';

// Jest 29 CJS require() cannot load ESM htmlparser2 v12+ used by sanitize-html
jest.mock('htmlparser2', () => htmlparser2);

jest.unstable_mockModule('@pins/blob-storage-client', () => ({
	BlobStorageClient: jest.fn().mockReturnValue({})
}));

// mock azure-ai-language client for redaction tests
jest.unstable_mockModule('./src/server/lib/azure-ai-language.js', () => ({
	getAzureTextAnalyticsClient: jest.fn().mockReturnValue({
		// @ts-ignore
		recognizePiiEntities: jest.fn().mockResolvedValue([])
	}),
	getAzureLanguageCategories() {
		return undefined;
	}
}));

jest.unstable_mockModule('./src/server/lib/ai-redaction-client', () => ({
	aiRedactionClientPost: {
		// @ts-ignore
		post: jest.fn().mockResolvedValue({
			body: { pollEndpoint: 'abc', id: '123' }
		})
	}
}));

jest.unstable_mockModule('axios', () => ({
	default: {
		get: jest.fn(() => Promise.resolve())
	}
}));
