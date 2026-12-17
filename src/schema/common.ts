import {
  object,
  string,
  uuid,
  number,
  array,
  enum as zodEnum,
  type z,
  any,
  nullable,
  optional,
  record
} from "zod";

/** Version used by a dependency. Older links have no known revision. */
export const AssetVersionSchema = optional(nullable(number().int().positive()));

const AssetTypeSchema = zodEnum([
  "user",
  "organization",
  "team",
  "dataset",
  "file",
  "service",
  "route",
  "post",
  "quest",
  "comment",
  "conversation",
]);

const VisibilitySchema = zodEnum([
  "public",
  "private",
  "organization",
  "monetized",
  "inherit",
]);

const RoleSchema = zodEnum(["admin", "read", "write", "none"]);

const MonetizationSchema = zodEnum(["none", "pay-to-unlock", "pay-per-use"]);

const PriceCurrencySchema = zodEnum(["usd", "btc"]);

const EmbeddingSchema = object({
  id: string(),
  user_id: string(),
  org_id: optional(nullable(string())),
  embedding: array(number()),
  content: string(),
  asset_type: AssetTypeSchema,
  asset_id: string(),
  metadata: optional(nullable(record(string(), any()))),
  created_at: string(),
  last_updated: string(),
});

const ConnectionTypeSchema = zodEnum([
  "comment",
  "reference",
  "mention",
  "action",
  "component",
  "link",
  "completion",
  "evaluation",
]);

const ConnectionSchema = object({
  id: uuid(),
  user_id: uuid(),
  type: ConnectionTypeSchema,
  action_id: optional(nullable(uuid())),
  source_id: uuid(),
  target_id: uuid(),
  source_asset_type: AssetTypeSchema,
  target_asset_type: AssetTypeSchema,
  created_at: string(),
  last_updated: string(),
});

const PurchaseAssetSchema = object({
  assetId: uuid(),
  method: zodEnum(["checkout", "api"]),
  assetType: AssetTypeSchema,
});

const PermissionSchema = object({
  id: uuid(),
  role: RoleSchema,
  user: object({
    user_id: uuid(),
  }),
  user_id: nullable(uuid()),
  org_id: nullable(uuid()),
  asset_type: AssetTypeSchema,
  asset_id: uuid(),
  created_at: string(),
  last_updated: string(),
});

// Mirrors the DB `status` enum, shared by actions.status and assets.state.
// "cancelled" is a final action status (stopped on request, not a failure);
// no asset takes it.
const StatusSchema = zodEnum([
  "queued",
  "in-progress",
  "timed-out",
  "success",
  "error",
  "cancelled",
]);

const SourceSchema = zodEnum(["web", "api"]);

const HttpMethodSchema = zodEnum(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export {
  RoleSchema,
  VisibilitySchema,
  MonetizationSchema,
  PriceCurrencySchema,
  ConnectionSchema,
  EmbeddingSchema,
  AssetTypeSchema,
  PurchaseAssetSchema,
  PermissionSchema,
  StatusSchema,
  SourceSchema,
  HttpMethodSchema,
};

export type Role = z.infer<typeof RoleSchema>;
export type Connection = z.infer<typeof ConnectionSchema>;
export type Embedding = z.infer<typeof EmbeddingSchema>;
export type Visibility = z.infer<typeof VisibilitySchema>;
export type Monetization = z.infer<typeof MonetizationSchema>;
export type PriceCurrency = z.infer<typeof PriceCurrencySchema>;
export type AssetTypes = z.infer<typeof AssetTypeSchema>;
export type PurchaseAsset = z.infer<typeof PurchaseAssetSchema>;
export type Permission = z.infer<typeof PermissionSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type HttpMethod = z.infer<typeof HttpMethodSchema>;
