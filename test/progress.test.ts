import type {ProgressTrackerInstance, StarTrekEra, StarTrekItem} from '../src/modules/types.js'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {starTrekData} from '../src/data/star-trek-data.js'
import {
  calculateEpisodeProgress,
  calculateSeasonProgress,
  createProgressTracker,
  getEpisodesForItem,
  hasEpisodeData,
} from '../src/modules/progress.js'

// Derive fixtures from the real dataset so the tests do not depend on specific counts.
const eras = starTrekData as StarTrekEra[]
const allItems: StarTrekItem[] = eras.flatMap(era => era.items)
const totalItems = allItems.length
const seriesWithEpisodes = allItems.filter(
  item => item.episodeData !== undefined && item.episodeData.length > 0,
)
const itemWithoutEpisodes = allItems.find(
  item => item.episodeData === undefined || item.episodeData.length === 0,
)
const series = seriesWithEpisodes[0] as StarTrekItem
const seriesEpisodes = series.episodeData ?? []
const firstEpisode = seriesEpisodes[0]
const firstEra = eras[0] as StarTrekEra
const firstItem = firstEra.items[0] as StarTrekItem
const secondItem = allItems.find(item => item.id !== firstItem.id) as StarTrekItem

if (firstEpisode === undefined) {
  throw new Error('Test dataset must contain at least one series with episode data')
}
if (itemWithoutEpisodes === undefined) {
  throw new Error('Test dataset must contain at least one item without episode data')
}

const seasonNumbers = [...new Set(seriesEpisodes.map(episode => episode.season))]
const firstSeasonEpisodes = seriesEpisodes.filter(episode => episode.season === firstEpisode.season)
const totalSeasons = seriesWithEpisodes.reduce(
  (sum, item) => sum + new Set((item.episodeData ?? []).map(episode => episode.season)).size,
  0,
)

describe('ProgressTracker', () => {
  let progressTracker: ProgressTrackerInstance

  beforeEach(() => {
    progressTracker = createProgressTracker()
  })

  it('should initialize with empty watched items', () => {
    expect(progressTracker.getWatchedItems()).toEqual([])
  })

  it('should toggle item correctly', () => {
    const itemId = 'test-item'

    progressTracker.toggleItem(itemId)
    expect(progressTracker.isWatched(itemId)).toBe(true)

    progressTracker.toggleItem(itemId)
    expect(progressTracker.isWatched(itemId)).toBe(false)
  })

  it('should set watched items', () => {
    const items = ['item1', 'item2', 'item3']
    progressTracker.setWatchedItems(items)

    expect(progressTracker.getWatchedItems()).toEqual(items)
  })

  it('should reset progress', () => {
    progressTracker.setWatchedItems(['item1', 'item2'])
    progressTracker.resetProgress()

    expect(progressTracker.getWatchedItems()).toEqual([])
  })

  it('should calculate overall progress correctly', () => {
    progressTracker.setWatchedItems(['item1', 'item2'])

    // This test validates that progress calculation methods work
    // In a real test environment, we'd mock the starTrekData import
    const overall = progressTracker.calculateOverallProgress()
    expect(overall).toHaveProperty('total')
    expect(overall).toHaveProperty('completed')
    expect(overall).toHaveProperty('percentage')
  })
})

describe('createProgressTracker', () => {
  let tracker: ProgressTrackerInstance

  beforeEach(() => {
    localStorage.clear()
    tracker = createProgressTracker()
  })

  afterEach(() => {
    tracker.removeAllListeners()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  describe('initial state', () => {
    it('should start with no watched items', () => {
      expect(tracker.getWatchedItems()).toEqual([])
      expect(tracker.isWatched(firstItem.id)).toBe(false)
    })

    it('should keep state private to each factory instance', () => {
      const other = createProgressTracker()
      tracker.toggleItem(firstItem.id)

      expect(tracker.isWatched(firstItem.id)).toBe(true)
      expect(other.isWatched(firstItem.id)).toBe(false)
    })

    it('should report zero overall progress', () => {
      expect(tracker.calculateOverallProgress()).toEqual({
        total: totalItems,
        completed: 0,
        percentage: 0,
      })
    })

    it('should report zero progress for every era', () => {
      const eraProgress = tracker.calculateEraProgress()

      expect(eraProgress).toHaveLength(eras.length)
      for (const progress of eraProgress) {
        expect(progress.completed).toBe(0)
        expect(progress.percentage).toBe(0)
      }
    })
  })

  describe('setWatchedItems()', () => {
    it('should replace the watched item list', () => {
      tracker.setWatchedItems([firstItem.id])

      expect(tracker.getWatchedItems()).toEqual([firstItem.id])
      expect(tracker.isWatched(firstItem.id)).toBe(true)
    })

    it('should overwrite previously watched items', () => {
      tracker.setWatchedItems([firstItem.id])
      tracker.setWatchedItems([secondItem.id])

      expect(tracker.getWatchedItems()).toEqual([secondItem.id])
      expect(tracker.isWatched(firstItem.id)).toBe(false)
    })

    it('should fall back to an empty list when given a non-array value', () => {
      tracker.setWatchedItems([firstItem.id])
      tracker.setWatchedItems(null as unknown as string[])

      expect(tracker.getWatchedItems()).toEqual([])
    })

    it('should fall back to an empty list when given undefined', () => {
      tracker.setWatchedItems([firstItem.id])
      tracker.setWatchedItems(undefined as unknown as string[])

      expect(tracker.getWatchedItems()).toEqual([])
    })

    it('should accept an empty array', () => {
      tracker.setWatchedItems([firstItem.id])
      tracker.setWatchedItems([])

      expect(tracker.getWatchedItems()).toEqual([])
    })

    it('should emit progress-update with overall and era progress', () => {
      const listener = vi.fn()
      tracker.on('progress-update', listener)

      tracker.setWatchedItems([firstItem.id])

      expect(listener).toHaveBeenCalledTimes(1)
      const payload = listener.mock.calls[0]?.[0]
      expect(payload.overall).toEqual({
        total: totalItems,
        completed: 1,
        percentage: Math.round((1 / totalItems) * 100),
      })
      expect(payload.eraProgress).toHaveLength(eras.length)
    })

    it('should emit progress-update even when the input is invalid', () => {
      const listener = vi.fn()
      tracker.on('progress-update', listener)

      tracker.setWatchedItems('nope' as unknown as string[])

      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener.mock.calls[0]?.[0].overall.completed).toBe(0)
    })

    it('should not emit item-toggle', () => {
      const listener = vi.fn()
      tracker.on('item-toggle', listener)

      tracker.setWatchedItems([firstItem.id])

      expect(listener).not.toHaveBeenCalled()
    })
  })

  describe('toggleItem()', () => {
    it('should mark an unwatched item as watched and back', () => {
      tracker.toggleItem(firstItem.id)
      expect(tracker.isWatched(firstItem.id)).toBe(true)

      tracker.toggleItem(firstItem.id)
      expect(tracker.isWatched(firstItem.id)).toBe(false)
      expect(tracker.getWatchedItems()).toEqual([])
    })

    it('should emit item-toggle with the new watched state', () => {
      const listener = vi.fn()
      tracker.on('item-toggle', listener)

      tracker.toggleItem(firstItem.id)
      tracker.toggleItem(firstItem.id)

      expect(listener).toHaveBeenCalledTimes(2)
      expect(listener).toHaveBeenNthCalledWith(1, {itemId: firstItem.id, isWatched: true})
      expect(listener).toHaveBeenNthCalledWith(2, {itemId: firstItem.id, isWatched: false})
    })

    it('should emit progress-update after each toggle', () => {
      const listener = vi.fn()
      tracker.on('progress-update', listener)

      tracker.toggleItem(firstItem.id)

      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener.mock.calls[0]?.[0].overall.completed).toBe(1)

      tracker.toggleItem(firstItem.id)

      expect(listener).toHaveBeenCalledTimes(2)
      expect(listener.mock.calls[1]?.[0].overall.completed).toBe(0)
    })

    it('should emit item-toggle before progress-update', () => {
      const order: string[] = []
      tracker.on('item-toggle', () => order.push('item-toggle'))
      tracker.on('progress-update', () => order.push('progress-update'))

      tracker.toggleItem(firstItem.id)

      expect(order).toEqual(['item-toggle', 'progress-update'])
    })

    it('should only remove the toggled item', () => {
      tracker.setWatchedItems([firstItem.id, secondItem.id])

      tracker.toggleItem(firstItem.id)

      expect(tracker.getWatchedItems()).toEqual([secondItem.id])
    })

    it('should keep the progress-update era data consistent with watched items', () => {
      const listener = vi.fn()
      tracker.on('progress-update', listener)

      tracker.toggleItem(firstItem.id)

      const eraProgress = listener.mock.calls[0]?.[0].eraProgress
      const firstEraProgress = eraProgress.find(
        (progress: {eraId: string}) => progress.eraId === firstEra.id,
      )
      expect(firstEraProgress.completed).toBe(1)
    })
  })

  describe('resetProgress()', () => {
    it('should clear all watched items', () => {
      tracker.setWatchedItems([firstItem.id, secondItem.id])

      tracker.resetProgress()

      expect(tracker.getWatchedItems()).toEqual([])
      expect(tracker.calculateOverallProgress().completed).toBe(0)
    })

    it('should emit progress-update with zero completion', () => {
      tracker.setWatchedItems([firstItem.id])
      const listener = vi.fn()
      tracker.on('progress-update', listener)

      tracker.resetProgress()

      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener.mock.calls[0]?.[0].overall).toEqual({
        total: totalItems,
        completed: 0,
        percentage: 0,
      })
    })

    it('should be safe to call on an empty tracker', () => {
      expect(() => tracker.resetProgress()).not.toThrow()
      expect(tracker.getWatchedItems()).toEqual([])
    })
  })

  describe('getWatchedItems()', () => {
    it('should return a copy that does not affect internal state', () => {
      tracker.setWatchedItems([firstItem.id])

      const copy = tracker.getWatchedItems()
      copy.push('bogus-id')

      expect(tracker.getWatchedItems()).toEqual([firstItem.id])
      expect(tracker.isWatched('bogus-id')).toBe(false)
    })
  })

  describe('isWatched()', () => {
    it('should return false for unknown ids', () => {
      expect(tracker.isWatched('does-not-exist')).toBe(false)
      expect(tracker.isWatched('')).toBe(false)
    })
  })

  describe('updateProgress()', () => {
    it('should emit progress-update reflecting current state', () => {
      tracker.setWatchedItems([firstItem.id])
      const listener = vi.fn()
      tracker.on('progress-update', listener)

      tracker.updateProgress()

      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener.mock.calls[0]?.[0].overall.completed).toBe(1)
    })

    it('should emit progress-update on an empty tracker', () => {
      const listener = vi.fn()
      tracker.on('progress-update', listener)

      tracker.updateProgress()

      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener.mock.calls[0]?.[0].overall.completed).toBe(0)
    })

    it('should not change the watched items', () => {
      tracker.setWatchedItems([firstItem.id])

      tracker.updateProgress()

      expect(tracker.getWatchedItems()).toEqual([firstItem.id])
    })
  })

  describe('calculateOverallProgress()', () => {
    it('should compute completed count and rounded percentage', () => {
      const watched = allItems.slice(0, 3).map(item => item.id)
      tracker.setWatchedItems(watched)

      expect(tracker.calculateOverallProgress()).toEqual({
        total: totalItems,
        completed: 3,
        percentage: Math.round((3 / totalItems) * 100),
      })
    })

    it('should report 100% when every item is watched', () => {
      tracker.setWatchedItems(allItems.map(item => item.id))

      expect(tracker.calculateOverallProgress()).toEqual({
        total: totalItems,
        completed: totalItems,
        percentage: 100,
      })
    })
  })

  describe('calculateEraProgress()', () => {
    it('should return one entry per era in dataset order', () => {
      expect(tracker.calculateEraProgress().map(progress => progress.eraId)).toEqual(
        eras.map(era => era.id),
      )
    })

    it('should count only watched items belonging to each era', () => {
      tracker.setWatchedItems([firstItem.id])

      const eraProgress = tracker.calculateEraProgress()
      const first = eraProgress.find(progress => progress.eraId === firstEra.id)

      expect(first).toEqual({
        eraId: firstEra.id,
        total: firstEra.items.length,
        completed: 1,
        percentage: Math.round((1 / firstEra.items.length) * 100),
      })
      for (const progress of eraProgress.filter(entry => entry.eraId !== firstEra.id)) {
        expect(progress.completed).toBe(0)
      }
    })

    it('should ignore unknown ids', () => {
      tracker.setWatchedItems(['does-not-exist'])

      for (const progress of tracker.calculateEraProgress()) {
        expect(progress.completed).toBe(0)
        expect(progress.percentage).toBe(0)
      }
    })

    it('should report 100% for a fully watched era', () => {
      tracker.setWatchedItems(firstEra.items.map(item => item.id))

      const first = tracker.calculateEraProgress().find(progress => progress.eraId === firstEra.id)

      expect(first?.completed).toBe(firstEra.items.length)
      expect(first?.percentage).toBe(100)
    })
  })

  describe('event listeners', () => {
    it('should stop notifying after off()', () => {
      const listener = vi.fn()
      tracker.on('item-toggle', listener)
      tracker.off('item-toggle', listener)

      tracker.toggleItem(firstItem.id)

      expect(listener).not.toHaveBeenCalled()
    })

    it('should invoke once() listeners a single time', () => {
      const listener = vi.fn()
      tracker.once('item-toggle', listener)

      tracker.toggleItem(firstItem.id)
      tracker.toggleItem(firstItem.id)

      expect(listener).toHaveBeenCalledTimes(1)
    })

    it('should remove listeners for an event with removeAllListeners(event)', () => {
      const toggleListener = vi.fn()
      const updateListener = vi.fn()
      tracker.on('item-toggle', toggleListener)
      tracker.on('progress-update', updateListener)

      tracker.removeAllListeners('item-toggle')
      tracker.toggleItem(firstItem.id)

      expect(toggleListener).not.toHaveBeenCalled()
      expect(updateListener).toHaveBeenCalledTimes(1)
    })

    it('should remove every listener with removeAllListeners()', () => {
      const toggleListener = vi.fn()
      const updateListener = vi.fn()
      tracker.on('item-toggle', toggleListener)
      tracker.on('progress-update', updateListener)

      tracker.removeAllListeners()
      tracker.toggleItem(firstItem.id)

      expect(toggleListener).not.toHaveBeenCalled()
      expect(updateListener).not.toHaveBeenCalled()
    })

    it('should notify multiple listeners for the same event', () => {
      const first = vi.fn()
      const second = vi.fn()
      tracker.on('item-toggle', first)
      tracker.on('item-toggle', second)

      tracker.toggleItem(firstItem.id)

      expect(first).toHaveBeenCalledTimes(1)
      expect(second).toHaveBeenCalledTimes(1)
    })
  })

  describe('persistence', () => {
    it('should not read from or write to localStorage itself', () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem')
      const getItem = vi.spyOn(Storage.prototype, 'getItem')

      tracker.setWatchedItems([firstItem.id])
      tracker.toggleItem(secondItem.id)
      tracker.resetProgress()

      expect(setItem).not.toHaveBeenCalled()
      expect(getItem).not.toHaveBeenCalled()
      expect(localStorage.length).toBe(0)
    })

    it('should let callers restore state from stored ids', () => {
      localStorage.setItem('test-watched', JSON.stringify([firstItem.id]))
      const stored: unknown = JSON.parse(localStorage.getItem('test-watched') ?? '[]')

      tracker.setWatchedItems(stored as string[])

      expect(tracker.isWatched(firstItem.id)).toBe(true)
    })
  })
})

describe('calculateSeasonProgress()', () => {
  it('should return null for an unknown series id', () => {
    expect(calculateSeasonProgress('does-not-exist', 1, [])).toBeNull()
  })

  it('should return null for an empty series id', () => {
    expect(calculateSeasonProgress('', 1, [])).toBeNull()
  })

  it('should return null for an item without episode data', () => {
    expect(calculateSeasonProgress(itemWithoutEpisodes.id, 1, [])).toBeNull()
  })

  it('should return null for a season that does not exist', () => {
    expect(calculateSeasonProgress(series.id, 9999, [])).toBeNull()
    expect(calculateSeasonProgress(series.id, 0, [])).toBeNull()
    expect(calculateSeasonProgress(series.id, -1, [])).toBeNull()
  })

  it('should return zero progress when nothing is watched', () => {
    const progress = calculateSeasonProgress(series.id, firstEpisode.season, [])

    expect(progress).not.toBeNull()
    expect(progress?.seriesId).toBe(series.id)
    expect(progress?.season).toBe(firstEpisode.season)
    expect(progress?.totalEpisodes).toBe(firstSeasonEpisodes.length)
    expect(progress?.total).toBe(firstSeasonEpisodes.length)
    expect(progress?.watchedEpisodes).toBe(0)
    expect(progress?.completed).toBe(0)
    expect(progress?.percentage).toBe(0)
    expect(progress?.episodeProgress).toHaveLength(firstSeasonEpisodes.length)
    for (const episode of progress?.episodeProgress ?? []) {
      expect(episode.isWatched).toBe(false)
      expect(episode.watchedAt).toBeUndefined()
    }
  })

  it('should describe each episode in the season', () => {
    const progress = calculateSeasonProgress(series.id, firstEpisode.season, [])

    expect(progress?.episodeProgress.map(episode => episode.episodeId)).toEqual(
      firstSeasonEpisodes.map(episode => episode.id),
    )
    for (const episode of progress?.episodeProgress ?? []) {
      expect(episode.seriesId).toBe(series.id)
      expect(episode.season).toBe(firstEpisode.season)
    }
  })

  it('should mark watched episodes and stamp them with an ISO watchedAt', () => {
    const progress = calculateSeasonProgress(series.id, firstEpisode.season, [firstEpisode.id])

    const watched = progress?.episodeProgress.find(episode => episode.episodeId === firstEpisode.id)
    expect(watched?.isWatched).toBe(true)
    expect(watched?.watchedAt).toBeDefined()
    expect(new Date(watched?.watchedAt ?? '').toISOString()).toBe(watched?.watchedAt)
    expect(progress?.watchedEpisodes).toBe(1)
    expect(progress?.completed).toBe(1)
    expect(progress?.percentage).toBe(Math.round((1 / firstSeasonEpisodes.length) * 100))
  })

  it('should report 100% when every episode in the season is watched', () => {
    const progress = calculateSeasonProgress(
      series.id,
      firstEpisode.season,
      firstSeasonEpisodes.map(episode => episode.id),
    )

    expect(progress?.watchedEpisodes).toBe(firstSeasonEpisodes.length)
    expect(progress?.percentage).toBe(100)
  })

  it('should ignore watched ids from other seasons and unknown ids', () => {
    const progress = calculateSeasonProgress(series.id, firstEpisode.season, [
      'does-not-exist',
      series.id,
    ])

    expect(progress?.watchedEpisodes).toBe(0)
    expect(progress?.percentage).toBe(0)
  })

  it('should only include episodes from the requested season', () => {
    const otherSeason = seasonNumbers.find(season => season !== firstEpisode.season)
    if (otherSeason === undefined) {
      return
    }
    const expected = seriesEpisodes.filter(episode => episode.season === otherSeason)

    const progress = calculateSeasonProgress(series.id, otherSeason, [])

    expect(progress?.season).toBe(otherSeason)
    expect(progress?.totalEpisodes).toBe(expected.length)
  })
})

describe('calculateEpisodeProgress()', () => {
  it('should return one entry per season for every series with episodes', () => {
    const progress = calculateEpisodeProgress([])

    expect(progress).toHaveLength(totalSeasons)
    for (const season of progress) {
      expect(season.watchedEpisodes).toBe(0)
      expect(season.percentage).toBe(0)
    }
  })

  it('should include each season of the first series', () => {
    const progress = calculateEpisodeProgress([]).filter(entry => entry.seriesId === series.id)

    expect(progress.map(entry => entry.season).sort((a, b) => a - b)).toEqual(
      [...seasonNumbers].sort((a, b) => a - b),
    )
  })

  it('should reflect watched episodes in the matching season only', () => {
    const progress = calculateEpisodeProgress([firstEpisode.id])

    const matching = progress.find(
      entry => entry.seriesId === series.id && entry.season === firstEpisode.season,
    )
    expect(matching?.watchedEpisodes).toBe(1)
    expect(progress.reduce((sum, entry) => sum + entry.watchedEpisodes, 0)).toBe(1)
  })

  it('should not include items without episode data', () => {
    const progress = calculateEpisodeProgress([])

    expect(progress.some(entry => entry.seriesId === itemWithoutEpisodes.id)).toBe(false)
  })
})

describe('hasEpisodeData()', () => {
  it('should return true for an item with episode data', () => {
    expect(hasEpisodeData(series.id)).toBe(true)
  })

  it('should return false for an item without episode data', () => {
    expect(hasEpisodeData(itemWithoutEpisodes.id)).toBe(false)
  })

  it('should return false for unknown or empty ids', () => {
    expect(hasEpisodeData('does-not-exist')).toBe(false)
    expect(hasEpisodeData('')).toBe(false)
  })
})

describe('getEpisodesForItem()', () => {
  it('should return the episodes for a series', () => {
    expect(getEpisodesForItem(series.id)).toEqual(seriesEpisodes)
  })

  it('should return an empty array for an item without episode data', () => {
    expect(getEpisodesForItem(itemWithoutEpisodes.id)).toEqual([])
  })

  it('should return an empty array for unknown or empty ids', () => {
    expect(getEpisodesForItem('does-not-exist')).toEqual([])
    expect(getEpisodesForItem('')).toEqual([])
  })
})
