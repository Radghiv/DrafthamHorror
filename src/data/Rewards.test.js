import { describe, it, expect } from 'vitest'

import { isRewardCard, ownsCard, rewardKey, isRewardKey, deckOptionsFor, collectorCategory, COLLECTOR_OPTION } from './Rewards'
import FilterCards from './CardFilter'
import DraftPhases from './DraftPhases'
import dataReducer, { addRewardCards } from '../features/data/dataSlice'

const collector = {
    code: '12181', name: 'Collector', type_code: 'asset', faction_code: 'neutral', pack_code: 'core_2026', reward: true, permanent: true,
    deck_limit: 1, quantity: 2, traits: 'Talent.',
    real_text: 'Permanent. Reward. Limit 1 per deck. Purchase only at deck creation.\nYou get +5 deck size.'
}

describe('reward cards', () => {
    it('are the player cards with the Reward keyword', () => {
        expect(isRewardCard(collector)).toBe(true)
        expect(isRewardCard({ type_code: 'asset', real_text: 'Reward.\nYou get +1 [combat].' })).toBe(true)
        expect(isRewardCard({ type_code: 'asset', real_text: 'Forced - When the game begins: gain your reward. Rewarded.' })).toBe(false)
        expect(isRewardCard({ type_code: 'enemy', real_text: 'Reward.' })).toBe(false)
    })

    it('are owned when earned and their pack is selected', () => {
        expect(ownsCard(collector, { core_2026: 1 })).toBe(false)
        expect(ownsCard(collector, { core_2026: 1, [rewardKey('12181')]: true })).toBe(true)
        expect(ownsCard(collector, { core_2026: 0, [rewardKey('12181')]: true })).toBe(false)
        expect(ownsCard({ code: '01016', pack_code: 'core' }, { core: 1 })).toBe(true)
        expect(isRewardKey(rewardKey('12181'))).toBe(true)
        expect(isRewardKey('core_2026')).toBe(false)
    })
})

describe('the rewards in the card data', () => {
    it('are marked, replace an earlier copy, and have a level (Collector has none printed), so the draft can weigh them', () => {
        const roland = { code: '01001', name: 'Roland Banks', type_code: 'investigator', traits: 'Agency.', deck_options: [{ faction: ['guardian', 'neutral'], level: { min: 0, max: 5 } }] }
        const { xp, reward, ...raw } = collector
        const state = dataReducer(dataReducer({ cardData: [roland, { ...raw }] }, addRewardCards([raw])), addRewardCards([raw]))

        expect(state.cardData.map(card => card.code)).toEqual(['01001', '12181'])
        expect(state.cardData[1]).toMatchObject({ reward: true, xp: 0 })

        for (const weighting of ['low', 'medium', 'high']) {
            const legal = FilterCards({
                cardData: state.cardData, investigatorData: roland, mergedList: [], phase: DraftPhases.BuildPhase1, filteredResearch: {}, researchSelection: {},
                draftUseLimited: [true, true, true], deckSize: 30, draftProgress: 0, draftXP: 0, draftWeighting: weighting, deckModifiers: [], level0Swaps: [],
                level0Adds: [], classChoices: {}, collection: { core_2026: 1, [rewardKey('12181')]: true }
            })

            expect(legal.map(card => card.code)).toEqual(['12181'])
            expect(Number.isFinite(legal[0].weightValue)).toBe(true)
        }
    })
})

describe('Collector', () => {
    const investigator = { name: 'Roland Banks', traits: 'Agency. Detective.', deck_options: [{ faction: ['guardian', 'neutral'], level: { min: 0, max: 5 } }] }

    it('adds its deck option while the deck has it', () => {
        expect(deckOptionsFor(investigator, [])).toEqual(investigator.deck_options)
        expect(deckOptionsFor(investigator, [{ name: 'Collector', count: 1 }])).toEqual([...investigator.deck_options, COLLECTOR_OPTION])
        expect(collectorCategory(investigator, [])).toBe(-1)
        expect(collectorCategory(investigator, [{ name: 'Collector', count: 1 }])).toBe(1)
    })

    it('makes one Relic or Charm asset of another class legal, in a category of its own', () => {
        const relic = { code: 'r1', name: 'Old Relic', type_code: 'asset', faction_code: 'mystic', pack_code: 'core_2026', xp: 0, deck_limit: 2, quantity: 2, traits: 'Item. Relic.' }
        const spell = { code: 's1', name: 'Spell', type_code: 'asset', faction_code: 'mystic', pack_code: 'core_2026', xp: 0, deck_limit: 2, quantity: 2, traits: 'Spell.' }
        const deckCard = (card, count) => ({ ...card, key: card.code, count: count })

        const legal = mergedList => FilterCards({
            cardData: [relic, spell, collector], investigatorData: investigator, mergedList: mergedList, phase: DraftPhases.BuildPhase1,
            filteredResearch: {}, researchSelection: {}, draftUseLimited: [true, true, true], deckSize: 35, draftProgress: 0, draftXP: 0,
            draftWeighting: 'medium', deckModifiers: [], level0Swaps: [], level0Adds: [], classChoices: {},
            collection: { core_2026: 1, [rewardKey('12181')]: true }
        })

        // without Collector the mystic cards aren't Roland's; Collector itself is a neutral card he can take
        expect(legal([]).map(card => card.code)).toEqual(['12181'])

        // with it the Relic is, through the option (its category), and only one of it
        const withCollector = legal([deckCard(collector, 1)])

        expect(withCollector.map(card => card.code)).toEqual(['r1'])
        expect(withCollector[0].limitCategory).toBe(1)
        expect(legal([deckCard(collector, 1), deckCard(relic, 1)]).map(card => card.code)).toEqual([])

        // not earned: no Collector
        expect(FilterCards({
            cardData: [collector], investigatorData: investigator, mergedList: [], phase: DraftPhases.BuildPhase1, filteredResearch: {}, researchSelection: {},
            draftUseLimited: [true, true, true], deckSize: 30, draftProgress: 0, draftXP: 0, draftWeighting: 'medium', deckModifiers: [], level0Swaps: [],
            level0Adds: [], classChoices: {}, collection: { core_2026: 1 }
        })).toEqual([])
    })
})
