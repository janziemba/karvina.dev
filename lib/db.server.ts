import { init } from "@instantdb/admin";
import schema from "../instant.schema";

if (!process.env.INSTANT_APP_ID || !process.env.INSTANT_APP_ADMIN_TOKEN) {
  throw new Error(
    "Missing env vars: INSTANT_APP_ID and INSTANT_APP_ADMIN_TOKEN",
  );
}

const adminDb = init({
  appId: process.env.INSTANT_APP_ID,
  adminToken: process.env.INSTANT_APP_ADMIN_TOKEN,
  schema,
});

export default adminDb;
