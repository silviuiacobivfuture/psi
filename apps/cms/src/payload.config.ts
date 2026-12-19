import path from "node:path";
import { fileURLToPath } from "node:url";
import { postgresAdapter } from "@payloadcms/db-postgres";
import { lexicalEditor } from "@payloadcms/richtext-lexical";
import { s3Storage } from "@payloadcms/storage-s3";
import { buildConfig, type Plugin } from "payload";
import sharp from "sharp";
import { analyticsIngest } from "./analytics/ingest";
import { authentikSignIn } from "./auth/authentik";
import { startDirectoryCheck } from "./auth/directory-check";
import { sessionSeconds } from "./auth/session-lifetime";
import { brandListFilter } from "./brand/filter";
import { seedBreakGlass } from "./breakglass";
import { AiSettingsVersions } from "./collections/ai-settings-versions";
import { AnalyticsDaily } from "./collections/analytics-daily";
import { Articles, articleReview } from "./collections/articles";
import { KnowledgeEntries, knowledgeReview } from "./collections/knowledge-entries";
import { KnowledgeSources } from "./collections/knowledge-sources";
import { Media } from "./collections/media";
import { Offerings, offeringReview } from "./collections/offerings";
import { Pages } from "./collections/pages";
import { People } from "./collections/people";
import { ReviewEvents } from "./collections/review-events";
import { usersCollection } from "./collections/users";
import { BRANDS as ARTICLE_BRANDS } from "./collections/vocabulary";
import { type Env, parseEnv, s3Of } from "./env";
import { AiSettingsGlobal } from "./globals/ai-settings";
import { SiteSettingsGlobal } from "./globals/site-settings";
import { i18n } from "./i18n";
import { importOffersOnBoot } from "./import/offers";
import { importPagesOnBoot } from "./import/pages";
import { importOnBoot } from "./import/run-import";
import { migrations } from "./migrations";
import { aiEndpoints } from "./platform/endpoints-ai";
import { peopleEndpoints } from "./platform/endpoints-people";
import { schedulingEndpoints } from "./platform/endpoints-scheduling";
import { schedulingClientsEndpoints } from "./platform/endpoints-scheduling-clients";
import { schedulingRoomsEndpoints } from "./platform/endpoints-scheduling-rooms";
import { schedulingSetupEndpoints } from "./platform/endpoints-scheduling-setup";
import { reviewEndpoints } from "./review/endpoints";
import { statusEndpoint } from "./review/status";
import { studioEndpoints } from "./studio/endpoints";

const env = parseEnv(process.env);
/** This directory, from the module URL (the dev bundler's `import.meta.dirname` is not it). */
const here = path.dirname(fileURLToPath(import.meta.url));

/** Media in the estate's object storage; on a workstation without S3_*, on local disk. */
function storage(e: Env): Plugin[] {
	const s3 = s3Of(e);
	if (s3 === null) return [];
	return [
		s3Storage({
			// One bucket per app per environment; this app's files under media/.
			collections: {
				media: { prefix: "media" },
				"knowledge-sources": { prefix: "knowledge" },
			},
			bucket: s3.bucket,
			config: {
				endpoint: s3.endpoint,
				region: s3.region,
				forcePathStyle: true,
				credentials: {
					accessKeyId: s3.accessKeyId,
					secretAccessKey: s3.secretAccessKey,
				},
			},
		}),
	];
}

const REVIEWED = [articleReview, knowledgeReview, offeringReview];

/** A sign-in lasts the estate's SESSION_LIFETIME after its last use (auth/session-lifetime.ts). */
const sessionLifetime = sessionSeconds(env.SESSION_LIFETIME);
const Users = usersCollection(sessionLifetime, {
	issuer: env.OIDC_ISSUER,
	clientId: env.OIDC_CLIENT_ID,
});

export default buildConfig({
	secret: env.PAYLOAD_SECRET,
	serverURL: env.SERVER_URL,
	// Cookies are honoured from this origin only (Payload adds serverURL; stated for the reader).
	csrf: [env.SERVER_URL],
	cors: [],
	admin: {
		user: Users.slug,
		meta: { titleSuffix: " · Psi" },
		components: {
			// Renews the sign-in while it is used, so it lasts SESSION_LIFETIME after the LAST use.
			providers: [
				{
					path: "/components/SessionKeeper#SessionKeeper",
					clientProps: { lifetimeSeconds: sessionLifetime },
				},
			],
			afterLogin: ["/components/SignInWithDirectory#SignInWithDirectory"],
			// The navigation's sign-out ends the directory's session too (auth/sign-out.ts).
			logout: { Button: "/components/SignOutButton#SignOutButton" },
			beforeNavLinks: ["/components/AdminNav#AdminNav"],
			// psi's mark: the sign-in page (Logo) and the navigation's corner (Icon).
			graphics: {
				Logo: "/components/brand/PsiMark#PsiLogo",
				Icon: "/components/brand/PsiMark#PsiIcon",
			},
			views: {
				review: {
					Component: "/views/ReviewQueueView#ReviewQueueView",
					path: "/review",
				},
				analytics: {
					Component: "/views/AnalyticsView#AnalyticsView",
					path: "/analytics",
				},
				// The control plane: nav group "Platformă / Platform".
				platform: {
					Component: "/views/platform/OverviewView#OverviewView",
					path: "/platform",
					exact: true,
				},
				// The studio first: `/platform/ai` is exact, so it never takes `/platform/ai/behaviour`.
				platformBehaviour: {
					Component: "/views/platform/BehaviourView#BehaviourView",
					path: "/platform/ai/behaviour",
				},
				platformAi: {
					Component: "/views/platform/AiView#AiView",
					path: "/platform/ai",
					exact: true,
				},
				platformScheduling: {
					Component: "/views/platform/SchedulingView#SchedulingView",
					path: "/platform/scheduling",
				},
				platformAccounts: {
					Component: "/views/platform/AccountsView#AccountsView",
					path: "/platform/accounts",
				},
				platformNotifications: {
					Component: "/views/platform/NotificationsView#NotificationsView",
					path: "/platform/notifications",
				},
			},
		},
		importMap: {
			baseDir: here,
			importMapFile: path.resolve(here, "app/(payload)/admin/importMap.js"),
		},
		livePreview: {
			breakpoints: [
				{ label: "Mobile", name: "mobile", width: 390, height: 844 },
				{ label: "Desktop", name: "desktop", width: 1280, height: 900 },
			],
		},
	},
	i18n,
	localization: { locales: ["ro", "en"], defaultLocale: "ro", fallback: false },
	collections: [
		Users,
		{
			...Articles,
			admin: {
				...Articles.admin,
				baseListFilter: brandListFilter(ARTICLE_BRANDS),
			},
		},
		KnowledgeEntries,
		KnowledgeSources,
		Offerings,
		Pages,
		People,
		Media,
		ReviewEvents,
		AnalyticsDaily,
		AiSettingsVersions,
	],
	globals: [AiSettingsGlobal, SiteSettingsGlobal],
	endpoints: [
		...reviewEndpoints(REVIEWED),
		statusEndpoint(REVIEWED),
		analyticsIngest,
		...aiEndpoints,
		...studioEndpoints,
		...schedulingEndpoints,
		...schedulingSetupEndpoints,
		...schedulingRoomsEndpoints,
		...schedulingClientsEndpoints,
		...peopleEndpoints,
	],
	editor: lexicalEditor(),
	graphQL: { disable: true },
	telemetry: false,
	typescript: { outputFile: path.resolve(here, "payload-types.generated.ts") },
	db: postgresAdapter({
		pool: { connectionString: env.DATABASE_URI },
		// Schema changes ship as migrations (src/migrations), applied when the server starts.
		push: false,
		prodMigrations: migrations,
	}),
	sharp,
	plugins: [...storage(env), authentikSignIn(env)],
	onInit: async (payload) => {
		await seedBreakGlass(payload, env);
		// A person the directory disables is signed out of every device within minutes.
		startDirectoryCheck(payload, {
			issuer: env.OIDC_ISSUER,
			clientId: env.OIDC_CLIENT_ID,
			clientSecret: env.OIDC_CLIENT_SECRET,
		});
		// The repository's articles as drafts, in the background after boot (deployments set it).
		importOnBoot(payload, process.env.PSI_IMPORT_REPO_ARTICLES === "true");
		// The clinic's price list (import/offers/*.json, derived from scheduling), published.
		importOffersOnBoot(payload, process.env.PSI_IMPORT_OFFERS === "true");
		// The site's own pages into "Pagini", once each (import/pages/psizone.json).
		importPagesOnBoot(payload);
	},
});
