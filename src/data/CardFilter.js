import { countList, countListInclusive, calculateModifiedCost, isExceptional } from '../draft/DrawDraft'
import { availableUpgrades } from '../draft/Modifiers'
import ResearchLogs from './ResearchLogs'
import DraftPhases, { isLevel0Build, isLevel0Upgrade, isUpgrade } from './DraftPhases'
import { ownsCard, deckOptionsFor, COLLECTOR } from './Rewards'

// if it's 10 other spirit cards, what happens while upgrading?  Should it not use that filter because you could always just remove a different one?
// I think the convention is that you have to remove cards later in ArkhamDB.  I could ask about this.

// card data:
// pack_code
// pack_name
// type_code
        // treachery
        // investigator
        // asset
        // event
        // skill
        // enemy
        // story
        // location
// type_name
// subtype_code
// faction_code
// faction_name
// position
// exceptional
// myriad
// code
// name
// real_name
// subname
// text
// real_text
// quantity
// skill_willpower
// skill_intellect
// skill_combat
// skill_agility
// clues_fixed
// health
// health_per_investigator
// sanity
// deck_limit
// traits
// real_traits
// deck_requirements
// deck_options
// flavor
// illustrator
// is_unique
// exile
// hidden
// permanent
// double_sided
// back_text
// back_flavor
// octgn_id
// url
// imagesrc
// backimagesrc

// slot
    // Hand
    // Accessory
    // Ally
    // Hand x2
    // Arcane
    // Body
    // Tarot
// restrictions
// cost
// xp

// The cards whose deck limit is per version (subtitle), not per name: "Limit 1 Sacred Oath (Oath of Loyalty) per deck"
const LIMIT_BY_SUBTITLE = ['Empower Self', 'Precious Memento', 'Sacred Oath']

function isCovenant(card) {
    return !!card.traits && /(^|\.\s*)Covenant\./.test(card.traits)
}

// block cards that say only when building deck
function FilterCards(props) {
    const { cardData, investigatorData, parallel, secondaryClass, classChoices, traitChoice, mergedList, phase, filteredResearch, researchSelection, excludeNormalVersatile, deckSize, 
        draftUseLimited, draftProgress, draftXP, draftWeighting, deckModifiers, level0Swaps, level0Adds, collection, bannedCards } = props

//console.log('FILTER')
//console.log(draftUseLimited)
//console.log(phase)
//console.log(mergedList)
    if (!cardData || !investigatorData) return []

    // the investigator's options, with the ones the deck adds (Collector)
    const deckOptions = deckOptionsFor(investigatorData, mergedList)

    const useLimited = phase >= 1 && phase <= 3 ? draftUseLimited[phase-1] : true

    const filteredDeck = filterDeckForLimited(mergedList, deckOptions)

    // deckOptions tends to be if any of them are true, it's legal (||) (exceot for not)
    // requirementOptioms is all have to be true (&&)
    const requirementOptions = extraDeckRequirements({
        investigatorData: investigatorData,
        classChoices: classChoices,
        mergedList: mergedList,
        deckSize: deckSize,
        phase: phase,
        level0Swaps: level0Swaps,
        level0Adds: level0Adds
    })

    const onYourOwnList = mergedList.filter(item => item.name === 'On Your Own')

    let onYourOwn = false 
    for (let i = 0; i < onYourOwnList.length; i++) {
        if (onYourOwnList[i].permanent) onYourOwn = true
    }
    const underworldSupport = mergedList.filter(item => item.name === 'Underworld Support').length

    let minLevel = 0
    let maxLevel = 0

    switch (phase) {
        case DraftPhases.AllCards:
            minLevel = 0
            maxLevel = 10
            break
        case DraftPhases.BuildPhase1:
        case DraftPhases.BuildPhase2:
        case DraftPhases.BuildPhase3:
        case DraftPhases.UpgradeLevel0SwapPhase:
        case DraftPhases.UpgradeLevel0AddPhase:
            minLevel = 0
            maxLevel = 0
            break
        case DraftPhases.BuildUpgradePhase:
        case DraftPhases.UpgradePhase:
            minLevel = 1
            maxLevel = draftXP - draftProgress
            if (maxLevel < 0) maxLevel = 0  //tb
            break
        default:
            minLevel = 0
            maxLevel = 0
            break 
    }

//    var firstLoop = true
    // for the cards that are legal only through an option with a limit ("up to 5 cards of another class"): the index of that option, so the
    // draft can deal them in proportion to the limit (cards legal without a limit have none)
    const limitCategories = new Map()
    const upgradeOnlyCards = new Set()

    // the codes of the cards that a pack of the collection reprints (the Revised Core Set): with one copy of the core set, those still come
    // as two
    const reprinted = new Set(cardData.filter(card => card.duplicate_of_code && ownsCard(card, collection)).map(card => card.duplicate_of_code))

    const filteredData = cardData.filter(card => {
        if (card.type_code === 'investigator') return false
        if (card.type_code === 'story') return false
        if (card.type_code === 'location') return false
        if (card.type_code === 'enemy') return false
        if (card.type_code === 'treachery') return false
        if (card.bonded_to) return false

        // bonded cards without the bonded_to field - these may be updated in ArkhamDB someday - fixed!

        if (isLevel0Upgrade(phase) && card.permanent) {
//console.log('Reject (Permanent): ' + card.name + ' (' + card.code + ')')
            return false
        }

        // currently means weakness
        if (card.subtype_code) return false

        let xp = 0
        if (card.xp) xp = card.xp
        if (card.tabooxp !== undefined) xp += card.tabooxp
        if (isExceptional(card)) xp *= 2

        if (xp < minLevel) return false

        if (!isLevel0Build(phase) && isAtDeckCreation(card)) {
//console.log('Reject (Deck creation): ' + card.name + ' (' + card.code + ')')
            return false
        }

        if (card.restrictions) {
            if (card.restrictions.investigator) return false

            if (card.restrictions.trait) {
                var legalTrait = false

                for (let i = 0; i < card.restrictions.trait.length; i++) {
                    if (investigatorData.traits.toLowerCase().includes(card.restrictions.trait[i])) {
                        legalTrait = true
                    }
                }
//console.log(card.name + ': ' + legalTrait)
                if (!legalTrait) return false;
            }
        }

        // the pack is selected and, for a campaign reward, it was earned
        if (!ownsCard(card, collection)) return false

        // the ban list: these cards never show up, whatever their level
        if (bannedCards && bannedCards.includes(card.name)) return false

//        if (deckList && filteredResearch[card.name]) {
        if (phase !== DraftPhases.AllCards && filteredResearch[card.name]) {
            if (filteredResearch[card.name].draftability < 3) {
//console.log('Reject (Research): ' + card.name + ' (' + card.code + ')')
                return false
            }
            else if (card.subname !== 'Unidentified' && card.subname !== 'Untranslated') {
                if (researchSelection[filteredResearch[card.name].baseCode]) {
                    const baseCards = mergedList.filter(item => item.key === filteredResearch[card.name].baseCode)

                    // no base cards in deck
                    if (baseCards.length <= 0) {
//console.log('Reject (NoUntranslated): ' + card.name + ' (' + card.code + ')')
                        return false
                    }
                }
                else {
//console.log('Reject (ResearchUnchecked): ' + card.name + ' (' + card.code + ')')
                    return false
                }
            }
//          else it's a legal base research            
        }

        if (card.duplicate_of_code) {
            const duplicateID = Object.keys(cardData)
            .filter(key => {
                return cardData[key].code === card.duplicate_of_code
            })[0]

            const duplicateCard = cardData[duplicateID]

            // if the set of the card that this card is duplicating is included, don't include this
            if (collection[duplicateCard.pack_code]) return false
        }

        // restricted list, normal limit test only happens on cards already in deck
        if (card.taboodecklimit !== undefined && card.taboodecklimit === 0) {
//console.log('Reject (Taboo deck limit 0): ' + card.name + ' (' + card.code + ')')
            return false
        }

        if (card.name === 'Underworld Support') {
            // can't draft if this would create too big a deck
            if (draftProgress > deckSize - 5) {
//console.log('Reject (Deck size): ' + card.name + ' (' + card.code + ')')
                return false
            }
        }

        // this isn't right for upgrades yet
        let legal = false
        let rejected = false
        let limitedIndex = null
        let unlimitedLegal = false
        // legal through an option that can take it as a new card (otherwise only as the upgrade of a card of the deck: its limited option is full)
        let freelyLegal = false

        for (let i = 0; i < deckOptions.length; i++) {
            if (deckOptions[i].requirement) continue

            let option = deckOptions[i]
            let optionLegal = false
            let full = false

            // an option that only counts cards for a requirement (Parallel Lola's 6 cards of each class) doesn't make a card legal
            if (option.ignore_match) continue

            if (testDeckOption(card, option)) {
                // the options are read in order, as ArkhamDB does: a "not" only rejects the cards that no option before it took (Parallel Rex:
                // no Fortune or Blessed cards, unless they are also Cursed)
                if (deckOptions[i].not) {
//console.log('Reject (Not): ' + card.name)
                    if (!legal) rejected = true

                    continue
                }

                optionLegal = true

                if (deckOptions[i].limit) {
//                    if (!draftUseLimited) optionLegal = false
                    if (!useLimited) optionLegal = false
                    else {
                        const inDeck = countDeckLimited(filteredDeck, i)
                        if (inDeck >= deckOptions[i].limit) {
                            // with the limit reached, a card can still upgrade one counted against it (it takes its place), but not come as a new copy
                            if (filteredDeck.some(item => item.name === card.name && item.xp < card.xp && limitedOptionOf(item) === i)) {
                                full = true
                            }
                            else {
//console.log('Reject (Over limited limit): ' + card.name + ' (' + card.code + ')')
                                optionLegal = false
                            }
                        }
                    }
                }
            }

            if (optionLegal) {
                legal = true

                if (!full) freelyLegal = true

                if (!deckOptions[i].not) {
                    if (deckOptions[i].limit) {
                        if (limitedIndex === null) limitedIndex = i
                    }
                    else {
                        unlimitedLegal = true
                    }
                }
            }
        }

        if (phase === DraftPhases.VersatilePhase) {
            const versatileOptions = {
                faction: [ 'guardian', 'seeker', 'rogue', 'mystic', 'survivor' ],
                level: { min: 0, max: 0 }
            }

            if (testDeckOption(card, versatileOptions)) {
                if ((legal && excludeNormalVersatile) || rejected) return false
            }
            else {
                return false
            }
        }
        else {
//if (!legal || rejected) console.log(card.name + ': REJECTED')
            if (!legal || rejected) return false
        }

        // Discipline doesn't have an entry to differentiate it as a sig card
        if (card.name === 'Discipline') return false

        // "Limit 1 Covenant per deck": no other Covenant once the deck has one
        if (isCovenant(card) && mergedList.some(item => isCovenant(item) && item.name !== card.name)) return false

        // can't add ally slot assets with On Your Own (permanent)
        if (onYourOwn && card.slot && card.slot.includes('Ally')) {
//console.log('Reject (On Your Own): ' + card.name)
            return false
        }

        // check to see if there's already max in the deck
        var deckLimit = card.deck_limit
        if (card.taboodecklimit !== undefined) {
            deckLimit = card.taboodecklimit
        }

        // if underworld support has been drafted, duplicates are illegal
        if (underworldSupport) deckLimit = 1

        var quantity = card.quantity

        // (a pack that is off is false, or 0 in a collection saved by an older version)
        if (card.pack_code === 'core' && !collection['core2'] && !reprinted.has(card.code) && quantity < deckLimit) deckLimit = quantity

        let limited = false
        let upgradeable = false
        let countSum = 0
        let lowestXP = 1000

        let currentCount = mergedList.reduce( (acc, a) => a.key === card.code ? acc + a.count : acc, 0 )

        // always return false if there are already 2 copies of this exact card, even if upgrade is available (can happen in parallel gators)
        if (currentCount >= deckLimit) {
//console.log('Reject (Over deck limit): ' + card.name + ' (' + card.code + ')')
            return false
        }

        // I think all copies by name should count here
        // Empower Self vs. Archive of Conduits, I think Archive style will be more common
        mergedList.forEach(item => {
            if (item.name === card.name && !(LIMIT_BY_SUBTITLE.includes(card.name) && card.subname !== item.subname)) {
                countSum += item.count
                if (item.xp < lowestXP) lowestXP = item.xp
            }
        })
            
        if (countSum >= deckLimit) {
//console.log('Over deck limit: ' + card.name + ' (' + card.code + ')')
            limited = true
        }

        // count the permanent On Your Own as an upgrade
        if (card.xp > lowestXP || (card.name === 'On Your Own' && card.exceptional)) {
//console.log('But upgradeable: ' + card.name + ' (' + card.code + ') / ' + card.xp + ' vs. ' + lowestXP)
            upgradeable = true
        }

        if (limited && !upgradeable) {
//console.log('Reject (Over deck limit by name): ' + card.name + ' (' + card.code + ')')
            return false
        }

// check to see if it passes all required tests
//console.log('RequirementOptions')
//console.log(requirementOptions)
        if (requirementOptions) {
//            var sizeNeeded = 0
//            var othersNeeded = 0
//            const sizeRequirement = requirementOptions.filter(item => item.name.includes('Deck size'))

//            if (sizeRequirement.length > 0) sizeNeeded = sizeRequirement[0].requirementTarget - sizeRequirement[0].requirementCount

//            const otherRequirements = requirementOptions.filter(item => !item.name.includes('Deck size'))
//            var level0List = phase === DraftPhases.UpgradeLevel0SwapPhase ? level0Swaps : level0Adds
//            const draftTotal = level0List.reduce((acc, a) => acc + a.count - a.drafted, 0)
////            if (otherRequirements.length > 0) othersNeeded = otherRequirements.reduce((acc, a) => !a.requirementName ? acc + a.requirement - a.count : acc, 0)
////            const cardsNeeded = sizeNeeded < draftTotal ? draftTotal : sizeNeeded

////            find deck size requirement, test against sum of others, if greater, no requirement enforced
////            otherwise, go in order
////            if (othersNeeded >= sizeNeeded) {
                // if no requirementCount, treat as a normal options
                //  otherwise, test if count < target
                for (let i = 0; i < requirementOptions.length; i++) {
                    if (!requirementOptions[i].requirementTarget || requirementOptions[i].requirementCount < requirementOptions[i].requirementTarget) {
                        if (!testDeckOption(card, requirementOptions[i])) {
//console.log('Reject (Failed requirement): ' + card.name + ' (' + card.code + ')')
                            return false
                        }

//                        break
                    }
                }
//            }
        }

        // (a card that can only upgrade one of the deck is priced as an upgrade: a discount for new cards, Pelt Shipment, doesn't make it
        // affordable, and with no upgrade the experience left pays for it doesn't come)
        const upgradeOnly = legal && !freelyLegal
        const costCard = upgradeOnly ? { ...card, upgradeOnly: true } : card

        const modifiedCost = calculateModifiedCost(costCard, phase, deckModifiers, mergedList, maxLevel, investigatorData.name, parallel)

        if (modifiedCost > maxLevel) {
//console.log('Reject (Cost): ' + card.name + '(' + card.code + ')')
            return false
        }

        if (upgradeOnly && availableUpgrades(costCard, mergedList, deckModifiers, maxLevel, false, investigatorData.name, parallel).modifier.options.length === 0) {
            return false
        }

//        firstLoop = false
//console.log('Accept: ' + card.name + ' (' + card.code + ')')
        limitCategories.set(card.code, unlimitedLegal ? null : limitedIndex)
        if (upgradeOnly) upgradeOnlyCards.add(card.code)

        return true
    }).map(card => {    // return new items with only necessary fields so we can add to it
        var restrictions = undefined
        if (card.restrictions) {
            if (card.restrictions.investigator) restrictions = { ...card.restrictions, investigator: { ...card.restrictions.investigator }}
            else restrictions = { ...card.restrictions }
        }

        return { 
            name: card.name, 
            subname: card.subname,
            code: card.code,
            type_code: card.type_code,
            subtype_code: card.subtype_code,
            pack_code: card.pack_code,
            slot: card.slot,
            faction_code: card.faction_code,
            faction2_code: card.faction2_code,
            faction3_code: card.faction3_code,
            deck_limit: card.deck_limit,
            traits: card.traits,
            text: card.text,
            tags: card.tags,
            xp: card.xp,
            cost: card.cost,
            permanent: card.permanent,
            exceptional: card.exceptional,
            myriad: card.myriad,
            exile: card.exile,
            tabooxp: card.tabooxp,
            tabooexceptional: card.tabooexceptional,
            duplicate_of_code: card.duplicate_of_code,
            quantity: card.quantity,
            bonded_to: card.bonded_to,
            restrictions: restrictions,
            imagesrc: card.imagesrc,
            octgn_id: card.octgn_id,
            url: card.url,
            limitCategory: limitCategories.get(card.code),
            // (it can only upgrade a card of the deck: its limited option is full)
            upgradeOnly: upgradeOnlyCards.has(card.code) || undefined
        }
    })

    function filterDeckForLimited(list, options) {
        if (!list) return []

        let filteredDeck = []

        list.forEach(item => {
            let legal = false

            for (let i = 0; i < options.length; i++) {
                // (a "not" or an option that only counts cards doesn't make a card legal)
                if (options[i].limit || options[i].not || options[i].ignore_match) {
                    continue;
                }

                const optionLegal = testDeckOption(item, options[i])

                if (optionLegal) {
                    legal = true
                }
            }

            if (!legal) filteredDeck.push(item)
        })

        return filteredDeck
    }
        
    // The limited option a card of the deck is counted against: the first one it matches, as ArkhamDB does (with Collector's option after Zoey's
    // 5 cards of other classes, a Relic among those 5 doesn't fill Collector's too); -1 for none
    function limitedOptionOf(item) {
        return deckOptions.findIndex(option => option.limit && !option.not && !option.ignore_match && !option.requirement && testDeckOption(item, option))
    }

    function countDeckLimited(list, optionIndex) {
        let count = 0

        if (list) {
            list.forEach(item => {
                if (limitedOptionOf(item) === optionIndex) {
                    count += item.count
                }
            })
        }

        return count
    }

    function testDeckOption(card, option) {
        let level = true
        let faction = true
        let factionChoice = true
        let trait = true
        let uses = true
        let type = true
//        let text = true
        let tag = true
        let permanent = true

        if (option.name === 'Trait Choice') {
            const selectedOptions = option.option_select.filter(item => item.name === traitChoice)

            // (with no trait chosen the option takes no card: it has no filter of its own)
            if (selectedOptions.length === 0) return false

            option = selectedOptions[0]
        }

        if (option.name === 'Secondary Class') {
            factionChoice = false
    
            if (card.faction_code === secondaryClass) {
                factionChoice = true
            }
            if (card.faction2_code === secondaryClass) {
                factionChoice = true
            }
            if (card.faction3_code === secondaryClass) {
                factionChoice = true
            }
        }

        if (option.name === 'Class Choice') {
            factionChoice = false

            if (card.faction_code === classChoices['faction_1'] || card.faction_code === classChoices['faction_2']) {
                factionChoice = true
            }
            if (card.faction2_code === classChoices['faction_1'] || card.faction2_code === classChoices['faction_2']) {
                factionChoice = true
            }
            if (card.faction3_code === classChoices['faction_1'] || card.faction3_code === classChoices['faction_2']) {
                factionChoice = true
            }
        }
    
        if (option.faction) {
            faction = false
    
            for (let f = 0; f < option.faction.length; f++) {
                if (card.faction_code === option.faction[f]) {
                    faction = true
                }
                if (card.faction2_code === option.faction[f]) {
                    faction = true
                }
                if (card.faction3_code === option.faction[f]) {
                    faction = true
                 }
            }
        } 

        if (option.level) {
            level = false
    
            const min = option.level.min
            const max = option.level.max
    
            const ixp = card.xp === undefined ? 0 : card.xp
    
            if (ixp >= min && ixp <= max) level = true;
        }
    
        if (option.trait) {
            trait = false
    
            const cardTraits = card.traits

            for (let i = 0; i < option.trait.length; i++) {
                if (cardTraits && cardTraits.search(new RegExp(option.trait[i], "i")) >= 0) {
                    trait = true
                }
            }
        }
    
        if (option.uses) {
            uses = false
    
            const cardText = card.text
    
            if (cardText) {
                for (let i = 0; i < option.uses.length; i++) {
                    if (cardText.search(new RegExp('Uses \\([0-9\\s]+' + option.uses[i] + '\\)', "i")) >= 0) {
                        uses = true
                    }
                }
            }
        }
    
        if (option.type) {
            type = false
    
            const cardType = card.type_code
    
            if (cardType && option.type.find(item => item === cardType))
                type = true
        }

        // text requirement removed - going by tag now
/*
        if (option.text) {
            text = false

            if (card.text && card.text.search(new RegExp(option.text, "i")) >= 0) {
                text = true
            }
        }
*/
        if (option.tag) {
            tag = false

            for (let i = 0; i < option.tag.length; i++) {
                if (card.tags && card.tags.search(new RegExp(option.tag[i], "i")) >= 0) {
                    tag = true
                }
            }
        }   
        // (true: only permanent cards; false: only the others, Parallel Jenny's "non-permanent Talent cards")
        if (option.permanent !== undefined && option.permanent !== null) {
            permanent = !!card.permanent === !!option.permanent
        }

//        console.log(faction + ' ' + level + ' ' + trait + ' ' + uses + ' ' + type + ' ' + factionChoice + ' ' + text + ' ' + tag + ' ' + permanent)

    return faction && level && trait && uses && type && factionChoice && tag && permanent
}

    calculateWeights(filteredData, draftWeighting)

    return filteredData
}

function calculateWeights(filteredData, draftWeighting) {
    const weightData = {
        'low':    [ 1, 8, 6, 4, 3, 2 ],
        'medium': [ 1, 1, 1, 1, 1, 1 ],
        'high':   [ 1, 2, 3, 4, 6, 8 ]
    }

    var weightSum = 0
    for (let i = 0; i < filteredData.length; i++) {
        const weightArray = weightData[draftWeighting]
        
        if (weightArray) weightSum += weightArray[filteredData[i].xp]
        else weightSum += 1

//if (filteredData[i].traits.includes('Spell')) weightSum += 500
//if (filteredData[i].name === 'Underworld Market') weightSum += 500
//if (filteredData[i].name === 'Versatile') weightSum += 500
//if (filteredData[i].subname && filteredData[i].subname.includes('Untranslated')) weightSum += 500
        filteredData[i].weightValue = weightSum
    }
}

export function extraDeckRequirements(props) {
    const { investigatorData, mergedList, phase, deckSize, classChoices } = props

    // requirement trait: exclude if it doesn't pass a different option AND the requirement
    let requirementOptions = []

    // no restrictions will exist for empty decks)
    if (phase === DraftPhases.AllCards) return requirementOptions

    // Joe Diamond's hunch deck: 11 Insight events, Unsolved Case (his signature, not counted here) and 10 more. Only the Joe whose card asks for it
    // (the Joe of the 2026 core set has no hunch deck)
    if (investigatorData.name === 'Joe Diamond' && /hunch deck/i.test(investigatorData.back_text || '')) {
        const joeRequiredCards = mergedList.filter(item => {
            const cardTraits = item.traits

            if (item.type_code === 'event' && cardTraits && cardTraits.search(new RegExp('insight', "i")) >= 0)
                return true

            return false
        })

    // there are 2 types of extra requirement
    // some apply to only the level 0 upgrade display box - these will have a requirementName field
    // the rest apply everywhere - these will not have a requirementName field, and may or may not have a name field

    const joeCount = countList(joeRequiredCards)
        if (deckSize - countList(mergedList) + joeCount <= 10) {
            requirementOptions.push({
                name: 'Insights',
                requirementCount: joeCount,
                requirementTarget: 10,
                trait: ['insight'],
                type: ['event']
            })
        }
    }
    else if (investigatorData.name === 'Lola Hayes' || investigatorData.name === 'Subject 5U-21') {
        const atleastOption = investigatorData.deck_options.filter(item => {
            if (item.atleast) return true
            return false
        })[0].atleast

        // both currently use all factions
        const atleastRequiredCards = ['guardian', 'seeker', 'rogue', 'mystic', 'survivor'].map(faction => {
                return {
                faction: faction,
                count: countListInclusive(mergedList.filter(item => {
                    if (item.faction_code === faction) {
                        return true
                    }
                    if (item.faction2_code === faction) {
                        return true
                    }
                    if (item.faction3_code === faction) {
                        return true
                    }

                    return false
                }))
            }
        }).sort((e1, e2) => e2.count - e1.count)

        const atleastFactions = atleastOption.factions
        const atleastMin = atleastOption.min

        let count = 0
        for (let i = 0; i < atleastFactions; i++) {
            count += Math.min(atleastMin, atleastRequiredCards[i].count)
        }

        var totalCount
        if (isLevel0Upgrade(phase) || isUpgrade(phase)) totalCount = count
        else totalCount = deckSize - countList(mergedList) + count

        const totalNeeded = atleastFactions * atleastMin 

        if (totalCount <= totalNeeded) {
            const minCount = atleastRequiredCards[atleastFactions - 1].count

            let factionRequirement = []
            let completeFactions = 0
            let remaining = 0
            
            for (let i = 0; i < 5; i++) {
                if (atleastRequiredCards[i].count >= atleastMin) {
                    completeFactions = completeFactions + 1
                }
                else if (atleastRequiredCards[i].count >= minCount) {
                    factionRequirement.push(atleastRequiredCards[i].faction)
                }
            }

            for (let i = 0; i < atleastFactions; i++) {
                if (atleastRequiredCards[i].count < atleastMin) remaining += atleastMin - atleastRequiredCards[i].count
            }
            
            // used in filtering
            requirementOptions.push({
                name: '',
                requirementCount: minCount,
                requirementTarget: atleastMin,
                faction: factionRequirement
            })

            // used in requirements display
            requirementOptions.push({
                name: 'Class (7 cards)',
                requirementName: 'Class',
                requirementCount: completeFactions,
                remaining: remaining,
                requirementTarget: atleastFactions
            })
        }
//        faction: [classChoices[0]]
        // not a requirement, just an added regular - maybe it is a requirement
        // Neutral cards of any level are open to 5U-21; cards of a class above level 0 only in the upgrades of a campaign, from the class with
        // the most devoured cards (the class chosen), not with the experience of a new deck
        if (investigatorData.name === 'Subject 5U-21' && isUpgrade(phase)) {
            requirementOptions.push({
                name: '',
                faction: phase === DraftPhases.UpgradePhase ? ['neutral', classChoices['faction_1']] : ['neutral']
                })
            }
    }

    // Underworld Market: the market deck is 10 Illicit cards of the deck (not the Market itself, which starts in play, nor other permanents). Like
    // Joe's hunch deck, the draft only insists on Illicit cards once the room left in the deck is all they need; in the level 1+ phases of an
    // upgrade a pick can replace a card instead of taking room, so there the requirement is only counted (for the level 0 cards that follow)
    if (mergedList.some(item => item.name === 'Underworld Market')) {
        // (the signature cards count, Smuggled Goods, Finn's Trusty .38…: only the room left goes by countList)
        const illicitCount = mergedList.reduce((acc, item) => !item.permanent && item.traits && /\billicit\b/i.test(item.traits) ? acc + item.count : acc, 0)

        if (illicitCount < 10 && deckSize - countList(mergedList) + illicitCount <= 10) {
            requirementOptions.push({
                name: 'Illicit',
                requirementCount: illicitCount,
                requirementTarget: 10,
                ...(isUpgrade(phase) ? {} : { trait: ['illicit'] })
            })
        }
    }

    var skillCount = 10
    var ancestral = false

    if (mergedList.filter(item => item.name === 'Ancestral Knowledge').length > 0) {
        ancestral = true

        skillCount = mergedList.reduce( (acc, a) => {
            return a.type_code === 'skill' ? acc + a.count : acc
        }, 0 )
    }

    if (ancestral && skillCount <= 10) {
        requirementOptions.push({
            name: 'Skills',
            requirementName: 'Skills',
            requirementCount: skillCount,
            requirementTarget: 10,
            type: ['skill']
        })
    }

    const size = countList(mergedList)

    if (size < deckSize) {
        requirementOptions.push({
            name: 'Deck size',
            requirementName: 'Deck size',
            requirementCount: size,
            requirementTarget: deckSize,
            size: true
        })
    }

    // current requirement order os:
    //      Faction
    //      Skill
    //      Deck size
 
    return requirementOptions
}

export default FilterCards
    
/* odds research
            // stat test
            const setArray = [ 'core'
                ,'dwl', 'tmm', 'tece', 'bota', 'uau', 'wda', 'litas'
                ,'ptc', 'eotp', 'tuo', 'apot', 'tpm', 'bsr', 'dca'
                ,'tfa', 'tof', 'tbb', 'hote', 'tcoa', 'tdoy', 'sha'
                ,'tcu', 'tsn', 'wos', 'fgg', 'uad', 'icc', 'bbt'
                ,'tde', 'sfk', 'tsh', 'dsm', 'pnr', 'wgd', 'woc'
                ,'rtnotz', 'rtdwl', 'rtptc'
            ]

//            const assets = countCards('asset', setArray)
//            const events = countCards('event', setArray)
//            const skills = countCards('skill', setArray)

            const hand = countCards('asset', 'Hand', setArray)
            const hands2 = countCards('asset', 'Hand x2', setArray)
            const ally = countCards('asset', 'Ally', setArray)
            const accessory = countCards('asset', 'Accessory', setArray)
            const arcane = countCards('asset', 'Arcane', setArray)
            const body = countCards('asset', 'Body', setArray)
            const tarot = countCards('asset', 'Tarot', setArray)

//            console.log('Assets: ' + assets)
//            console.log('Events: ' + events)
//            console.log('Skills: ' + skills)

            console.log('Hand: ' + hand)
            console.log('Ally: ' + ally)
            console.log('Arcane: ' + arcane)
            console.log('2xHands: ' + hands2)
            console.log('Accessory: ' + accessory)
            console.log('Body: ' + body)
            console.log('Tarot: ' + tarot)
*/
/* odds research
    function countCards(cardType, cardSlot, sets) {
        const filteredData = cardData.filter(card => {
            // currently means weakness
            if (card.type_code !== cardType) return false
            if (card.subtype_code) return false
            if (card.slot && card.slot !== cardSlot) return false
            if (!card.slot) return false
//            if (card.xp && card.xp > 0) return false            
            if (card.restrictions && card.restrictions.investigator) return false
    //        console.log(card.slot + ' <=> ' + cardSlot + ' (' + card.name + ')')
    
            let foundSet = false
            for (let i = 0; i < sets.length; i++) {
                if (card.pack_code === sets[i]) foundSet = true
            }

            return foundSet
        })

        return filteredData.length
    }
*/

export function filteredCount(props) {
    const { filteredData, collection} = props

   let count = 0

    filteredData.forEach( card => {
        if (!card.deck_limit) return

        var cardLimit = card.deck_limit
        var quantity = card.quantity

        if (collection[card.pack_code]) {
            if (card.pack_code === 'core' && !collection['core2'] && quantity < cardLimit) cardLimit = quantity
        }

        count++
    })

    return count
}

export function filterResearch(props) {
    const { filteredData } = props

    var research = {}

    filteredData.forEach( card => {
        if (!card.deck_limit) return

        if (ResearchLogs[card.name]) {
            let researchItem = research[card.name]
            let draftability = researchItem ? researchItem.draftability : 0  
            let code = researchItem ? researchItem.baseCode : card.code

            if (card.subname === 'Unidentified' || card.subname === 'Untranslated') {
                if (researchItem) {
                    draftability = researchItem.draftability + 1
                }
                else {
                    draftability = 1
                    code = card.code
                }
            }
            else {
                if (researchItem) {
                    if (researchItem.draftability < 2) {
                        draftability = researchItem.draftability + 2
                    }
                }
                else {
                    draftability = 2
                    code = card.code
                }
            }

            research[card.name] = { baseCode: code, draftability: draftability }
        }
    })

    return research
}

function isAtDeckCreation(card) {
    switch (card.name) {
        case 'Geared Up':
        case 'Forced Learning':
        case 'Underworld Support':
        case 'Down the Rabbit Hole':
        case 'Short Supply':
        case 'In the Thick of It':
        case 'Ascetic':
        case COLLECTOR:
            return true
        default:
            break
    }

    return false
}