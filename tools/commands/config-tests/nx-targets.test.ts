/**
 * Tests of the Nx targets that the commands rely on, by convention.
 */

import { execFileSync, execSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readVerifyTargets } from './support/mise-config.ts'

interface Target {
  executor?: string
  command?: string
  options?: { command?: string }
  configurations?: Record<string, unknown>
  dependsOn?: unknown[]
  inputs?: unknown[]
}

interface NxJson {
  targetDefaults: {
    build: (Target & { filter: unknown; outputs: unknown[] })[]
    'build-release': Target
    deploy: Target
    publish: Target
  }
  plugins: { plugin: string; options?: Record<string, unknown> }[]
}

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const VERIFY_TARGETS = readVerifyTargets()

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

// Each project's targets as Nx runs them, once it has merged what its plugins infer,
// nx.json's `targetDefaults`, and the project's own project.json. So what's true of
// every target of a kind can be asserted, whichever of those says it.
const RESOLVED_PROJECTS = resolvedProjects()

function resolvedProjects(): ReadonlyMap<string, Record<string, Target>> {
  const { graph } = JSON.parse(
    execFileSync(
      join(REPOSITORY_ROOT, 'node_modules/.bin/nx'),
      ['graph', '--print'],
      {
        cwd: REPOSITORY_ROOT,
        encoding: 'utf8',
        // Nx trusts this over its working directory, and a shell can inherit another
        // checkout's. Nx's daemon refuses a path that ends in a slash.
        env: {
          ...process.env,
          NX_WORKSPACE_ROOT_PATH: REPOSITORY_ROOT.replace(/\/$/, ''),
        },
        maxBuffer: 64 * 1024 * 1024,
      },
    ),
  ) as {
    graph: {
      nodes: Record<string, { data: { targets?: Record<string, Target> } }>
    }
  }
  return new Map(
    Object.entries(graph.nodes).map(([name, { data }]) => [
      name,
      data.targets ?? {},
    ]),
  )
}

/** Every project's target of a name, by its project. */
function targetsNamed(name: string): [project: string, target: Target][] {
  return [...RESOLVED_PROJECTS].flatMap(([project, targets]) => {
    const found = targets[name]
    return found === undefined ? [] : [[project, found]]
  })
}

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
  ])('%s can start alone', (host) => {
    expect(Object.keys(PROJECTS.get(host) ?? {})).toContain('start')
  })

  // So that it fails naming the fix, rather than partway through starting.
  it('checks the HTTPS certificate before its start', () => {
    const starts = targetsNamed('start')

    expect(starts).not.toHaveLength(0)
    for (const [project, { dependsOn }] of starts) {
      expect(dependsOn, project).toContainEqual(check('check-host'))
    }
  })

  // A dev server only serves files, so it can run without Podman.
  it('checks the session before its start, unless it’s a dev server', () => {
    const others = targetsNamed('start').filter(
      ([, { options }]) => !/^(vite|astro dev)\b/.test(options?.command ?? ''),
    )

    expect(others).not.toHaveLength(0)
    for (const [project, { dependsOn }] of others) {
      expect(dependsOn, project).toContainEqual(check('check-session'))
    }
  })

  it('checks the HTTPS certificate before the public website’s debug', () => {
    expect(target('public-website', 'debug').dependsOn).toContainEqual(
      check('check-host'),
    )
  })
})

// They run only before other targets, so they print nothing when they find
// nothing wrong, as the dev-commands standard has a prerequisite do.
describe('the check targets', () => {
  it.each(['check-deploy-env', 'check-host', 'check-session'])(
    '%s prints only what’s wrong',
    (name) => {
      expect(target('commands', name).command).toBe(
        `node {projectRoot}/src/${name}.ts --quiet`,
      )
    },
  )
})

describe('building', () => {
  // Otherwise a workstation reuses the layer of an earlier `apk upgrade`, and
  // its image misses fixes that a fresh build, as in CI, gets.
  it("builds the public website's image without Podman's layer cache", () => {
    expect(target('public-website', 'package').command).toContain(
      'podman build --no-cache ',
    )
  })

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
})

describe('building the .NET projects', () => {
  // The plugin's `build` passes `--no-restore`, and infers no `restore` unless a
  // registration opts in, so without either of these, a fresh clone fails.
  it('restores each project first', () => {
    const registrations = NX_JSON.plugins.filter(
      ({ plugin }) => plugin === '@nx/dotnet',
    )

    expect(registrations).not.toHaveLength(0)
    for (const { options } of registrations) {
      expect(options?.['restore']).toBe(true)
    }
    expect(NX_JSON.targetDefaults.build).toEqual([
      expect.objectContaining({
        filter: { plugin: '@nx/dotnet' },
        dependsOn: ['restore', '^build'],
      }),
    ])
  })
})

describe('packaging the .NET hosts', () => {
  // Nx packages the hosts at once, so if each built the libraries it references, two
  // could write the same library's `obj/Release` together, and fail with CS2012.
  const hosts = globSync('apps/*/*.csproj', { cwd: REPOSITORY_ROOT }).filter(
    (csproj) => targetsBeside(csproj)['package'] !== undefined,
  )
  const libraries = [...new Set(hosts.flatMap(referencesOf))]

  function targetsBeside(csproj: string): Record<string, Target> {
    const path = join(dirname(csproj), 'project.json')
    return (
      (readJson(path) as { targets?: Record<string, Target> }).targets ?? {}
    )
  }

  /** The projects that a project references, and those that they do, in turn. */
  function referencesOf(csproj: string): string[] {
    const contents = readFileSync(join(REPOSITORY_ROOT, csproj), 'utf8')
    return [...contents.matchAll(/<ProjectReference\s+Include="([^"]+)"/g)]
      .map(([, path = '']) => normalize(join(dirname(csproj), path)))
      .flatMap((reference) => [reference, ...referencesOf(reference)])
  }

  it('covers the hosts, and the libraries they share', () => {
    expect(hosts).toContain('apps/api/B2cStarter.Api.csproj')
    expect(libraries).toContain(
      'libs/service-defaults/B2cStarter.ServiceDefaults.csproj',
    )
  })

  // Not `--no-dependencies`, which `dotnet publish` accepts, and ignores.
  it.each(hosts)('%s leaves its libraries to build-release', (host) => {
    const { command, dependsOn } = targetsBeside(host)['package'] ?? {}

    expect(dependsOn).toContain('^build-release')
    expect(command).toContain(' -p:BuildProjectReferences=false ')
  })

  it.each(libraries)('%s has a build-release target', (library) => {
    expect(targetsBeside(library)).toHaveProperty('build-release', {})
  })

  it('builds each library after those it references, and only itself', () => {
    const { command, dependsOn } = NX_JSON.targetDefaults['build-release']

    expect(dependsOn).toContain('^build-release')
    expect(command).toContain(' --no-dependencies ')
  })

  // A Debug `build` that Nx replays from its cache would otherwise put back the
  // Release output of an earlier commit, perhaps while a host is being packaged.
  it('keeps Release output out of what the Debug build caches', () => {
    expect(NX_JSON.targetDefaults.build).toEqual([
      expect.objectContaining({
        filter: { plugin: '@nx/dotnet' },
        outputs: [
          '...',
          '!{projectRoot}/bin/Release/**/*',
          '!{projectRoot}/obj/Release/**/*',
        ],
      }),
    ])
  })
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

  it.each([
    ['OpenAPI documents are', 'api', 'build'],
    ['client is', 'api-client', 'generate'],
  ])('fails all checks if the committed %s stale', (_what, project, writer) => {
    expect(target(project, 'check-generated').dependsOn).toEqual([writer])
    expect(VERIFY_TARGETS.ci).toContain('check-generated')
  })
})

describe('each SPA’s route tree', () => {
  const SPAS = ['identity-spa', 'web-client-spa']

  // So that a new route passes before anything runs Vite, whose plugin writes the tree
  // too. And so that those that do run Vite, which Nx may run at once, find the tree
  // already written, rather than each writing it.
  it.each(
    SPAS.flatMap((spa) =>
      ['build', 'component-test', 'test', 'typecheck']
        .filter((name) => PROJECTS.get(spa)?.[name] !== undefined)
        .map((name) => [spa, name] as const),
    ),
  )('is fresh before the %s %s', (spa, name) => {
    expect(target(spa, name).dependsOn).toContain('generate-routes')
  })

  // As for the API client's typecheck, above.
  it.each(SPAS)('is an input of the %s typecheck', (spa) => {
    expect(target(spa, 'typecheck').inputs).toContainEqual({
      dependentTasksOutputFiles: '**/*.ts',
    })
  })

  it.each(SPAS)('fails all checks if %s has committed a stale one', (spa) => {
    expect(target(spa, 'check-generated').dependsOn).toEqual([
      'generate-routes',
    ])
  })
})

describe('each SPA’s messages', () => {
  // Without `--throws`, FormatJS only warns, and keeps one of the wordings.
  it.each(['identity-spa', 'web-client-spa'])(
    'fail `mise verify` if %s gives one ID two wordings',
    (spa) => {
      expect(target(spa, 'extract-messages').command).toMatch(/ --throws$/)
      expect(VERIFY_TARGETS.local).toContain('extract-messages')
    },
  )
})

describe('testing', () => {
  // A deployable's `publish` depends on its own `image-test`, so a deployable whose
  // image tests are in a project of their own delegates to it.
  it.each([
    ['api', 'api-image-tests'],
    ['db-migrator', 'db-migrator-image-tests'],
    ['identity', 'identity-image-tests'],
    ['web-client', 'web-client-image-tests'],
  ])('%s has an image-test that delegates to %s', (project, suite) => {
    expect(target(project, 'image-test')).toEqual({
      executor: 'nx:noop',
      dependsOn: [{ projects: [suite], target: 'image-test' }],
    })
  })

  // A suite runs by its test project's name, such as `nx test api-tests`. A target
  // that delegates to it would drop the arguments that run one test.
  it('delegates no other test target', () => {
    const delegates = [...PROJECTS].flatMap(([project, targets]) =>
      Object.entries(targets)
        .filter(
          ([name, t]) => t.executor === 'nx:noop' && name !== 'image-test',
        )
        .map(([name]) => `${project}:${name}`),
    )

    expect(delegates).toEqual([])
  })

  // So that it fails naming the fix, rather than partway through the suite.
  it.each([
    ['database-test', ['check-session']],
    ['image-test', ['check-session']],
    ['smtp-test', ['check-session']],
    ['cross-host-test', ['check-host', 'check-session']],
    ['e2e-test', ['check-host', 'check-session']],
  ])('every %s runs the checks that it needs', (name, needed) => {
    const suites = targetsNamed(name).filter(
      ([, { executor }]) => executor !== 'nx:noop',
    )

    expect(suites).not.toHaveLength(0)
    for (const [project, { dependsOn }] of suites) {
      expect(dependsOn, project).toEqual(
        expect.arrayContaining(checks(...needed)),
      )
    }
  })

  // So that a fresh clone gets the browser that these need, rather than failing
  // partway through the suite.
  it.each(['story-test', 'component-test'])(
    'installs the browser before the UI library’s %s',
    (name) => {
      expect(target('ui', name).dependsOn).toContain('browsers')
    },
  )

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
  it.each(['cross-host-test', 'e2e-test'])(
    'every %s creates the certificate first',
    (name) => {
      for (const [project, { dependsOn }] of targetsNamed(name)) {
        expect(dependsOn, project).toContainEqual({
          projects: ['app-host'],
          target: 'dev-cert',
        })
      }
    },
  )

  // So that it runs the AppHost that it tests, and its browser is there.
  it('builds the AppHost, and installs the browser, before the end-to-end tests', () => {
    expect(target('web-client-e2e', 'e2e-test').dependsOn).toEqual(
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
      (
        target('web-client-e2e', 'e2e-test') as Target & {
          parallelism?: boolean
        }
      ).parallelism,
    ).toBe(false)
  })

  it.each([
    ['end-to-end', 'e2e-test'],
    ['browser', 'component-test'],
    ['SMTP', 'smtp-test'],
  ])('runs the %s tests only with everything else', (_kind, name) => {
    expect(VERIFY_TARGETS.ci).toContain(name)
    expect(VERIFY_TARGETS.local).not.toContain(name)
  })
})

describe('what needs containers', () => {
  // So that it fails naming the fix, rather than partway through.
  it.each([
    'package',
    'scan-dependencies',
    'scan-image',
    'scan-secrets',
    'tflint',
  ])('every %s checks the session first', (name) => {
    const found = targetsNamed(name)

    expect(found).not.toHaveLength(0)
    for (const [project, { dependsOn }] of found) {
      expect(dependsOn, project).toContainEqual(check('check-session'))
    }
  })

  it('includes TFLint, for each OpenTofu configuration', () => {
    const configurations = [...PROJECTS.keys()].filter((name) =>
      name.startsWith('infra-'),
    )

    expect(configurations).not.toHaveLength(0)
    expect(targetsNamed('tflint').map(([project]) => project)).toEqual(
      expect.arrayContaining(configurations),
    )
  })

  // Once, so that the configurations' lints, which run at once, don't all
  // download it, and write it, at the same time.
  it('installs TFLint’s plugins before every tflint', () => {
    const found = targetsNamed('tflint')

    expect(found).not.toHaveLength(0)
    for (const [project, { dependsOn }] of found) {
      expect(dependsOn, project).toContainEqual({
        projects: ['workspace'],
        target: 'install-tflint-plugins',
      })
    }
  })

  it('includes a scan of each image, once it’s packaged', () => {
    const scans = targetsNamed('scan-image')

    expect(scans.map(([project]) => project)).toEqual(
      targetsNamed('package').map(([project]) => project),
    )
    for (const [project, { dependsOn }] of scans) {
      expect(dependsOn, project).toContain('package')
    }
  })
})

describe('the infrastructure targets', () => {
  const ROOTS = [
    'infra-cost-alerts',
    'infra-database',
    'infra-dns',
    'infra-egress',
    'infra-network',
    'infra-platform',
  ]
  // Each target, and the OpenTofu command that its script runs.
  const ACTIONS = [
    ['preview-infra', 'plan'],
    ['provision-infra', 'apply'],
    ['destroy-infra', 'destroy'],
  ] as const
  const TARGETS = ACTIONS.map(([name]) => name)

  it.each(ROOTS.flatMap((root) => TARGETS.map((name) => [root, name])))(
    '%s checks access before its %s',
    (root = '', name = '') => {
      expect(target(root, name).dependsOn).toEqual([check('check-deploy-env')])
    },
  )

  it.each(['preview-infra', 'provision-infra'])(
    'infra-bootstrap checks access before its %s',
    (name = '') => {
      expect(target('infra-bootstrap', name).dependsOn).toEqual([
        check('check-deploy-env'),
      ])
    },
  )

  // Destroying the deploy role cuts CI off from AWS, so it takes a deliberate
  // `mise tofu`.
  it('infra-bootstrap has no destroy-infra target', () => {
    expect(Object.keys(PROJECTS.get('infra-bootstrap') ?? {})).not.toContain(
      'destroy-infra',
    )
  })

  // Each deployable's configuration is applied through its own deploy.
  it.each(['infra-api', 'infra-db-migrator', 'infra-public-website'])(
    '%s has none of them',
    (project) => {
      for (const name of TARGETS) {
        expect(Object.keys(PROJECTS.get(project) ?? {})).not.toContain(name)
      }
    },
  )

  it.each(ACTIONS)(
    'runs %s through its script, and never caches it',
    (name, action) => {
      const defaults = (
        NX_JSON.targetDefaults as unknown as Record<
          string,
          { command: string; cache: boolean }
        >
      )[name]

      expect(defaults?.cache).toBe(false)
      expect(defaults?.command).toBe(
        `node tools/commands/src/tofu.ts ${action} {projectRoot}`,
      )
    },
  )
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

  it('is a part of `mise verify`', () => {
    expect(VERIFY_TARGETS.local).toContain('validate-links')
  })

  // The default inputs leave out the files of every other project, so renaming one that
  // a document links to would replay a cached pass.
  it('runs again when any file that a document could link to changes', () => {
    expect(target('workspace', 'validate-links').inputs).toContain(
      '{workspaceRoot}/**/*',
    )
  })
})

// The default inputs of a target of the whole repository leave out the files of every
// project inside it, so a change to one of those would replay a cached pass.
describe('the checks of every file', () => {
  it.each([
    ['workspace', 'check-format'],
    ['commands', 'check-config'],
  ])('%s runs %s again when any file changes', (project, name) => {
    expect(target(project, name).inputs).toContain('{workspaceRoot}/**/*')
  })
})

describe('the deploy targets', () => {
  const DEPLOY_WORKFLOW = readFileSync(
    join(REPOSITORY_ROOT, '.github/workflows/deploy.yml'),
    'utf8',
  )

  // Until sign-up goes live, its image is built, tested, and scanned, but not deployed.
  it.each(['publish', 'deploy'])('the web client has no %s yet', (name) => {
    expect(Object.keys(PROJECTS.get('web-client') ?? {})).not.toContain(name)
  })

  // Rather than an environment that each command names, which could differ from
  // one command to the next.
  it.each([
    ['publish', NX_JSON.targetDefaults.publish],
    ['deploy', NX_JSON.targetDefaults.deploy],
    ['migrate-database', target('db-migrator', 'migrate-database')],
  ])('%s acts on the selected deploy environment', (name, found) => {
    expect(found.command).toBe(
      `node tools/commands/src/${name}.ts {projectName}`,
    )
  })

  it.each([
    ['publish', NX_JSON.targetDefaults.publish],
    ['deploy', NX_JSON.targetDefaults.deploy],
    ['migrate-database', target('db-migrator', 'migrate-database')],
  ])('%s checks the deploy environment first', (_, found) => {
    expect(found.dependsOn).toContainEqual(check('check-deploy-env'))
  })

  it.each([
    ['deploy', NX_JSON.targetDefaults.deploy],
    ['migrate-database', target('db-migrator', 'migrate-database')],
  ])('%s publishes the image first', (_, found) => {
    expect(found.dependsOn).toContain('publish')
  })

  // Otherwise the plugin infers a `publish` target that runs `dotnet publish`,
  // which would take the place of the one that pushes each image.
  it('leaves @nx/dotnet to infer no publish target', () => {
    const dotnet = NX_JSON.plugins.filter(
      (entry) => entry.plugin === '@nx/dotnet',
    )

    expect(dotnet).not.toHaveLength(0)
    for (const entry of dotnet) {
      expect(entry.options?.['publish']).toBe(false)
    }
  })

  it('smoke-tests the selected deploy environment', () => {
    expect(target('public-website', 'smoke-test').command).toBe(
      'node tools/commands/src/smoke-test.ts {projectRoot}',
    )
  })

  // The role that the workflow signs in as is dev's, so nothing else could work.
  it('deploys to dev, which the workflow selects', () => {
    expect(DEPLOY_WORKFLOW).toMatch(/^ {6}DEPLOY_ENV: dev$/m)
    expect(DEPLOY_WORKFLOW).toContain('role/b2c-starter-dev-deploy')
  })

  // So that a failed migration stops the deployment, and new code never runs
  // against an old schema.
  it('migrates the database before the workflow deploys anything', () => {
    const migrating = DEPLOY_WORKFLOW.indexOf('nx migrate-database db-migrator')
    const deploying = DEPLOY_WORKFLOW.indexOf('nx deploy')

    expect(migrating).toBeGreaterThan(-1)
    expect(deploying).toBeGreaterThan(migrating)
  })
})

describe('the CI workflow', () => {
  const workflow = readFileSync(
    join(REPOSITORY_ROOT, '.github/workflows/ci.yml'),
    'utf8',
  )

  // So that `CI=true mise verify` runs what CI runs, and a target added to one
  // can't be left out of the other.
  it('runs each target of `CI=true mise verify` once, and no other', () => {
    const workflowTargets = [...workflow.matchAll(/^ +targets: (.+)$/gm)]
      .flatMap((match) => (match[1] ?? '').split(/\s+/))
      .filter(Boolean)

    expect(VERIFY_TARGETS.ci).not.toHaveLength(0)
    expect(workflowTargets.toSorted()).toEqual(VERIFY_TARGETS.ci.toSorted())
  })

  // So that `CI=true mise verify` is everything `mise verify` is, and more.
  it('runs every target of `mise verify` in CI too', () => {
    expect(VERIFY_TARGETS.local).not.toHaveLength(0)
    expect(VERIFY_TARGETS.ci).toEqual(
      expect.arrayContaining([...VERIFY_TARGETS.local]),
    )
  })

  it('runs each group of targets with the strict configuration', () => {
    expect(workflow).toContain('nx run-many -t ${{ matrix.targets }} -c strict')
  })
})

// Nx ignores a configuration that a target doesn't have, so a target without it would
// only warn, and Nx hides what a task that passes prints.
describe('the strict configuration', () => {
  it('fails on ESLint’s warnings', () => {
    const lints = targetsNamed('lint')

    expect(lints).not.toHaveLength(0)
    for (const [project, { configurations }] of lints) {
      expect(configurations?.['strict'], project).toEqual({
        args: '--max-warnings 0',
      })
    }
  })

  it.each(['restore', 'build'])('fails on .NET’s warnings, in %s', (name) => {
    const found = targetsNamed(name).filter(([, { options }]) =>
      options?.command?.startsWith('dotnet '),
    )

    expect(found).not.toHaveLength(0)
    for (const [project, { configurations }] of found) {
      expect(configurations?.['strict'], project).toEqual({
        env: { TreatWarningsAsErrors: 'true' },
      })
    }
  })

  it('fails on Astro’s warnings', () => {
    const checks = targetsNamed('typecheck').filter(([, { options }]) =>
      options?.command?.startsWith('astro check'),
    )

    expect(checks).not.toHaveLength(0)
    for (const [project, { configurations }] of checks) {
      expect(configurations?.['strict'], project).toEqual({
        args: '--minimumFailingSeverity warning',
      })
    }
  })
})
