import { migrate } from "../migrator";
import { ownerUrl } from "./env";
await migrate(ownerUrl());
