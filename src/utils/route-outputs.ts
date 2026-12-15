// Which of a route's declared outputs a request will create.
//
// An output declaration in `routes.output_assets` may carry
// `when: {field: value | [values]}` naming top-level JSON request-body fields.
// Every field must match (AND); a list matches any of its values. A field the
// caller leaves out is read from the request schema's `default`, and with no
// default the output is off. `optional` only means "may be absent depending on
// the run's results". `embedded_in` names the output this one goes into while
// that output is on; otherwise it comes back on its own.
//
// Shared by the backend (spec validation, post-run checks, property `when`)
// and the frontend (the run form's "Saves" list). ouro-py's
// `ouro.utils.route_outputs` ports the matching rules; keep them in step.

import {
  ASSET_LINEAGE_ROLES,
  isAssetLineageRole,
  normalizeAssetLineageRole,
  type AssetLineageRole,
} from "./lineage";

export type RouteOutputWhenValue = string | number | boolean;
export type RouteOutputWhenSpec = Record<
  string,
  RouteOutputWhenValue | RouteOutputWhenValue[]
>;

export type ResolvedRouteOutput = {
  name: string;
  asset_type: string | null;
  primary: boolean;
  /** May be absent depending on results, even when active. */
  optional: boolean;
  when: RouteOutputWhenSpec | null;
  embedded_in: string | null;
  /**
   * Declared lineage role (`version` is read as `variant`); see lineage.ts
   * for what an undeclared one takes.
   */
  role: AssetLineageRole | null;
  /** The request switches this output on (always true without `when`). */
  active: boolean;
  /** Active and going into its active `embedded_in` parent. */
  embedded: boolean;
};

type JsonSchema = Record<string, any>;

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isScalar(value: unknown): value is RouteOutputWhenValue {
  return (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

/**
 * The application/json schema of an OpenAPI requestBody, preferring an
 * object variant when the body is wrapped in anyOf/oneOf/allOf. Null when
 * there is nothing to inspect.
 */
export function getRequestBodyJsonSchema(
  requestBody: unknown
): JsonSchema | null {
  if (!isPlainObject(requestBody)) return null;
  const content = requestBody.content;
  if (!isPlainObject(content)) return null;
  const media = content["application/json"];
  if (!isPlainObject(media)) return null;
  let schema: any = media.schema;
  if (!isPlainObject(schema)) return null;

  const composed = schema.anyOf || schema.oneOf || schema.allOf;
  if (Array.isArray(composed) && !isPlainObject(schema.properties)) {
    schema =
      composed.find(
        (item: unknown) => isPlainObject(item) && isPlainObject(item.properties)
      ) || composed[0];
  }
  return isPlainObject(schema) ? schema : null;
}

/** One top-level property schema of a JSON request body, or null. */
export function getRequestBodyProperty(
  requestBody: unknown,
  name: string
): JsonSchema | null {
  const schema = getRequestBodyJsonSchema(requestBody);
  if (!isPlainObject(schema?.properties)) return null;
  const property = schema.properties[name];
  return isPlainObject(property) ? property : null;
}

/** The property itself plus every anyOf/oneOf/allOf variant, flattened. */
function propertyVariants(property: JsonSchema): JsonSchema[] {
  const composed = [
    ...(Array.isArray(property.anyOf) ? property.anyOf : []),
    ...(Array.isArray(property.oneOf) ? property.oneOf : []),
    ...(Array.isArray(property.allOf) ? property.allOf : []),
  ].filter(isPlainObject);
  if (composed.length === 0) return [property];
  return composed.flatMap(propertyVariants);
}

function variantAccepts(variant: JsonSchema, value: RouteOutputWhenValue) {
  if (Array.isArray(variant.enum)) return variant.enum.includes(value);
  if ("const" in variant) return variant.const === value;
  const types = Array.isArray(variant.type)
    ? variant.type
    : typeof variant.type === "string"
      ? [variant.type]
      : null;
  // An untyped variant ({} or an unresolved $ref) can't be checked.
  if (!types) return true;
  return types.some((type: string) => {
    if (type === "boolean") return typeof value === "boolean";
    if (type === "string") return typeof value === "string";
    if (type === "number") return typeof value === "number";
    if (type === "integer") return Number.isInteger(value);
    return false;
  });
}

function describeAllowed(property: JsonSchema): string {
  const parts = propertyVariants(property).flatMap((variant) => {
    if (Array.isArray(variant.enum)) {
      return variant.enum
        .filter((v: unknown) => v !== null)
        .map((v: unknown) => JSON.stringify(v));
    }
    if ("const" in variant) return [JSON.stringify(variant.const)];
    const types = Array.isArray(variant.type) ? variant.type : [variant.type];
    return types.filter((t: unknown) => typeof t === "string" && t !== "null");
  });
  return Array.from(new Set(parts)).join(" | ") || "any";
}

function whenValues(
  expected: RouteOutputWhenValue | RouteOutputWhenValue[]
): RouteOutputWhenValue[] {
  return Array.isArray(expected) ? expected : [expected];
}

/**
 * Problems with one `when` (request-body field → value or values), checked
 * against the route's request body schema; empty when valid. Messages read
 * after "when", e.g. `field "x" is not a request body property`. Output and
 * property declarations both take `when`, so both check it here.
 */
export function validateRouteWhen(
  when: unknown,
  requestBody: unknown
): string[] {
  if (!isPlainObject(when) || Object.keys(when).length === 0) {
    return ["must be an object of request fields"];
  }
  const schema = getRequestBodyJsonSchema(requestBody);
  const properties = isPlainObject(schema?.properties)
    ? (schema!.properties as Record<string, unknown>)
    : null;
  if (!properties) {
    return ["needs a JSON request body with properties to check"];
  }

  const errors: string[] = [];
  for (const [field, expected] of Object.entries(when)) {
    const property = properties[field];
    if (!isPlainObject(property)) {
      const available = Object.keys(properties).join(", ") || "(none)";
      errors.push(
        `field "${field}" is not a request body property (available: ${available})`
      );
      continue;
    }
    const values = Array.isArray(expected) ? expected : [expected];
    if (values.length === 0 || !values.every(isScalar)) {
      errors.push(
        `"${field}" must be a string, number or boolean, or a non-empty list of them`
      );
      continue;
    }
    const variants = propertyVariants(property);
    const bad = values.filter(
      (value) => !variants.some((variant) => variantAccepts(variant, value))
    );
    if (bad.length > 0) {
      errors.push(
        `"${field}" value ${bad
          .map((value) => JSON.stringify(value))
          .join(", ")} does not fit the property (allowed: ${describeAllowed(property)})`
      );
    }
  }
  return errors;
}

/**
 * Problems with a route's output declarations, checked against its request
 * body schema; empty when valid. `when` must name request fields with values
 * they can take, and `embedded_in` must name another output that is a post
 * and isn't embedded itself.
 */
export function validateRouteOutputs(
  outputAssets: unknown,
  requestBody: unknown
): string[] {
  if (!isPlainObject(outputAssets)) return [];
  const errors: string[] = [];

  for (const [name, declaration] of Object.entries(outputAssets)) {
    if (!isPlainObject(declaration)) continue;
    const label = `output "${name}"`;

    if (declaration.when != null) {
      for (const problem of validateRouteWhen(declaration.when, requestBody)) {
        errors.push(`${label}: when ${problem}`);
      }
    }

    if (
      declaration.role != null &&
      !isAssetLineageRole(normalizeAssetLineageRole(declaration.role))
    ) {
      errors.push(
        `${label}: role must be one of ${ASSET_LINEAGE_ROLES.join(", ")}`
      );
    }

    const parentName = declaration.embedded_in;
    if (parentName == null) continue;
    const parent =
      typeof parentName === "string" ? outputAssets[parentName] : undefined;
    if (typeof parentName !== "string" || parentName === name) {
      errors.push(`${label}: embedded_in must name another output`);
    } else if (!isPlainObject(parent)) {
      errors.push(
        `${label}: embedded_in "${parentName}" is not an output of this route`
      );
    } else if (parent.asset_type !== "post") {
      errors.push(
        `${label}: embedded_in "${parentName}" must be a post output, not ${parent.asset_type ?? "untyped"}`
      );
    } else if (parent.embedded_in != null) {
      errors.push(
        `${label}: embedded_in "${parentName}" is itself embedded; embed in the outer post`
      );
    }
  }
  return errors;
}

function sameValue(actual: unknown, expected: RouteOutputWhenValue): boolean {
  if (actual === expected) return true;
  // Form inputs can hand numbers over as strings.
  if (
    typeof expected === "number" &&
    typeof actual === "string" &&
    actual.trim() !== ""
  ) {
    return Number(actual) === expected;
  }
  return false;
}

/**
 * Whether a request body switches on an output with this `when`. A missing
 * or empty `when` always matches.
 */
export function routeOutputWhenMatches(
  when: unknown,
  body: unknown,
  requestBody?: unknown
): boolean {
  if (!isPlainObject(when)) return true;
  const values = isPlainObject(body) ? body : {};
  return Object.entries(when).every(([field, expected]) => {
    let actual = values[field];
    if (actual === undefined) {
      actual = getRequestBodyProperty(requestBody, field)?.default;
    }
    if (actual === undefined || actual === null) return false;
    return whenValues(expected as any).some((value) => sameValue(actual, value));
  });
}

/** Short human-readable condition, e.g. `include_dataset is true`. */
export function describeRouteOutputWhen(when: unknown): string | null {
  if (!isPlainObject(when)) return null;
  const parts = Object.entries(when).map(([field, expected]) => {
    const values = whenValues(expected as any).map((value) => String(value));
    return values.length === 1
      ? `${field} is ${values[0]}`
      : `${field} is ${values.slice(0, -1).join(", ")} or ${values[values.length - 1]}`;
  });
  return parts.length > 0 ? parts.join(" and ") : null;
}

/**
 * Every declared output with whether this request body switches it on.
 * Pass `body` as undefined to describe the route without a request (every
 * conditional output then follows its schema defaults).
 */
export function resolveRouteOutputs(
  outputAssets: unknown,
  requestBody: unknown,
  body: unknown
): ResolvedRouteOutput[] {
  if (!isPlainObject(outputAssets)) return [];
  const entries = Object.entries(outputAssets).filter(([, declaration]) =>
    isPlainObject(declaration)
  ) as [string, Record<string, any>][];

  const active = new Map<string, boolean>();
  for (const [name, declaration] of entries) {
    active.set(
      name,
      routeOutputWhenMatches(declaration.when, body, requestBody)
    );
  }

  return entries.map(([name, declaration]) => {
    const role = normalizeAssetLineageRole(declaration.role);
    const parent =
      typeof declaration.embedded_in === "string" && declaration.embedded_in
        ? declaration.embedded_in
        : null;
    const isActive = active.get(name) ?? true;
    return {
      name,
      asset_type:
        typeof declaration.asset_type === "string"
          ? declaration.asset_type
          : null,
      primary: declaration.primary === true,
      optional: declaration.optional === true,
      when: isPlainObject(declaration.when)
        ? (declaration.when as RouteOutputWhenSpec)
        : null,
      embedded_in: parent,
      role: isAssetLineageRole(role) ? role : null,
      active: isActive,
      embedded: isActive && parent != null && active.get(parent) === true,
    };
  });
}
