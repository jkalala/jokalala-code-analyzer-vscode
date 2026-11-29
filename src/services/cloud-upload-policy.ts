import * as vscode from 'vscode'
import { assertHttpsUrl } from '../utils/url-validator'
import { requestConsentForSecretsInCode, screenForSecrets, type SecretFinding } from '../utils/secrets-prescreener'

export function isJokalalaCloudOrigin(url: string): boolean {
  const origin = new URL(url).origin
  return origin === 'https://jokalala.com' || origin === 'https://www.jokalala.com'
}

export function assertCloudUploadAllowed(url: string): void {
  if (!vscode.workspace.isTrusted) {
    throw new Error('Cloud uploads require a trusted workspace')
  }
  assertHttpsUrl(url, 'jokalala.apiEndpoint')
}

export async function confirmSourceUpload(
  contents: readonly string[],
  onSecretsDetected?: (findings: SecretFinding[]) => void
): Promise<boolean> {
  const findings = contents.flatMap(content => screenForSecrets(content).findings)
  if (findings.length === 0) return true
  onSecretsDetected?.(findings)
  return requestConsentForSecretsInCode(findings)
}
