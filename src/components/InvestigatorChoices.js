import React, { useLayoutEffect, useRef } from 'react'
import { useSelector, useDispatch } from 'react-redux'

import { confirmInvestigator, backToInvestigatorPool } from '../features/settings/investigatorActions'
import InvestigatorDraftPanel from './InvestigatorDraftPanel'
import InvestigatorChoiceFields from './InvestigatorChoiceFields'
import describeSetup from './wizard/describeSetup'
import useCardOverlay from './OverlayImage'
import usePhoneLayout from './usePhoneLayout'
import { startChoicesFlight } from '../draft/flyInvestigator'
import { useT } from '../i18n'

// Between the investigator draft and the deck draft, for an investigator whose deckbuilding asks for choices (a secondary class, a deck size,
// a trait...: data/InvestigatorChoices.js): the same fields the setup has for an investigator chosen from the list. The investigator draft is
// still going on behind it (settings.investigatorChosen), so Back returns to the investigators that were dealt.
function InvestigatorChoices() {
    const t = useT()

    const settings = useSelector(state => state.settings)
    const tabooData = useSelector(state => state.data.tabooData)
    const collection = useSelector(state => state.collection)

    const dispatch = useDispatch()

    const phone = usePhoneLayout()
    const doCardOverlay = useCardOverlay()

    // the investigator as the setup would describe one chosen from the list: its name and its classes, which follow the choices
    const info = describeSetup({ ...settings, investigatorMode: 'list' }, tabooData, collection)

    // coming to this screen starts at the top of the page; the setting is read once, so changing it here doesn't scroll
    const scrollOnArrival = useRef(settings.scrollToTop)

    useLayoutEffect(() => {
        if (scrollOnArrival.current) window.scrollTo(0, 0)
    }, [])

    function back() {
        doCardOverlay(null)
        dispatch(backToInvestigatorPool)
    }

    // the screen fades away and the investigator's card flies to the left column of the deck draft (copies are made before the screen changes)
    function start() {
        doCardOverlay(null)

        const flight = startChoicesFlight(settings.animationSpeed)

        dispatch(confirmInvestigator)
        if (flight) requestAnimationFrame(flight.land)
        if (settings.scrollToTop) window.scrollTo(0, 0)
    }

    if (!settings.investigatorData) return null

    return (
        <div className="investigator-choices">
            <div className="investigator-choices-card" id="investigator-choices-card">
                <InvestigatorDraftPanel title={info.investigatorName} subtitle={info.classLine} />
            </div>
            <section className="panel investigator-choices-form" aria-labelledby="investigator-choices-title">
                <h2 className="panel-title" id="investigator-choices-title">{t('Deckbuilding choices')}</h2>
                <p className="panel-lead">{t('{name} asks for these choices before the deck is built. They stay the same for the whole draft.', { name: info.investigatorName })}</p>
                <InvestigatorChoiceFields />
                {phone ? null :
                    <div className="wizard-actions">
                        <button type="button" className="btn btn-secondary" onClick={back}>{t('Choose another investigator')}</button>
                        <button type="button" className="btn btn-primary" onClick={start}>{t('Start draft')}</button>
                    </div>}
            </section>
            {phone ?
                <div className="phone-confirm no-dock investigator-choices-strip" role="group" aria-label={t('Deckbuilding choices')}>
                    <button type="button" className="btn btn-secondary" onClick={back}>{t('Back')}</button>
                    <button type="button" className="btn btn-primary" onClick={start}>{t('Start draft')}</button>
                </div>
                : null}
        </div>
    )
}

export default InvestigatorChoices
