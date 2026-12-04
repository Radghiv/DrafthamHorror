// The choices some investigators ask for before their deck is built, as deck options of their card: a secondary class (Mandy Thompson, Tony
// Morgan...), two classes (Charlie Kane), a deck size (Mandy Thompson, without the taboo list) or a trait (Wendy Adams (Parallel), Marion
// Tavares). Agatha Crane's class is not one of them: it is chosen with her entry of the investigator list.
export const CHOICE_OPTIONS = ['Secondary Class', 'Class Choice', 'Deck Size', 'Trait Choice']

export function hasInvestigatorChoices(card) {
    return !!card && Array.isArray(card.deck_options) && card.deck_options.some(option => CHOICE_OPTIONS.includes(option.name))
}

// The choices of the settings for an investigator: { secondaryClass, classChoices, selectedDeckSize, traitChoice, deckSize }, from the settings
// as they are (`current`). With keepValid a choice that the investigator still offers is kept, so the taboo list changing doesn't undo what was
// chosen; otherwise, or when it is no longer offered, the first one is taken. A setting that the investigator has no option for is cleared
// (secondaryClass, selectedDeckSize, traitChoice: the summaries of the setup would tell them) or left as it is (classChoices, only read with
// their option).
export function investigatorChoices(card, current, keepValid) {
    const options = card.deck_options || []

    const result = {
        secondaryClass: '',
        classChoices: { ...(current.classChoices || {}) },
        selectedDeckSize: '',
        traitChoice: '',
        deckSize: card.deck_requirements.size
    }

    const secondary = options.find(option => option.name === 'Secondary Class')

    if (secondary) {
        result.secondaryClass = keepValid && secondary.faction_select.includes(current.secondaryClass) ? current.secondaryClass : secondary.faction_select[0]
    }

    // the first choice defaults to the first class of its list and the second to the second, so they start different
    options.filter(option => option.name === 'Class Choice').forEach((option, index) => {
        const value = result.classChoices[option.id]

        result.classChoices[option.id] = keepValid && option.faction_select.includes(value) ? value : option.faction_select[Math.min(index, option.faction_select.length - 1)]
    })

    const deckSize = options.find(option => option.name === 'Deck Size')

    if (deckSize) {
        const kept = keepValid ? deckSize.deck_size_select.find(size => String(size) === String(current.selectedDeckSize)) : undefined

        result.selectedDeckSize = kept !== undefined ? kept : deckSize.deck_size_select[0]
        result.deckSize = parseInt(result.selectedDeckSize, 10)
    }

    const trait = options.find(option => option.name === 'Trait Choice')

    if (trait) {
        const kept = keepValid ? trait.option_select.find(item => item.name === current.traitChoice) : undefined
        const chosen = kept || trait.option_select[0]

        result.traitChoice = chosen.name
        // a trait can make the deck bigger (Wendy Adams (Parallel) with both traits)
        if (chosen.size) result.deckSize += chosen.size
    }

    return result
}
