import * as assert from 'node:assert/strict'
import * as vscode from 'vscode'
import { buildAuthHeaders } from '../services/auth-headers'
import { assertCloudUploadAllowed, confirmSourceUpload } from '../services/cloud-upload-policy'

suite('Cloud upload policy', () => {
  test('requires workspace trust and HTTPS for remote uploads', () => {
    const workspace = vscode.workspace as { isTrusted: boolean }
    const original = workspace.isTrusted
    try {
      workspace.isTrusted = false
      assert.throws(() => assertCloudUploadAllowed('https://jokalala.com'), /trusted workspace/)
      workspace.isTrusted = true
      assert.throws(() => assertCloudUploadAllowed('http://example.invalid'), /HTTPS/)
      assert.doesNotThrow(() => assertCloudUploadAllowed('https://jokalala.com'))
    } finally {
      workspace.isTrusted = original
    }
  })

  test('attaches credentials only to first-party HTTPS origins', async () => {
    const headersFor = (url: string) => buildAuthHeaders(undefined, undefined, 'test-key', url)
    assert.equal((await headersFor('https://jokalala.com/api')).Authorization, 'Bearer test-key')
    assert.equal((await headersFor('https://example.invalid/api')).Authorization, undefined)
    assert.equal((await headersFor('http://localhost:3000/api')).Authorization, undefined)
  })

  test('screens every source in the upload and requires consent when flagged', async () => {
    assert.equal(await confirmSourceUpload(['const example = 1']), true)
    assert.equal(await confirmSourceUpload(['const example = 1', '-----BEGIN PRIVATE KEY-----']), false)
  })
})
