/**
 * Minimal client for the attachment upload protocol of InvoiceService (ADR-0009):
 *   1. POST   Invoices(<id>)/attachments            { fileName, mediaType }   -> creates the row
 *   2. PUT    InvoiceAttachments(<ID>)/content      <file bytes>, Content-Type = real media type
 * The server measures fileSize, checks the file signature and size, and answers with a localized
 * `error.message` on rejection. If step 2 fails, the row of step 1 is removed again so that no
 * attachment without content is left behind.
 *
 * Why custom code: Fiori Elements V4 does not template Create/Edit/Delete for entities without draft
 * (sap.fe.core isInsertUpdateActionsTemplated is false), and the attachment is a two-request protocol.
 */
sap.ui.define([], function () {
	"use strict";

	/** Media types accepted by the service (kept in sync with @Core.AcceptableMediaTypes of `content`). */
	const ACCEPTED_MEDIA_TYPES = ["application/pdf", "image/png", "image/jpeg"];
	/** Client-side pre-check only; the authoritative limit is enforced by the server (spec assumption S2). */
	const MAX_FILE_SIZE_MB = 10;

	function buildHeaders(model, extra) {
		const modelHeaders = model.getHttpHeaders();
		const headers = Object.assign({ Accept: "application/json" }, extra);
		// Same language as the UI (so that error.message matches the texts of the app) and CSRF token if any.
		for (const name of ["X-CSRF-Token", "Accept-Language"]) {
			if (modelHeaders[name]) {
				headers[name] = modelHeaders[name];
			}
		}
		return headers;
	}

	/** Reads the localized `error.message` of an OData error response, with a generic fallback. */
	async function readErrorMessage(response) {
		try {
			const payload = await response.json();
			if (payload && payload.error && payload.error.message) {
				return String(payload.error.message);
			}
		} catch (e) {
			// not JSON: fall through to the status text
		}
		return response.statusText || String(response.status);
	}

	async function send(model, method, path, headers, body) {
		const response = await fetch(model.getServiceUrl() + path, {
			method: method,
			headers: buildHeaders(model, headers),
			body: body,
			credentials: "same-origin"
		});
		if (!response.ok) {
			throw new Error(await readErrorMessage(response));
		}
		return response;
	}

	async function createRow(model, collectionPath, payload) {
		const response = await send(model, "POST", collectionPath, { "Content-Type": "application/json" }, JSON.stringify(payload));
		return (await response.json()).ID;
	}

	async function remove(model, entityPath) {
		try {
			await send(model, "DELETE", entityPath);
		} catch (e) {
			// Best effort cleanup: the original error is the one worth reporting, but leave a trace of the failed cleanup.
			console.warn("Attachment upload cleanup failed: could not remove " + entityPath.split("(")[0] + " (" + e.message + ")");
		}
	}

	/** Creates the attachment row for an invoice and uploads the bytes. Resolves with the attachment ID. */
	async function addAttachment(model, invoiceId, file) {
		const attachmentId = await createRow(model, "Invoices(" + encodeURIComponent(invoiceId) + ")/attachments", {
			fileName: file.name,
			mediaType: file.type
		});
		try {
			await send(model, "PUT", "InvoiceAttachments(" + encodeURIComponent(attachmentId) + ")/content", { "Content-Type": file.type }, file);
		} catch (error) {
			await remove(model, "InvoiceAttachments(" + encodeURIComponent(attachmentId) + ")");
			throw error;
		}
		return attachmentId;
	}

	/** Creates an empty invoice (header data comes from the extraction, stage 4) with its first attachment. */
	async function createInvoiceWithAttachment(model, file) {
		const invoiceId = await createRow(model, "Invoices", {});
		try {
			await addAttachment(model, invoiceId, file);
		} catch (error) {
			await remove(model, "Invoices(" + encodeURIComponent(invoiceId) + ")");
			throw error;
		}
		return invoiceId;
	}

	function deleteAttachment(model, attachmentId) {
		return send(model, "DELETE", "InvoiceAttachments(" + encodeURIComponent(attachmentId) + ")");
	}

	return {
		ACCEPTED_MEDIA_TYPES: ACCEPTED_MEDIA_TYPES,
		MAX_FILE_SIZE_MB: MAX_FILE_SIZE_MB,
		addAttachment: addAttachment,
		createInvoiceWithAttachment: createInvoiceWithAttachment,
		deleteAttachment: deleteAttachment
	};
});
