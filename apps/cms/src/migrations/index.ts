import * as migration_20261111_211933_initial from "./20261111_211933_initial";
import * as migration_20261111_232254_blog_platform from "./20261111_232254_blog_platform";
import * as migration_20261111_232600_ai_exchange_limits from "./20261111_232600_ai_exchange_limits";
import * as migration_20261111_233616_ai_screening_level from "./20261111_233616_ai_screening_level";
import * as migration_20261111_235929_offerings from "./20261111_235929_offerings";
import * as migration_20261112_014550_control_plane from "./20261112_014550_control_plane";
import * as migration_20261112_022246_knowledge_sources from "./20261112_022246_knowledge_sources";
import * as migration_20261112_054256_ai_behaviour_studio from "./20261112_054256_ai_behaviour_studio";
import * as migration_20261112_062828_article_seo_faq from "./20261112_062828_article_seo_faq";
import * as migration_20261112_091500_guide_uptake from "./20261112_091500_guide_uptake";
import * as migration_20261115_063235_directory_token from "./20261115_063235_directory_token";
import * as migration_20261201_090000_directory_sessions from "./20261201_090000_directory_sessions";
import * as migration_20261219_122135_site_pages from "./20261219_122135_site_pages";
import * as migration_20261219_131930_site_pages_menu from "./20261219_131930_site_pages_menu";
import * as migration_20261222_090000_site_pages_text from "./20261222_090000_site_pages_text";

export const migrations = [
	{
		up: migration_20261111_211933_initial.up,
		down: migration_20261111_211933_initial.down,
		name: "20261111_211933_initial",
	},
	{
		up: migration_20261111_232254_blog_platform.up,
		down: migration_20261111_232254_blog_platform.down,
		name: "20261111_232254_blog_platform",
	},
	{
		up: migration_20261111_232600_ai_exchange_limits.up,
		down: migration_20261111_232600_ai_exchange_limits.down,
		name: "20261111_232600_ai_exchange_limits",
	},
	{
		up: migration_20261111_233616_ai_screening_level.up,
		down: migration_20261111_233616_ai_screening_level.down,
		name: "20261111_233616_ai_screening_level",
	},
	{
		up: migration_20261111_235929_offerings.up,
		down: migration_20261111_235929_offerings.down,
		name: "20261111_235929_offerings",
	},
	{
		up: migration_20261112_014550_control_plane.up,
		down: migration_20261112_014550_control_plane.down,
		name: "20261112_014550_control_plane",
	},
	{
		up: migration_20261112_022246_knowledge_sources.up,
		down: migration_20261112_022246_knowledge_sources.down,
		name: "20261112_022246_knowledge_sources",
	},
	{
		up: migration_20261112_054256_ai_behaviour_studio.up,
		down: migration_20261112_054256_ai_behaviour_studio.down,
		name: "20261112_054256_ai_behaviour_studio",
	},
	{
		up: migration_20261112_062828_article_seo_faq.up,
		down: migration_20261112_062828_article_seo_faq.down,
		name: "20261112_062828_article_seo_faq",
	},
	{
		up: migration_20261112_091500_guide_uptake.up,
		down: migration_20261112_091500_guide_uptake.down,
		name: "20261112_091500_guide_uptake",
	},
	{
		up: migration_20261115_063235_directory_token.up,
		down: migration_20261115_063235_directory_token.down,
		name: "20261115_063235_directory_token",
	},
	{
		up: migration_20261201_090000_directory_sessions.up,
		down: migration_20261201_090000_directory_sessions.down,
		name: "20261201_090000_directory_sessions",
	},
	{
		up: migration_20261219_122135_site_pages.up,
		down: migration_20261219_122135_site_pages.down,
		name: "20261219_122135_site_pages",
	},
	{
		up: migration_20261219_131930_site_pages_menu.up,
		down: migration_20261219_131930_site_pages_menu.down,
		name: "20261219_131930_site_pages_menu",
	},
	{
		up: migration_20261222_090000_site_pages_text.up,
		down: migration_20261222_090000_site_pages_text.down,
		name: "20261222_090000_site_pages_text",
	},
];
