import { describe, expect, it } from 'vitest'
import {
  type LocalConfigFiles,
  readLocalConfig,
  RepositoryLocalConfigFiles,
} from './local-config.ts'

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    server: {
      type: 'object',
      additionalProperties: false,
      properties: { host: { type: 'string' }, port: { type: 'string' } },
    },
  },
}

function files(
  overrides: string | undefined,
  defaults = '{}',
  schema = JSON.stringify(SCHEMA),
): LocalConfigFiles {
  return {
    readDefaults: () => defaults,
    readOverrides: () => overrides,
    readSchema: () => schema,
  }
}

describe('readLocalConfig', () => {
  it('uses the defaults where nothing overrides them', () => {
    expect(readLocalConfig(files('{}', '{ "name": "default" }'))).toEqual({
      status: 'valid',
      settings: { name: 'default' },
    })
  })

  it('prefers an override', () => {
    const config = readLocalConfig(
      files('{ "name": "mine" }', '{ "name": "default" }'),
    )

    expect(config).toEqual({ status: 'valid', settings: { name: 'mine' } })
  })

  it('merges nested settings, key by key', () => {
    const config = readLocalConfig(
      files(
        '{ "server": { "port": "2" } }',
        '{ "server": { "host": "a", "port": "1" } }',
      ),
    )

    expect(config).toEqual({
      status: 'valid',
      settings: { server: { host: 'a', port: '2' } },
    })
  })

  it('says when the contributor has no file', () => {
    expect(readLocalConfig(files(undefined))).toEqual({ status: 'missing' })
  })

  it('names a field that the merged settings get wrong', () => {
    expect(readLocalConfig(files('{ "name": 1, "color": "red" }'))).toEqual({
      status: 'invalid',
      issues: ['name must be a string', "color isn't a known setting"],
    })
  })

  it('names a nested field when an override replaces its object', () => {
    const config = readLocalConfig(
      files('{ "server": "a" }', '{ "server": { "host": "b" } }'),
    )

    expect(config).toEqual({
      status: 'invalid',
      issues: ['server must be an object'],
    })
  })

  it('sees a key named __proto__, rather than losing it in the merge', () => {
    expect(readLocalConfig(files('{ "__proto__": { "a": "b" } }'))).toEqual({
      status: 'invalid',
      issues: ["__proto__ isn't a known setting"],
    })
  })

  it('names the file that is not JSON', () => {
    const config = readLocalConfig(files('{ "name": '))

    expect(config.status).toBe('invalid')
    expect(config).toHaveProperty(
      'issues.0',
      expect.stringContaining("config/local.json can't be read: "),
    )
  })

  it.each([['[]'], ['"name"'], ['1'], ['null']])(
    'refuses %s, which is not an object',
    (overrides) => {
      expect(readLocalConfig(files(overrides))).toEqual({
        status: 'invalid',
        issues: ["config/local.json can't be read: it must hold a JSON object"],
      })
    },
  )

  it('names a committed file that is not JSON', () => {
    const config = readLocalConfig(files('{}', 'not JSON'))

    expect(config).toHaveProperty(
      'issues.0',
      expect.stringContaining("config/local.defaults.json can't be read: "),
    )
  })
})

describe('the committed files', () => {
  const repository = new RepositoryLocalConfigFiles()

  // Stands in for the contributor's own file, which these tests mustn't depend
  // on. It's what `just repo-wire` creates.
  const withNewOverrides: LocalConfigFiles = {
    readDefaults: () => repository.readDefaults(),
    readOverrides: () => '{ "$schema": "./local.schema.json" }',
    readSchema: () => repository.readSchema(),
  }

  it('are valid, with what repo-wire creates', () => {
    expect(readLocalConfig(withNewOverrides)).toEqual({
      status: 'valid',
      settings: { $schema: './local.schema.json' },
    })
  })

  it('use only what the validator supports, and forbid unknown settings', () => {
    const config = readLocalConfig({
      ...withNewOverrides,
      readOverrides: () => '{ "no-such-setting": true }',
    })

    expect(config).toEqual({
      status: 'invalid',
      issues: ["no-such-setting isn't a known setting"],
    })
  })
})
