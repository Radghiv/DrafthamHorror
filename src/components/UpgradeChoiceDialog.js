import React, { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'

import { Presence } from './usePresence'
import useCardName from './useCardName'
import { useT } from '../i18n'

// The question when a card picked from the pool has the name of a card the deck already has: it can upgrade one of the copies (it takes its
// place, and costs only the difference in experience), come in as a new copy at full cost or, for the investigators who may, keep the
// original. One button per way, with what it costs (choices: upgradeChoices in Modifiers.js); the one chosen on the card has the focus.
// Drawn in document.body like ConfirmDialog; Escape, a click on the backdrop or Cancel close it without picking anything.
function UpgradeChoiceDialog(props) {
    const { open, card, choices, selected, onChoose, onClose } = props

    const t = useT()
    const id = useId()
    const { cardName } = useCardName()

    const focusRef = useRef(null)
    const closeRef = useRef(onClose)

    closeRef.current = onClose

    useEffect(() => {
        if (!open) return undefined

        function handleKeyDown(event) {
            if (event.key === 'Escape') closeRef.current()
        }

        if (focusRef.current) focusRef.current.focus()
        document.addEventListener('keydown', handleKeyDown)

        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [open])

    const focused = choices.some(choice => choice.index === selected) ? selected : (choices[0] || {}).index

    function choiceLabel(option) {
        if (option.text === 'None') return t('Add a new copy')
        if (option.keep) return t(option.label)
        if (option.level !== undefined) return t('Upgrade the level {level} copy', { level: option.level })

        return option.label ? t(option.label, option.labelVars) : option.text
    }

    function choiceNote(option) {
        if (option.text === 'None') return t('Full experience cost')
        if (option.keep) return t('The original stays in the deck')

        return t('It takes the place of that copy')
    }

    // (while it leaves, Presence keeps showing what it was given last)
    return createPortal(
        <Presence visible={open && !!card} exit={180}>
        {card ? <div className="dialog-backdrop" onClick={onClose}>
            <div className="dialog upgrade-choice-dialog" role="dialog" aria-modal="true" aria-labelledby={id + '-title'} aria-describedby={id + '-text'}
                onClick={event => event.stopPropagation()}
                // (a held Enter that opened the dialog must not press the button that has the focus)
                onKeyDown={event => { if (event.key === 'Enter' && event.repeat) event.preventDefault() }}>
                <h2 id={id + '-title'}>{t('Upgrade or add a copy?')}</h2>
                <p id={id + '-text'}>{t('Your deck already has {name}. An upgrade replaces one of its copies and costs only the difference in experience; a new copy costs its full experience.', { name: cardName(card) })}</p>
                <div className="upgrade-choices">
                    {choices.map(choice =>
                        <button type="button" key={choice.index} ref={choice.index === focused ? focusRef : undefined}
                            className={'btn upgrade-choice ' + (choice.index === focused ? 'btn-primary' : 'btn-secondary')}
                            onClick={() => onChoose(choice.index)}>
                            <span className="upgrade-choice-text">
                                <span className="upgrade-choice-label">{choiceLabel(choice.option)}</span>
                                <span className="upgrade-choice-note">{choiceNote(choice.option)}</span>
                            </span>
                            <span className="upgrade-choice-cost">{t('{xp} XP', { xp: choice.cost })}</span>
                        </button>
                    )}
                </div>
                <div className="dialog-actions">
                    <button type="button" className="btn btn-secondary" onClick={onClose}>{t('Cancel')}</button>
                </div>
            </div>
        </div> : null}
        </Presence>,
        document.body)
}

export default UpgradeChoiceDialog
