import assert from "node:assert/strict";
import test from "node:test";

import {
  ASSET_LINEAGE_ROLES,
  ASSET_LINEAGE_ROLE_LABELS,
  CreateFileSchema,
  RouteOutputAssetsSchema,
  UpdateAssetSchema,
  isAssetLineageRole,
  normalizeAssetLineageRole,
  resolveRouteOutputRole,
  resolveRouteOutputs,
  validateRouteOutputs,
} from "../dist/index.js";

test("an output without a source is new, whatever it declares", () => {
  assert.deepEqual(
    resolveRouteOutputRole({ declared: "variant", primary: true, hasInput: false }),
    { role: "new", source: null }
  );
});

test("undeclared outputs take their role from where they land", () => {
  assert.deepEqual(resolveRouteOutputRole({ hasInput: true, primary: true }), {
    role: "result",
    source: "input",
  });
  assert.deepEqual(resolveRouteOutputRole({ hasInput: false, primary: false }), {
    role: "result",
    source: "primary_output",
  });
  assert.deepEqual(resolveRouteOutputRole({ hasInput: true, embedded: true }), {
    role: "supporting",
    source: "embedding_post",
  });
});

test("a declared role wins once there is a source", () => {
  assert.deepEqual(
    resolveRouteOutputRole({ declared: "variant", hasInput: true, primary: true }),
    { role: "variant", source: "input" }
  );
  assert.deepEqual(
    resolveRouteOutputRole({ declared: "bogus", hasInput: true }),
    { role: "result", source: "input" }
  );
});

test("role is validated and resolved on declarations", () => {
  const outputs = {
    cif: { asset_type: "file", primary: true, role: "variant" },
    traj: { asset_type: "file", role: "supporting" },
    other: { asset_type: "file" },
  };
  assert.deepEqual(validateRouteOutputs(outputs, null), []);
  assert.deepEqual(
    resolveRouteOutputs(outputs, null, undefined).map((o) => o.role),
    ["variant", "supporting", null]
  );
  assert.match(
    validateRouteOutputs({ x: { asset_type: "file", role: "derived" } }, null)[0],
    /output "x": role must be one of new, variant, result, supporting/
  );
  assert.equal(RouteOutputAssetsSchema.safeParse({ x: { asset_type: "file", role: "derived" } }).success, false);
  assert.equal(RouteOutputAssetsSchema.safeParse(outputs).success, true);
});

test("roles list", () => {
  assert.deepEqual([...ASSET_LINEAGE_ROLES], ["new", "variant", "result", "supporting"]);
  assert.equal(isAssetLineageRole("result"), true);
  assert.equal(isAssetLineageRole("variant"), true);
  assert.equal(isAssetLineageRole("parent"), false);
  assert.equal(ASSET_LINEAGE_ROLE_LABELS.variant, "Variant");
});

test("version is the older name for variant", () => {
  // not a role itself: nothing is stored or returned under it
  assert.equal(isAssetLineageRole("version"), false);
  assert.equal(normalizeAssetLineageRole("version"), "variant");
  assert.equal(normalizeAssetLineageRole("variant"), "variant");
  assert.equal(normalizeAssetLineageRole("result"), "result");
  assert.equal(normalizeAssetLineageRole("bogus"), "bogus");
  assert.equal(normalizeAssetLineageRole(undefined), undefined);
  assert.equal(normalizeAssetLineageRole(null), null);

  // a route spec that still declares it
  assert.deepEqual(
    resolveRouteOutputRole({ declared: "version", hasInput: true, primary: true }),
    { role: "variant", source: "input" }
  );
  const outputs = {
    cif: { asset_type: "file", primary: true, role: "version" },
    traj: { asset_type: "file", role: null },
  };
  assert.deepEqual(validateRouteOutputs(outputs, null), []);
  assert.deepEqual(
    resolveRouteOutputs(outputs, null, undefined).map((o) => o.role),
    ["variant", null]
  );
  const parsed = RouteOutputAssetsSchema.parse(outputs);
  assert.equal(parsed.cif.role, "variant");
  assert.equal(parsed.traj.role, null);
});

test("lineage_role on an asset takes the older name and parses as variant", () => {
  assert.equal(UpdateAssetSchema.parse({ lineage_role: "version" }).lineage_role, "variant");
  assert.equal(UpdateAssetSchema.parse({ lineage_role: "variant" }).lineage_role, "variant");
  assert.equal(UpdateAssetSchema.parse({ lineage_role: "result" }).lineage_role, "result");
  assert.equal("lineage_role" in UpdateAssetSchema.parse({ name: "x" }), false);
  assert.equal(UpdateAssetSchema.safeParse({ lineage_role: "derived" }).success, false);
  assert.equal(UpdateAssetSchema.safeParse({ lineage_role: null }).success, false);

  const file = CreateFileSchema.parse({
    name: "relaxed.cif",
    asset_type: "file",
    lineage_role: "version",
    metadata: { id: "019f0000-0000-7000-8000-000000000001", name: "relaxed.cif", path: "a/relaxed.cif", bucket: "files", size: 1, type: "chemical/x-cif", extension: "cif" },
  });
  assert.equal(file.lineage_role, "variant");
});
