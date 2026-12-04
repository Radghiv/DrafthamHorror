import { describe, it, expect } from 'vitest'

import { withTabooDeckbuilding, tabooEntry } from './Taboo'
import { hasInvestigatorChoices, investigatorChoices } from './InvestigatorChoices'

// Mandy Thompson as ArkhamDB has her, and the entry of the taboo lists that fixes her deck at 50 cards
const MANDY = {
    code: '06002',
    name: 'Mandy Thompson',
    deck_options: [
        { name: 'Deck Size', deck_size_select: ['30', '40', '50'], faction: [] },
        { faction: ['seeker', 'neutral'], level: { min: 0, max: 5 } },
        { name: 'Secondary Class', faction_select: ['mystic', 'rogue', 'survivor'], level: { min: 0, max: 1 }, type: ['event', 'skill'], limit: 10 }
    ],
    deck_requirements: { size: 30, card: { '06008': { '06008': '06008' }, '06009': { '06009': '06009' } } }
}

const TABOOS = [
    { id: 4, cards: [{ code: '01073', xp: 2 }] },
    {
        id: 8,
        cards: [{
            code: '06002',
            text: 'This investigator now reads: "Deck Size: 50"',
            deck_options: [MANDY.deck_options[1], MANDY.deck_options[2]],
            deck_requirements: { ...MANDY.deck_requirements, size: 50 }
        }]
    }
]

const WENDY = {
    code: '90037',
    deck_options: [
        { faction: ['survivor', 'neutral'] },
        { name: 'Trait Choice', option_select: [{ name: 'Blessed' }, { name: 'Cursed' }, { name: 'Blessed and Cursed', size: 5 }] }
    ],
    deck_requirements: { size: 30 }
}

const ROLAND = { code: '01001', deck_options: [{ faction: ['guardian', 'neutral'] }], deck_requirements: { size: 30 } }

const SETTINGS = { secondaryClass: '', classChoices: { faction_1: 'guardian', faction_2: 'seeker' }, selectedDeckSize: '', traitChoice: '' }

describe('withTabooDeckbuilding', () => {
    it('gives Mandy Thompson a fixed deck of 50 cards under a list that says so', () => {
        const mandy = withTabooDeckbuilding(MANDY, TABOOS, 8)

        expect(mandy.deck_requirements.size).toBe(50)
        expect(mandy.deck_options.some(option => option.name === 'Deck Size')).toBe(false)
        // the card of the card data is left alone
        expect(MANDY.deck_requirements.size).toBe(30)
    })

    it('leaves her as she is with no list, or a list that does not name her', () => {
        expect(withTabooDeckbuilding(MANDY, TABOOS, 0)).toBe(MANDY)
        expect(withTabooDeckbuilding(MANDY, TABOOS, 4)).toBe(MANDY)
        expect(withTabooDeckbuilding(MANDY, null, 8)).toBe(MANDY)
    })

    it('finds the entry of a card in the list chosen', () => {
        expect(tabooEntry('01073', TABOOS, 4)).toEqual({ code: '01073', xp: 2 })
        expect(tabooEntry('01073', TABOOS, 8)).toBe(null)
    })
})

describe('investigator choices', () => {
    it('knows which investigators ask for choices', () => {
        expect(hasInvestigatorChoices(MANDY)).toBe(true)
        expect(hasInvestigatorChoices(withTabooDeckbuilding(MANDY, TABOOS, 8))).toBe(true)
        expect(hasInvestigatorChoices(WENDY)).toBe(true)
        expect(hasInvestigatorChoices(ROLAND)).toBe(false)
    })

    it('starts from the first of each choice', () => {
        expect(investigatorChoices(MANDY, SETTINGS, false)).toMatchObject({ secondaryClass: 'mystic', selectedDeckSize: '30', deckSize: 30, traitChoice: '' })
        expect(investigatorChoices(withTabooDeckbuilding(MANDY, TABOOS, 8), SETTINGS, false)).toMatchObject({ secondaryClass: 'mystic', selectedDeckSize: '', deckSize: 50 })
    })

    it('keeps the choices the investigator still offers when the taboo list changes', () => {
        const chosen = { ...SETTINGS, secondaryClass: 'rogue', selectedDeckSize: 40, deckSize: 40 }

        // under the list: 50 cards, the class stays
        const tabooed = investigatorChoices(withTabooDeckbuilding(MANDY, TABOOS, 8), chosen, true)

        expect(tabooed).toMatchObject({ secondaryClass: 'rogue', selectedDeckSize: '', deckSize: 50 })

        // back to no list: the size is a choice again
        expect(investigatorChoices(MANDY, { ...chosen, ...tabooed }, true)).toMatchObject({ secondaryClass: 'rogue', selectedDeckSize: '30', deckSize: 30 })
        expect(investigatorChoices(MANDY, chosen, true)).toMatchObject({ selectedDeckSize: '40', deckSize: 40 })
    })

    it('adds the cards of a trait that makes the deck bigger', () => {
        expect(investigatorChoices(WENDY, { ...SETTINGS, traitChoice: 'Blessed and Cursed' }, true)).toMatchObject({ traitChoice: 'Blessed and Cursed', deckSize: 35 })
        expect(investigatorChoices(WENDY, { ...SETTINGS, traitChoice: 'Blessed and Cursed' }, false)).toMatchObject({ traitChoice: 'Blessed', deckSize: 30 })
    })

    it('clears what an investigator without choices does not have', () => {
        expect(investigatorChoices(ROLAND, { ...SETTINGS, secondaryClass: 'rogue', selectedDeckSize: 40, traitChoice: 'Blessed' }, false))
            .toMatchObject({ secondaryClass: '', selectedDeckSize: '', traitChoice: '', deckSize: 30 })
    })
})
