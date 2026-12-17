import assert from "node:assert/strict";
import test from "node:test";
import { ActionAssetRefSchema } from "../dist/schema/services.js";
import { KeyedAssetRefsSchema } from "../dist/schema/quests.js";
import { UpdateAssetSchema } from "../dist/schema/assets.js";

const ref = { asset_id: "01950b30-2f0d-7413-a32d-b00edaded002", asset_type: "post" };

test("the revision used and the asset's current version stay distinct", () => {
  const row = { name: "source", ...ref, asset_version: 3, asset: { version: 4 } };
  const parsed = ActionAssetRefSchema.parse(row);
  assert.equal(parsed.asset_version, 3);
  assert.equal(parsed.asset.version, 4);
  assert.deepEqual(KeyedAssetRefsSchema.parse({ source: row }), {
    source: { ...ref, asset_version: 3 },
  });
  assert.equal(UpdateAssetSchema.parse({ version: 4 }).version, undefined);
});

test("missing and null versions stay unknown, invalid stamps are rejected", () => {
  for (const version of [undefined, null, 2]) {
    const value = { ...ref, asset_version: version };
    assert.deepEqual(KeyedAssetRefsSchema.parse({ data: value }).data, value);
  }
  for (const version of [0, -1, 1.1, "2"]) {
    assert.equal(ActionAssetRefSchema.safeParse({ name: "report", asset_version: version }).success, false);
  }
});

test("unavailable links keep their slot and stamp without an asset ID", () => {
  const slot = {name:"report",asset_id:null,asset_type:"file",asset_version:3,freshness:"unavailable"};
  assert.deepEqual(ActionAssetRefSchema.parse(slot),slot);
  assert.equal(ActionAssetRefSchema.safeParse({...slot, freshness:"fresh"}).success,false);
});
