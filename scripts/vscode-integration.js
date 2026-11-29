const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { runTests } = require('@vscode/test-electron')

async function main() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'jokalala-vscode-test-'))
  const extensionDevelopmentPath = path.resolve(__dirname, '..')
  const workspace = path.join(directory, 'fixture.code-workspace')

  try {
    for (const folder of ['first', 'second']) {
      await fs.mkdir(path.join(directory, folder))
      await fs.writeFile(path.join(directory, folder, 'sample.js'), '// line one\n\n    eval(input)\n    eval(otherInput)\n')
    }
    await fs.writeFile(workspace, JSON.stringify({
      folders: [{ path: 'first' }, { path: 'second' }],
      settings: {
        'jokalala.autoAnalyze': true,
        'jokalala.enableDiagnostics': true,
        'jokalala.apiEndpoint': 'https://example.invalid',
        'jokalala.analysisTier': 'cloud',
        'jokalala.cloudEnrichmentEnabled': true,
        'jokalala.ideBridge.deltaSync': true,
      },
    }))
    await runTests({
      version: '1.85.2',
      vscodeExecutablePath: process.env.VSCODE_TEST_EXECUTABLE,
      extensionDevelopmentPath,
      extensionTestsPath: path.join(extensionDevelopmentPath, 'dist/test/editor-integration.js'),
      launchArgs: [
        workspace, '--disable-extensions', '--disable-workspace-trust', '--skip-welcome',
        '--skip-release-notes', '--disable-gpu', '--no-sandbox', '--user-data-dir', path.join(directory, 'profile'),
      ],
    })
  } finally {
    await fs.rm(directory, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
