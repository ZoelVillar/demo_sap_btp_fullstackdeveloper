/**
 * Custom actions of the invoice app (manifest: controlConfiguration > LineItem > actions).
 * Handlers run with the Fiori Elements ExtensionAPI as `this`.
 *  - uploadInvoice:    List Report, creates an invoice from an uploaded file (PDF/PNG/JPG).
 *  - addAttachment:    Object Page, adds a file to the current invoice.
 *  - deleteAttachment: Object Page, removes the selected attachments.
 * All texts come from the i18n model; error texts come from the service (`error.message`).
 */
sap.ui.define([
	"sap/m/MessageBox",
	"sap/m/MessageToast",
	"sap/ui/core/Fragment",
	"./AttachmentApi"
], function (MessageBox, MessageToast, Fragment, AttachmentApi) {
	"use strict";

	const FRAGMENT_NAME = "kpmgdemo.invoices.ext.UploadDialog";

	/** Reloads the attachments table and the dependent header fields of the open invoice. */
	function refreshAttachments(invoiceContext) {
		return invoiceContext.requestSideEffects([{ $NavigationPropertyPath: "attachments" }]);
	}

	/**
	 * Opens the file dialog. `onUpload(file)` does the work and may reject with an Error whose message
	 * is shown to the user; the dialog then stays open so that another file can be chosen.
	 */
	async function openUploadDialog(api, titleKey, onUpload) {
		const i18nModel = api.getModel("i18n");
		const bundle = await i18nModel.getResourceBundle();
		let selectedFile = null;
		let dialog;

		const controller = {
			onFileChange: function (event) {
				const files = event.getParameter("files");
				selectedFile = files && files.length ? files[0] : null;
				// Some systems report no media type for a file: the service requires one, so refuse it here.
				if (selectedFile && !AttachmentApi.ACCEPTED_MEDIA_TYPES.includes(selectedFile.type)) {
					this.onTypeMismatch();
					event.getSource().clear();
					selectedFile = null;
				}
				Fragment.byId("invoiceUpload", "uploadButton").setEnabled(!!selectedFile);
			},
			onTypeMismatch: function () {
				MessageBox.error(bundle.getText("uploadTypeNotAllowed"));
			},
			onFileSizeExceed: function () {
				MessageBox.error(bundle.getText("uploadTooLarge", [AttachmentApi.MAX_FILE_SIZE_MB]));
			},
			onFileEmpty: function () {
				MessageBox.error(bundle.getText("uploadEmpty"));
			},
			onUpload: async function () {
				if (!selectedFile) {
					return;
				}
				dialog.setBusy(true);
				try {
					await onUpload(selectedFile);
					dialog.close();
				} catch (error) {
					MessageBox.error(bundle.getText("operationFailed", [error.message]));
				} finally {
					dialog.setBusy(false);
				}
			},
			onCancel: function () {
				dialog.close();
			},
			onAfterClose: function () {
				dialog.destroy();
			}
		};

		dialog = await Fragment.load({ id: "invoiceUpload", name: FRAGMENT_NAME, controller: controller });
		dialog.setModel(i18nModel, "i18n");
		dialog.bindProperty("title", { path: "i18n>" + titleKey });
		Fragment.byId("invoiceUpload", "uploadHint").setText(bundle.getText("uploadHint", [AttachmentApi.MAX_FILE_SIZE_MB]));
		Fragment.byId("invoiceUpload", "fileUploader").setMaximumFileSize(AttachmentApi.MAX_FILE_SIZE_MB);
		api.addDependent(dialog);
		dialog.open();
	}

	return {
		/** List Report: upload a file and create the invoice from it (header data arrives with the extraction). */
		uploadInvoice: function () {
			const api = this;
			const model = api.getModel();
			return openUploadDialog(api, "uploadInvoiceTitle", async function (file) {
				const invoiceId = await AttachmentApi.createInvoiceWithAttachment(model, file);
				const bundle = await api.getModel("i18n").getResourceBundle();
				MessageToast.show(bundle.getText("invoiceUploaded"));
				model.refresh();
				// Open the new invoice right away.
				const context = model.bindContext("/Invoices(" + encodeURIComponent(invoiceId) + ")").getBoundContext();
				await api.getRouting().navigate(context);
			});
		},

		/** Object Page: attach another file to the open invoice. */
		addAttachment: function (context) {
			const api = this;
			const model = api.getModel();
			return openUploadDialog(api, "addAttachmentTitle", async function (file) {
				await AttachmentApi.addAttachment(model, context.getProperty("ID"), file);
				const bundle = await api.getModel("i18n").getResourceBundle();
				MessageToast.show(bundle.getText("attachmentAdded"));
				await refreshAttachments(context);
			});
		},

		/** Object Page: delete the selected attachments after confirmation. */
		deleteAttachment: async function (context, selectedContexts) {
			const api = this;
			const model = api.getModel();
			const bundle = await api.getModel("i18n").getResourceBundle();
			if (!selectedContexts || !selectedContexts.length) {
				return;
			}
			MessageBox.confirm(bundle.getText("deleteAttachmentConfirm", [selectedContexts.length]), {
				actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
				emphasizedAction: MessageBox.Action.DELETE,
				onClose: async function (action) {
					if (action !== MessageBox.Action.DELETE) {
						return;
					}
					try {
						for (const attachment of selectedContexts) {
							await AttachmentApi.deleteAttachment(model, attachment.getProperty("ID"));
						}
						MessageToast.show(bundle.getText("attachmentDeleted"));
					} catch (error) {
						MessageBox.error(bundle.getText("operationFailed", [error.message]));
					} finally {
						await refreshAttachments(context);
					}
				}
			});
		}
	};
});
