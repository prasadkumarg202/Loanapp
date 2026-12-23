import { migrate, resetDatabase } from "../migrator";
import { seed } from "../seed";
import { ownerUrl } from "./env";
const url = ownerUrl();
await resetDatabase(url);
await migrate(url);
await seed(url);
