/** The JSON-schema subset both providers accept for structured output (no numeric/string constraints, no $ref/oneOf). */
export type PortableJsonSchema = {
  type: "object" | "array" | "string" | "integer" | "number" | "boolean";
  description?: string;
  enum?: readonly string[];
  properties?: Record<string, PortableJsonSchema>;
  required?: readonly string[];
  additionalProperties?: false;
  items?: PortableJsonSchema;
};

const TYPES = new Set(["object", "array", "string", "integer", "number", "boolean"]);
const KEYS = new Set([
  "type",
  "description",
  "enum",
  "properties",
  "required",
  "additionalProperties",
  "items",
]);
const MAX_DEPTH = 32;

/** Returns one error per problem, each starting with the schema path; empty when portable. */
export function checkPortableSchema(schema: unknown): string[] {
  const errors: string[] = [];
  const seen = new Set<unknown>();
  const walk = (node: unknown, path: string, depth: number): void => {
    if (depth > MAX_DEPTH) {
      errors.push(`${path}: deeper than ${MAX_DEPTH}`);
      return;
    }
    if (typeof node !== "object" || node === null || Array.isArray(node)) {
      errors.push(`${path}: not a schema object`);
      return;
    }
    if (seen.has(node)) {
      errors.push(`${path}: cycle`);
      return;
    }
    seen.add(node);
    const n = node as Record<string, unknown>;
    for (const k of Object.keys(n)) if (!KEYS.has(k)) errors.push(`${path}: keyword ${k}`);
    if (typeof n.type !== "string" || !TYPES.has(n.type)) errors.push(`${path}: type`);
    if ("enum" in n && (!Array.isArray(n.enum) || n.enum.length === 0)) {
      errors.push(`${path}: enum`);
    }
    if (n.type === "object" && n.additionalProperties !== false) {
      errors.push(`${path}: additionalProperties must be false`);
    }
    if ("properties" in n) {
      const p = n.properties;
      if (typeof p !== "object" || p === null || Array.isArray(p))
        errors.push(`${path}: properties`);
      else for (const [k, v] of Object.entries(p)) walk(v, `${path}.${k}`, depth + 1);
    }
    if ("items" in n) walk(n.items, `${path}[]`, depth + 1);
    seen.delete(node);
  };
  walk(schema, "$", 0);
  return errors;
}
