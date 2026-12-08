import { createSlice } from '@reduxjs/toolkit'

import { reset, beginDraft, endDraft, changeSetting, calculateFilteredCount, setUpgradeAfterLevel0 } from '../settings/settingsSlice'
import { mergeTaboo } from '../data/dataSlice'
import { restoreDraftState } from '../draftState'

import { extraDeckRequirements } from '../../data/CardFilter'
import { costWithModifiers, costWithTaboo, costBase, fillDraft, isCardLegalBurnOption } from '../../draft/DrawDraft'
import { initDeckModifiers, addDeckModifier, withUpgradeOption } from '../../draft/Modifiers'
import DraftPhases, { isLevel0Build, isLevel0Upgrade, isUpgrade } from '../../data/DraftPhases'

const initialState = {
    cardList: [],
    deckList: [],
    removedList: [],
    mergedList: [],
    draftPool: [],
    // the sealed pool as it was dealt (draftPool is what is left of it)
    sealedPool: [],
    // the entries (by the place they were dealt in) of the sealed pool that were picked, when it has duplicates
    sealedTaken: [],
    deckName: '',
    // the deck from ArkhamDB that is being upgraded, as ArkhamDB gave it (an export to arkham.build starts from it)
    sourceDeck: null,
    phase: 1,
    // experience of the upgrade that was not spent, put aside for later (a pick that was skipped, an upgrade finished early)
    xpSetAside: 0,
    progress: 0,
    upgradeProgress: 0,
    filteredCount: 0,
    draftIndex: -1,
    buildXPList: [],
    deckModifiers: [],
    showDeckOptions: true,
    insufficientDraftOptions: false,
    selectedDraftCard: null,
    level0Swaps: [ // array so sorted, but makes updating count stupid
    ],
    level0Adds: [ // array so sorted, but makes updating count stupid
        { name: 'Exile', count: 0, drafted: 0 },
        { name: 'Adaptable', count: 0, drafted: 0 },
        { name: 'Versatile', count: 0, drafted: 0, versatileCount: 0, versatileDrafted: 0 },
        { name: 'Ancestral Knowledge', count: 0, drafted: 0 },
        { name: 'Underworld Market', count: 0, drafted: 0 },
        { name: 'Removed', count: 0, drafted: 0 },
        { name: 'Requirement (Deck size)', count: 0, drafted: 0 },
        { name: 'Requirement (Class)', count: 0, drafted: 0 },
        { name: 'Requirement (Skills)', count: 0, drafted: 0 },
        { name: 'Requirement (Insights)', count: 0, drafted: 0 },
        { name: 'Requirement (Illicit)', count: 0, drafted: 0 }
    ],
    currentLevel0Name: '',
    level0Requirements: [
    ]
}
const draftSlice = createSlice({
    name: 'draft',
    initialState,
    reducers: {
        changePhase(state, action) {
            state.phase = action.payload
        },
        addToDraftPool(state, action) {
            state.draftPool.push(action.payload)
        },
        clearDraftPool(state, action) {
            state.draftPool = []
        },
        // the sealed pool: dealt whole, and what is left of it after a pick
        setSealedPool(state, action) {
            state.sealedPool = action.payload
        },
        setSealedTaken(state, action) {
            state.sealedTaken = action.payload
        },
        setDraftPool(state, action) {
            state.draftPool = action.payload
        },
        // a card of the pool has been turned face up (new cards of the pool start face down)
        revealDraftPoolCard(state, action) {
            if (state.draftPool[action.payload]) state.draftPool[action.payload].revealed = true
        },
        revealDraftPoolCards(state, action) {
            action.payload.forEach(index => {
                if (state.draftPool[index]) state.draftPool[index].revealed = true
            })
        },
        // turns a card of the pool face down again (it keeps its face until it is replaced)
        hideDraftPoolCard(state, action) {
            if (state.draftPool[action.payload]) state.draftPool[action.payload].revealed = false
        },
        replaceDraftPoolCard(state, action) {
            state.draftPool[action.payload.index] = action.payload.card
        },
        addToCardList(state, action) {
            let card = action.payload.card
            let addCount = action.payload.count

            addCardToList(card, state.cardList, addCount)

            var list = []
            list = mergeLists(list, state.cardList)
            mergeLists(list, state.deckList)
            state.mergedList = removeList(list, state.removedList)
        },
        // takes copies of a card out of the Draft List (the sealed mode puts them back in the pool)
        removeFromCardList(state, action) {
            const index = state.cardList.findIndex(item => item.key === action.payload.key)

            if (index >= 0) {
                const item = state.cardList[index]
                const count = Math.min(action.payload.count, item.count)

                // the cost is the total of all the copies
                item.xpcost -= item.xpcost / item.count * count
                item.count -= count

                if (item.count <= 0) state.cardList.splice(index, 1)
            }

            var list = []
            list = mergeLists(list, state.cardList)
            mergeLists(list, state.deckList)
            state.mergedList = removeList(list, state.removedList)
        },
        clearCardList(state, action) {
            state.cardList = []

            var list = []
            list = mergeLists(list, state.deckList)
            state.mergedList = removeList(list, state.removedList)
        },
        addToRemovedList(state, action) {
            let card = action.payload.card
            let addCount = action.payload.count

            addCardToList(card, state.removedList, addCount)

            var list = []
            list = mergeLists(list, state.cardList)
            list = mergeLists(list, state.deckList)
            state.mergedList = removeList(list, state.removedList)
        },
        removeFromRemovedList(state, action) {
            let card = action.payload.card
            removeCardFromList(card, state.removedList, 1)

            var list = []
            list = mergeLists(list, state.cardList)
            mergeLists(list, state.deckList)
            state.mergedList = removeList(list, state.removedList)
        },
        clearRemovedList(state, action) {
            state.removedList = []

            var list = []
            list = mergeLists(list, state.cardList)
            state.mergedList = mergeLists(list, state.deckList)
        },
        setDeckList(state, action) {
            state.deckList = action.payload

            var list = []
            list = mergeLists(list, state.cardList)
            mergeLists(list, state.deckList)
            state.mergedList = removeList(list, state.removedList)
        },
        clearDeckList(state, action) {
            state.deckList = []

            var list = []
            list = mergeLists(list, state.cardList)
            state.mergedList = removeList(list, state.removedList)
        },
        changeDeckName(state, action) {
            state.deckName = action.payload
        },
        addXpSetAside(state, action) {
            state.xpSetAside = (state.xpSetAside || 0) + action.payload
        },
        setSourceDeck(state, action) {
            state.sourceDeck = action.payload
        },
        changeProgress(state, action) {
            state.progress = action.payload
        },
        changeUpgradeProgress(state, action) {
            state.upgradeProgress = action.payload
        },
        changeIndex(state, action) {
            state.draftIndex = action.payload
        },
        addToBuildXPList(state, action) {
            state.buildXPList.push(action.payload)
        },
        removeFromBuildXPList(state, action) {
            const index = state.buildXPList.map(item => item.name).lastIndexOf(action.payload)

            if (index >= 0) state.buildXPList.splice(index, 1)
        },
        clearBuildXPList(state, action) {
            state.buildXPList = []
        },
        changeShowDeckOptions(state, action) {
            state.showDeckOptions = action.payload
        },
        changeLevel0: { 
            // addDrafted is used when requirements are changed during an upgrade draft 
            reducer(state, action) {
                const swapObjects = state.level0Swaps.filter(item => item.name === action.payload.name)
                if (swapObjects.length > 0) {
                    swapObjects[0].count = action.payload.count
                    if (action.payload.addDrafted) swapObjects[0].count += swapObjects[0].drafted
                }

                const addObjects = state.level0Adds.filter(item => item.name === action.payload.name)           
                if (addObjects.length > 0) {
                    if (action.payload.name === 'Versatile') {
                        addObjects[0].count = action.payload.count - 1
                        addObjects[0].versatileCount = action.payload.count / 5
                    }
                    else {
                        addObjects[0].count = action.payload.count
                    }

                    if (action.payload.addDrafted) addObjects[0].count += addObjects[0].drafted
                }
            },
            prepare(name, count, addDrafted) {
                return { payload: { name: name, count: count, addDrafted: addDrafted }}
            }
        },
        addLevel0: {
            reducer(state, action) {
                const swapObjects = state.level0Swaps.filter(item => item.name === action.payload.name)
                
                if (swapObjects.length > 0) {
                    swapObjects[0].count = swapObjects[0].count + action.payload.count
                }

                const addObjects = state.level0Adds.filter(item => item.name === action.payload.name)

                if (addObjects.length > 0) {
                    if (action.payload.name === 'Versatile') {
                        addObjects[0].count = addObjects[0].count + action.payload.count - 1
                        addObjects[0].versatileCount = addObjects[0].versatileCount + 1
                    }
                    else {
                        addObjects[0].count = addObjects[0].count + action.payload.count
                    }
                }
            },
            prepare(name, count) {
                return { payload: { name: name, count: count }}
            }
        },
        // the opposite of addLevel0: a card that added cards to level 0 is taken out of the deck again
        removeLevel0: {
            reducer(state, action) {
                const addObjects = state.level0Adds.filter(item => item.name === action.payload.name)

                if (addObjects.length > 0) {
                    if (action.payload.name === 'Versatile') {
                        addObjects[0].count = Math.max(0, addObjects[0].count - (action.payload.count - 1))
                        addObjects[0].versatileCount = Math.max(0, addObjects[0].versatileCount - 1)
                    }
                    else {
                        addObjects[0].count = Math.max(0, addObjects[0].count - action.payload.count)
                    }
                }
            },
            prepare(name, count) {
                return { payload: { name: name, count: count }}
            }
        },
        draftLevel0: {
            reducer(state, action) {
                const swapObjects = state.level0Swaps.filter(item => item.name === action.payload.name)
    
                if (swapObjects.length > 0) {
                    swapObjects[0].drafted = swapObjects[0].drafted + action.payload.count
                }

                const addObjects = state.level0Adds.filter(item => item.name === action.payload.name)
                
                if (addObjects.length > 0) {
                    addObjects[0].drafted = addObjects[0].drafted + action.payload.count
                }   
                
                // find current level 0 type
                for (let i = 0; i < state.level0Adds.length; i++) {
                    if (state.level0Adds[i].count > state.level0Adds[i].drafted) {
                        state.currentLevel0Name = state.level0Adds[i].name
                        break
                    }
                }
            },
            prepare(name, count) {
                return { payload: { name: name, count: count }}
            }
        },
        setLevel0Requirements(state, action) {
            state.level0Requirements = action.payload
        },
        updateCurrentLevel0Name(state, action) {
            // find current level 0 type
            for (let i = 0; i < state.level0Adds.length; i++) {
                if (state.level0Adds[i].count > state.level0Adds[i].drafted) {
                    state.currentLevel0Name = state.level0Adds[i].name
                    break
                }
            }            
        },
        draftVersatile(state, action) {
            const countObject = state.level0Adds.filter(item => item.name === 'Versatile')[0]
            countObject.versatileDrafted = countObject.versatileDrafted + 1
        },
        setDeckModifiers(state, action) {
            state.deckModifiers = action.payload
        },
        setInsufficientOptions(state, action) {
            state.insufficientDraftOptions = action.payload
        },
        changeUpgradeOption(state, action) {
            state.draftPool[action.payload.index].selectedUpgrade = action.payload.value
            state.draftPool[action.payload.index].cardModifiers = action.payload.modifiers
            
            const cost = costWithModifiers(state.draftPool[action.payload.index], action.payload.modifiers, action.payload.value)

            state.draftPool[action.payload.index].xpcost = cost
        },
        changeDraftPoolProperty: {
            reducer(state, action) {
                state.draftPool[action.payload.index][action.payload.property] = action.payload.value
            },
            prepare(property, index, value) {
                return { payload: { property: property, index: index, value: value }}
            }  
        },
        expandModifiers(state, action) {
            state.draftPool[action.payload].expandedModifiers = 1
        },
        minimizeModifiers(state, action) {
            state.draftPool[action.payload].expandedModifiers = 0
        },
        holdModifiers(state, action) {
            state.draftPool[action.payload].expandedModifiers = 2
        },
        selectDraftCard(state, action) {
            state.selectedDraftCard = action.payload
        },
        changeLimit(state, action) {
            let removeIndex = -1

            state.deckModifiers.forEach((item, index) => {
                if (item.name === action.payload.name) {
                    if (item.limit > 0) {
                        if (item.name === 'D\u00e9j\u00e0 Vu') {
                            // only if we are saving 2xp; if only 1, don't mess with remainder, as you want to keep the uses on the 2 Deja Vu as even as possible
                            if (item.remainder && item.remainder > 0 && item.limit - action.payload.limit > 1) {
                                // remove the difference from remainder as well
                                item.remainder -= 1
                                if (item.remainder <= 0) {
                                    item.remainder = null
                                    item.modifier = -1
                                }
                            }

                            if (action.payload.limit === 1) item.modifier = -1
                            else if (action.payload.limit === 0) item.modifier = 0
                        }

                        item.limit = action.payload.limit
                        if (item.limit === 0) removeIndex = index
                    }
                }

                if (action.payload.dejavu && item.name === 'D\u00e9j\u00e0 Vu') {
                    item.codes[action.payload.dejavu] -= 1
                }
            })

            if (removeIndex >= 0) state.deckModifiers.splice(removeIndex, 1)
        }
    },
    extraReducers: (builder) => {
        builder.addCase(reset, (state, action) => {
            return { ...initialState }
        })
        // back to a moment of the draft (undo, or a draft saved earlier)
        .addCase(restoreDraftState, (state, action) => {
            const draft = action.payload.draft

            // (a draft saved before a row was added to the level 0 cards gets it, so its requirement can ask for cards)
            const missing = draft && Array.isArray(draft.level0Adds)
                ? initialState.level0Adds.filter(row => !draft.level0Adds.some(item => item.name === row.name)) : []

            return missing.length > 0 ? { ...draft, level0Adds: [...draft.level0Adds, ...missing.map(row => ({ ...row }))] } : draft
        })
        .addCase(changeSetting, (state, action) => {
            if (action.payload.setting === 'ExileCheckbox') {
                let inc = 1
                const exileCode = action.payload.id.substring(0, 5)

                if (exileCode === '08076') {    // burn after reading
                    inc = 2
                }

                const countObject = state.level0Adds.filter(item => item.name === 'Exile')[0]
                if (action.payload.value) countObject.count += inc
                else countObject.count -= inc
            }

            if (action.payload.setting === 'RemovedCards') {
                const countObject = state.level0Adds.filter(item => item.name === 'Removed')[0]
                if (action.payload.value) countObject.count = parseInt(action.payload.value)
            }
        })
        .addCase(endDraft, (state, action) => {
            if (state.phase === DraftPhases.UpgradeLevel0SwapPhase) {
                state.level0Swaps.forEach( item => {
                    item.count -= item.drafted
                    item.drafted = 0
                })
            }
            else if (state.phase === DraftPhases.UpgradeLevel0AddPhase) {
                state.level0Adds.forEach( item => {
                    item.count -= item.drafted
                    item.drafted = 0

                    if (item.name === 'Versatile') {
                        item.versatileCount -= item.versatileDrafted
                        item.versatileDrafted = 0
                    }
                })
            }
        })
    }
/*
    extraReducers: (builder) => {
        builder.addCase(reset, (state, action) => {
            return { ...initialState }
        }),
        builder.addCase(changeSetting, (state, action) => {
            if (action.payload.setting === 'ExileCheckbox') {
                let inc = 1
                const exileCode = action.payload.id.substring(0, 5)

                if (exileCode === '08076') {    // burn after reading
                    inc = 2
                }

                const countObject = state.level0Adds.filter(item => item.name === 'Exile')[0]
                if (action.payload.value) countObject.count += inc
                else countObject.count -= inc
            }

            if (action.payload.setting === 'RemovedCards') {
                const countObject = state.level0Adds.filter(item => item.name === 'Removed')[0]
                if (action.payload.value) countObject.count = parseInt(action.payload.value)
            }
        }),
        builder.addCase(endDraft, (state, action) => {
            if (state.phase === DraftPhases.UpgradeLevel0SwapPhase) {
                state.level0Swaps.forEach( item => {
                    item.count -= item.drafted
                    item.drafted = 0
                })
            }
            else if (state.phase === DraftPhases.UpgradeLevel0AddPhase) {
                state.level0Adds.forEach( item => {
                    item.count -= item.drafted
                    item.drafted = 0

                    if (item.name === 'Versatile') {
                        item.versatileCount -= item.versatileDrafted
                        item.versatileDrafted = 0
                    }
                })
            }
        })
//        'settings/reset': (state, action) => {
//            return { ...initialState }
//        },
/-*
        'settings/changeSetting': (state, action) => {
            if (action.payload.setting === 'ExileCheckbox') {
                let inc = 1
            const exileCode = action.payload.id.substring(0, 5)

                if (exileCode === '08076') {    // burn after reading
                    inc = 2
                }

                const countObject = state.level0Adds.filter(item => item.name === 'Exile')[0]
                if (action.payload.value) countObject.count += inc
                else countObject.count -= inc
            }

            if (action.payload.setting === 'RemovedCards') {
                const countObject = state.level0Adds.filter(item => item.name === 'Removed')[0]
                if (action.payload.value) countObject.count = parseInt(action.payload.value)
            }
        },
        'settings/endDraft': (state, action) => {
            if (state.phase === DraftPhases.UpgradeLevel0SwapPhase) {
                state.level0Swaps.forEach( item => {
                    item.count -= item.drafted
                    item.drafted = 0
                })
            }
            else if (state.phase === DraftPhases.UpgradeLevel0AddPhase) {
                state.level0Adds.forEach( item => {
                    item.count -= item.drafted
                    item.drafted = 0

                    if (item.name === 'Versatile') {
                        item.versatileCount -= item.versatileDrafted
                        item.versatileDrafted = 0
                    }
                })
            }
        }
*-/
    }
*/
})

function addCardToList(card, list, addCount) {
    const code = card.key

    const existingIndex = list.length > 0 ? list.findIndex(item => item.key === code) : -1

    if (existingIndex >= 0) {
        list[existingIndex].count += addCount
        list[existingIndex].xpcost += card.xpcost

        if (list[existingIndex].count > card.deck_limit) list[existingIndex].count = card.deck_limit
    }
    else {
        list.push({ ...card, count: addCount })
//        list.push(listCardFromDraftData(card, addCount))
    }

    return list
}

function removeCardFromList(card, list, removeCount) {
    const existingIndex = list.length > 0 ? list.findIndex(item => item.key === card.key) : -1

    if (existingIndex >= 0) {
        if (removeCount >= list[existingIndex].count)
            list.splice(existingIndex, 1)
        else 
            list[existingIndex].count -= removeCount
    }

    return list
}

// The experience an investigator begins the campaign with ("Bonus Experience: You begin the campaign with 5 additional experience" on the back
// of Father Mateo, Kymani Jones, Parallel Roland...), read from the card; the names are for a card whose text says nothing
export function bonusExperience(investigatorData, investigator, parallel) {
    const text = investigatorData ? (investigatorData.back_text || '') + ' ' + (investigatorData.text || '') : ''
    const match = text.match(/begin the campaign with (\d+) additional experience/i)

    if (match) return parseInt(match[1], 10)
    if ((investigator === 'Father Mateo' && !parallel) || (investigator === 'Roland Banks' && parallel)) return 5

    return 0
}

function refreshDeckListTaboo(dispatch, getState) {
    const { data: { cardData }, draft: { deckList } } = getState()

    if (!cardData || !deckList || deckList.length === 0) return

    const byCode = new Map(cardData.map(card => [card.code, card]))
    let changed = false

    const refreshed = deckList.map(item => {
        const card = byCode.get(item.key)

        if (!card || (card.tabooxp === item.tabooxp && card.tabooexceptional === item.tabooexceptional)) return item

        changed = true
        const taboo = { tabooxp: card.tabooxp, tabooexceptional: card.tabooexceptional, xp: item.xp, exceptional: item.exceptional }

        return { ...item, tabooxp: card.tabooxp, tabooexceptional: card.tabooexceptional, xptaboo: costWithTaboo(taboo) - costBase(taboo),
            xpcost: costWithTaboo(taboo) }
    })

    if (changed) dispatch(setDeckList(refreshed))
}

function startDraft(phase) {
    return function startDraftThunk(dispatch, getState) {
        dispatch(changePhase(phase))

        var state = getState()

        dispatch(mergeTaboo(state.settings.selectedTaboo))

        // the cards of a deck loaded from ArkhamDB were made before the taboo list was merged: they take its costs now (an upgrade pays the
        // difference between the costs of the two versions with the taboo list)
        refreshDeckListTaboo(dispatch, getState)

        // refresh
        state = getState()

        // recalculate filteredReseach, mainly for Versatile
        dispatch(calculateFilteredCount)
        dispatch(clearBuildXPList())
        
        if (isLevel0Build(state.draft.phase)) {
            const bonus = bonusExperience(state.settings.investigatorData, state.settings.investigator, state.settings.parallel)

            if (bonus > 0) {
                dispatch(addToBuildXPList({ name: state.settings.investigator + (state.settings.parallel ? ' (Parallel)' : ''), value: bonus }))
            }
        }
        else if (state.draft.phase === DraftPhases.UpgradePhase) {
            dispatch(changeProgress(state.draft.upgradeProgress))
        }
        else if (state.draft.phase === DraftPhases.BuildUpgradePhase) {
            // test whether to do a level 0 draft first
            const xpTotal = state.draft.buildXPList.reduce((accumulator, a) => accumulator + a.value, 0)

            dispatch(changeProgress(0))
            dispatch(changeSetting('DraftXP', xpTotal))
        }
        else if (isLevel0Upgrade(state.draft.phase)) {
            dispatch(updateCurrentLevel0Name())
        }

        // only do this the first time, otherwise things get doubled up (an upgrade can start with the level 0 replacements: the discounts of
        // the upgrade are made then too)
        if (state.draft.deckModifiers.length < 1) {
            dispatch(initDeckModifiers(isLevel0Upgrade(state.draft.phase) ? DraftPhases.UpgradePhase : undefined))
        }
        dispatch(beginDraft())
        dispatch(fillDraft())
    }
}

function advanceDraft(doneClicked) {
    return function advanceDraftThunk(dispatch, getState) {
        const state = getState()

        switch (state.draft.phase) {
            case DraftPhases.UpgradeLevel0SwapPhase:
            case DraftPhases.UpgradeLevel0AddPhase:
            case DraftPhases.VersatilePhase:
            case DraftPhases.BuildUpgradePhase:
                dispatch(changeProgress(0))
                dispatch(changeShowDeckOptions(false))

                // don't change main draft complete status
                dispatch(endDraft(state.settings.complete))
                break
            case DraftPhases.UpgradePhase:
                dispatch(changeUpgradeProgress(state.draft.progress))
                dispatch(changeProgress(0))
                dispatch(changeShowDeckOptions(false))

                dispatch(endDraft(!doneClicked))
                break
            default:
                dispatch(changeProgress(0))
                dispatch(endDraft(true))
                break
        }
//okay, it's good, just need to figure out how to handle phase...
        if (isLevel0Upgrade(state.draft.phase) || isUpgrade(state.draft.phase)) {
            updateDeckRequirements(dispatch, getState)
/*
            // check additional requirements needed
            const requirementOptions = extraDeckRequirements({
                investigatorData: state.settings.investigatorData,
                mergedList: state.draft.mergedList,
                deckSize: state.settings.deckSize,
                phase: state.draft.phase,
                level0Swaps: state.draft.level0Swaps,
                level0Adds: state.draft.level0Adds
            })

            // translate requirements into level0Requirements array
            const requirements = requirementOptions.map( item => {
                return { name: item.name,
                    count: item.requirement,
                    drafted: item.count
                }
            })

            dispatch(setLevel0Requirements(requirements))

            var totalLevel0Drafts = state.draft.level0Swaps.reduce((acc, a) => acc + a.count - a.drafted, 0)
            totalLevel0Drafts += state.draft.level0Adds.reduce((acc, a) => acc += a.count - a.drafted, 0)

            for (let i = 0; i < requirementOptions.length; i++) {
                const totalCount = requirementOptions[i].count + totalLevel0Drafts

                if (totalCount < requirementOptions[i].requirement) {
                    if (requirementOptions[i].name.includes('Faction')) {
                        dispatch(changeLevel0('Requirement (Class)', requirementOptions[i].requirement - totalCount))
                    }
                    else {
                        dispatch(changeLevel0('Requirement (' + requirementOptions[i].name + ')', requirementOptions[i].requirement - totalCount))
                    }
                }
            }
*/
        }

        // level 0 cards were drafted first by choice: the upgrade draft follows
        if (state.draft.phase === DraftPhases.UpgradeLevel0AddPhase && state.settings.upgradeAfterLevel0) {
            dispatch(setUpgradeAfterLevel0(false))
            dispatch(startDraft(DraftPhases.UpgradePhase))
        }
    }
}

export function updateDeckRequirements(dispatch, getState, phaseOverride) {
    const state = getState()

    const phase = phaseOverride ? phaseOverride : state.draft.phase

    // check additional requirements needed
    const requirementOptions = extraDeckRequirements({
        investigatorData: state.settings.investigatorData,
        classChoices: state.settings.classChoices,
        mergedList: state.draft.mergedList,
        deckSize: state.settings.deckSize,
        phase: phase,
        level0Swaps: state.draft.level0Swaps,
        level0Adds: state.draft.level0Adds
    })

    // translate requirements into level0Requirements array
    const requirements = requirementOptions.filter( item => item.name.length > 0 && item.requirementCount < item.requirementTarget ).map( item => {
        return { name: item.name,
            count: item.requirementTarget,
            drafted: item.requirementCount
        }
    })

    dispatch(setLevel0Requirements(requirements))

    // non-requirement cards
    var totalLevel0Drafts = state.draft.level0Swaps.filter(item => {
        return !item.name.includes('Requirement (')
    }).reduce((acc, a) => acc + a.count - a.drafted, 0)
    totalLevel0Drafts += state.draft.level0Adds.filter(item => {
        return !item.name.includes('Requirement (')
    }).reduce((acc, a) => acc += a.count - a.drafted, 0)

    // the level 0 cards that the deck takes anyway (Underworld Market's 10, Ancestral Knowledge's 5, the replacements) can be the cards a
    // requirement asks for (the filter insists on them once the room left is all they need), so a requirement adds only the cards they can't cover
    const otherLevel0Drafts = totalLevel0Drafts

    // a requirement that is met no longer comes back from extraDeckRequirements: its cards still to draft are dropped
    const activeRequirements = new Set(requirementOptions.map(item => item.name.includes('Class') ? 'Requirement (Class)' : 'Requirement (' + item.name + ')'))
    state.draft.level0Adds.forEach(item => {
        if (item.name.includes('Requirement (') && item.name !== 'Requirement (Deck size)' && !activeRequirements.has(item.name) && item.count > item.drafted) {
            dispatch(changeLevel0(item.name, 0, true))
        }
    })

    for (let i = 0; i < requirementOptions.length; i++) {
        if (!requirementOptions[i].name.includes('Deck size')) {
            const totalCount = requirementOptions[i].requirementCount

            if (requirementOptions[i].name.includes('Class')) {
                dispatch(changeLevel0('Requirement (Class)', requirementOptions[i].remaining, true))
                totalLevel0Drafts += requirementOptions[i].remaining
            }
            else if (requirementOptions[i].name.length > 0) {
                const extra = Math.max(0, requirementOptions[i].requirementTarget - totalCount - otherLevel0Drafts)

                dispatch(changeLevel0('Requirement (' + requirementOptions[i].name + ')', extra, true))
                totalLevel0Drafts += extra
            }
        }
    }

    for (let i = 0; i < requirementOptions.length; i++) {
        if (requirementOptions[i].name.includes('Deck size')) {
            const totalCount = requirementOptions[i].requirementCount + totalLevel0Drafts
            if (requirementOptions[i].requirementTarget > totalCount) {
                dispatch(changeLevel0('Requirement (Deck size)', requirementOptions[i].requirementTarget - totalCount, true))
            }
            else {
                dispatch(changeLevel0('Requirement (Deck size)', 0, true))
            }
        }
    }
}

function mergeLists(list1, list2) {
    list2.forEach( item2 => {
        const matchingItems = list1.filter( item1 => {
            return item1.key === item2.key 
        })

        if (matchingItems.length > 0) matchingItems[0].count += item2.count
        else list1.push( {...item2} )
    })

    return list1
}

function removeList(list1, list2) {
    list2.forEach( item2 => {
        const matchingItems = list1.filter( item1 => {
            return item1.key === item2.key 
        })

        if (matchingItems.length > 0) matchingItems[0].count -= item2.count
    })

    list1 = list1.filter( item => {
        return item.count > 0
    })

    return list1
}

function updateExileRemoval(exileCode, checked, burnedCode) {
    return function updateExileRemovalThunk(dispatch, getState) {
        const state = getState()

        if (checked) {
            const exileCards = state.draft.mergedList.filter( card => card.key === exileCode )
            const burnedCards = burnedCode ?
                state.draft.mergedList.filter( card => card.key === burnedCode) : null

                var updateBurn1 = false
            var updateBurn2 = false

            if (exileCards.length > 0) {
                dispatch(addToRemovedList({ card: exileCards[0], count: 1 }))
                
                if (state.settings.burnCards[0] === exileCode && exileCards[0].count === 1) {
                    updateBurn1 = true
                }
                if (state.settings.burnCards[1] === exileCode && exileCards[0].count === 1) {
                    updateBurn2 = true
                }
            }

            if (burnedCards && burnedCards.length > 0) {
                // somewhat convoluted, but....... when you turn BAR on, if the other one matches and isn't selected, and it isn't a legal option any more, clear the burn code
                // if the other burn is already turned on, any option that causes this should already have been filtered out
            
                if (burnedCards[0].count === 1) {
                    if (!state.settings.exileSelection['08076_1']) updateBurn1 = true
                    if (!state.settings.exileSelection['08076_2']) updateBurn2 = true
                }   

                dispatch(addToRemovedList({ card: burnedCards[0], count: 1 }))
            }

            if (updateBurn1) {
                const burnableCards = state.draft.mergedList.map( card => {
                    return isCardLegalBurnOption(card, state.settings.exileSelection, state.draft.deckList, state.settings.burnCards, 1) ? card : null
                }).filter( item => item !== null )
                
                if (burnableCards.length > 0) dispatch(changeSetting('BurnCard1', burnableCards[0].key))
            }
            if (updateBurn2) {
                const burnableCards = state.draft.mergedList.map( card => {
                    return isCardLegalBurnOption(card, state.settings.exileSelection, state.draft.deckList, state.settings.burnCards, 2) ? card : null
                }).filter( item => item !== null )
                
                if (burnableCards.length > 0) dispatch(changeSetting('BurnCard2', burnableCards[0].key))
            }
        }
        else {
            const exileCards = state.draft.removedList.filter( card => card.key === exileCode )
            const burnedCards = burnedCode ?
                state.draft.removedList.filter( card => card.key === burnedCode) : null

            if (exileCards.length > 0) {
                dispatch(removeFromRemovedList({ card: exileCards[0], count: 1 }))
            }

            if (burnedCards && burnedCards.length > 0) {
                dispatch(removeFromRemovedList({ card: burnedCards[0], count: 1 }))
            }
        }

        if (burnedCode) {
            const burnedCards = burnedCode ?
                state.draft.removedList.filter( card => card.key === burnedCode) : null

            // turn off checkbox and remove the card from the removed list if it was on
            if (burnedCards.length > 0) {
                const checkboxesNeeded = calculateNeededExileCheckboxes(burnedCode, state.settings.exileSelection, state.draft.deckList, state.settings.burnCards)

                for (let i = checkboxesNeeded; i < 2; i++) {
                    if (state.settings.exileSelection[burnedCode + '_' + (i+1)]) {
                        dispatch(changeSetting('ExileCheckbox' + burnedCode + '_' + (i+1), false))
                        dispatch(removeFromRemovedList({ card: burnedCards[0], count: 1 }))
                    }
                }
            }
        }
    }
}

function calculateNeededExileCheckboxes(exileCode, exileSelection, deckList, burnCards) {
    var count = deckList.reduce((acc, a) => {
        if (a.key === exileCode) return acc + a.count
        else return acc
    }, 0)

    for (let i = 0; i < 2; i++) {
        if (exileSelection['08076_' + (i+1)] && burnCards[i] === exileCode) count -= 1
    }

    return count
}

function updateUpgradeOption(index, value) {
    return function updateUpgradeOptionThunk(dispatch, getState) {
        const state = getState()
        const card = state.draft.draftPool[index]

        if (!card) return

        const chosen = withUpgradeOption(card, value, state.draft.phase, state.draft.deckModifiers)

        dispatch(changeUpgradeOption({ index: index, value: chosen.selectedUpgrade, modifiers: chosen.cardModifiers }))
    }
}

export const { changePhase, addToDraftPool, clearDraftPool, setSealedPool, setSealedTaken, setDraftPool, replaceDraftPoolCard, hideDraftPoolCard, revealDraftPoolCard, revealDraftPoolCards, addToCardList, removeFromCardList, clearCardList, addToRemovedList,
    removeFromRemovedList, setDeckList, changeDeckName, setSourceDeck, addXpSetAside, setInsufficientOptions, changeShowDeckOptions,
    changeProgress, changeUpgradeProgress, changeIndex, addToBuildXPList, removeFromBuildXPList, clearBuildXPList, changeLevel0, addLevel0, removeLevel0,
    draftVersatile, draftLevel0, setLevel0Requirements, updateCurrentLevel0Name, setDeckModifiers, changeUpgradeOption, selectDraftCard, changeLimit, expandModifiers, minimizeModifiers, holdModifiers, changeDraftPoolProperty } = draftSlice.actions
export { startDraft, advanceDraft, initDeckModifiers, updateExileRemoval, updateUpgradeOption, addDeckModifier, calculateNeededExileCheckboxes }

export default draftSlice.reducer