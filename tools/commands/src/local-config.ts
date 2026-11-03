/**
 * Reads the local configuration: the committed defaults, overlaid with what this
 * contributor changes, and validated against the schema. See Local settings, in
 * CONTRIBUTING.md.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 */

import { readFileSync } from 'node:fs'
import { isJsonObject, type JsonObject, validate } from './json-schema.ts'

const DEFAULTS_PATH = 'config/local.defaults.json'
const SCHEMA_PATH = 'config/local.schema.json'

/** The one file a contributor edits, which git ignores. */
export const OVERRIDES_PATH = 'config/local.json'

/** The files that hold the local configuration, which tests can replace. */
export interface LocalConfigFiles {
  readDefaults(): string
  /** Returns undefined if the contributor has no such file. */
  readOverrides(): string | undefined
  readSchema(): string
}

export type LocalConfig =
  | { readonly status: 'valid'; readonly settings: JsonObject }
  | { readonly status: 'missing' }
  | { readonly status: 'invalid'; readonly issues: readonly string[] }

export function readLocalConfig(
  files: LocalConfigFiles = new RepositoryLocalConfigFiles(),
): LocalConfig {
  const overrides = files.readOverrides()
  if (overrides === undefined) {
    return { status: 'missing' }
  }

  let settings: JsonObject
  let schema: JsonObject
  try {
    settings = merge(
      parseObject(DEFAULTS_PATH, files.readDefaults()),
      parseObject(OVERRIDES_PATH, overrides),
    )
    schema = parseObject(SCHEMA_PATH, files.readSchema())
  } catch (error) {
    if (error instanceof UnreadableFileError) {
      return { status: 'invalid', issues: [error.message] }
    }
    throw error
  }

  const issues = validate(settings, schema)
  return issues.length === 0
    ? { status: 'valid', settings }
    : { status: 'invalid', issues }
}

export class RepositoryLocalConfigFiles implements LocalConfigFiles {
  readDefaults(): string {
    return readRepositoryFile(DEFAULTS_PATH)
  }

  readOverrides(): string | undefined {
    try {
      return readRepositoryFile(OVERRIDES_PATH)
    } catch (error) {
      if (isFileNotFound(error)) {
        return undefined
      }
      throw error
    }
  }

  readSchema(): string {
    return readRepositoryFile(SCHEMA_PATH)
  }
}

class UnreadableFileError extends Error {
  constructor(path: string, detail: string) {
    super(`${path} can't be read: ${detail}`)
    this.name = 'UnreadableFileError'
  }
}

function parseObject(path: string, text: string): JsonObject {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new UnreadableFileError(path, (error as SyntaxError).message)
  }
  if (!isJsonObject(parsed)) {
    throw new UnreadableFileError(path, 'it must hold a JSON object')
  }
  return parsed
}

// Objects merge, key by key, so that an override can change one nested setting.
// Anything else replaces the default. Object.fromEntries keeps a key named
// __proto__ as an ordinary key, so that validation still sees it.
function merge(defaults: JsonObject, overrides: JsonObject): JsonObject {
  return Object.fromEntries([
    ...Object.entries(defaults),
    ...Object.entries(overrides).map(([key, override]) => {
      const fallback = Object.hasOwn(defaults, key) ? defaults[key] : undefined
      return [
        key,
        isJsonObject(fallback) && isJsonObject(override)
          ? merge(fallback, override)
          : override,
      ]
    }),
  ]) as JsonObject
}

function readRepositoryFile(path: string): string {
  return readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')
}

function isFileNotFound(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}
