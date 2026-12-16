// Types for pages.mjs (imported by src/components/routeMeta.test.ts).
import type { ContentIndex } from '../../src/types'

export interface StaticPage {
  /** Router path without the site base, e.g. "/hospodarske-pravo/testy-2-riven". */
  path: string
  title: string
  /** null = keep the description from index.html. */
  description: string | null
}

export const SITE_NAME: string
export const HOME_TITLE: string
export const SEG: Record<string, string>
export function count(n: number, one: string, few: string, many: string): string
export function pageTitle(parts: string[]): string
export function listPages(content: Pick<ContentIndex, 'subjects' | 'sets' | 'glossaries'> & Partial<Pick<ContentIndex, 'guides'>>): StaticPage[]
