import React, { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { useSelector, useDispatch } from 'react-redux'

import { pickInvestigator, startInvestigatorDraft, redrawInvestigator, eligibleInvestigators } from '../features/settings/investigatorActions'
import { findInvestigatorCard } from '../data/InvestigatorList'
import { withTabooDeckbuilding } from '../data/Taboo'
import useInvestigatorEntries from './useInvestigatorEntries'
import { OfficialColorForClass } from '../data/ClassColors'
import useCardOverlay from './OverlayImage'
import CardImage from './CardImage'
import RequiredThumbs from './RequiredThumbs'
import { RedrawIcon, ZoomIcon } from './wizard/Icons'
import usePhoneLayout from './usePhoneLayout'
import CardLinkButton from './CardLinkButton'
import startInvestigatorFlight from '../draft/flyInvestigator'
import { Presence } from './usePresence'
import { useT } from '../i18n'

// One side of an investigator card. ArkhamDB images of some investigators are portrait, so those are turned (front clockwise,
// back counterclockwise, like in the draft sidebar) to fill the same landscape frame. Hovering shows the big preview.
function InvestigatorImage(props) {
    const { card, side, alt } = props

    const t = useT()

    const [rotated, setRotated] = useState(false)

    const doCardOverlay = useCardOverlay()

    return (
        <span className={'investigator-image-frame' + (rotated ? ' rotated-' + side : '')}
            onPointerEnter={event => doCardOverlay(card, event, side)} onPointerLeave={() => doCardOverlay(null)}>
            <CardImage card={card} side={side} alt={alt} onLoad={event => setRotated(event.target.naturalHeight > event.target.naturalWidth)}
                fallback={<span className="investigator-image-missing">{t('Image not available')}</span>} />
        </span>
    )
}

// The investigator draft: a few random investigators, one to pick. Like the card draft, a click selects and a second
// click on the same investigator picks it. Each one can be redrawn on its own.
function InvestigatorPick() {
    const t = useT()
    const pool = useSelector(state => state.settings.investigatorPool)
    const options = useSelector(state => state.settings.investigatorDraftOptions)
    const cardData = useSelector(state => state.data.cardData)
    const tabooData = useSelector(state => state.data.tabooData)
    const selectedTaboo = useSelector(state => state.settings.selectedTaboo)
    const scrollToTop = useSelector(state => state.settings.scrollToTop)
    const animationSpeed = useSelector(state => state.settings.animationSpeed)
    const allEntries = useInvestigatorEntries()

    const dispatch = useDispatch()

    const phone = usePhoneLayout()
    const doCardOverlay = useCardOverlay()

    const [selected, setSelected] = useState(null)

    // the place in the top bar (after the breadcrumbs) where the Redraw all button of a PC is drawn
    const [headerSlot, setHeaderSlot] = useState(null)

    useEffect(() => {
        setHeaderSlot(document.getElementById('draft-header-slot'))
    }, [phone])

    // coming to this screen (from the setup, or resuming a draft) starts at the top of the page, where the investigators are; the setting is
    // read once, so changing it here doesn't scroll
    const scrollOnArrival = useRef(scrollToTop)

    useLayoutEffect(() => {
        if (scrollOnArrival.current) window.scrollTo(0, 0)
    }, [])

    // (the cards that come with an investigator follow the taboo list: it can change its deck size)
    const entries = pool.map(entry => {
        const card = findInvestigatorCard(entry, cardData)

        return { entry: entry, card: card, deckbuilding: withTabooDeckbuilding(card, tabooData, selectedTaboo) }
    })

    // a redrawn investigator can't be the selected one any more
    const current = pool.includes(selected) ? selected : null

    // there is something to redraw into when an eligible investigator is not on the table yet
    const canRedraw = useMemo(() => {
        const names = new Set(pool.map(entry => entry.replace(/\s\(.*\)$/, '')))

        return eligibleInvestigators(allEntries, cardData, options).some(entry => !names.has(entry.replace(/\s\(.*\)$/, '')))
    }, [pool, cardData, options, allEntries])

    // the deck draft starts from the top of the page, where its first cards are
    function pick(entry) {
        // the tile goes away without the pointer leaving it, so the preview of its card would stay on the screen
        doCardOverlay(null)

        // the picked investigator's card flies to the left column of the draft screen that follows (a copy is made before the screen changes,
        // and it lands once the new screen has been drawn)
        const flight = startInvestigatorFlight(Array.from(document.querySelectorAll('.investigator-tile')).find(tile => tile.dataset.entry === entry), animationSpeed)

        dispatch(pickInvestigator(entry))
        if (flight) requestAnimationFrame(flight.land)
        if (scrollToTop) window.scrollTo(0, 0)
    }

    function handleClick(entry) {
        if (current === entry) pick(entry)
        else setSelected(entry)
    }

    // the whole box of an investigator works like its pictures; the buttons and thumbnails in it keep doing their own thing
    function handleBoxClick(event, entry) {
        if (event.target.closest('button, a, .required-thumb')) return

        handleClick(entry)
    }

    function redraw(index) {
        doCardOverlay(null)
        dispatch(redrawInvestigator(index))
    }

    function handleReroll() {
        doCardOverlay(null)
        setSelected(null)
        dispatch(startInvestigatorDraft)
    }

    return (
        <>
            {phone ?
                <div className="phone-pick-top is-end">
                    <button type="button" className="btn btn-secondary" onClick={handleReroll}><RedrawIcon /> {t('Redraw all')}</button>
                </div>
                : null}
            {!phone && headerSlot ? createPortal(<button type="button" className="btn btn-secondary header-redraw" onClick={handleReroll}><RedrawIcon /> {t('Redraw all')}</button>, headerSlot) : null}
            <div className="investigator-pick-grid">
                {entries.map(({ entry, card, deckbuilding }, index) => {
                    const isSelected = current === entry
                    const classColor = card ? OfficialColorForClass(card.faction_code) : undefined

                    return (
                        <div key={entry} data-entry={entry} className={'investigator-tile investigator-deal' + (isSelected ? ' selected' : '')} style={{borderTopColor: classColor, '--deal-index': index}} onClick={event => handleBoxClick(event, entry)}>
                            <button type="button" className="investigator-tile-main" aria-pressed={isSelected} onClick={() => handleClick(entry)}>
                                <InvestigatorImage card={card} side="front" alt={t('{name} (front)', { name: entry })} />
                                <InvestigatorImage card={card} side="back" alt={t('{name} (back)', { name: entry })} />
                                {phone ? null : <RequiredThumbs investigator={deckbuilding} />}
                                <span className="investigator-tile-name">{entry}</span>
                            </button>
                            {phone ? <RequiredThumbs investigator={deckbuilding} tap caption /> : null}
                            {phone ?
                                <div className="draft-tile-actions">
                                    <button type="button" className="tile-action" disabled={!canRedraw} aria-label={t('Redraw {name}', { name: entry })} onClick={() => redraw(index)}><RedrawIcon /><span>{t('Redraw')}</span></button>
                                    <button type="button" className="tile-action" disabled={!card} aria-label={t('Zoom {name}', { name: t('{name} (front)', { name: entry }) })} onClick={event => doCardOverlay(card, event, 'front')}><ZoomIcon /><span>{t('Front')}</span></button>
                                    <button type="button" className="tile-action" disabled={!card} aria-label={t('Zoom {name}', { name: t('{name} (back)', { name: entry }) })} onClick={event => doCardOverlay(card, event, 'back')}><ZoomIcon /><span>{t('Back side')}</span></button>
                                </div>
                                :
                                <>
                                    <CardLinkButton card={card} />
                                    <button type="button" className="btn btn-secondary investigator-redraw" disabled={!canRedraw}
                                        aria-label={t('Redraw {name}', { name: entry })} title={t('Redraw')} onClick={() => redraw(index)}><RedrawIcon /></button>
                                </>}
                        </div>
                    )
                })}
            </div>

            {phone ?
                <Presence visible={Boolean(current)} exit={220}>
                    <div className="phone-confirm no-dock" role="group">
                        <span className="phone-confirm-text" aria-live="polite">{t('Draft {name}?', { name: current })}</span>
                        <button type="button" className="btn btn-primary" onClick={() => pick(current)}>{t('Draft this investigator')}</button>
                    </div>
                </Presence>
                :
                // a click selects, a second click picks: the selection is told to screen readers
                <span className="sr-only" aria-live="polite">{current ? t('Draft {name}?', { name: current }) : t('Select an investigator')}</span>}
        </>
    )
}

export default InvestigatorPick
