import type {EpisodeTrackerInstance, StarTrekEra, StarTrekItem} from '../src/modules/types.js'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {starTrekData} from '../src/data/star-trek-data.js'
import {createEpisodeTracker} from '../src/modules/episode-tracker.js'

// Derive fixtures from the real dataset so the tests do not depend on specific episode counts.
const seriesWithEpisodes: StarTrekItem[] = (starTrekData as StarTrekEra[])
  .flatMap(era => era.items)
  .filter(item => item.episodeData !== undefined && item.episodeData.length > 0)
const series = seriesWithEpisodes[0] as StarTrekItem
const seriesEpisodes = series.episodeData ?? []
const firstEpisode = seriesEpisodes[0]
const totalEpisodes = seriesWithEpisodes.reduce(
  (sum, item) => sum + (item.episodeData?.length ?? 0),
  0,
)

if (firstEpisode === undefined) {
  throw new Error('Test dataset must contain at least one series with episode data')
}

const seasonEpisodes = seriesEpisodes.filter(episode => episode.season === firstEpisode.season)

describe('EpisodeTracker', () => {
  let tracker: EpisodeTrackerInstance

  beforeEach(() => {
    tracker = createEpisodeTracker()
  })

  describe('initial state', () => {
    it('should start with no watched episodes', () => {
      expect(tracker.getWatchedEpisodes()).toEqual([])
      expect(tracker.isEpisodeWatched(firstEpisode.id)).toBe(false)
    })

    it('should keep state private to each factory instance', () => {
      const other = createEpisodeTracker()
      tracker.toggleEpisode(firstEpisode.id)

      expect(tracker.isEpisodeWatched(firstEpisode.id)).toBe(true)
      expect(other.isEpisodeWatched(firstEpisode.id)).toBe(false)
    })
  })

  describe('setWatchedEpisodes()', () => {
    it('should replace the watched episode list', () => {
      tracker.setWatchedEpisodes([firstEpisode.id])

      expect(tracker.getWatchedEpisodes()).toEqual([firstEpisode.id])
    })

    it('should fall back to an empty list when given a non-array value', () => {
      tracker.setWatchedEpisodes([firstEpisode.id])
      tracker.setWatchedEpisodes(null as unknown as string[])

      expect(tracker.getWatchedEpisodes()).toEqual([])
    })

    it('should emit episode-progress-update with overall progress', () => {
      const listener = vi.fn()
      tracker.on('episode-progress-update', listener)

      tracker.setWatchedEpisodes([firstEpisode.id])

      expect(listener).toHaveBeenCalledTimes(1)
      const payload = listener.mock.calls[0]?.[0]
      expect(payload.overallProgress.total).toBe(totalEpisodes)
      expect(payload.overallProgress.completed).toBe(1)
      expect(payload.overallProgress.percentage).toBe(Math.round((1 / totalEpisodes) * 100))
    })
  })

  describe('toggleEpisode()', () => {
    it('should mark an unwatched episode as watched and back', () => {
      tracker.toggleEpisode(firstEpisode.id)
      expect(tracker.isEpisodeWatched(firstEpisode.id)).toBe(true)

      tracker.toggleEpisode(firstEpisode.id)
      expect(tracker.isEpisodeWatched(firstEpisode.id)).toBe(false)
    })

    it('should emit episode-toggle with episode details', () => {
      const listener = vi.fn()
      tracker.on('episode-toggle', listener)

      tracker.toggleEpisode(firstEpisode.id)

      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({
          episodeId: firstEpisode.id,
          isWatched: true,
          seriesId: series.id,
          season: firstEpisode.season,
          episode: firstEpisode.episode,
        }),
      )
    })

    it('should emit the owning series id even when episode ids carry a numeric suffix', () => {
      const suffixedItem = seriesWithEpisodes.find(item =>
        item.episodeData?.some(episode => !/_e\d+$/.test(episode.id)),
      )
      const suffixedEpisode = suffixedItem?.episodeData?.find(episode => !/_e\d+$/.test(episode.id))
      if (suffixedItem === undefined || suffixedEpisode === undefined) {
        throw new Error('Test dataset must contain an episode id with a numeric suffix')
      }
      const listener = vi.fn()
      tracker.on('episode-toggle', listener)

      tracker.toggleEpisode(suffixedEpisode.id)

      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({episodeId: suffixedEpisode.id, seriesId: suffixedItem.id}),
      )
    })

    it('should report isWatched false when toggled off', () => {
      tracker.setWatchedEpisodes([firstEpisode.id])
      const listener = vi.fn()
      tracker.on('episode-toggle', listener)

      tracker.toggleEpisode(firstEpisode.id)

      expect(listener).toHaveBeenCalledWith(expect.objectContaining({isWatched: false}))
    })

    it('should not emit episode-toggle for an unknown episode but still update progress', () => {
      const toggleListener = vi.fn()
      const progressListener = vi.fn()
      tracker.on('episode-toggle', toggleListener)
      tracker.on('episode-progress-update', progressListener)

      tracker.toggleEpisode('does_not_exist_s0_e00')

      expect(toggleListener).not.toHaveBeenCalled()
      expect(progressListener).toHaveBeenCalledTimes(1)
    })
  })

  describe('season operations', () => {
    it('should mark every episode in a season as watched', () => {
      tracker.markSeasonWatched(series.id, firstEpisode.season)

      const watched = tracker.getWatchedEpisodes()
      expect(watched).toHaveLength(seasonEpisodes.length)
      for (const episode of seasonEpisodes) {
        expect(tracker.isEpisodeWatched(episode.id)).toBe(true)
      }
    })

    it('should not duplicate episodes that are already watched', () => {
      tracker.setWatchedEpisodes([firstEpisode.id])

      tracker.markSeasonWatched(series.id, firstEpisode.season)

      expect(tracker.getWatchedEpisodes()).toHaveLength(seasonEpisodes.length)
    })

    it('should emit season-toggle and bulk-operation-complete when marking watched', () => {
      const seasonListener = vi.fn()
      const bulkListener = vi.fn()
      tracker.on('season-toggle', seasonListener)
      tracker.on('bulk-operation-complete', bulkListener)

      tracker.markSeasonWatched(series.id, firstEpisode.season)

      expect(seasonListener).toHaveBeenCalledWith({
        seriesId: series.id,
        season: firstEpisode.season,
        isWatched: true,
        episodeIds: seasonEpisodes.map(episode => episode.id),
      })
      expect(bulkListener).toHaveBeenCalledWith({
        operation: 'mark-season-watched',
        seriesId: series.id,
        season: firstEpisode.season,
        affectedEpisodes: seasonEpisodes.length,
      })
    })

    it('should remove every episode in a season when marking unwatched', () => {
      tracker.markSeasonWatched(series.id, firstEpisode.season)
      const bulkListener = vi.fn()
      tracker.on('bulk-operation-complete', bulkListener)

      tracker.markSeasonUnwatched(series.id, firstEpisode.season)

      expect(tracker.getWatchedEpisodes()).toEqual([])
      expect(bulkListener).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'mark-season-unwatched',
          affectedEpisodes: seasonEpisodes.length,
        }),
      )
    })

    it('should leave unrelated watched episodes alone when marking a season unwatched', () => {
      tracker.setWatchedEpisodes(['unrelated_episode'])
      tracker.markSeasonWatched(series.id, firstEpisode.season)

      tracker.markSeasonUnwatched(series.id, firstEpisode.season)

      expect(tracker.getWatchedEpisodes()).toEqual(['unrelated_episode'])
    })

    it('should affect zero episodes for an unknown series', () => {
      const bulkListener = vi.fn()
      tracker.on('bulk-operation-complete', bulkListener)

      tracker.markSeasonWatched('unknown_series', 1)

      expect(tracker.getWatchedEpisodes()).toEqual([])
      expect(bulkListener).toHaveBeenCalledWith(expect.objectContaining({affectedEpisodes: 0}))
    })
  })

  describe('progress calculation', () => {
    it('should report zero percent for a season with no watched episodes', () => {
      const progress = tracker.calculateSeasonProgress(series.id, firstEpisode.season)

      expect(progress).not.toBeNull()
      expect(progress?.totalEpisodes).toBe(seasonEpisodes.length)
      expect(progress?.watchedEpisodes).toBe(0)
      expect(progress?.percentage).toBe(0)
    })

    it('should report 100 percent once the season is fully watched', () => {
      tracker.markSeasonWatched(series.id, firstEpisode.season)

      const progress = tracker.calculateSeasonProgress(series.id, firstEpisode.season)

      expect(progress?.watchedEpisodes).toBe(seasonEpisodes.length)
      expect(progress?.percentage).toBe(100)
      expect(progress?.episodeProgress.every(entry => entry.isWatched)).toBe(true)
    })

    it('should return null for an unknown season', () => {
      expect(tracker.calculateSeasonProgress(series.id, 9999)).toBeNull()
      expect(tracker.calculateSeasonProgress('unknown_series', 1)).toBeNull()
    })

    it('should include an entry for every season that has episodes', () => {
      const expectedSeasons = new Set(
        seriesWithEpisodes.flatMap(item =>
          (item.episodeData ?? []).map(episode => `${item.id}_${episode.season}`),
        ),
      )

      const all = tracker.calculateEpisodeProgress()

      expect(all).toHaveLength(expectedSeasons.size)
    })
  })

  describe('resetEpisodeProgress()', () => {
    it('should clear all watched episodes and emit a progress update', () => {
      tracker.markSeasonWatched(series.id, firstEpisode.season)
      const listener = vi.fn()
      tracker.on('episode-progress-update', listener)

      tracker.resetEpisodeProgress()

      expect(tracker.getWatchedEpisodes()).toEqual([])
      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener.mock.calls[0]?.[0].overallProgress.completed).toBe(0)
    })
  })

  describe('getWatchedEpisodes()', () => {
    it('should return a copy that cannot mutate internal state', () => {
      tracker.setWatchedEpisodes([firstEpisode.id])

      const copy = tracker.getWatchedEpisodes()
      copy.push('mutated')

      expect(tracker.getWatchedEpisodes()).toEqual([firstEpisode.id])
    })
  })

  describe('event listeners', () => {
    it('should stop calling a listener after off()', () => {
      const listener = vi.fn()
      tracker.on('episode-toggle', listener)
      tracker.off('episode-toggle', listener)

      tracker.toggleEpisode(firstEpisode.id)

      expect(listener).not.toHaveBeenCalled()
    })

    it('should call a once() listener a single time', () => {
      const listener = vi.fn()
      tracker.once('episode-toggle', listener)

      tracker.toggleEpisode(firstEpisode.id)
      tracker.toggleEpisode(firstEpisode.id)

      expect(listener).toHaveBeenCalledTimes(1)
    })

    it('should drop listeners on removeAllListeners()', () => {
      const listener = vi.fn()
      tracker.on('episode-toggle', listener)
      tracker.on('episode-progress-update', listener)

      tracker.removeAllListeners()
      tracker.toggleEpisode(firstEpisode.id)

      expect(listener).not.toHaveBeenCalled()
    })
  })
})
