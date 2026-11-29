import { describe, expect, it } from 'vitest'
import { nextTrackId, previousTrackId, shuffledQueue } from './player'

describe('очередь плеера', () => {
  const queue = ['a', 'b', 'c']

  it('переходит на следующий трек и зацикливает очередь при repeat all', () => {
    expect(nextTrackId(queue, 'a', 'off', false)).toBe('b')
    expect(nextTrackId(queue, 'c', 'all', false)).toBe('a')
  })

  it('повторяет один трек и не выходит за начало очереди', () => {
    expect(nextTrackId(queue, 'b', 'one', false)).toBe('b')
    expect(previousTrackId(queue, 'a')).toBeNull()
    expect(previousTrackId(queue, 'b')).toBe('a')
  })

  it('сохраняет текущий трек первым при перемешивании', () => {
    expect(shuffledQueue(queue, 'b')[0]).toBe('b')
    expect(new Set(shuffledQueue(queue, 'b'))).toEqual(new Set(queue))
  })
})
