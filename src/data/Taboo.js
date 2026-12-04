// The taboo lists of ArkhamDB, as fetchTaboo keeps them: [{ id, date_start, cards: [{ code, xp, exceptional, deck_limit, text, deck_options,
// deck_requirements, ... }] }]. A selected taboo of 0 means none.

// The entry of a card in the taboo list chosen; null with no list, or when the list doesn't name the card
export function tabooEntry(code, tabooData, selectedTaboo) {
    if (!code || !tabooData || !selectedTaboo) return null

    const list = tabooData.find(item => item.id === selectedTaboo)

    if (!list || !Array.isArray(list.cards)) return null

    return list.cards.find(item => item.code === code) || null
}

// An investigator as the taboo list chosen has it: a list can rewrite how the deck is built (Mandy Thompson's deck is 50 cards, no longer a
// choice), and then its deck_options and deck_requirements replace those of the card. The card in the card data is left as it is (another list,
// or none, has to find it unchanged): this gives a copy, or the card itself when the list doesn't change its deckbuilding.
export function withTabooDeckbuilding(card, tabooData, selectedTaboo) {
    if (!card) return card

    const entry = tabooEntry(card.code, tabooData, selectedTaboo)

    if (!entry || (!entry.deck_options && !entry.deck_requirements)) return card

    return {
        ...card,
        deck_options: entry.deck_options || card.deck_options,
        deck_requirements: entry.deck_requirements || card.deck_requirements
    }
}
