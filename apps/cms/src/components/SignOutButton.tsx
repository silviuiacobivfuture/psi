"use client";
import { LogOutIcon, useTranslation } from "@payloadcms/ui";
import type { ReactElement } from "react";
import type { CustomKey } from "../i18n";

/**
 * The navigation's sign-out: ends the CMS session AND the directory's (auth/sign-out.ts), so the
 * next "sign in with your Psi account" asks for the password again. A document navigation, not
 * client routing: the endpoint answers with a redirect to the directory.
 */
export function SignOutButton(): ReactElement {
	const { t } = useTranslation<object, CustomKey>();
	return (
		<a
			className="nav__log-out"
			href="/api/users/sign-out"
			aria-label={t("psi:signOut")}
			title={t("psi:signOut")}
		>
			<LogOutIcon />
		</a>
	);
}
