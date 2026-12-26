/** The three public HTTP APIs this node talks to. */
export const API_BASE_URL = 'https://api.oxypages.com';
export const DATABASE_BASE_URL = 'https://db.myoxypages.com';
export const FILES_BASE_URL = 'https://files.myoxypages.com';

/** Where the dashboard lives: relative upgrade links in refusals are made absolute against it. */
export const APP_ORIGIN = 'https://app.oxypages.com';

/** Credential type names (must match the classes in /credentials). */
export const API_CREDENTIAL = 'oxyPagesApi';
export const DATABASE_CREDENTIAL = 'oxyPagesDatabaseApi';
export const FILE_STORAGE_CREDENTIAL = 'oxyPagesFileStorageApi';
