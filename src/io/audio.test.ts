import { describe, expect, it } from 'vitest'
import { chooseVoice } from './audio'

const v = (name: string, lang: string) => ({ name, lang, voiceURI: name })
const edge = [
  v('Microsoft Aria Online (Natural) - English (United States)', 'en-US'),
  v('Microsoft Shruti Online (Natural) - Telugu (India)', 'te-IN'),
  v('Microsoft Mohan Online (Natural) - Telugu (India)', 'te-IN'),
]

describe('Telugu voice choice', () => {
  it('defaults to the male Telugu voice', () => {
    expect(chooseVoice(edge)?.name).toMatch(/Mohan/)
  })

  it('honours an explicit choice and ignores one that is gone', () => {
    expect(chooseVoice(edge, edge[1].voiceURI)?.name).toMatch(/Shruti/)
    expect(chooseVoice(edge, 'not-on-this-device')?.name).toMatch(/Mohan/)
  })

  it('reads "Female" as not male and falls back to any Telugu voice', () => {
    expect(chooseVoice([v('Google Telugu Female', 'te-IN'), v('Google Telugu Male', 'te-IN')])?.name).toBe('Google Telugu Male')
    expect(chooseVoice([v('Google Telugu Female', 'te-IN')])?.name).toBe('Google Telugu Female')
    expect(chooseVoice([edge[0]])).toBeNull()
  })
})
