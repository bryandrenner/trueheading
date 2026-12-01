/**
 * Validates a value against the subset of JSON Schema that the repository's
 * schemas use. Add a keyword here when a schema needs one.
 *
 * A library would need installing, and the checks that read environment files
 * have to work before anything is installed. So this imports nothing, and it refuses a keyword it doesn't
 * know, rather than letting a schema appear to enforce something it doesn't.
 */

export type JsonObject = Readonly<Record<string, unknown>>

/** The value types that a schema can name. */
const TYPES = ['object', 'string'] as const

// These describe a schema, and don't affect what it accepts.
const ANNOTATIONS = ['$schema', '$id', 'title', 'description']

const CONSTRAINTS = ['type', 'properties', 'required', 'additionalProperties']

interface JsonSchema {
  readonly type?: (typeof TYPES)[number]
  readonly properties?: Readonly<Record<string, JsonSchema>>
  readonly required?: readonly string[]
  readonly additionalProperties?: false
}

export class UnsupportedSchemaError extends Error {
  constructor(detail: string) {
    super(`The schema uses something the validator doesn't support: ${detail}`)
    this.name = 'UnsupportedSchemaError'
  }
}

/**
 * Returns what's wrong with a value, one line per problem, each naming the field.
 *
 * @throws {UnsupportedSchemaError} if the schema uses an unsupported keyword.
 */
export function validate(value: unknown, schema: JsonObject): string[] {
  return issuesIn(value, parseSchema(schema), '')
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Goes through the whole schema first, so that an unsupported keyword is found
// whatever the value holds.
function parseSchema(schema: JsonObject): JsonSchema {
  for (const keyword of Object.keys(schema)) {
    if (!ANNOTATIONS.includes(keyword) && !CONSTRAINTS.includes(keyword)) {
      throw new UnsupportedSchemaError(keyword)
    }
  }

  const { type, properties, required, additionalProperties } = schema
  if (type !== undefined && !TYPES.some((name) => name === type)) {
    throw new UnsupportedSchemaError(`type ${JSON.stringify(type)}`)
  }
  if (additionalProperties !== undefined && additionalProperties !== false) {
    throw new UnsupportedSchemaError(
      `additionalProperties ${JSON.stringify(additionalProperties)}`,
    )
  }
  if (properties !== undefined && !isJsonObject(properties)) {
    throw new UnsupportedSchemaError(`properties ${JSON.stringify(properties)}`)
  }

  if (
    required !== undefined &&
    !(
      Array.isArray(required) &&
      required.every((name) => typeof name === 'string')
    )
  ) {
    throw new UnsupportedSchemaError(`required ${JSON.stringify(required)}`)
  }

  for (const property of Object.values(properties ?? {})) {
    if (!isJsonObject(property)) {
      throw new UnsupportedSchemaError(
        `the property schema ${JSON.stringify(property)}`,
      )
    }
    parseSchema(property)
  }
  return schema
}

function issuesIn(value: unknown, schema: JsonSchema, path: string): string[] {
  if (schema.type === 'string' && typeof value !== 'string') {
    return [`${describe(path)} must be a string`]
  }
  if (schema.type === 'object' && !isJsonObject(value)) {
    return [`${describe(path)} must be an object`]
  }
  if (!isJsonObject(value)) {
    return []
  }

  const pathTo = (name: string): string =>
    path === '' ? name : `${path}.${name}`
  const missing = (schema.required ?? [])
    .filter((name) => !Object.hasOwn(value, name))
    .map((name) => `${pathTo(name)} is required`)

  const properties = schema.properties ?? {}
  const present = Object.entries(value).flatMap(([name, property]) => {
    const propertyPath = pathTo(name)
    const propertySchema = Object.hasOwn(properties, name)
      ? properties[name]
      : undefined
    if (propertySchema !== undefined) {
      return issuesIn(property, propertySchema, propertyPath)
    }
    return schema.additionalProperties === false
      ? [`${propertyPath} isn't a known setting`]
      : []
  })
  return [...missing, ...present]
}

function describe(path: string): string {
  return path === '' ? 'The whole value' : path
}
