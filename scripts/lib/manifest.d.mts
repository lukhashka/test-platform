// Types for manifest.mjs (src/lib/routes.test.ts imports the reserved slugs).
export const RESERVED_SUBJECT_SLUGS: string[]
export function slugOf(entry: { id: string; slug?: string }): string
export function validateManifest(m: unknown, opts?: { exists?: (relPath: string) => boolean }): { level: string; where: string; message: string }[]
export function dateFromFileName(name: string): string | undefined
