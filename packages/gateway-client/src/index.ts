export const LATR_CLIENT_ID_HEADER = "X-Latr-Client-Id";
export const LATR_API_KEY_HEADER = "X-Latr-API-Key";
export const LATR_UPSTREAM_DPOP_HEADER = "X-ATProto-Upstream-DPoP";

export {
  buildDeveloperGatewayHeaders,
  type CreateDeveloperApiKeyRequest,
  type CreateDeveloperApiKeyResponse,
  type CreateDeveloperClientRequest,
  type DeveloperApiKeySummary,
  type DeveloperClientKind,
  type DeveloperClientSummary,
  type DeveloperGatewayCredentials,
  type DeveloperUsageBucket,
  type DeveloperUsageSummary,
} from "./developer";

export {
  bookmarkUpstreamProofPlanForGatewayRequest,
  createBookmarkMigrationRequestBody,
  createBookmarkMigrationRequestInput,
  createBookmarkUpstreamDpopProofPool,
  createSaveUpstreamDpopProofPool,
  createUpstreamDpopProof,
  createUpstreamDpopProofPool,
  pdsXrpcMethodForGatewayRequest,
  primePdsDpopNonce,
  refreshPdsDpopNonce,
  type UpstreamDpopProofOptions,
  type UpstreamProofSpec,
  type LatrBookmarkMigrationInput,
  type LatrBookmarkUpstreamProofPlan,
} from "./upstreamDpop";

export {
  COLLECTION_PREFERENCES,
  LATR_PUBLIC_FALLBACK_OAUTH_SCOPES,
  LATR_PERSONAL_SPACE_TYPE,
  LATR_PERSONAL_SPACE_KEY,
  LATR_PERSONAL_SPACE_OAUTH_SCOPE,
  COLLECTION_BOOKMARK,
  COLLECTION_BOOKMARK_METADATA,
  COLLECTION_SAVED_EXTERNAL,
  COLLECTION_SAVED_ITEM,
  LATR_AUTH_FULL_PERMISSION_SET,
  LATR_BOOKMARK_REPO_OAUTH_SCOPES,
  LATR_MIGRATION_CLEANUP_REPO_OAUTH_SCOPES,
  LATR_READING_STATE_OAUTH_SCOPE,
  LATR_REPO_OAUTH_SCOPES,
  LEGACY_COLLECTION_SAVED_EXTERNAL,
  LEGACY_COLLECTION_SAVED_ITEM,
  isLatrExternalWrapperCollection,
  remapLegacyLatrSubjectUri,
} from "./collections";

export {
  LATR_GATEWAY_MIGRATE_LEXICONS_PATH,
  LATR_GATEWAY_SAVES_PATH,
  type LatrGatewayLexiconMigrationResponse,
  type LatrGatewayRepoRecord,
  type LatrGatewaySavedItemsResponse,
} from "./saves";

export * from "./xrpc";

export { probePdsSpacesSupport, isUnsupportedSpacesResponse } from "./spacesCapability";
