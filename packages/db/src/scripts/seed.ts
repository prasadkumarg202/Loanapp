import { seed } from "../seed";
import { ownerUrl } from "./env";
await seed(ownerUrl());
