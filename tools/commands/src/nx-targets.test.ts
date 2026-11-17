/**
 * Tests of the Nx targets that the commands rely on, by convention.
 */

import { execSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

interface Target {
  executor?: string
  command?: string
  dependsOn?: unknown[]
}

interface NxJson {
  targetDefaults: {
    clean: { command: string }
    'push-image': { command: string }
    'roll-out': { command: string; dependsOn: unknown[] }
  }
  plugins: { options: Record<string, { dependsOn: unknown[] }> }[]
}

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(join(REPOSITORY_ROOT, path), 'utf8'))
}

// Not `**/project.json`, since a .NET build copies the file into `bin/`.
const PROJECTS = new Map(
  ['.', 'apps/*', 'apps/*/infra', 'infra/*', 'libs/*', 'tools/commands']
    .flatMap((pattern) =>
      globSync(`${pattern}/project.json`, { cwd: REPOSITORY_ROOT }),
    )
    .map((path) => {
      const project = readJson(path) as {
        name: string
        targets?: Record<string, Target>
      }
      return [project.name, project.targets ?? {}] as const
    }),
)

const NX_JSON = readJson('nx.json') as NxJson

function target(project: string, name: string): Target {
  const found = PROJECTS.get(project)?.[name]
  if (found === undefined) {
    throw new Error(`${project} has no ${name} target`)
  }
  return found
}

function check(name: string): unknown {
  return { projects: ['commands'], target: name }
}

function checks(...names: string[]): unknown[] {
  return names.map((name) => check(name))
}

describe('each host', () => {
  it.each([
    'api',
    'app-host',
    'identity',
    'identity-spa',
    'public-website',
    'web-client',
    'web-client-spa',
  ])('%s can start alone, and be debugged', (host) => {
    expect(Object.keys(PROJECTS.get(host) ?? {})).toEqual(
      expect.arrayContaining(['start', 'debug']),
    )
  })

  // So that it fails naming the fix, rather than partway through starting.
  it.each([
    ['api', 'start'],
    ['app-host', 'start'],
    ['identity', 'start'],
    ['identity-spa', 'start'],
    ['public-website', 'start'],
    ['public-website', 'debug'],
    ['web-client', 'start'],
    ['web-client-spa', 'start'],
  ])('%s checks everything before its %s', (host, name) => {
    expect(target(host, name).dependsOn).toEqual(
      expect.arrayContaining(
        checks('machine-check', 'repo-check', 'session-check'),
      ),
    )
  })
})

describe('building', () => {
  // So that it fails naming the fix, rather than partway through a build.
  it.each(['api', 'db-migrator', 'identity', 'public-website', 'web-client'])(
    '%s checks the workstation and the session before it packages',
    (host) => {
      expect(target(host, 'package').dependsOn).toEqual(
        expect.arrayContaining(checks('machine-check', 'session-check')),
      )
    },
  )

  it.each(['identity-spa', 'public-website', 'web-client-spa'])(
    'checks the workstation for %s',
    (project) => {
      expect(target(project, 'build').dependsOn).toContainEqual(
        check('machine-check'),
      )
    },
  )

  // So that the image holds the SPA's current build, rather than none, or a stale one.
  it.each([
    ['identity', 'identity-spa'],
    ['web-client', 'web-client-spa'],
  ])('builds the SPA before it packages %s', (host, spa) => {
    expect(target(host, 'package').dependsOn).toContainEqual({
      projects: [spa],
      target: 'build',
    })
  })

  it.each(NX_JSON.plugins.flatMap((_, index) => [index]))(
    'checks the workstation for each inferred .NET target, in entry %i',
    (index) => {
      const options = NX_JSON.plugins[index]?.options
      expect(options?.['restore']?.dependsOn).toContainEqual(
        check('machine-check'),
      )
      expect(options?.['build']?.dependsOn).toContainEqual(
        check('machine-check'),
      )
    },
  )
})

describe('the API client', () => {
  const GENERATE = { projects: ['api-client'], target: 'generate' }

  // So that a change to the API's contract reaches the client, rather than leaving it
  // to pass against the old contract.
  it('generates from what a build of the API writes', () => {
    expect(target('api-client', 'generate').dependsOn).toEqual([
      { projects: ['api'], target: 'build' },
    ])
  })

  // A file that a task writes isn't in the hash of the task after it, unless that task
  // names it as an input, so without this, a stale client could replay a passing result.
  it.each([
    ['api-client', 'generate'],
    ['web-client-spa', GENERATE],
  ])('%s typechecks against a fresh client', (project, dependency) => {
    const typecheck = PROJECTS.get(project)?.['typecheck'] as Target & {
      inputs: unknown[]
    }

    expect(typecheck.dependsOn).toContainEqual(dependency)
    expect(typecheck.inputs).toContainEqual({
      dependentTasksOutputFiles: '**/*.ts',
    })
  })

  it('fails all checks if the committed client is stale', () => {
    const justfile = readFileSync(join(REPOSITORY_ROOT, 'justfile'), 'utf8')

    expect(target('api-client', 'check-generated').dependsOn).toEqual([
      'generate',
    ])
    expect(justfile).toMatch(
      /^verify:.*\n.*\{\{ if ci != "" \{ "[^"]*\bcheck-generated\b/m,
    )
  })
})

describe('testing', () => {
  // A suite in its own project has the real target. The project it tests
  // delegates to it, so that a contributor needn't know where the suite is.
  it.each([
    ['api', 'test', 'api-tests'],
    ['api', 'database-test', 'api-database-tests'],
    ['api', 'image-test', 'api-image-tests'],
    ['app-host', 'cross-host-test', 'app-host-tests'],
    ['database', 'test', 'database-tests'],
    ['db-migrator', 'image-test', 'db-migrator-image-tests'],
    ['email', 'test', 'email-tests'],
    ['email', 'smtp-test', 'email-smtp-tests'],
    ['service-defaults', 'test', 'service-defaults-tests'],
    ['spa-hosting', 'test', 'spa-hosting-tests'],
    ['web-client', 'test', 'web-client-tests'],
    ['web-client', 'image-test', 'web-client-image-tests'],
    ['web-client', 'e2e', 'web-client-e2e'],
  ])('%s has a %s that delegates to %s', (project, name, suite) => {
    expect(target(project, name)).toEqual({
      executor: 'nx:noop',
      dependsOn: [{ projects: [suite], target: name }],
    })
  })

  // So that it fails naming the fix, rather than partway through the suite.
  it.each([
    ['api-database-tests', 'database-test', ['machine-check', 'session-check']],
    ['api-image-tests', 'image-test', ['machine-check', 'session-check']],
    ['email-smtp-tests', 'smtp-test', ['machine-check', 'session-check']],
    [
      'app-host-tests',
      'cross-host-test',
      ['machine-check', 'repo-check', 'session-check'],
    ],
    [
      'db-migrator-image-tests',
      'image-test',
      ['machine-check', 'session-check'],
    ],
    ['public-website', 'image-test', ['machine-check', 'session-check']],
    ['ui', 'story-test', ['machine-check']],
    [
      'web-client-image-tests',
      'image-test',
      ['machine-check', 'session-check'],
    ],
    ['identity-spa', 'component-test', ['machine-check']],
    ['web-client-spa', 'component-test', ['machine-check']],
    ['web-client-spa', 'test', ['machine-check']],
    ['public-website', 'smoke-test', ['machine-check']],
    ['public-website', 'test', ['machine-check']],
    ['web-client-e2e', 'e2e', ['machine-check', 'repo-check', 'session-check']],
  ])('%s runs the checks that its %s needs', (project, name, needed) => {
    expect(target(project, name).dependsOn).toEqual(
      expect.arrayContaining(checks(...needed)),
    )
  })

  // So that a fresh clone gets the browser that these need, rather than failing
  // partway through the suite.
  it('installs the browser before the story tests', () => {
    expect(target('ui', 'story-test').dependsOn).toContain('browsers')
  })

  it.each(['identity-spa', 'web-client-spa'])(
    'installs the browser before the %s component tests',
    (spa) => {
      expect(target(spa, 'component-test').dependsOn).toContainEqual({
        projects: ['ui'],
        target: 'browsers',
      })
    },
  )

  // Each starts the AppHost, and needs its HTTPS development certificate.
  it.each([
    ['app-host-tests', 'cross-host-test'],
    ['web-client-e2e', 'e2e'],
  ])('%s creates the certificate before its %s', (project, name) => {
    expect(target(project, name).dependsOn).toContainEqual({
      projects: ['app-host'],
      target: 'dev-cert',
    })
  })

  // So that it runs the AppHost that it tests, and its browser is there.
  it('builds the AppHost, and installs the browser, before the end-to-end tests', () => {
    expect(target('web-client-e2e', 'e2e').dependsOn).toEqual(
      expect.arrayContaining([
        { projects: ['app-host'], target: 'build' },
        { projects: ['ui'], target: 'browsers' },
      ]),
    )
  })

  // Starting the AppHost through the Aspire CLI stops each other instance of it,
  // including the cross-host tests', so nothing may run beside it.
  it('runs the end-to-end tests alone', () => {
    expect(
      (target('web-client-e2e', 'e2e') as Target & { parallelism?: boolean })
        .parallelism,
    ).toBe(false)
  })

  it('runs the end-to-end tests only with everything else', () => {
    const justfile = readFileSync(join(REPOSITORY_ROOT, 'justfile'), 'utf8')

    expect(justfile).toMatch(/^verify:.*\n.*\{\{ if ci != "" \{ "[^"]*\be2e\b/m)
  })

  it('runs the browser tests only with everything else', () => {
    const justfile = readFileSync(join(REPOSITORY_ROOT, 'justfile'), 'utf8')

    expect(justfile).toMatch(
      /^verify:.*\n.*\{\{ if ci != "" \{ "[^"]*\bcomponent-test\b/m,
    )
  })

  it('runs the SMTP tests only with everything else', () => {
    const justfile = readFileSync(join(REPOSITORY_ROOT, 'justfile'), 'utf8')

    expect(justfile).toMatch(
      /^verify:.*\n.*\{\{ if ci != "" \{ "[^"]*\bsmtp-test\b/m,
    )
  })

  it('checks the workstation before the commands tests', () => {
    expect(target('commands', 'test').dependsOn).toContain('machine-check')
  })

  // Only the first plugin entry's `test` runs as inferred. The others are
  // renamed, and their projects declare their own `dependsOn`.
  it('checks the workstation before each inferred test', () => {
    expect(NX_JSON.plugins[0]?.options['test']?.dependsOn).toContainEqual(
      check('machine-check'),
    )
  })
})

describe('what needs containers', () => {
  const infrastructure = [...PROJECTS.keys()].filter((name) =>
    name.startsWith('infra-'),
  )

  it('covers the infrastructure', () => {
    expect(infrastructure.length).toBeGreaterThan(0)
  })

  it.each(infrastructure)('%s checks the session first', (project) => {
    for (const name of ['tflint', 'tofu-check']) {
      expect(target(project, name).dependsOn).toEqual([check('session-check')])
    }
  })

  it.each(['scan-dependencies', 'scan-secrets'])(
    'the workspace checks the session before %s',
    (name) => {
      expect(target('workspace', name).dependsOn).toEqual([
        check('session-check'),
      ])
    },
  )

  it.each(['api', 'db-migrator', 'identity', 'public-website', 'web-client'])(
    '%s checks the session before it scans its image',
    (project) => {
      expect(target(project, 'scan-image').dependsOn).toEqual([
        'package',
        check('session-check'),
      ])
    },
  )
})

describe('the ops targets', () => {
  const ROOTS = [
    'infra-cost-alerts',
    'infra-database',
    'infra-dns',
    'infra-egress',
    'infra-network',
    'infra-platform',
  ]
  const ACTIONS = ['plan', 'apply', 'destroy']

  it.each(ROOTS.flatMap((root) => ACTIONS.map((action) => [root, action])))(
    '%s checks access before its %s',
    (root = '', action = '') => {
      expect(target(root, action).dependsOn).toEqual([check('ops-check')])
    },
  )

  it.each(['plan', 'apply'])(
    'infra-bootstrap checks access before its %s',
    (action = '') => {
      expect(target('infra-bootstrap', action).dependsOn).toEqual([
        check('ops-check'),
      ])
    },
  )

  // Destroying the deploy role cuts CI off from AWS, so it takes a deliberate
  // `just tofu`.
  it('infra-bootstrap has no destroy target', () => {
    expect(Object.keys(PROJECTS.get('infra-bootstrap') ?? {})).not.toContain(
      'destroy',
    )
  })

  // Each deployable's configuration is applied through its own deploy.
  it.each(['infra-api', 'infra-db-migrator', 'infra-public-website'])(
    '%s has none of them',
    (project) => {
      expect(Object.keys(PROJECTS.get(project) ?? {})).not.toEqual(
        expect.arrayContaining(['plan']),
      )
      expect(Object.keys(PROJECTS.get(project) ?? {})).not.toContain('apply')
      expect(Object.keys(PROJECTS.get(project) ?? {})).not.toContain('destroy')
    },
  )

  it.each(ACTIONS)(
    'runs %s through its script, and never caches it',
    (action) => {
      const defaults = (
        NX_JSON.targetDefaults as unknown as Record<
          string,
          { command: string; cache: boolean }
        >
      )[action]

      expect(defaults?.cache).toBe(false)
      expect(defaults?.command).toBe(
        `node tools/commands/src/tofu.ts ${action} {projectRoot}`,
      )
    },
  )
})

describe('the clean target', () => {
  // `just clean` runs this target in every project, and `nx run-many` silently
  // skips a project without it, which would leave its output.
  it.each([...PROJECTS.keys()])('%s can be cleaned', (project) => {
    expect(Object.keys(PROJECTS.get(project) ?? {})).toContain('clean')
  })

  const GENERATED = [
    '.astro/types.d.ts',
    '.local/image.tar',
    'TestResults/coverage.cobertura.xml',
    'artifacts/api.nupkg',
    'bin/Debug/api.dll',
    'bin/Release/api.dll',
    'dist/index.html',
    'obj/project.assets.json',
    'storybook-static/index.html',
    'test-results/trace.zip',
    'node_modules/.astro/cache',
    'node_modules/.vite/cache',
    'node_modules/.vite-temp/cache',
    'node_modules/.vitest-cache/cache',
  ]
  const KEPT = [
    '.env',
    '.local/notes.md',
    '.terraform/providers/provider',
    'node_modules/nx/index.js',
    'openapi/api_public.json',
    'envs/dev/workstation-secrets.enc.yaml',
    'src/index.ts',
    'terraform.tfstate',
  ]

  it('deletes only generated files, through its real command', () => {
    const root = mkdtempSync(join(tmpdir(), 'nx-clean-'))
    try {
      for (const path of [...GENERATED, ...KEPT]) {
        mkdirSync(dirname(join(root, path)), { recursive: true })
        writeFileSync(join(root, path), '')
      }

      execSync(NX_JSON.targetDefaults.clean.command, { cwd: root })

      expect(GENERATED.filter((path) => existsSync(join(root, path)))).toEqual(
        [],
      )
      expect(KEPT.filter((path) => !existsSync(join(root, path)))).toEqual([])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('the link check', () => {
  /** Runs the target's real command on a repository of the given files. */
  function exitCodeOfLinkCheck(files: Record<string, string>): number | null {
    const root = mkdtempSync(join(tmpdir(), 'validate-links-'))
    try {
      execSync('git init --quiet .', { cwd: root })
      execSync(
        'git remote add origin https://github.com/example/repository.git',
        { cwd: root },
      )
      // remark loads the plugins that its configuration names from here.
      symlinkSync(
        join(REPOSITORY_ROOT, 'node_modules'),
        join(root, 'node_modules'),
      )
      copyFileSync(
        join(REPOSITORY_ROOT, '.remarkrc.json'),
        join(root, '.remarkrc.json'),
      )
      const contents = {
        '.gitignore': 'node_modules/\nignored/\n',
        'README.md': '# Title\n',
        ...files,
      }
      for (const [path, content] of Object.entries(contents)) {
        mkdirSync(dirname(join(root, path)), { recursive: true })
        writeFileSync(join(root, path), content)
      }

      const command = target('workspace', 'validate-links').command ?? ''
      const bin = join(REPOSITORY_ROOT, 'node_modules', '.bin')
      return spawnSync(command, {
        cwd: root,
        shell: true,
        env: { ...process.env, PATH: `${bin}:${process.env['PATH'] ?? ''}` },
      }).status
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }

  it.each([
    ['a file', '[link](../README.md)'],
    ['a heading in a file', '[link](../README.md#title)'],
    ['a folder', '[link](../tools/)'],
    ['a file that is not Markdown', '[link](../tools/script.sh)'],
    ['an external URL', '[link](https://example.com/missing)'],
  ])('passes on a link to %s', (_, link) => {
    expect(
      exitCodeOfLinkCheck({ 'tools/script.sh': '', 'docs/page.md': link }),
    ).toBe(0)
  })

  it.each([
    ['a missing file', { 'docs/page.md': '[link](missing.md)' }],
    ['a missing heading', { 'docs/page.md': '[link](../README.md#missing)' }],
    ['a missing heading in itself', { 'docs/page.md': '[link](#missing)' }],
    [
      'a GitHub URL to a file missing from this repository',
      {
        'docs/page.md':
          '[link](https://github.com/example/repository/blob/main/missing.md)',
      },
    ],
    ['a hidden folder', { '.github/page.md': '[link](missing.md)' }],
    ['a .markdown file', { 'docs/page.markdown': '[link](missing.md)' }],
  ])('fails on %s', (_, files) => {
    expect(exitCodeOfLinkCheck(files)).toBe(1)
  })

  it('skips what Git ignores', () => {
    expect(
      exitCodeOfLinkCheck({ 'ignored/page.md': '[link](missing.md)' }),
    ).toBe(0)
  })

  it('is a part of `just verify`', () => {
    const justfile = readFileSync(join(REPOSITORY_ROOT, 'justfile'), 'utf8')

    expect(justfile).toMatch(/^verify:.*\n.*run-many -t [^{]*validate-links /m)
  })
})

describe('the deploy targets', () => {
  // Until sign-up goes live, its image is built, tested, and scanned, but not rolled out.
  it.each(['push-image', 'roll-out'])(
    'the web client has no %s yet',
    (name) => {
      expect(Object.keys(PROJECTS.get('web-client') ?? {})).not.toContain(name)
    },
  )

  it.each(['push-image', 'roll-out'] as const)(
    '%s acts on the environment it is given',
    (name) => {
      expect(NX_JSON.targetDefaults[name].command).toContain(
        '{projectName} {args.environment}',
      )
    },
  )

  // Otherwise a rollout could push with one environment's credentials, and roll
  // out to another.
  it('roll-out gives push-image its environment', () => {
    expect(NX_JSON.targetDefaults['roll-out'].dependsOn).toEqual([
      { target: 'push-image', params: 'forward' },
    ])
  })

  it('migrate-database gives push-image its environment', () => {
    const migrate = target('db-migrator', 'migrate-database')

    expect(migrate.command).toContain('{projectName} {args.environment}')
    expect(migrate.dependsOn).toEqual([
      { target: 'push-image', params: 'forward' },
    ])
  })

  // So that a failed migration stops the rollout, and new code never runs against
  // an old schema.
  it('migrates the database before the workflow rolls out anything', () => {
    const workflow = readFileSync(
      join(REPOSITORY_ROOT, '.github/workflows/deploy.yml'),
      'utf8',
    )

    const migrating = workflow.indexOf('nx migrate-database db-migrator')
    const rollingOut = workflow.indexOf('nx roll-out')

    expect(migrating).toBeGreaterThan(-1)
    expect(rollingOut).toBeGreaterThan(migrating)
  })
})

describe('the CI workflow', () => {
  const workflow = readFileSync(
    join(REPOSITORY_ROOT, '.github/workflows/ci.yml'),
    'utf8',
  )

  // So that `CI=true just verify` runs what CI runs, and a target added to one
  // can't be left out of the other.
  it('runs each target of `CI=true just verify` once, and no other', () => {
    const justfile = readFileSync(join(REPOSITORY_ROOT, 'justfile'), 'utf8')
    const recipe =
      /^verify:.*\n.*run-many -t ([^{]*)\{\{ if ci != "" \{ "([^"]*) -c ci" \}/m.exec(
        justfile,
      )
    const verifyTargets = `${recipe?.[1] ?? ''} ${recipe?.[2] ?? ''}`
      .split(/\s+/)
      .filter(Boolean)
    const workflowTargets = [...workflow.matchAll(/^ +targets: (.+)$/gm)]
      .flatMap((match) => (match[1] ?? '').split(/\s+/))
      .filter(Boolean)

    expect(verifyTargets).not.toHaveLength(0)
    expect(workflowTargets.toSorted()).toEqual(verifyTargets.toSorted())
  })

  it('runs each group of targets with the ci configuration', () => {
    expect(workflow).toContain('npx nx run-many -t ${{ matrix.targets }} -c ci')
  })
})
