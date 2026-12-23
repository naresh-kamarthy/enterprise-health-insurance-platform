import { Suspense } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { lazyNamed } from './lazyNamed'

afterEach(cleanup)

describe('lazyNamed', () => {
  it('resolves the named export as the lazy default', async () => {
    const LazyPanel = lazyNamed(
      async () => ({ Panel: () => <div>panel-content</div> }),
      'Panel',
    )
    render(
      <Suspense fallback={<div>loading</div>}>
        <LazyPanel />
      </Suspense>,
    )
    expect(await screen.findByText('panel-content')).toBeTruthy()
  })
})
