import * as assert from 'node:assert/strict'
import * as vscode from 'vscode'

async function waitFor(condition: () => boolean, description: string): Promise<void> {
  const deadline = Date.now() + 10_000
  while (!condition()) {
    assert.ok(Date.now() < deadline, description)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

const diagnosticsFor = (uri: vscode.Uri) =>
  vscode.languages.getDiagnostics(uri).filter(issue => issue.source === 'Jokalala Code Analysis')

export async function run(): Promise<void> {
  const configuration = vscode.workspace.getConfiguration('jokalala')
  assert.equal(configuration.get('apiEndpoint'), 'https://www.jokalala.com/api/agents/dev-assistant')
  assert.equal(configuration.get('analysisTier'), 'local')
  assert.equal(configuration.get('cloudEnrichmentEnabled'), false)
  assert.equal(configuration.get('ideBridge.deltaSync'), false)

  const extension = vscode.extensions.getExtension('jokalala.jokalala-code-analysis')
  assert.ok(extension)
  await extension.activate()

  const folders = vscode.workspace.workspaceFolders
  assert.ok(folders && folders.length === 2)
  const first = vscode.Uri.joinPath(folders[0].uri, 'sample.js')
  const second = vscode.Uri.joinPath(folders[1].uri, 'sample.js')

  await vscode.commands.executeCommand('jokalala-code-analysis.analyzeProject')
  await waitFor(() => diagnosticsFor(first).length > 0 && diagnosticsFor(second).length > 0,
    'Project findings should attach to both original file URIs')

  const secondEditor = await vscode.window.showTextDocument(second, { preview: false })
  const lastLine = secondEditor.document.lineAt(3)
  secondEditor.selection = new vscode.Selection(2, 4, 3, lastLine.text.length)
  await vscode.commands.executeCommand('jokalala-code-analysis.analyzeSelection')
  await waitFor(() => [2, 3].every(line => diagnosticsFor(second).some(issue =>
    issue.range.start.line === line && issue.range.start.character === 4)),
  'Selection diagnostics should use document coordinates')

  const firstEditor = await vscode.window.showTextDocument(first, { preview: false })
  await vscode.commands.executeCommand('jokalala-code-analysis.baselineCurrentFile')
  await vscode.commands.executeCommand('jokalala-code-analysis.analyzeProject')
  await waitFor(() => diagnosticsFor(first).length === 0 && diagnosticsFor(second).length > 0,
    'A baseline in the first root should only suppress findings there')

  // Move both findings to a fresh line so old diagnostic entries cannot pass.
  const edit = new vscode.WorkspaceEdit()
  for (const uri of [firstEditor.document.uri, secondEditor.document.uri]) {
    edit.insert(uri, new vscode.Position(0, 0), 'eval(newInput)\n')
  }
  assert.ok(await vscode.workspace.applyEdit(edit))
  assert.ok(firstEditor.document.isDirty && secondEditor.document.isDirty,
    'Both documents must have unsaved changes before Save All')
  assert.ok(await vscode.workspace.saveAll(false))
  await waitFor(() => [first, second].every(uri =>
    diagnosticsFor(uri).some(issue => issue.range.start.line === 0)),
  'Save All should analyze both changed documents')

  await vscode.workspace.getConfiguration('jokalala').update(
    'enableDiagnostics', false, vscode.ConfigurationTarget.Workspace
  )
  await waitFor(() => [first, second].every(uri => diagnosticsFor(uri).length === 0),
    'Disabling diagnostics should clear existing Jokalala entries')
  await vscode.commands.executeCommand('jokalala-code-analysis.analyzeProject')
  assert.ok([first, second].every(uri => diagnosticsFor(uri).length === 0))
}
