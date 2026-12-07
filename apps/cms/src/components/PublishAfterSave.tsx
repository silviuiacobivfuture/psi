"use client";
import { getTranslation } from "@payloadcms/translations";
import {
	FormSubmit,
	PopupList,
	toast,
	useDocumentInfo,
	useForm,
	useFormModified,
	useLocale,
	useTranslation,
} from "@payloadcms/ui";
import { type ReactElement, useCallback } from "react";
import type { CustomKey } from "../i18n";
import { goToRefusedField } from "./go-to-field";
import { afterPublish } from "./save-first";
import { useSaveFirst } from "./use-save-first";

/**
 * The edit view's Publish button for the reviewed collections (admin.components.edit.PublishButton).
 * Payload's own one publishes the form as it is; when the review gate refuses (a text not yet
 * approved, a missing field) the form is left unmodified and autosave never stores what was typed,
 * so the person's edit vanished at the next reload. This one saves the text as a draft first and
 * then publishes it (save-first.ts): a refused publish leaves the edit stored, and the gate's
 * message says why it is not live yet. Otherwise it is Payload's: the same rule for when it is
 * enabled, and "publish in this language" stays in its menu. It is the SECOND button, styled
 * secondary and labelled "Publică pe site": the first is Save draft (SaveDraftAlways.tsx, which
 * also owns Ctrl/⌘+S). A publish says so in plain words ("Publicat pe site."); a refused one adds
 * that the draft is kept, so it never reads as a failed save, and takes the editor to the field
 * it refused (go-to-field.ts: its tab opened, the field focused and highlighted), with "Arată
 * câmpul" in the toast to go there again.
 */
export function PublishAfterSave(): ReactElement | null {
	const {
		hasPublishedDoc,
		hasPublishPermission,
		setHasPublishedDoc,
		setMostRecentVersionIsAutosaved,
		setUnpublishedVersionCount,
		unpublishedVersionCount,
		uploadStatus,
	} = useDocumentInfo();
	const { submit } = useForm();
	const modified = useFormModified();
	const locale = useLocale();
	const { i18n, t } = useTranslation<object, CustomKey>();
	const { actions, run } = useSaveFirst();

	const publishTo = useCallback(
		async (action: string): Promise<void> => {
			let published = false;
			const outcome = await run(async () => {
				const result = await submit({
					action,
					method: "PATCH",
					overrides: { _status: "published" },
					// Our own plain "Publicat pe site." replaces Payload's success toast.
					disableSuccessStatus: true,
				});
				published = result?.res.ok === true;
				if (!published) return;
				setUnpublishedVersionCount(0);
				setMostRecentVersionIsAutosaved(false);
				setHasPublishedDoc(true);
			});
			const notice = afterPublish(outcome, published);
			if (notice === "published") toast.success(t("psi:publishedDone"));
			if (notice !== "draft-kept") return;
			const field = await goToRefusedField();
			if (field === null) {
				toast.info(t("psi:draftKept"));
				return;
			}
			toast.info(t("psi:fieldToFill"), {
				action: {
					label: t("psi:goToField"),
					onClick: () => void goToRefusedField(),
				},
			});
		},
		[
			run,
			submit,
			t,
			setHasPublishedDoc,
			setMostRecentVersionIsAutosaved,
			setUnpublishedVersionCount,
		],
	);

	if (!hasPublishPermission || actions === null) return null;
	const canPublish =
		(modified || unpublishedVersionCount > 0 || !hasPublishedDoc) && uploadStatus !== "uploading";
	const localeLabel = getTranslation(locale.label, i18n);
	return (
		<FormSubmit
			buttonId="action-save"
			buttonStyle="secondary"
			disabled={!canPublish}
			onClick={() => void publishTo(actions.publish)}
			size="medium"
			enableSubMenu
			SubMenuPopupContent={({ close }) => (
				<PopupList.ButtonGroup>
					<PopupList.Button
						id="publish-locale"
						onClick={() => {
							close();
							void publishTo(actions.publishLocale(locale.code));
						}}
					>
						{t("version:publishIn", { locale: localeLabel })}
					</PopupList.Button>
				</PopupList.ButtonGroup>
			)}
		>
			{t("psi:publishAction")}
		</FormSubmit>
	);
}
