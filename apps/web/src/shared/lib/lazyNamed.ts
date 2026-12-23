import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

/**
 * `React.lazy` for named exports — keeps heavy sub-components (dialogs,
 * panels, tab bodies) in their own async chunks instead of the page chunk.
 */
export function lazyNamed<P extends object = Record<string, never>>(
  importer: () => Promise<unknown>,
  exportName: string,
): LazyExoticComponent<ComponentType<P>> {
  return lazy(async () => ({
    default: ((await importer()) as Record<string, ComponentType<P>>)[exportName],
  }))
}
