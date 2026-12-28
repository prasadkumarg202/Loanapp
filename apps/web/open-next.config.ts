import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every page that reads the database is dynamic and private, so no
// incremental cache is configured (nothing user-specific is ever cached).
export default defineCloudflareConfig({});
