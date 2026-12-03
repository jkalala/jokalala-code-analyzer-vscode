import { createHash, randomBytes } from 'crypto'
import * as vscode from 'vscode'
import { AuditEvent } from './audit-service'

const TOKEN_KEY = 'jokalala.auth.token'
const USER_ID_KEY = 'jokalala.auth.userId'
const WEB_APP_BASE = 'https://www.jokalala.com'
const PKCE_CODE = /^[A-Za-z0-9_-]{43}$/
const SIGN_IN_TTL_MS = 5 * 60_000

function tryGetAudit() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { getAuditService } = require('./audit-service') as typeof import('./audit-service')
    return getAuditService()
  } catch {
    return null
  }
}

export interface AuthState {
  isAuthenticated: boolean
  token: string | null
  userId: string | null
}

/**
 * Basic structural check on the credential returned by the auth callback.
 * The backend hands back either a persistent `jkl_<tier>_<hex>` API key
 * (the normal case since it mints one during the callback) or, for older
 * backends, a raw JWT (three dot-separated Base64url segments). This does
 * NOT verify the signature/validity — that is done by the server — but it
 * prevents storing garbage or injected values in SecretStorage.
 *
 * This is the ONLY token-format check in the extension — a second,
 * divergent (JWT-only) validator used to live in security-service.ts and
 * silently disagreed with this one, which is exactly what caused the 2.4.4
 * regression (valid `jkl_...` keys being rejected as "unexpected format").
 * Keep it that way: any future format change only needs updating here.
 */
export function isJwtShapedToken(token: string): boolean {
  if (token.startsWith('jkl_')) {
    return /^jkl_[A-Za-z0-9_-]{10,200}$/.test(token)
  }
  const parts = token.split('.')
  if (parts.length !== 3) return false
  // Each part must be non-empty and Base64url-safe characters only
  const base64url = /^[A-Za-z0-9_-]+$/
  return parts.every(p => p.length > 0 && base64url.test(p))
}

export class AuthService {
  private context: vscode.ExtensionContext
  private pendingSignIn?: { state: string; verifier: string; expiresAt: number; processing: boolean }
  private _authState: AuthState = { isAuthenticated: false, token: null, userId: null }
  private readonly _onDidChangeAuth = new vscode.EventEmitter<AuthState>()
  readonly onDidChangeAuth = this._onDidChangeAuth.event

  constructor(context: vscode.ExtensionContext) {
    this.context = context
  }

  /** Load token from SecretStorage on startup */
  async initialize(): Promise<void> {
    const token = await this.context.secrets.get(TOKEN_KEY)
    const userId = await this.context.secrets.get(USER_ID_KEY)
    if (token) {
      this._authState = { isAuthenticated: true, token, userId: userId ?? null }
      this._onDidChangeAuth.fire(this._authState)
    }
  }

  get authState(): AuthState {
    return this._authState
  }

  get isAuthenticated(): boolean {
    return this._authState.isAuthenticated
  }

  get token(): string | null {
    return this._authState.token
  }

  /** Opens the browser sign-in flow */
  async signIn(): Promise<void> {
    tryGetAudit()?.record(AuditEvent.AUTH_SIGN_IN_INITIATED)
    const request = {
      state: randomBytes(32).toString('base64url'),
      verifier: randomBytes(32).toString('base64url'),
      expiresAt: Date.now() + SIGN_IN_TTL_MS,
      processing: false,
    }
    this.pendingSignIn = request
    try {
      const query = new URLSearchParams({
        state: request.state,
        code_challenge: createHash('sha256').update(request.verifier).digest('base64url'),
        code_challenge_method: 'S256',
      })
      const opened = await vscode.env.openExternal(
        vscode.Uri.parse(`${WEB_APP_BASE}/vscode-auth?${query}`)
      )
      if (!opened) throw new Error('Could not open the Jokalala sign-in page')
    } catch (error) {
      if (this.pendingSignIn === request) this.pendingSignIn = undefined
      throw error
    }
    vscode.window.showInformationMessage(
      'Opening Jokalala sign-in page. Complete authentication in your browser.'
    )
  }

  /** Called by the URI handler when VS Code receives the deep-link callback */
  async handleAuthCallback(uri: vscode.Uri): Promise<void> {
    const params = new URLSearchParams(uri.query)
    const request = this.pendingSignIn
    const state = params.get('state')
    const code = params.get('code')
    if (uri.path !== '/auth' || !request || request.processing || request.expiresAt <= Date.now() ||
        state !== request.state || !code || !PKCE_CODE.test(code)) {
      vscode.window.showErrorMessage('Authentication callback rejected. Start sign-in from VS Code.')
      return
    }

    request.processing = true
    let token: string
    let safeUserId: string
    try {
      const response = await fetch(`${WEB_APP_BASE}/api/auth/vscode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'exchange', code, verifier: request.verifier }),
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      })
      if (!response.ok) throw new Error('Authorization code exchange failed')
      const result = await response.json() as { token?: unknown; userId?: unknown }
      if (typeof result.token !== 'string' || !isJwtShapedToken(result.token) ||
          typeof result.userId !== 'string' || !/^[1-9][0-9]*$/.test(result.userId)) {
        throw new Error('Invalid authorization response')
      }
      token = result.token
      safeUserId = result.userId
    } catch {
      if (this.pendingSignIn === request) {
        this.pendingSignIn = undefined
        vscode.window.showErrorMessage('Jokalala sign-in failed. Start sign-in again from VS Code.')
      }
      return
    }
    if (this.pendingSignIn !== request) return
    this.pendingSignIn = undefined
    if (request.expiresAt <= Date.now()) return

    await this.context.secrets.store(TOKEN_KEY, token)
    await this.context.secrets.store(USER_ID_KEY, safeUserId)

    this._authState = { isAuthenticated: true, token, userId: safeUserId }
    this._onDidChangeAuth.fire(this._authState)

    tryGetAudit()?.record(AuditEvent.AUTH_SIGN_IN_SUCCESS, {}, safeUserId ?? undefined)

    vscode.window.showInformationMessage(
      '✅ Signed in to Jokalala! Your Pro quota is now active in the extension.'
    )
  }

  /** Sign out — clear stored credentials */
  async signOut(): Promise<void> {
    this.pendingSignIn = undefined
    tryGetAudit()?.record(AuditEvent.AUTH_SIGN_OUT, {}, this._authState.userId ?? undefined)
    await this.context.secrets.delete(TOKEN_KEY)
    await this.context.secrets.delete(USER_ID_KEY)
    this._authState = { isAuthenticated: false, token: null, userId: null }
    this._onDidChangeAuth.fire(this._authState)
    vscode.window.showInformationMessage('Signed out of Jokalala.')
  }

  /**
   * Called when the backend rejects our stored token as unauthorized (401).
   * Clears the stale token so we stop sending a dead credential on every
   * subsequent request, without showing the user-initiated "Signed out" toast.
   */
  async invalidateSession(): Promise<void> {
    if (!this._authState.token) return
    tryGetAudit()?.record(AuditEvent.AUTH_SESSION_EXPIRED, {}, this._authState.userId ?? undefined)
    await this.context.secrets.delete(TOKEN_KEY)
    await this.context.secrets.delete(USER_ID_KEY)
    this._authState = { isAuthenticated: false, token: null, userId: null }
    this._onDidChangeAuth.fire(this._authState)
  }

  /** Returns auth headers for API requests; empty object if unauthenticated */
  getAuthHeaders(): Record<string, string> {
    if (!this._authState.token) return {}
    return { Authorization: `Bearer ${this._authState.token}` }
  }

  dispose(): void {
    this._onDidChangeAuth.dispose()
  }
}
