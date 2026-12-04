import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const environmentFile = resolve(backendRoot, ".env");
if (existsSync(environmentFile)) {
    const result = loadDotenv({ path: environmentFile });
    if (result.error) {
        throw new Error(`Unable to load environment file at ${environmentFile}.`, {
            cause: result.error,
        });
    }
    console.log(`Loaded environment from ${environmentFile}`);
}
