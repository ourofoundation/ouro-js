import {
  object,
  string,
  number,
  array,
  literal,
  record,
  type z,
  any,
  optional,
  nullable,
  union,
  uuid,
  boolean as zodBoolean,
  enum as zodEnum,
  type ZodType,
} from "zod";

import {
  AssetSchema,
  AssetMetadataSchema,
  CreateAssetSchema,
  normalizeAssetConfigForParsing,
} from "./assets";
import { AssetTypeSchema } from "./common";
import {
  KeyedAssetRefsSchema,
  KeyedAssetInputSchema,
  QuestSubmissionAssetDeclarationSchema,
} from "../utils/quest-submission";
import {
  EvaluatorDefinitionShapeSchema,
  EvaluationRunSchema,
} from "./evaluators";

// ── Enums ──────────────────────────────────────────────────────────────

/** closable: one active entry per item per user; continuous: unlimited per item */
const QuestTypeSchema = zodEnum(["closable", "continuous"]);
const QuestStatusSchema = zodEnum(["draft", "open", "closed", "cancelled"]);

const QuestItemStatusSchema = zodEnum([
  "pending",
  "in_progress",
  "done",
  "skipped",
]);

const RewardCurrencySchema = zodEnum(["btc", "usd"]);

const EntryEvalStatusSchema = zodEnum([
  "skipped",
  // Waiting for the quest's owner to start the evaluation
  "pending",
  "running",
  "passed",
  "failed",
  "errored",
]);

const EntryStatusSchema = zodEnum(["submitted", "accepted", "rejected"]);

/** When an item's evaluator runs: on submit, or when the quest's owner starts it */
const EvalTriggerSchema = zodEnum(["submit", "owner"]);

/** desc = higher scores rank first; asc = lower scores rank first */
const LeaderboardOrderSchema = zodEnum(["desc", "asc"]);

// ── Content (TipTap) ───────────────────────────────────────────────────
// Posts/quests share the same rich description shape: { json, text }.
// We mirror it locally here so the quest schema doesn't depend on posts.

const TipTapNode: ZodType<any> = object({
  type: string(),
  content: optional(array(any())),
  attrs: optional(record(string(), any())),
  marks: optional(array(any())),
  text: optional(string()),
});

const ContentSchema = object({
  json: object({
    type: literal("doc"),
    content: array(TipTapNode),
  }),
  text: string(),
});

// ── Quest items ────────────────────────────────────────────────────────

const QuestItemBaseSchema = object({
  id: uuid(),
  quest_id: uuid(),
  // Short task name shown in lists and labels
  name: string(),
  // Optional longer brief; an empty doc when there are no details
  description: ContentSchema,
  status: QuestItemStatusSchema.default("pending"),
  auto_skipped: optional(nullable(string().or(any()))),
  status_before_auto_skip: optional(nullable(QuestItemStatusSchema)),
  sort_order: number().default(0),
  type: string().default("task"),
  created_by: uuid(),
  assignee_id: optional(nullable(uuid())),
  expected_asset_type: optional(nullable(AssetTypeSchema)),
  reward_xp: number().int().nonnegative().default(0),
  reward_currency: RewardCurrencySchema.default("btc"),
  reward_amount: number().int().nonnegative().default(0),
  child_quest_id: optional(nullable(uuid())),
  // How entries are scored. Each change to an item's evaluator is a new one.
  evaluator_id: optional(nullable(uuid())),
  evaluator: optional(nullable(EvaluatorDefinitionShapeSchema)),
  // The evaluator in its one-route form, set when it is a single route call
  eval_route_id: optional(nullable(uuid())),
  eval_score_path: optional(nullable(string())),
  eval_categories_path: optional(nullable(string())),
  eval_pass_min: optional(nullable(number())),
  eval_pass_max: optional(nullable(number())),
  leaderboard_enabled: optional(zodBoolean()).default(false),
  leaderboard_order: optional(LeaderboardOrderSchema).default("desc"),
  submission_assets: optional(
    nullable(record(string(), QuestSubmissionAssetDeclarationSchema)),
  ),
  eval_static_inputs: optional(nullable(KeyedAssetRefsSchema)),
  // When the evaluator runs: on submit, or when the quest's owner starts it
  eval_trigger: optional(EvalTriggerSchema),
  notes: optional(nullable(string())),
  contributor_keys: optional(
    nullable(
      array(
        object({
          key: string(),
          label: optional(nullable(string())),
          required: zodBoolean().default(true),
          filters: object({
            assetType: optional(string()),
            fileType: optional(string()),
            extensions: optional(array(string())),
            hasConstraints: zodBoolean().default(false),
          }),
        }),
      ),
    ),
  ),
  created_at: string(),
  updated_at: string(),
});

const QuestItemSchema = QuestItemBaseSchema;

/**
 * Shape used by `POST /quests/create` (inline items) and
 * `POST /quests/:id/items` (batch add). The controller fills in
 * `quest_id`, `created_by`, and lifecycle-derived fields
 * (`auto_skipped`, `status_before_auto_skip`).
 *
 * Items have a short `name` and an optional `description` (markdown or
 * TipTap Content). Without a name the backend derives one from the
 * description, so one of the two is required. A bare string is lifted into
 * `{ description }` by the `union` below.
 */
const CreateQuestItemObjectSchema = object({
  name: optional(
    string()
      .trim()
      .min(1, { message: "Item name cannot be empty" })
      .max(200, { message: "Item name must be at most 200 characters" }),
  ),
  description: optional(nullable(union([string(), ContentSchema]))),
  type: optional(string()).default("task"),
  sort_order: optional(number().int()),
  assignee_id: optional(nullable(uuid())),
  expected_asset_type: optional(nullable(AssetTypeSchema)),
  reward_xp: optional(number().int().nonnegative()).default(0),
  reward_currency: optional(RewardCurrencySchema).default("btc"),
  // Amount is in minor units of `reward_currency`: sats for BTC, cents
  // for USD. Both fit in JS numbers comfortably for our reward sizes;
  // the underlying column is `bigint`.
  reward_amount: optional(number().int().nonnegative()).default(0),
  child_quest_id: optional(nullable(uuid())),
  // How entries are scored: steps that run existing routes, then gates and a
  // score formula over their responses. null removes the item's evaluator.
  evaluator: optional(nullable(EvaluatorDefinitionShapeSchema)),
  // Shorthand for an evaluator that is one route call. Ignored when
  // `evaluator` is given.
  eval_route_id: optional(nullable(uuid())),
  eval_score_path: optional(nullable(string())),
  eval_categories_path: optional(nullable(string())),
  eval_pass_min: optional(nullable(number())),
  eval_pass_max: optional(nullable(number())),
  leaderboard_enabled: optional(zodBoolean()).default(false),
  leaderboard_order: optional(LeaderboardOrderSchema).default("desc"),
  submission_assets: optional(
    nullable(record(string(), QuestSubmissionAssetDeclarationSchema)),
  ),
  eval_static_inputs: optional(nullable(KeyedAssetRefsSchema)),
  // When the evaluator runs: on submit, or when the quest's owner starts it
  eval_trigger: optional(EvalTriggerSchema),
  notes: optional(nullable(string())),
});

const CreateQuestItemSchema = union([
  string()
    .min(1, { message: "Item description cannot be empty" })
    .transform((description) =>
      CreateQuestItemObjectSchema.parse({ description })
    ),
  CreateQuestItemObjectSchema.refine(
    (item) =>
      Boolean(item.name) ||
      (typeof item.description === "string"
        ? item.description.trim().length > 0
        : Boolean(item.description?.text?.trim() || item.description?.json)),
    { message: "Item name is required", path: ["name"] },
  ),
]);

// ── Quest ──────────────────────────────────────────────────────────────

const QuestSpecificsSchema = object({
  type: QuestTypeSchema.default("closable"),
  status: QuestStatusSchema.default("open"),
  max_xp_per_contributor: optional(nullable(number().int().nonnegative())),
  closed_at: optional(nullable(string())),
  // An open call looks for people rather than work: its entries are
  // applications, read only by the applicant and the quest's admins.
  open_call: optional(zodBoolean()),
});

const QuestSchema = AssetSchema.extend({
  asset_type: literal("quest").default("quest"),
  metadata: optional(nullable(AssetMetadataSchema.partial())),
  // List and detail both nest specifics under `quest`. Detail also hoists
  // full items to the top level. Progress (counts + bar segments) is always
  // top-level `progress` on list and detail responses.
  quest: optional(QuestSpecificsSchema.partial()),
  items: optional(array(QuestItemSchema.partial())),
  progress: optional(
    object({
      total: number(),
      resolved: number(),
      remaining: number(),
      // Lightweight per-item segments for progress bars (list + detail).
      items: optional(
        array(
          object({
            id: string(),
            status: QuestItemStatusSchema,
            waiting_on: optional(nullable(string())),
            waiting_until: optional(nullable(string())),
            waiting_check_every: optional(nullable(string())),
          }).partial()
        )
      ),
    })
  ),
});

/**
 * Schema used by the backend controller and SDK clients to validate /
 * default the body of `POST /quests/create`. Mirrors how
 * `CreatePostSchema` defaults `org_id`/`team_id` so non-frontend callers
 * don't have to know about `GLOBAL_ORG_ID`.
 *
 * The `items` field accepts either plain strings, TipTap Content objects, or
 * full item objects — the backend `createQuestItems`/`createQuest` paths
 * already handle both shapes, and `CreateQuestItemSchema` normalizes strings
 * into `{ description }`.
 */
const CreateQuestSchema = CreateAssetSchema.extend({
  asset_type: literal("quest").default("quest"),
  name: optional(nullable(string())).default(null),
  description: optional(nullable(ContentSchema)),
  type: QuestTypeSchema.default("closable"),
  status: QuestStatusSchema.default("open"),
  max_xp_per_contributor: optional(nullable(number().int().nonnegative())),
  open_call: optional(zodBoolean()),
  items: optional(array(CreateQuestItemSchema)).default([]),
}).transform((value) => normalizeAssetConfigForParsing(value));

const UpdateQuestSchema = QuestSchema.partial()
  .omit({
    user_id: true,
    id: true,
    created_at: true,
    last_updated: true,
    organization: true,
    user: true,
    team: true,
    slug: true,
    items: true,
    progress: true,
    is_pinned_in_team: true,
  })
  .extend({
    asset_type: literal("quest").default("quest"),
    last_updated: string().default(() => new Date().toISOString()),
  })
  .transform((value) => normalizeAssetConfigForParsing(value));

const UpdateQuestItemSchema = CreateQuestItemObjectSchema.partial().extend({
  status: optional(QuestItemStatusSchema),
});

// ── Entries ────────────────────────────────────────────────────────────

const EntrySchema = object({
  id: uuid(),
  quest_id: uuid(),
  user_id: uuid(),
  item_id: optional(nullable(uuid())),
  asset_id: optional(nullable(uuid())),
  asset_type: optional(nullable(AssetTypeSchema)),
  assets: optional(nullable(KeyedAssetRefsSchema)),
  description: optional(nullable(ContentSchema)),
  review: optional(nullable(ContentSchema)),
  status: EntryStatusSchema,
  reviewer_id: optional(nullable(uuid())),
  reviewed_at: optional(nullable(string())),
  eval_run_id: optional(nullable(uuid())),
  // The entry's latest evaluation run, with each step's route run
  eval_run: optional(nullable(EvaluationRunSchema.partial())),
  eval_score: optional(nullable(number())),
  eval_category_scores: optional(nullable(record(string(), number()))),
  eval_status: optional(nullable(EntryEvalStatusSchema)),
  created_at: string(),
  updated_at: string(),
});

const CreateEntrySchema = object({
  item_id: uuid(),
  assets: optional(nullable(KeyedAssetInputSchema)),
  description: optional(nullable(union([string(), ContentSchema]))),
});

const ReviewEntrySchema = object({
  status: zodEnum(["accepted", "rejected"]),
  review: optional(nullable(union([string(), ContentSchema]))),
});

// ── Exports ────────────────────────────────────────────────────────────

export {
  KeyedAssetRefsSchema,
  KeyedAssetInputSchema,
  QuestSubmissionAssetDeclarationSchema,
  QuestTypeSchema,
  QuestStatusSchema,
  QuestItemStatusSchema,
  RewardCurrencySchema,
  EntryEvalStatusSchema,
  EntryStatusSchema,
  LeaderboardOrderSchema,
  EvalTriggerSchema,
  QuestSchema,
  QuestItemSchema,
  QuestItemBaseSchema,
  CreateQuestSchema,
  CreateQuestItemSchema,
  CreateQuestItemObjectSchema,
  UpdateQuestSchema,
  UpdateQuestItemSchema,
  EntrySchema,
  CreateEntrySchema,
  ReviewEntrySchema,
};

export type QuestType = z.infer<typeof QuestTypeSchema>;
export type QuestStatus = z.infer<typeof QuestStatusSchema>;
export type QuestItemStatus = z.infer<typeof QuestItemStatusSchema>;
export type RewardCurrency = z.infer<typeof RewardCurrencySchema>;
export type EntryEvalStatus = z.infer<typeof EntryEvalStatusSchema>;
export type EntryStatus = z.infer<typeof EntryStatusSchema>;
export type LeaderboardOrder = z.infer<typeof LeaderboardOrderSchema>;
export type EvalTrigger = z.infer<typeof EvalTriggerSchema>;
export type Quest = z.infer<typeof QuestSchema>;
export type QuestItem = z.infer<typeof QuestItemSchema>;
export type CreateQuest = z.infer<typeof CreateQuestSchema>;
export type CreateQuestItem = z.infer<typeof CreateQuestItemSchema>;
export type UpdateQuest = z.infer<typeof UpdateQuestSchema>;
export type UpdateQuestItem = z.infer<typeof UpdateQuestItemSchema>;
export type Entry = z.infer<typeof EntrySchema>;
export type CreateEntry = z.infer<typeof CreateEntrySchema>;
export type ReviewEntry = z.infer<typeof ReviewEntrySchema>;
