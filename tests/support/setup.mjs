// Shared setup for SolGuard AI Node regression suites.
// Resolves the `@/` TypeScript path alias to `src/` so suites can import app modules directly
// with `node --experimental-transform-types`. Paths are relative to the repository root.
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const SRC_ROOT = path.join(REPO_ROOT, 'src')

function resolveAliasTarget(relative) {
  const base = path.resolve(SRC_ROOT, relative)
  for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (existsSync(candidate)) {
      return candidate
    }
  }
  return `${base}.ts`
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      return nextResolve(pathToFileURL(resolveAliasTarget(specifier.slice(2))).href, context)
    }
    return nextResolve(specifier, context)
  },
})

/** File URL for a path relative to the repository root, for dynamic `import()`. */
export function repoUrl(relativePath) {
  return pathToFileURL(path.join(REPO_ROOT, relativePath)).href
}

/** Absolute path for a path relative to the repository root. */
export function repoPath(relativePath) {
  return path.join(REPO_ROOT, relativePath)
}
