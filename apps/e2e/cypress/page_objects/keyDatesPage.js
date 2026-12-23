// @ts-nocheck
import { Page } from './basePage';

const PRE_APPLICATION_DATE_FIELDS = {
	'Date first notified of project': 'datePINSFirstNotifiedOfProject',
	'Date of inception meeting': 'inceptionMeetingDate',
	'Programme document submission date': 'programmeDocumentSubmissionDate',
	'Section 46 notification': 'section46Notification',
	'Statutory consultation period end date': 'statutoryConsultationPeriodEndDate',
	'Date for submission of draft documents': 'draftDocumentSubmissionDate',
	'Project published on website': 'dateProjectAppearsOnWebsite',
	'Anticipated submission date internal': 'submissionAtInternal'
};

const SCREENING_AND_SCOPING_DATE_FIELDS = {
	'Screening opinion sought': 'screeningOpinionSought',
	'Screening opinion issued': 'screeningOpinionIssued',
	'Scoping opinion sought': 'scopingOpinionSought',
	'Scoping opinion issued': 'scopingOpinionIssued'
};

export class KeyDatesPage extends Page {
	elements = {};

	clickManageDates(cardTitle) {
		cy.contains('.govuk-summary-card__title', cardTitle)
			.closest('.govuk-summary-card')
			.find('a')
			.click();
	}

	fillDateFields(data, fieldMap) {
		for (const [label, fieldName] of Object.entries(fieldMap)) {
			if (!data[label]) continue;
			const [day, month, year] = data[label].enteredFormat;
			cy.get(`[id="${fieldName}.day"]`).clear().type(day);
			cy.get(`[id="${fieldName}.month"]`).clear().type(month);
			cy.get(`[id="${fieldName}.year"]`).clear().type(year);
		}
	}

	preApplication(data) {
		this.fillDateFields(data, PRE_APPLICATION_DATE_FIELDS);
		if (data['Anticipated submission date published']) {
			cy.get('[id="submissionAtPublished"]')
				.clear()
				.type(data['Anticipated submission date published']);
		}
	}

	screeningAndScoping(data) {
		this.fillDateFields(data, SCREENING_AND_SCOPING_DATE_FIELDS);
	}

	getSection(sectionName) {
		return cy
			.contains(this.selectors.accordionSectionHeader, sectionName)
			.closest('.govuk-accordion__section');
	}

	getTableData() {
		const tableData = {};
		return cy
			.get('.govuk-summary-list__row')
			.each(($row) => {
				const header = $row.find(this.selectors.summaryListKey).text().trim();
				if (header) {
					tableData[header] = $row.find(this.selectors.summaryListValue).text().trim();
				}
			})
			.then(() => tableData);
	}

	validateSectionDates(sectionName, expectedData) {
		this.getSection(sectionName).then((section) => {
			cy.wrap(section).within(() => {
				this.getTableData().then((actualData) => {
					const cleanedData = {};
					for (const [key, value] of Object.entries(expectedData)) {
						if (typeof expectedData[key] !== 'string') {
							cleanedData[key] = value.displayedDate;
						} else {
							cleanedData[key] = value;
						}
					}
					expect(actualData).to.deep.equal(cleanedData);
				});
			});
		});
	}
}
