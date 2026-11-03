import { describe, expect, it } from 'vitest'
import {
  knownEnvironments,
  liveConfigPath,
  liveObfuscatedPath,
  loadLiveConfig,
  loadWorkstationConfig,
  missingEnvironmentProblem,
  parseFlatYaml,
  readRepositoryFile,
  workstationConfigPath,
  workstationSecretsPath,
} from './environment-files.ts'

describe('parseFlatYaml', () => {
  it('reads keys and values, skipping comments and blank lines', () => {
    expect(
      parseFlatYaml(
        '# A comment\n\nawsProfile: acme-dev\n  # Another\nstateBucket: a-b.c # why\n',
      ),
    ).toEqual({ awsProfile: 'acme-dev', stateBucket: 'a-b.c' })
  })

  it('reads quoted values whole', () => {
    expect(
      parseFlatYaml(`a: "with # hash"\nb: 'it''s'\nc: '["x@y.z"]'\n`),
    ).toEqual({ a: 'with # hash', b: "it's", c: '["x@y.z"]' })
  })

  it('keeps every value a string, whatever it looks like', () => {
    expect(parseFlatYaml('a: 012345\nb: true\nc: 1.5\n')).toEqual({
      a: '012345',
      b: 'true',
      c: '1.5',
    })
  })

  it('reads Windows line endings', () => {
    expect(parseFlatYaml('a: b\r\nc: d\r\n')).toEqual({ a: 'b', c: 'd' })
  })

  it('reads an empty file as no settings', () => {
    expect(parseFlatYaml('# Nothing yet\n')).toEqual({})
  })

  it.each([
    ['nesting', 'a:\n  b: c\n', 'line 1'],
    ['an indented key', '  a: b\n', 'line 1'],
    ['a list', 'a: b\n- c\n', 'line 2'],
    ['a key with no value', 'a:\n', 'line 1'],
    ['no space after the colon', 'a:b\n', 'line 1'],
    ['a flow mapping', 'a: { b: c }\n', 'line 1'],
    ['a flow list', 'a: [b]\n', 'line 1'],
    ['an anchor', 'a: &b c\n', 'line 1'],
    ['an alias', 'a: *b\n', 'line 1'],
    ['a block scalar', 'a: |\n', 'line 1'],
    ['an unclosed quote', 'a: "b\n', 'line 1'],
    ['escapes in double quotes', 'a: "b\\n"\n', 'line 1'],
    ['a stray single quote', "a: 'b'c'\n", 'line 1'],
    ['a repeated key', 'a: b\na: c\n', 'line 2'],
  ])('refuses %s, naming the line', (_case, text, line) => {
    expect(() => parseFlatYaml(text)).toThrow(line)
  })
})

describe('loadWorkstationConfig', () => {
  const read = (text: string | undefined) => () => text

  it('reads the profile', () => {
    expect(loadWorkstationConfig('dev', read('awsProfile: acme\n'))).toEqual({
      status: 'loaded',
      values: { awsProfile: 'acme' },
    })
  })

  it('names the file, and the example to copy, when it is missing', () => {
    const loaded = loadWorkstationConfig('dev', read(undefined))

    expect(loaded).toEqual({
      status: 'unavailable',
      problem:
        "envs/dev/workstation-config.yaml doesn't exist. Create it from envs/example/workstation-config.yaml.",
    })
  })

  it('names the line it cannot read', () => {
    expect(loadWorkstationConfig('dev', read('a:\n  b: c\n'))).toEqual({
      status: 'unavailable',
      problem: expect.stringContaining('line 1') as string,
    })
  })

  it('names a required field that is missing', () => {
    expect(loadWorkstationConfig('dev', read('# Empty\n'))).toEqual({
      status: 'unavailable',
      problem: 'envs/dev/workstation-config.yaml: awsProfile is required',
    })
  })

  it('names a field it does not know, such as a misspelling', () => {
    expect(
      loadWorkstationConfig('dev', read('awsProfile: a\nregoin: b\n')),
    ).toEqual({
      status: 'unavailable',
      problem: expect.stringContaining("regoin isn't a known") as string,
    })
  })
})

describe('loadLiveConfig', () => {
  const COMPLETE = [
    'stateBucket: a-bucket',
    "awsAccountId: '012345678901'",
    'region: us-east-1',
    'baseDomain: example.com',
  ]

  it('reads every setting, keeping the account ID a string', () => {
    expect(loadLiveConfig('dev', () => COMPLETE.join('\n'))).toEqual({
      status: 'loaded',
      values: {
        stateBucket: 'a-bucket',
        awsAccountId: '012345678901',
        region: 'us-east-1',
        baseDomain: 'example.com',
      },
    })
  })

  it.each(['stateBucket', 'awsAccountId', 'region', 'baseDomain'])(
    'names %s when it is missing',
    (key) => {
      const text = COMPLETE.filter((line) => !line.startsWith(key)).join('\n')

      expect(loadLiveConfig('dev', () => text)).toEqual({
        status: 'unavailable',
        problem: `envs/dev/live-config.yaml: ${key} is required`,
      })
    },
  )

  it('names the file when it is missing', () => {
    expect(loadLiveConfig('prod', () => undefined)).toEqual({
      status: 'unavailable',
      problem: expect.stringContaining('envs/prod/live-config.yaml') as string,
    })
  })
})

describe('missingEnvironmentProblem', () => {
  it('accepts a known environment', () => {
    expect(missingEnvironmentProblem('dev', ['dev'])).toBeUndefined()
  })

  it('names the missing folder, and what exists', () => {
    expect(missingEnvironmentProblem('prod', ['dev', 'staging'])).toBe(
      "There's no envs/prod folder. These exist: dev, staging.",
    )
  })

  it('explains why the example cannot be selected', () => {
    expect(missingEnvironmentProblem('example', ['dev'])).toContain(
      "can't be selected",
    )
  })
})

describe('the real environments', () => {
  it('include dev, but not the example', () => {
    expect(knownEnvironments()).toContain('dev')
    expect(knownEnvironments()).not.toContain('example')
  })

  it.each(knownEnvironments())('%s has a valid live config', (environment) => {
    expect(loadLiveConfig(environment).status).toBe('loaded')
  })
})

describe('the example environment', () => {
  it('has a valid config file of each kind', () => {
    expect(loadWorkstationConfig('example', readRepositoryFile).status).toBe(
      'loaded',
    )
    expect(loadLiveConfig('example', readRepositoryFile).status).toBe('loaded')
  })

  it.each([
    ['the workstation secrets', workstationSecretsPath('example')],
    ['the live obfuscated values', liveObfuscatedPath('example')],
  ])('shows %s in the same form', (_name, path) => {
    const example = parseFlatYaml(readRepositoryFile(path) ?? '')

    expect(Object.keys(example).every((key) => key.startsWith('TF_VAR_'))).toBe(
      true,
    )
    expect(Object.keys(example)).not.toEqual([])
  })

  it('names each path under the environment’s folder', () => {
    expect(workstationConfigPath('dev')).toBe(
      'envs/dev/workstation-config.yaml',
    )
    expect(liveConfigPath('dev')).toBe('envs/dev/live-config.yaml')
  })
})
