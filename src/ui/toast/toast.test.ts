import { describe, expect, it } from 'vitest'
import { addToast } from './index'

describe('addToast', () => {
  const t = (id: number, text: string) => ({ id, text })
  it('replaces older toasts of the same kind and keeps the others', () => {
    const list = [t(1, 'Am descărcat orar.xlsx.'), t(2, 'Absență marcată în săptămâna curentă: L., luni.')]
    expect(addToast(list, t(3, 'Absență marcată în săptămâna curentă: L., luni, marți, miercuri.')).map((x) => x.id)).toEqual([1, 3])
  })
  it('never merges toasts without a colon, and keeps three at most', () => {
    const list = [t(1, 'Gata.'), t(2, 'Gata.'), t(3, 'Interval blocat: A.A.')]
    expect(addToast(list, t(4, 'Gata.')).map((x) => x.id)).toEqual([2, 3, 4])
  })
})
