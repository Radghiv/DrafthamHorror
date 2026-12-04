import React from 'react'
import { useSelector, useDispatch } from 'react-redux'

import { changeSetting, calculateFilteredCount } from '../features/settings/settingsSlice'
import { useT, msg } from '../i18n'

const CLASS_NAMES = {
    guardian: msg('Guardian'),
    seeker: msg('Seeker'),
    rogue: msg('Rogue'),
    mystic: msg('Mystic'),
    survivor: msg('Survivor'),
    neutral: msg('Neutral')
}

// The choices the deckbuilding of the chosen investigator asks for (data/InvestigatorChoices.js): secondary class, the two classes of Charlie
// Kane, deck size, trait. Nothing when it has none. Shared by the investigator step of the setup and the screen that follows a drafted
// investigator.
function InvestigatorChoiceFields() {
    const t = useT()
    const settings = useSelector(state => state.settings)

    const dispatch = useDispatch()

    // the name of a class, from its code
    const className = code => CLASS_NAMES[code] ? t(CLASS_NAMES[code]) : code[0].toUpperCase() + code.slice(1)

    function handleChange(event) {
        dispatch(changeSetting(event.target.name, event.target.value))
        dispatch(calculateFilteredCount)
    }

    if (!settings.investigatorData) return null

    let secondaryFactionList = null
    let classChoiceList = []
    let deckSizeList = null
    let traitChoiceList = null
    const deckSizeValue = settings.selectedDeckSize ? settings.selectedDeckSize : settings.deckSize

    settings.investigatorData.deck_options.forEach(option => {
        if (option.name === 'Secondary Class') {
            secondaryFactionList = option.faction_select.map(item => <option value={item} key={item}>{className(item)}</option>)
        }
        else if (option.name === 'Class Choice') {
            classChoiceList[option.id] = option.faction_select.map(item => <option value={item} key={item}>{className(item)}</option>)
        }
        else if (option.name === 'Deck Size') {
            deckSizeList = option.deck_size_select.map(item => <option value={item} key={item}>{item}</option>)
        }
        else if (option.name === 'Trait Choice') {
            traitChoiceList = option.option_select.map(item => <option value={item.name} key={item.name}>{item.name}</option>)
        }
    })

    if (!secondaryFactionList && !classChoiceList['faction_1'] && !classChoiceList['faction_2'] && !deckSizeList && !traitChoiceList) return null

    function renderSelect(id, label, name, value, options) {
        return (
            <div className="field">
                <label htmlFor={id}>{label}</label>
                <select id={id} name={name} value={value} onChange={handleChange}>
                    {options}
                </select>
            </div>
        )
    }

    return (
        <div className="field-grid">
            {secondaryFactionList ? renderSelect('secondary-class', t('Secondary class'), 'SecondaryClass', settings.secondaryClass, secondaryFactionList) : null}
            {classChoiceList['faction_1'] ? renderSelect('class-choice-1', t('Class choice 1'), 'ClassChoice1', settings.classChoices['faction_1'], classChoiceList['faction_1']) : null}
            {classChoiceList['faction_2'] ? renderSelect('class-choice-2', t('Class choice 2'), 'ClassChoice2', settings.classChoices['faction_2'], classChoiceList['faction_2']) : null}
            {deckSizeList ? renderSelect('deck-size', t('Deck size'), 'SelectedDeckSize', deckSizeValue, deckSizeList) : null}
            {traitChoiceList ? renderSelect('trait-choice', t('Trait choice'), 'TraitChoice', settings.traitChoice, traitChoiceList) : null}
        </div>
    )
}

export default InvestigatorChoiceFields
