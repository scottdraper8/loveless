// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

export function createDatasetLoader<T>(
  open: (url: string) => Promise<T>,
): (url: string) => Promise<T> {
  const cache = new Map<string, Promise<T>>()
  return (url) => {
    const existing = cache.get(url)
    if (existing) return existing
    const pending = open(url).catch((error: unknown) => {
      cache.delete(url)
      throw error
    })
    cache.set(url, pending)
    return pending
  }
}
