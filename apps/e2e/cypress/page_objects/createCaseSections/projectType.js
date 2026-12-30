// @ts-nocheck
import { PROJECT_TYPES } from '../../support/utils/options';
import { SectionBase } from './sectionBase';

export class ProjectTypeSection extends SectionBase {
	getProjectTypeIndex(projectTypeName) {
		return PROJECT_TYPES.indexOf(projectTypeName);
	}

	chooseProjectType(projectTypeName) {
		const index = this.getProjectTypeIndex(projectTypeName);
		this.chooseRadioBtnByIndex(index);
	}

	validatePage() {
		cy.contains('.govuk-fieldset__heading', 'Choose a project type').should('be.visible');
	}
}
