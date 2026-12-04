// Reward cards (Chapter 2): neutral player cards that a campaign or a scenario unlocks. Once earned a card is part of the collection, and any
// investigator may take it; until then it can't be used. ArkhamDB lists them with the encounter cards, so they aren't in its list of player
// cards: fetchRewards (dataSlice.js) gets them from the packs of Chapter 2 and adds them to the card data with `reward` set.
//
// Whether a reward is earned is kept in the collection, next to the packs, under the key 'reward:<code>' (false until it is marked); a reward
// can only be used when its pack is selected too.

export const REWARD_PREFIX = 'reward:'

export const rewardKey = code => REWARD_PREFIX + code

export const isRewardKey = key => String(key).startsWith(REWARD_PREFIX)

// The keyword is a sentence of its own in the text: "Permanent. Reward. Limit 1 per deck."
const REWARD_KEYWORD = /(^|[\n.>]\s*)Reward\./

export function isRewardCard(card) {
    return Boolean(card) && ['asset', 'event', 'skill'].includes(card.type_code) && REWARD_KEYWORD.test(card.real_text || card.text || '')
}

// Whether the collection has a card: its pack is selected and, for a reward, it was earned
export function ownsCard(card, collection) {
    if (!collection[card.pack_code]) return false

    return !card.reward || Boolean(collection[rewardKey(card.code)])
}

// Collector (Core Set 2026): "You get +5 deck size. Your investigator's Deckbuilding Options gains: one other Relic or Charm asset of any class
// level 0-3." The option is added to the investigator's while the deck has the card.
export const COLLECTOR = 'Collector'
export const COLLECTOR_DECK_SIZE = 5

export const COLLECTOR_OPTION = {
    name: COLLECTOR,
    type: ['asset'],
    trait: ['relic', 'charm'],
    faction: ['guardian', 'seeker', 'rogue', 'mystic', 'survivor'],
    level: { min: 0, max: 3 },
    limit: 1
}

const hasCollector = list => (list || []).some(item => item.name === COLLECTOR && item.count > 0)

// The deck options of an investigator, with the ones the cards of the deck add (Collector)
export function deckOptionsFor(investigatorData, mergedList) {
    const options = (investigatorData && investigatorData.deck_options) || []

    return hasCollector(mergedList) ? [...options, COLLECTOR_OPTION] : options
}

// The index of Collector's option among the deck options (the category of the cards that are legal only through it), or -1
export function collectorCategory(investigatorData, mergedList) {
    return hasCollector(mergedList) ? ((investigatorData && investigatorData.deck_options) || []).length : -1
}
