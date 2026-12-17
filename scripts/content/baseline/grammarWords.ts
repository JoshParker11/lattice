// Grammar words for the Lesson 3 structures: postpositions, object pronouns, possessives, the quote
// word ani and the object marker ni. Draft until the tutor checks them.

import type { GrammarWord } from './types'

export const GRAMMAR_WORDS: GrammarWord[] = [
  // Postpositions, written as separate words after the noun: table meedha, bank daggara
  { rom: 'meedha', te: 'మీద', en: 'on, on top of', role: 'postposition', cell: 'te.pp.on' },
  { rom: 'kindha', te: 'కింద', en: 'under, below', role: 'postposition', cell: 'te.pp.under' },
  { rom: 'lopala', te: 'లోపల', en: 'inside', role: 'postposition', cell: 'te.pp.inside' },
  { rom: 'bayata', te: 'బయట', en: 'outside', role: 'postposition', cell: 'te.pp.outside' },
  { rom: 'daggara', te: 'దగ్గర', en: 'near; at (someone\'s place)', role: 'postposition', cell: 'te.pp.near' },
  { rom: 'pakkana', te: 'పక్కన', en: 'beside, next to', role: 'postposition', cell: 'te.pp.beside' },
  { rom: 'mundhu', te: 'ముందు', en: 'in front of; before', role: 'postposition', cell: 'te.pp.before' },
  { rom: 'venaka', te: 'వెనక', en: 'behind', role: 'postposition', cell: 'te.pp.behind' },
  { rom: 'tho', te: 'తో', en: 'with', role: 'postposition', cell: 'te.pp.with' },
  { rom: 'kosam', te: 'కోసం', en: 'for (the sake of)', role: 'postposition', cell: 'te.pp.for' },
  { rom: 'gurinchi', te: 'గురించి', en: 'about', role: 'postposition', cell: 'te.pp.about' },
  { rom: 'nunchi', te: 'నుంచి', en: 'from', role: 'postposition', cell: 'te.pp.from' },
  { rom: 'varaku', te: 'వరకు', en: 'until, up to', role: 'postposition', cell: 'te.pp.until' },
  { rom: 'tharvaatha', te: 'తర్వాత', en: 'after; later', role: 'postposition', cell: 'te.pp.after' },

  // Object pronouns (me, you, him …)
  { rom: 'nannu', te: 'నన్ను', en: 'me', role: 'object', of: 'nenu' },
  { rom: 'ninnu', te: 'నిన్ను', en: 'you (informal)', role: 'object', of: 'nuvvu' },
  { rom: 'mimmalni', te: 'మిమ్మల్ని', en: 'you (respectful / plural)', role: 'object', of: 'meeru' },
  { rom: 'athanni', te: 'అతన్ని', en: 'him (that man)', role: 'object', of: 'athanu' },
  { rom: 'aamenu', te: 'ఆమెను', en: 'her (that woman)', role: 'object', of: 'aame' },
  { rom: 'vaallani', te: 'వాళ్ళని', en: 'them (those people)', role: 'object', of: 'vaallu' },
  { rom: 'mammalni', te: 'మమ్మల్ని', en: 'us (not you)', role: 'object', of: 'memu' },
  { rom: 'manalni', te: 'మనల్ని', en: 'us (you and me)', role: 'object', of: 'manamu' },
  { rom: 'ithanni', te: 'ఇతన్ని', en: 'him (this man)', role: 'object', of: 'ithanu' },
  { rom: 'eemenu', te: 'ఈమెను', en: 'her (this woman)', role: 'object', of: 'eeme' },
  { rom: 'veellani', te: 'వీళ్ళని', en: 'them (these people)', role: 'object', of: 'veellu' },
  { rom: 'thananu', te: 'తనను', en: 'him / her (semi-formal)', role: 'object', of: 'thanu' },

  // Possessives (naa and mana already exist)
  { rom: 'nee', te: 'నీ', en: 'your (informal)', role: 'possessive', of: 'nuvvu' },
  { rom: 'mee', te: 'మీ', en: 'your (respectful / plural)', role: 'possessive', of: 'meeru' },
  { rom: 'maa', te: 'మా', en: 'our (not yours)', role: 'possessive', of: 'memu' },
  { rom: 'athani', te: 'అతని', en: 'his (that man)', role: 'possessive', of: 'athanu' },
  { rom: 'vaalla', te: 'వాళ్ళ', en: 'their (those people)', role: 'possessive', of: 'vaallu' },
  { rom: 'ithani', te: 'ఇతని', en: 'his (this man)', role: 'possessive', of: 'ithanu' },
  { rom: 'veella', te: 'వీళ్ళ', en: 'their (these people)', role: 'possessive', of: 'veellu' },
  { rom: 'thana', te: 'తన', en: 'his / her (semi-formal)', role: 'possessive', of: 'thanu' },

  // Quote and case
  { rom: 'ani', te: 'అని', en: 'that … (quotes what was said or thought)', role: 'quote' },
  { rom: 'ni', te: 'ని', en: 'object marker after a name or noun (Ravi ni)', role: 'case' },
]
