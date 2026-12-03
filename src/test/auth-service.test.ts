/**
 * Unit tests for AuthService
 *
 * This is the file responsible for three consecutive point-release
 * regressions (2.4.2 -> 2.4.4): a session token expiring ~15 minutes after
 * sign-in, then the auth callback rejecting the persistent `jkl_...` key
 * format it was replaced with. It had zero tests before this file.
 */

/// <reference types="mocha" />

import * as assert from 'assert'
import * as vscode from 'vscode'
import { AuthService, isJwtShapedToken } from '../services/auth-service'

// ── isJwtShapedToken ─────────────────────────────────────────────────────────

suite('isJwtShapedToken', () => {
  test('accepts a jkl_ prefixed persistent API key', () => {
    assert.strictEqual(
      isJwtShapedToken('jkl_pro_' + 'a'.repeat(40)),
      true
    )
  })

  test('accepts a well-formed 3-segment JWT', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.4Adcj0vfLwf6JYnwJnI41nZqVRgLvMvXNQqYKQCLMNg'
    assert.strictEqual(isJwtShapedToken(jwt), true)
  })

  test('rejects a jkl_ token that is too short', () => {
    assert.strictEqual(isJwtShapedToken('jkl_short'), false)
  })

  test('rejects a jkl_ token with invalid characters', () => {
    assert.strictEqual(isJwtShapedToken('jkl_' + '!'.repeat(20)), false)
  })

  test('rejects tokens with the wrong number of dot-segments', () => {
    assert.strictEqual(isJwtShapedToken('a.b'), false)
    assert.strictEqual(isJwtShapedToken('a.b.c.d'), false)
    assert.strictEqual(isJwtShapedToken('no-dots-at-all'), false)
  })

  test('rejects a 3-segment token with an empty segment', () => {
    assert.strictEqual(isJwtShapedToken('a..c'), false)
  })

  test('rejects a 3-segment token with non-base64url characters', () => {
    assert.strictEqual(isJwtShapedToken('a!b.c@d.e#f'), false)
  })

  test('rejects an empty string', () => {
    assert.strictEqual(isJwtShapedToken(''), false)
  })
})

// ── AuthService.handleAuthCallback ───────────────────────────────────────────

suite('AuthService.handleAuthCallback', () => {
  function createMockContext(): vscode.ExtensionContext {
    const secretStorage = new Map<string, string>()
    return {
      secrets: {
        get: async (key: string) => secretStorage.get(key),
        store: async (key: string, value: string) => {
          secretStorage.set(key, value)
        },
        delete: async (key: string) => {
          secretStorage.delete(key)
        },
        onDidChange: new vscode.EventEmitter<vscode.SecretStorageChangeEvent>()
          .event,
      },
    } as any
  }

  async function startSignIn(authService: AuthService): Promise<URLSearchParams> {
    const original = vscode.env.openExternal
    let params = new URLSearchParams()
    vscode.env.openExternal = async uri => {
      params = new URLSearchParams(uri.query)
      return true
    }
    try {
      await authService.signIn()
    } finally {
      vscode.env.openExternal = original
    }
    assert.ok(params.get('state'))
    assert.strictEqual(params.get('code_challenge_method'), 'S256')
    return params
  }

  const code = 'C'.repeat(43)
  const callback = (query: string) =>
    vscode.Uri.parse(`vscode://jokalala.jokalala-code-analysis/auth?${query}`)

  test('rejects unsolicited callbacks and mismatched state', async () => {
    const authService = new AuthService(createMockContext())
    const uri = callback(`code=${code}&state=invalid`)
    await authService.handleAuthCallback(uri)
    await startSignIn(authService)
    await authService.handleAuthCallback(uri)
    assert.strictEqual(authService.isAuthenticated, false)
  })

  test('rejects a token delivered directly in a callback', async () => {
    const authService = new AuthService(createMockContext())
    const state = (await startSignIn(authService)).get('state')
    await authService.handleAuthCallback(callback(`token=jkl_pro_${'x'.repeat(40)}&state=${state}`))
    assert.strictEqual(authService.isAuthenticated, false)
  })

  test('rejects an expired sign-in request before exchanging the code', async () => {
    const authService = new AuthService(createMockContext())
    const state = (await startSignIn(authService)).get('state')
    const originalNow = Date.now
    const originalFetch = globalThis.fetch
    let requests = 0
    Date.now = () => originalNow() + 6 * 60_000
    globalThis.fetch = async () => {
      requests++
      return new Response(null, { status: 500 })
    }
    try {
      await authService.handleAuthCallback(callback(`code=${code}&state=${state}`))
      assert.strictEqual(authService.isAuthenticated, false)
      assert.equal(requests, 0)
    } finally {
      Date.now = originalNow
      globalThis.fetch = originalFetch
    }
  })

  test('preserves the existing session when the exchange fails', async () => {
    const context = createMockContext()
    const originalToken = 'jkl_pro_' + 'a'.repeat(40)
    await context.secrets.store('jokalala.auth.token', originalToken)
    const authService = new AuthService(context)
    await authService.initialize()
    const state = (await startSignIn(authService)).get('state')
    const originalFetch = globalThis.fetch
    let requests = 0
    globalThis.fetch = async () => {
      requests++
      return new Response(null, { status: 503 })
    }
    try {
      const uri = callback(`code=${code}&state=${state}`)
      await authService.handleAuthCallback(uri)
      await authService.handleAuthCallback(uri)
      assert.equal(requests, 1)
      assert.equal(authService.token, originalToken)
      assert.equal(await context.secrets.get('jokalala.auth.token'), originalToken)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('exchanges the code once using the verifier from the original challenge', async () => {
    const context = createMockContext()
    const authService = new AuthService(context)
    const params = await startSignIn(authService)
    const token = 'jkl_pro_' + 'b'.repeat(40)
    const original = globalThis.fetch
    let requests = 0
    globalThis.fetch = async (url, init) => {
      requests++
      assert.equal(url, 'https://www.jokalala.com/api/auth/vscode')
      assert.equal(init?.redirect, 'error')
      const body = JSON.parse(String(init?.body))
      assert.equal(body.code, code)
      const { createHash } = await import('crypto')
      assert.equal(
        createHash('sha256').update(body.verifier).digest('base64url'),
        params.get('code_challenge')
      )
      return new Response(JSON.stringify({ token, userId: '123' }))
    }
    try {
      const uri = callback(`code=${code}&state=${params.get('state')}`)
      await authService.handleAuthCallback(uri)
      await authService.handleAuthCallback(uri)
      assert.equal(requests, 1)
      assert.equal(await context.secrets.get('jokalala.auth.token'), token)
    } finally {
      globalThis.fetch = original
    }
  })
})

// ── AuthService session lifecycle ────────────────────────────────────────────

suite('AuthService session lifecycle', () => {
  function createMockContext(): vscode.ExtensionContext {
    const secretStorage = new Map<string, string>()
    return {
      secrets: {
        get: async (key: string) => secretStorage.get(key),
        store: async (key: string, value: string) => {
          secretStorage.set(key, value)
        },
        delete: async (key: string) => {
          secretStorage.delete(key)
        },
        onDidChange: new vscode.EventEmitter<vscode.SecretStorageChangeEvent>()
          .event,
      },
    } as any
  }

  test('initialize() restores a previously stored token', async () => {
    const context = createMockContext()
    await context.secrets.store('jokalala.auth.token', 'jkl_pro_' + 'd'.repeat(40))
    await context.secrets.store('jokalala.auth.userId', 'user-456')

    const authService = new AuthService(context)
    await authService.initialize()

    assert.strictEqual(authService.isAuthenticated, true)
    assert.strictEqual(authService.token, 'jkl_pro_' + 'd'.repeat(40))
  })

  test('signOut() clears the stored token', async () => {
    const context = createMockContext()
    const authService = new AuthService(context)
    const token = 'jkl_pro_' + 'e'.repeat(40)
    await context.secrets.store('jokalala.auth.token', token)
    await authService.initialize()

    await authService.signOut()

    assert.strictEqual(authService.isAuthenticated, false)
    assert.strictEqual(await context.secrets.get('jokalala.auth.token'), undefined)
  })

  test('invalidateSession() clears the token without a manual sign-out', async () => {
    const context = createMockContext()
    const authService = new AuthService(context)
    const token = 'jkl_pro_' + 'f'.repeat(40)
    await context.secrets.store('jokalala.auth.token', token)
    await authService.initialize()

    await authService.invalidateSession()

    assert.strictEqual(authService.isAuthenticated, false)
    assert.strictEqual(authService.getAuthHeaders().Authorization, undefined)
  })

  test('getAuthHeaders() returns a Bearer header when authenticated, empty object otherwise', async () => {
    const context = createMockContext()
    const authService = new AuthService(context)

    assert.deepStrictEqual(authService.getAuthHeaders(), {})

    const token = 'jkl_pro_' + 'g'.repeat(40)
    await context.secrets.store('jokalala.auth.token', token)
    await authService.initialize()

    assert.strictEqual(authService.getAuthHeaders().Authorization, `Bearer ${token}`)
  })
})
