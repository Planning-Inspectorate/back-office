// @ts-nocheck
import { faker } from '@faker-js/faker';
import { SECTORS, SUBSECTORS, REGIONS, ZOOM_LEVELS, PROJECT_TYPES } from './options';

// Keep sector/subsector/projectType stable across multiple projectInformation() calls within a spec
// (e.g. updateProjectInformation compares updated project details without changing sector/subsector).
let selectedSector;
let selectedSubsector;
let selectedProjectType;

const getSectorSelection = () => {
	if (!selectedSector) {
		const availableSectors =
			typeof Cypress !== 'undefined' &&
			Cypress.env('featureFlags')?.['applics-1036-training-sector'] === false
				? SECTORS.filter((item) => item !== 'Training')
				: SECTORS;
		selectedSector = faker.helpers.arrayElement(availableSectors);
		selectedSubsector = faker.helpers.arrayElement(SUBSECTORS[selectedSector]);
		selectedProjectType =
			selectedSubsector === 'Generating Stations'
				? faker.helpers.arrayElement(PROJECT_TYPES)
				: null;
	}

	return {
		sector: selectedSector,
		subsector: selectedSubsector,
		projectType: selectedProjectType
	};
};

const populateRegions = (options) => {
	let regions = faker.helpers.arrayElements(REGIONS);
	const includesWales = regions.includes('Wales');
	if (options.excludeWales) {
		regions = regions.filter((region) => region !== 'Wales');
	}
	if (options.includeWales && !includesWales) {
		regions.push('Wales');
	}
	return regions.sort();
};

export const projectInformation = (options = {}) => {
	const { sector, subsector, projectType } = getSectorSelection();
	const now = Date.now();
	const currentYear = new Date().getFullYear();

	// P R O J E C T  I N F O R M A T I O N
	let projectName = `AutoTest_${now}`;
	let projectDescription = 'This is project description';
	const projectLocation = 'test location';
	const projectNameInWelsh = `AutoTest_${now} in Welsh`;
	const projectDescriptionInWelsh = 'This is project description in Welsh';
	const projectLocationInWelsh = 'test location in Welsh';
	const gridRefEasting = faker.string.numeric(6);
	const gridRefNorthing = faker.string.numeric(6);
	const regions = populateRegions(options);
	const zoomLevel = faker.helpers.arrayElement(ZOOM_LEVELS);
	const projectEmail = 'test@projectemail.com';

	// A P P L I C A N T  I N F O R M A T I O N
	let orgName = `Automation_Test_Org_${now}`;
	let applicantFirstName = 'Applicantfirstname';
	let applicantLastName = 'Applicantsecondname';
	let applicantFullName = 'Applicantfirstname Applicantsecondname';
	const postcode = 'BS1 6PN';
	const postcode2 = 'SW1P 4DF';
	let applicantFullAddress = `2 Temple Quay, Planning Inspectorate, Bristol, ${postcode}`;
	let applicantFullAddress1 = `2 Temple Quay, Planning Inspectorate, Bristol, ${postcode}`;
	let applicantFullAddress2 = `2 Marsham Street, Home Office, London, ${postcode2}`;
	const applicantWebsite = 'https://www.google.com';
	const applicantEmail = `test@projectemail.com`;
	const applicantPhoneNumber = faker.helpers.replaceSymbols('+4479########');
	const defaultPublishedStatus = 'NOT PUBLISHED';

	// K E Y  D A T E S
	const publishedDate = `Q${faker.number.int({
		min: 1,
		max: 4
	})} ${
		currentYear +
		faker.number.int({
			min: 1,
			max: 10
		})
	}`;

	const internalDateDay = faker.number
		.int({
			min: 1,
			max: 28
		})
		.toString()
		.padStart(2, '0');

	const internalDateMonth = faker.number
		.int({
			min: 1,
			max: 12
		})
		.toString()
		.padStart(2, '0');

	const internalDateYear = faker.number
		.int({
			min: new Date().getFullYear() + 1,
			max: new Date().getFullYear() + 5
		})
		.toString();

	const internalDateFull = `${internalDateDay}/${internalDateMonth}/${internalDateYear}`;

	const formatDateToShortMonth = (dateString) => {
		const [day, month, year] = dateString.split('/');
		const dateObj = new Date(`${year}-${month}-${day}`);

		const options = { day: '2-digit', month: 'short', year: 'numeric' };
		let formatted = dateObj.toLocaleDateString('en-GB', options);
		const parts = formatted.split(' ');
		if (parts[1] && parts[1].length > 3) {
			parts[1] = parts[1].slice(0, 3);
			formatted = parts.join(' ');
		}

		return formatted;
	};
	const internalDateFullFormatted = formatDateToShortMonth(internalDateFull);

	return {
		applicantEmail,
		applicantFirstName,
		applicantFullAddress,
		applicantFullAddress1,
		applicantFullAddress2,
		applicantFullName,
		applicantLastName,
		applicantPhoneNumber,
		applicantWebsite,
		gridRefEasting,
		gridRefNorthing,
		internalDateDay,
		internalDateFull,
		internalDateFullFormatted,
		internalDateMonth,
		internalDateYear,
		orgName,
		postcode,
		postcode2,
		projectDescription,
		projectDescriptionInWelsh,
		projectEmail,
		projectLocation,
		projectLocationInWelsh,
		projectName,
		projectNameInWelsh,
		publishedDate,
		regions,
		sector,
		subsector,
		projectType,
		zoomLevel,
		defaultPublishedStatus
	};
};
