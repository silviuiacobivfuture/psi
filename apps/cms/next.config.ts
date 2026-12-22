import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { withPayload } from "@payloadcms/next/withPayload";
import type { NextConfig } from "next";

const here = dirname(fileURLToPath(import.meta.url));

/** A self-contained server (`output: standalone`), traced from the repository root (pnpm links). */
const config: NextConfig = {
	output: "standalone",
	// A second local dev server (another port) needs its own build directory; unset everywhere else.
	distDir: process.env.NEXT_DIST_DIR ?? ".next",
	outputFileTracingRoot: join(here, "../.."),
	poweredByHeader: false,
	// The image is built on workers with about 4 GB: with source maps, scope hoisting and the type check
	// in the same process the build needs 7 GB and is killed. The Dockerfile runs the type check first.
	typescript: { ignoreBuildErrors: true },
	experimental: {
		turbopackSourceMaps: false,
		turbopackInputSourceMaps: false,
		serverSourceMaps: false,
		turbopackScopeHoisting: false,
		cpus: 1,
	},
	// Next 16 writes an AGENTS.md into the app on `next dev`; psi keeps its agent rules in CLAUDE.md.
	agentRules: false,
	// psi's workspace packages ship TypeScript source; the guide's vector store stays a runtime dependency.
	transpilePackages: ["@psi/cms-client", "@psi/content", "@psi/knowledge", "@psi/scheduling"],
	serverExternalPackages: [
		"@mastra/libsql",
		"@libsql/client",
		"libsql",
		"@mastra/chroma",
		"chromadb",
	],
	// cms.psizone.ro/ is the admin's address: the bare origin answers 308 to /admin (/api untouched).
	async redirects() {
		return [{ source: "/", destination: "/admin", permanent: true }];
	},
};

export default withPayload(config, { devBundleServerPackages: false });
