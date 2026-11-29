"use client";
import {
	FormSubmit,
	toast,
	useDocumentInfo,
	useEditDepth,
	useHotkey,
	useTranslation,
} from "@payloadcms/ui";
import { type ReactElement, useCallback } from "react";
import type { CustomKey } from "../i18n";
import { useSaveFirst } from "./use-save-first";

/**
 * The edit view's first button on the reviewed collections (admin.components.edit.SaveDraftButton):
 * "Salvează ciorna", the primary action. It stores the text on the screen as a draft whatever its
 * review state — the gate refuses only publishing — and says so. Payload's own one hides behind
 * autosave and is disabled whenever autosave has caught up, so the only button an editor saw was
 * Publish, and a refused publish read as "cannot save". This one is always there (except while a
 * file uploads), and Ctrl/⌘+S presses it. A document not created yet (no autosave) is created as
 * a draft, as Payload's own button does.
 */
export function SaveDraftAlways(): ReactElement | null {
	const { uploadStatus } = useDocumentInfo();
	const editDepth = useEditDepth();
	const { t } = useTranslation<object, CustomKey>();
	const { saveDraft } = useSaveFirst();

	const save = useCallback(async (): Promise<void> => {
		if (await saveDraft()) toast.success(t("psi:draftSaved"));
	}, [saveDraft, t]);

	useHotkey({ cmdCtrlKey: true, editDepth, keyCodes: ["s"] }, (e) => {
		e.preventDefault();
		e.stopPropagation();
		void save();
	});

	return (
		<FormSubmit
			buttonId="action-save-draft"
			buttonStyle="primary"
			disabled={uploadStatus === "uploading"}
			onClick={() => void save()}
			size="medium"
			type="button"
		>
			{t("psi:saveDraft")}
		</FormSubmit>
	);
}
