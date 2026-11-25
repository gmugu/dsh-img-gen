import { afterEach, describe, expect, it, vi } from 'vitest'
import { routeUrl } from '../src/client/index.js'

// The Host resolves its own logical channels against `document.baseURI`, which is
// what keeps a deployment behind a path-prefixed reverse proxy working. These
// cases pin that the plugin's own routes follow the same rule.
describe('routeUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('leaves the route alone when there is no document', () => {
    expect(routeUrl('/plugins/dsh-image-gen/test')).toBe('/plugins/dsh-image-gen/test')
  })

  it('resolves against a root-served document base', () => {
    vi.stubGlobal('document', { baseURI: 'http://127.0.0.1:3080/' })
    expect(routeUrl('/plugins/dsh-image-gen/test')).toBe('http://127.0.0.1:3080/plugins/dsh-image-gen/test')
  })

  it('keeps a reverse-proxy path prefix', () => {
    vi.stubGlobal('document', { baseURI: 'https://example.test/dsh/' })
    expect(routeUrl('/plugins/dsh-image-gen/subscription-status')).toBe('https://example.test/dsh/plugins/dsh-image-gen/subscription-status')
  })

  it('replaces the file name when the page URL names a document', () => {
    vi.stubGlobal('document', { baseURI: 'https://example.test/dsh/index.html' })
    expect(routeUrl('/plugins/dsh-image-gen/test')).toBe('https://example.test/dsh/plugins/dsh-image-gen/test')
  })

  it('falls back to the raw route for an unusable base', () => {
    vi.stubGlobal('document', { baseURI: 'not a url' })
    expect(routeUrl('/plugins/dsh-image-gen/test')).toBe('/plugins/dsh-image-gen/test')
  })
})
