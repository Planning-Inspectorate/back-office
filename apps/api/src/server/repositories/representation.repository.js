import { isEmpty } from 'lodash-es';
import { databaseConnector } from '#utils/database-connector.js';
import { RELEVANT_REPRESENTATION_STATUS_MAP } from '#utils/mapping/map-relevant-representation-status.js';

const REPRESENTATION_STATUS_UPDATE_BATCH_SIZE = 100;

/**
 * @typedef {{
 *  representationDetails: { caseId: number, status: string, originalRepresentation?: string | null, editedRepresentation?: string | null, editNotes?: string | null, redacted: boolean, received: Date },
 *  represented?: { organisationName?: string | null, firstName?: string | null, lastName?: string | null, email?: string | null, phoneNumber?: string | null, jobTitle?: string | null, under18: boolean, type: string},
 *  representedAddress?: { addressLine1?: string | null, addressLine2?: string | null, town?: string | null, county?: string | null, postcode?: string | null},
 *  representative?: { organisationName?: string | null, firstName?: string | null, lastName?: string | null, email?: string | null, phoneNumber?: string | null, jobTitle?: string | null, under18: boolean, type: string},
 *  representativeAddress?: { addressLine1?: string | null, addressLine2?: string | null, town?: string | null, county?: string | null, postcode?: string | null}}} CreateRepresentationParams
 */

/**
 *
 * @param {number} caseId
 * @param {{page: number, pageSize: number}} pagination
 * @param {{searchTerm: string?, filters: Record<string, string[] | boolean>?, sort: object[]?}} filterAndSort
 * @returns {Promise<{count: number, items: any[]}>}
 */
export const getByCaseId = async (caseId, { page, pageSize }, { searchTerm, filters, sort }) => {
	const trimmedSearchTerm = searchTerm?.trim();

	const where = {
		caseId,
		...(trimmedSearchTerm ? buildSearch(trimmedSearchTerm) : {}),
		...(filters ? buildFilters(filters) : {})
	};

	const orderBy = buildOrderBy(sort);

	const [count, items] = await databaseConnector.$transaction([
		databaseConnector.representation.count({
			where
		}),
		databaseConnector.representation.findMany({
			select: {
				id: true,
				reference: true,
				status: true,
				redacted: true,
				received: true,
				represented: {
					select: {
						firstName: true,
						lastName: true,
						organisationName: true,
						displayName: true
					}
				}
			},
			where,
			take: pageSize,
			skip: (page - 1) * pageSize,
			orderBy
		})
	]);

	return {
		count,
		items
	};
};

/**
 *
 * @param {number} id
 * @returns {Promise<Representation | null>}
 */
export const getById = async (id) =>
	databaseConnector.representation.findUnique({
		select: {
			id: true,
			reference: true,
			caseId: true,
			status: true,
			redacted: true,
			received: true,
			originalRepresentation: true,
			editedRepresentation: true,
			editNotes: true,
			useOfAI: true,
			examinationLibraryRefNo: true,
			redactedRepresentation: true,
			type: true,
			user: {
				select: {
					azureReference: true
				}
			},
			case: {
				select: {
					id: true,
					reference: true
				}
			},
			representedType: true,
			represented: {
				select: {
					id: true,
					firstName: true,
					lastName: true,
					organisationName: true,
					jobTitle: true,
					under18: true,
					email: true,
					contactMethod: true,
					phoneNumber: true,
					address: {
						select: {
							addressLine1: true,
							addressLine2: true,
							town: true,
							county: true,
							postcode: true,
							country: true
						}
					}
				}
			},
			representative: {
				select: {
					id: true,
					firstName: true,
					lastName: true,
					organisationName: true,
					jobTitle: true,
					under18: true,
					email: true,
					contactMethod: true,
					phoneNumber: true,
					address: {
						select: {
							addressLine1: true,
							addressLine2: true,
							town: true,
							county: true,
							postcode: true,
							country: true
						}
					}
				}
			},
			representationActions: {
				select: {
					actionBy: true,
					actionDate: true,
					invalidReason: true,
					notes: true,
					previousRedactStatus: true,
					previousStatus: true,
					redactStatus: true,
					referredTo: true,
					status: true,
					type: true
				},
				orderBy: {
					actionDate: 'desc'
				}
			},
			attachments: {
				select: {
					Document: {
						select: {
							isDeleted: true,
							latestDocumentVersion: {
								select: {
									fileName: true,
									publishedStatus: true
								}
							}
						}
					},
					documentGuid: true,
					id: true
				}
			}
		},
		where: {
			id
		}
	});

/**
 *
 * @param {number} repId
 * @param {number} [caseId]
 * @returns {Promise<Representation>}
 */
export const getFirstById = async (repId, caseId) => {
	let filter = {
		id: repId
	};

	if (caseId) {
		filter = {
			...filter,
			caseId
		};
	}

	return databaseConnector.representation.findFirst({
		where: filter
	});
};

export const getStatusCountByCaseId = async (caseId) => {
	const groupRepStatusWithCount = databaseConnector.representation.groupBy({
		where: { caseId },
		by: ['status'],
		_count: {
			_all: true
		}
	});

	const representedUnder18Count = databaseConnector.representation.count({
		where: {
			caseId,
			represented: {
				under18: true
			}
		}
	});

	return databaseConnector.$transaction([groupRepStatusWithCount, representedUnder18Count]);
};

/**
 * Updates the display name of a represented user based on their organisation name or full name.
 * @param representedId
 * @returns {Promise<void>}
 */
export const updateRepresentedDisplayName = async (representedId) => {
	const existingRepresented = await databaseConnector.serviceUser.findUnique({
		where: { id: representedId },
		select: { organisationName: true, firstName: true, lastName: true, displayName: true }
	});

	const newDisplayName =
		existingRepresented?.organisationName ||
		`${existingRepresented?.firstName} ${existingRepresented?.lastName}`;

	if (existingRepresented?.displayName !== newDisplayName) {
		await databaseConnector.serviceUser.update({
			where: { id: representedId },
			data: { displayName: newDisplayName }
		});
	}
};

/**
 * Creates a Rel Rep record, and then updates it with the short reference.
 * Also creates service users for the contacts if required
 *
 * @param  {CreateRepresentationParams} representationCreateDetails
 */
export const createApplicationRepresentation = async ({
	representationDetails,
	represented,
	representedAddress = {},
	representative,
	representativeAddress = {}
}) => {
	const { caseId, ...representation } = representationDetails;

	representation.case = {
		connect: {
			id: caseId
		}
	};

	representation.represented = {
		create: {
			...represented,
			//...(representedAddress && {
			//	address: {
			//		create: representedAddress
			//	}
			//})
			address: {
				create: representedAddress
			}
		}
	};

	if (!isEmpty(representative)) {
		representation.representative = {
			create: {
				...representative,
				//...(representativeAddress && {
				//	address: {
				//		create: representativeAddress
				//	}
				//})
				address: {
					create: representativeAddress
				}
			}
		};
	}

	const createResponse = await databaseConnector.representation.create({
		data: representation
	});

	if (!isEmpty(represented)) {
		await updateRepresentedDisplayName(createResponse.representedId);
	}

	if (representation.reference) return createResponse;
	else {
		// Using the DB Id to generate a short reference id, references will also be created in FO so prefix id with 'B'
		return databaseConnector.representation.update({
			where: { id: createResponse.id },
			data: {
				reference: generateRepresentationReference(createResponse.id)
			}
		});
	}
};

export const updateApplicationRepresentation = async (
	{
		representationDetails = {},
		represented,
		representedAddress,
		representative,
		representativeAddress
	},
	caseId,
	representationId
) => {
	//  Validate case rep id is on case id
	const response = await getFirstById(representationId, caseId);

	if (!response)
		throw new Error(`Representation Id ${representationId} does not belong to case Id ${caseId}`);

	if (response.status === RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED)
		representationDetails.unpublishedUpdates = true;

	if (!isEmpty(representationDetails)) {
		await databaseConnector.representation.update({
			where: { id: representationId },
			data: {
				...representationDetails
			}
		});
	}

	if (!isEmpty(represented)) {
		await databaseConnector.representation.update({
			where: {
				id: representationId
			},
			data: {
				represented: {
					update: represented
				}
			}
		});
	}

	if (!isEmpty(representedAddress)) {
		await databaseConnector.serviceUser.update({
			where: {
				id: response.representedId
			},
			data: {
				address: {
					upsert: {
						create: representedAddress,
						update: representedAddress
					}
				}
			}
		});
	}

	if (!isEmpty(representative)) {
		await databaseConnector.representation.update({
			where: {
				id: representationId
			},
			data: {
				representative: {
					upsert: {
						create: representative,
						update: representative
					}
				}
			}
		});
	}

	if (!isEmpty(representativeAddress)) {
		await databaseConnector.serviceUser.update({
			where: {
				id: response.representativeId
			},
			data: {
				address: {
					upsert: {
						create: representativeAddress,
						update: representativeAddress
					}
				}
			}
		});
	}

	if (!isEmpty(represented)) {
		await updateRepresentedDisplayName(response.representedId);
	}

	return getFirstById(representationId, caseId);
};

export const updateApplicationRepresentationEdit = async (
	{ representation, representationAction },
	caseId,
	representationId
) => {
	//  Validate case rep id is on case id
	const response = await getFirstById(representationId, caseId);

	if (!response) {
		throw new Error(`Representation Id ${representationId} does not belong to case Id ${caseId}`);
	}

	await databaseConnector.$transaction(async (tx) => {
		if (!isEmpty(representation)) {
			if (response.status === RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED) {
				representation.unpublishedUpdates = true;
			}
			if (response.redacted === true) {
				representation.redacted = false;
				representation.redactedRepresentation = null;
			}

			await tx.representation.update({
				where: { id: representationId },
				data: {
					...representation
				}
			});
		}

		if (!isEmpty(representationAction)) {
			await tx.representationAction.create({
				data: {
					...representationAction,
					representationId,
					actionDate: new Date(),
					previousRedactStatus: response.redacted
				}
			});
		}
	});

	//  returns updated edited
	return getFirstById(representationId, caseId);
};

export const updateApplicationRepresentationRedaction = async (
	{ representation, representationAction },
	caseId,
	representationId
) => {
	//  Validate case rep id is on case id
	const response = await getFirstById(representationId, caseId);

	if (!response)
		throw new Error(`Representation Id ${representationId} does not belong to case Id ${caseId}`);

	if (response.status === RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED)
		representation.unpublishedUpdates = true;

	if (!isEmpty(representation)) {
		await databaseConnector.representation.update({
			where: { id: representationId },
			data: {
				...representation
			}
		});
	}

	if (!isEmpty(representationAction)) {
		await databaseConnector.representationAction.create({
			data: {
				...representationAction,
				representationId,
				actionDate: new Date(),
				previousRedactStatus: response.redacted
			}
		});
	}

	//  returns updated redacted
	return getFirstById(representationId, caseId);
};

/**
 *
 * @param {string} rawSearchTerm
 * @returns {any}
 */
function buildSearch(rawSearchTerm) {
	const searchTerm = rawSearchTerm.replace(/\s+/g, ' ');

	return {
		OR: [
			{
				reference: {
					contains: searchTerm
				}
			},
			{
				examinationLibraryRefNo: {
					contains: searchTerm
				}
			},
			{
				originalRepresentation: {
					contains: searchTerm
				}
			},
			{
				editedRepresentation: {
					contains: searchTerm
				}
			},
			{
				represented: {
					AND: buildSplitContains('displayName', searchTerm)
				}
			}
		]
	};
}

// Attachments

/**
 *
 * @param {number} representationId
 * @param {string} documentId
 * @returns {Promise<*>}
 */
export const addApplicationRepresentationAttachment = async (representationId, documentId) => {
	return await databaseConnector.$transaction(
		async (tx) => {
			const attachmentCount = await getAttachmentCountForRepresentation(representationId, tx);

			if (attachmentCount >= 50) {
				return null;
			}

			const representation = await tx.representation.findFirst({
				where: { id: representationId }
			});

			const representationAttachmentCreateResult = await tx.representationAttachment.create({
				data: {
					documentGuid: documentId,
					representationId
				}
			});

			if (representation.status === RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED) {
				await tx.representation.update({
					where: { id: representation.id },
					data: {
						unpublishedUpdates: true
					}
				});
			}

			return representationAttachmentCreateResult;
		},
		{
			isolationLevel: 'Serializable'
		}
	);
};

/**
 *
 * @param {number} representationId
 * @param {string} documentId
 * @returns {Promise<*>}
 */
export const upsertApplicationRepresentationAttachment = async (representationId, documentId) => {
	return databaseConnector.representationAttachment.upsert({
		where: { documentGuid: documentId },
		update: { representationId },
		create: {
			documentGuid: documentId,
			representationId
		}
	});
};

/**
 * Soft deletes an attached document on a representation.
 *
 * @param {number} repId
 * @param {number} attachmentId
 * @returns {Promise<*>}
 */
export const deleteApplicationRepresentationAttachment = async (repId, attachmentId) => {
	// Note: this does NOT delete the record in the associative table RepresentationAttachment,
	//		 it just marks the document as isDeleted in the Document table
	const representation = await getFirstById(repId);

	const transactionItems = [
		databaseConnector.representationAttachment.delete({
			where: { id: attachmentId }
		})
	];

	// if the representation is already published, this also sets the unpublishedUpdates flag on the rep
	if (representation.status === RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED)
		transactionItems.push(
			databaseConnector.representation.update({
				where: { id: representation.id },
				data: {
					unpublishedUpdates: true
				}
			})
		);

	const [representationAttachmentDeleteResult] =
		await databaseConnector.$transaction(transactionItems);

	return representationAttachmentDeleteResult;
};

/**
 *
 * @param {Array} guids
 * @returns {Promise<*>}
 */
export const getRepresentationAttachmentsByGuid = async (guids) => {
	return databaseConnector.representationAttachment.findMany({
		where: {
			documentGuid: { in: guids }
		}
	});
};

/**
 *
 * @param {Representation} representation
 * @param {object} action
 * @param {boolean} unpublished
 * @returns {Promise<*>}
 */
export const updateApplicationRepresentationStatusById = async (
	representation,
	action,
	unpublished
) => {
	const updateRepStatus = databaseConnector.representation.update({
		where: { id: representation.id },
		data: {
			status: action.status,
			unpublishedUpdates: unpublished ? false : representation.unpublishedUpdates
		}
	});

	const addAction = databaseConnector.representationAction.create({
		data: {
			representationId: representation.id,
			previousStatus: representation.status,
			...action,
			actionDate: new Date()
		}
	});

	const [rep] = await databaseConnector.$transaction([updateRepStatus, addAction]);

	return rep;
};

/**
 * Returns existing non-null Examination Library reference numbers for a case.
 * Fetches only the minimal scalar column for performance on large representation sets.
 * @param {number} caseId
 * @returns {Promise<Array<{ examinationLibraryRefNo: string | null }>>}
 */
export const getExistingExaminationLibraryRefsByCaseId = async (caseId) =>
	databaseConnector.representation.findMany({
		where: {
			caseId,
			examinationLibraryRefNo: { not: null }
		},
		select: {
			examinationLibraryRefNo: true
		}
	});

/**
 * Updates a group of representations inside a transaction, using bulk updateMany when no
 * EL reference needs writing and individual updates when newly assigned EL references are present.
 * @param {import('#database-client').Prisma.TransactionClient} tx
 * @param {Prisma.RepresentationSelect[]} reps
 * @param {Set<number>} newlyAssignedRefIds
 * @param {object} baseData
 */
const updateRepresentationStatusGroup = async (tx, reps, newlyAssignedRefIds, baseData) => {
	if (!reps.length) {
		return;
	}

	const withoutNewRefIds = reps
		.filter((rep) => !newlyAssignedRefIds.has(rep.id))
		.map((rep) => rep.id);
	const withNewRef = reps.filter((rep) => newlyAssignedRefIds.has(rep.id));

	if (withoutNewRefIds.length) {
		await tx.representation.updateMany({
			where: {
				id: {
					in: withoutNewRefIds
				}
			},
			data: baseData
		});
	}

	if (withNewRef.length) {
		await Promise.all(
			withNewRef.map((rep) =>
				tx.representation.update({
					where: { id: rep.id },
					data: {
						...baseData,
						examinationLibraryRefNo: rep.examinationLibraryRefNo
					}
				})
			)
		);
	}
};

/**
 * Sets representations as RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED - set status to PUBLISHED for representations that are newly published,
 * and for representations that have previously been PUBLISHED, set unpublishedUpdates to false
 * @param {Prisma.RepresentationSelect[]} representations
 * @param {string} actionBy User performing publish action
 * @param {Set<number>} [newlyAssignedRefIds] IDs of representations with newly assigned EL reference numbers
 * @returns {Promise<void>}
 */
export const setRepresentationsAsPublished = async (
	representations,
	actionBy,
	newlyAssignedRefIds = new Set()
) => {
	const validRepresentations = representations.filter(
		(rep) => rep.status === RELEVANT_REPRESENTATION_STATUS_MAP.VALID
	);
	const previouslyPublishedRepresentations = representations.filter(
		(rep) => rep.status === RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED
	);

	if (!validRepresentations.length && !previouslyPublishedRepresentations.length) {
		return;
	}

	await databaseConnector.$transaction(
		async (tx) => {
			if (validRepresentations.length) {
				await updateRepresentationStatusGroup(tx, validRepresentations, newlyAssignedRefIds, {
					status: RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED
				});

				await tx.representationAction.createMany({
					data: validRepresentations.map((representation) => ({
						representationId: representation.id,
						previousStatus: representation.status,
						type: 'STATUS',
						status: RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED,
						actionBy,
						actionDate: new Date()
					}))
				});
			}

			await updateRepresentationStatusGroup(
				tx,
				previouslyPublishedRepresentations,
				newlyAssignedRefIds,
				{
					unpublishedUpdates: false
				}
			);
		},
		{
			timeout: 30000
		}
	);
};

/**
 * Sets representations as RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED in batches
 * This is required as there is a limit in prisma for the amount of parameters to update in one go
 * @param {Prisma.RepresentationSelect[]} representations
 * @param {string} actionBy User performing publish action
 * @param {Set<number>} [newlyAssignedRefIds] IDs of representations with newly assigned EL reference numbers
 * @returns {Promise<void>}
 */
export const setRepresentationsAsPublishedBatch = async (
	representations,
	actionBy,
	newlyAssignedRefIds = new Set()
) => {
	const batchSize = REPRESENTATION_STATUS_UPDATE_BATCH_SIZE;
	for (let i = 0; i < representations.length; i += batchSize) {
		const batch = representations.slice(i, i + batchSize);
		await setRepresentationsAsPublished(batch, actionBy, newlyAssignedRefIds);
		console.info(`updated representations from range ${i} - ${i + batch.length}`);
	}
};

/**
 * Sets representations as RELEVANT_REPRESENTATION_STATUS_MAP.UNPUBLISHED - set status to UNPUBLISHED for representations that are currently PUBLISHED
 * @param {Prisma.RepresentationSelect[]} representations
 * @param {string} actionBy User performing unpublish action
 * @returns {Promise<void>}
 */
export const setRepresentationsAsUnpublished = async (representations, actionBy) => {
	if (!representations.length) {
		console.info(`No representation to unpublish.`);
		return;
	}

	await databaseConnector.$transaction(async (tx) => {
		const publishedRepresentationIds = representations.map((representation) => representation.id);

		await tx.representation.updateMany({
			where: {
				id: {
					in: publishedRepresentationIds
				}
			},
			data: {
				status: RELEVANT_REPRESENTATION_STATUS_MAP.UNPUBLISHED
			}
		});

		await tx.representationAction.createMany({
			data: representations.map((representation) => ({
				representationId: representation.id,
				previousStatus: representation.status,
				type: 'STATUS',
				status: RELEVANT_REPRESENTATION_STATUS_MAP.UNPUBLISHED,
				actionBy,
				actionDate: new Date()
			}))
		});
	});
};

/**
 * Sets representations as RELEVANT_REPRESENTATION_STATUS_MAP.UNPUBLISHED in batches
 * This is required as there is a limit in prisma for the amount of parameters to update in one go
 * @param {Prisma.RepresentationSelect[]} representations
 * @param {string} actionBy User performing unpublish action
 * @returns {Promise<void>}
 */
export const setRepresentationsAsUnpublishedBatch = async (representations, actionBy) => {
	const batchSize = REPRESENTATION_STATUS_UPDATE_BATCH_SIZE;
	for (let i = 0; i < representations.length; i += batchSize) {
		const batch = representations.slice(i, i + batchSize);
		await setRepresentationsAsUnpublished(batch, actionBy);
		console.info(`updated representations from range ${i} - ${i + batch.length}`);
	}
};

/**
 *
 * @param {number} caseId
 * @param {number} skip
 * @param {number} batchSize
 * @returns {any}
 */
export const getApplicationPublishedRepresentationForDownload = async (caseId, skip, batchSize) => {
	return databaseConnector.representation.findMany({
		take: batchSize,
		skip,
		where: {
			caseId,
			status: {
				in: [RELEVANT_REPRESENTATION_STATUS_MAP.VALID, RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED]
			}
		},
		select: {
			reference: true,
			representedType: true,
			represented: {
				select: {
					firstName: true,
					lastName: true,
					organisationName: true,
					contactMethod: true,
					email: true,
					address: {
						select: {
							addressLine1: true,
							addressLine2: true,
							town: true,
							county: true,
							postcode: true,
							country: true
						}
					}
				}
			},
			representative: {
				select: {
					firstName: true,
					lastName: true,
					organisationName: true,
					contactMethod: true,
					email: true,
					address: {
						select: {
							addressLine1: true,
							addressLine2: true,
							town: true,
							county: true,
							postcode: true,
							country: true
						}
					}
				}
			}
		}
	});
};

/**
 *
 * @param {number} caseId
 * @param {number} skip
 * @param {number} batchSize
 * @returns {any}
 */
export const getApplicationValidRepresentationForDownload = async (caseId, skip, batchSize) => {
	return databaseConnector.representation.findMany({
		take: batchSize,
		skip,
		where: {
			caseId,
			status: {
				in: [RELEVANT_REPRESENTATION_STATUS_MAP.VALID, RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED]
			}
		},
		select: {
			reference: true,
			status: true,
			originalRepresentation: true,
			editedRepresentation: true,
			useOfAI: true,
			represented: {
				select: {
					firstName: true,
					lastName: true,
					organisationName: true,
					address: {
						select: {
							postcode: true
						}
					}
				}
			},
			representative: {
				select: {
					firstName: true,
					lastName: true,
					organisationName: true,
					address: {
						select: {
							postcode: true
						}
					}
				}
			},
			representationActions: {
				select: {
					status: true,
					actionDate: true
				}
			},
			_count: {
				select: {
					attachments: true
				}
			}
		}
	});
};

/**
 * Returns representations for the given case id that are 'publishable' - those where status is VALID,
 * or status is PUBLISHED and unpublishedUpdates is true
 * @param {number} caseId
 * @returns {PrismaPromise<GetFindResult<Prisma.RepresentationSelect>[]>}
 */
export const getPublishableRepresentations = async (caseId) => {
	const totalPublishableRepsCount = await databaseConnector.representation.count({
		where: {
			caseId,
			OR: [
				{ status: RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED, unpublishedUpdates: true },
				{ status: RELEVANT_REPRESENTATION_STATUS_MAP.VALID }
			]
		}
	});

	const batchSize = 2000;
	const publishableRepsPromises = [];

	for (let i = 0; i < totalPublishableRepsCount; i += batchSize) {
		publishableRepsPromises.push(
			databaseConnector.representation.findMany({
				select: {
					id: true,
					reference: true,
					status: true,
					redacted: true,
					received: true,
					represented: {
						select: {
							firstName: true,
							lastName: true,
							organisationName: true
						}
					}
				},
				where: {
					caseId,
					OR: [
						{ status: RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED, unpublishedUpdates: true },
						{ status: RELEVANT_REPRESENTATION_STATUS_MAP.VALID }
					]
				},
				orderBy: [{ status: 'desc' }, { reference: 'asc' }],
				take: batchSize,
				skip: i
			})
		);
	}

	const publishableReps = await Promise.all(publishableRepsPromises);

	return publishableReps.flat();
};

export const isRepresentationsPreviouslyPublished = async (caseId) => {
	const previouslyPublished = await databaseConnector.representation.count({
		where: {
			caseId,
			status: RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED
		}
	});

	return previouslyPublished > 0;
};

/**
 * Returns representations with the given representation ids that are 'publishable' - those where status is VALID,
 * or status is PUBLISHED and unpublishedUpdates is true
 * @param {number} caseId
 * @param {number[]} representationIds
 * @returns {PrismaPromise<GetFindResult<Prisma.RepresentationSelect>[]>}
 */
export const getPublishableRepresentationsById = async (caseId, representationIds) => {
	const batchSize = 2000;
	const publishableRepsPromises = [];

	for (let i = 0; i < representationIds.length; i += batchSize) {
		const batchIds = representationIds.slice(i, i + batchSize);

		publishableRepsPromises.push(
			databaseConnector.representation.findMany({
				where: {
					caseId,
					id: { in: batchIds },
					OR: [
						{ status: RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED, unpublishedUpdates: true },
						{ status: RELEVANT_REPRESENTATION_STATUS_MAP.VALID }
					]
				},
				include: {
					user: true,
					attachments: true,
					case: true,
					represented: {
						select: {
							id: true,
							firstName: true,
							lastName: true,
							organisationName: true,
							jobTitle: true,
							under18: true,
							email: true,
							contactMethod: true,
							phoneNumber: true,
							address: {
								select: {
									addressLine1: true,
									addressLine2: true,
									town: true,
									county: true,
									postcode: true,
									country: true
								}
							}
						}
					},
					representative: {
						select: {
							id: true,
							firstName: true,
							lastName: true,
							organisationName: true,
							jobTitle: true,
							under18: true,
							email: true,
							contactMethod: true,
							phoneNumber: true,
							address: {
								select: {
									addressLine1: true,
									addressLine2: true,
									town: true,
									county: true,
									postcode: true,
									country: true
								}
							}
						}
					},
					representationActions: true
				}
			})
		);
	}

	const publishableReps = await Promise.all(publishableRepsPromises);

	return publishableReps.flat();
};

/**
 * Returns all representations for the given case id that have status PUBLISHED.
 * Uses batched fetching and an extended timeout to handle large result sets.
 * @param {number} caseId
 * @param {{ countOnly?: boolean }} [options={}]
 * @returns {Promise<number | any[]>} The total count if countOnly is true, otherwise the full list of published representations
 */
export const getAllPublishedRepresentationsByCaseId = async (caseId, options = {}) => {
	const BATCH_SIZE = 2000;
	const { countOnly } = options;

	const whereStatement = {
		caseId,
		status: RELEVANT_REPRESENTATION_STATUS_MAP.PUBLISHED
	};

	const includeStatement = {
		user: true,
		attachments: true,
		case: {
			select: {
				reference: true
			}
		},
		represented: {
			select: {
				id: true,
				firstName: true,
				lastName: true,
				organisationName: true,
				jobTitle: true,
				under18: true,
				email: true,
				contactMethod: true,
				phoneNumber: true,
				address: {
					select: {
						addressLine1: true,
						addressLine2: true,
						town: true,
						county: true,
						postcode: true,
						country: true
					}
				}
			}
		},
		representative: {
			select: {
				id: true,
				firstName: true,
				lastName: true,
				organisationName: true,
				jobTitle: true,
				under18: true,
				email: true,
				contactMethod: true,
				phoneNumber: true,
				address: {
					select: {
						addressLine1: true,
						addressLine2: true,
						town: true,
						county: true,
						postcode: true,
						country: true
					}
				}
			}
		},
		representationActions: true
	};

	const totalCount = await databaseConnector.representation.count({ where: whereStatement });

	if (countOnly) return totalCount;

	const publishedRepresentations = [];

	//batching the query for potentially large requests where thousands of reps are requested
	//each batch runs in its own transaction with an individual timeout
	for (let skip = 0; skip < totalCount; skip += BATCH_SIZE) {
		const batch = await databaseConnector.$transaction(
			async (tx) => {
				return tx.representation.findMany({
					where: whereStatement,
					include: includeStatement,
					orderBy: { id: 'asc' },
					skip,
					take: BATCH_SIZE
				});
			},
			{
				timeout: 30000
			}
		);

		publishedRepresentations.push(...batch);
	}

	return publishedRepresentations;
};

/*
 * Return the count of attachments, that haven't been deleted, for a given case
 */
export const getAttachmentCountForCase = async (caseId) => {
	return await databaseConnector.representation.count({
		where: {
			caseId,
			attachments: { some: { Document: { isDeleted: false } } }
		}
	});
};

/**
 *
 * @param {string} field
 * @param {string} searchTerm
 * @returns {any}
 */
function buildSplitContains(field, searchTerm = '') {
	const terms = searchTerm.split(/\s+/);

	return terms.map((term) => ({
		[field]: {
			contains: term
		}
	}));
}

/**
 *
 * @param {Record<string, string[] | boolean>} filters
 * @returns {any}
 */
function buildFilters(filters = {}) {
	return {
		AND: Object.entries(filters).map(([name, values]) => {
			if (Array.isArray(values)) {
				return {
					[name]: {
						in: values
					}
				};
			}

			if (name === 'under18') {
				return {
					represented: {
						under18: values
					}
				};
			}

			if (name === 'withAttachment') {
				return {
					attachments: {
						some: {
							Document: {
								isDeleted: false
							}
						}
					}
				};
			}

			return {
				[name]: values
			};
		})
	};
}

/**
 *
 * @param {object[]?} sort
 * @returns {object[]}
 */
function buildOrderBy(sort) {
	const primarySort = sort || [{ status: 'asc' }];

	const SORT_FIELD_MAP = {
		displayName: { represented: 'displayName' }
	};

	const orderBy = primarySort.map((sortObject) => {
		const [sortField, direction] = Object.entries(sortObject)[0];

		if (SORT_FIELD_MAP[sortField]) {
			const [relation, nestedField] = Object.entries(SORT_FIELD_MAP[sortField])[0];
			return { [relation]: { [nestedField]: direction } };
		}

		return { [sortField]: direction };
	});

	// Preserve fallback sorts
	const hasReceived = primarySort.some((sortObject) => Object.keys(sortObject)[0] === 'received');
	if (!hasReceived) {
		orderBy.push({ received: 'desc' });
	}
	orderBy.push({ id: 'asc' });
	return orderBy;
}

/**
 *
 * @param {number} id
 * @returns {string}
 */
function generateRepresentationReference(id) {
	return `B${id.toString().padStart(7, '0')}`;
}

/**
 * Returns the count of attachments, that haven't been deleted, for a given representation
 * @param {number} representationId
 * @param {import('#database-client').Prisma.TransactionClient} [tx]
 * @returns {Promise<number>}
 */
export const getAttachmentCountForRepresentation = async (
	representationId,
	tx = databaseConnector
) => {
	return await tx.representationAttachment.count({
		where: {
			representationId,
			Document: {
				isDeleted: false
			}
		}
	});
};
