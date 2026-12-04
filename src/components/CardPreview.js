import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSelector, useDispatch, useStore } from 'react-redux'

import { updateImageOverlay } from '../features/settings/settingsSlice'

import OverlayCardImage from './OverlayCardImage'
import CardTextOverlay from './CardTextOverlay'
import { formatMarkup, Paragraphs } from './cardMarkup'
import useCardName from './useCardName'
import useScrollLock from './useScrollLock'
import { cardImageUrls } from '../data/CardImages'
import { cardPageUrl } from '../data/ArkhamDbLinks'
import { ExternalLinkIcon } from './wizard/Icons'
import { textBoxFor } from '../data/CardTextBox'
import { researchConnected } from '../data/ResearchCards'
import { tabooEntry } from '../data/Taboo'
import { useT } from '../i18n'

const GAP = 16
const EDGE = 8
const MIN_WIDTH = 220
const MIN_HEIGHT = 280
const CUSTOMIZATIONS_WIDTH = 360
const TEXT_WIDTH = 320
const CARD_RATIO = 0.72
const BONDED_SCALE = 0.8
const BONDED_GAP = 8
// Investigator cards are landscape; the width of the preview is capped like in the CSS of .overlayImage
const LANDSCAPE_RATIO = 1.45

// The card in the language chosen, beside its (English) picture: name, traits, rules text, flavor text and what is on the back
function TextPanel(props) {
    const { name, subname, texts } = props

    const t = useT()

    return (
        <div className="overlayCustomizations overlayText">
            <h3>{name}</h3>
            {subname ? <p className="overlayTextSub">{subname}</p> : null}
            {texts.traits ? <p className="overlayTextTraits">{texts.traits}</p> : null}
            {texts.text ? <Paragraphs text={texts.text} /> : null}
            {texts.flavor ? <p className="overlayTextFlavor">{formatMarkup(texts.flavor)}</p> : null}
            {texts.back ?
                <>
                    <h3 className="overlayTextBackTitle">{t('Back of the card')}</h3>
                    <Paragraphs text={texts.back} />
                </>
                : null}
        </div>
    )
}

// Ctrl/Cmd+click or middle click on whatever card the preview is showing opens its ArkhamDB page in a new tab. The hovered card is the one
// in the settings (every card picture sets it through useCardOverlay), so one listener on the document serves all of them, and a plain
// click keeps doing what it does on that card. A pinned preview (touch screens) has no hover: it has its own link instead.
function useOpenCardPage() {
    const store = useStore()

    useEffect(() => {
        // the code of the hovered card when it is a card of ArkhamDB, otherwise null
        function hoveredCode() {
            const { settings, data } = store.getState()

            if (!settings.imagesrc || settings.imagepinned || !settings.imagecode || !data.cardData) return null

            return data.cardData.some(card => card.code === settings.imagecode) ? settings.imagecode : null
        }

        function open(event) {
            const code = hoveredCode()

            if (!code) return false

            event.preventDefault()
            event.stopPropagation()
            window.open(cardPageUrl(code, store.getState().settings.language), '_blank', 'noopener')

            return true
        }

        function onClick(event) {
            if (event.button === 0 && (event.ctrlKey || event.metaKey)) open(event)
        }

        function onAuxClick(event) {
            if (event.button === 1) open(event)
        }

        // keeps the browser from starting its scroll-by-dragging mode on a middle click over a card
        function onMouseDown(event) {
            if (event.button === 1 && hoveredCode()) event.preventDefault()
        }

        document.addEventListener('click', onClick, true)
        document.addEventListener('auxclick', onAuxClick, true)
        document.addEventListener('mousedown', onMouseDown, true)

        return () => {
            document.removeEventListener('click', onClick, true)
            document.removeEventListener('auxclick', onAuxClick, true)
            document.removeEventListener('mousedown', onMouseDown, true)
        }
    }, [store])
}

// The list of customization options of a card, one line each (the squares are the experience each costs)
function CustomizationsPanel(props) {
    const t = useT()

    const lines = props.text.split('\n').filter(line => line.trim() !== '')

    return (
        <div className="overlayCustomizations">
            <h3>{t('Customizations')}</h3>
            {lines.map((line, index) => {
                // the squares at the start of a line are the experience the option costs
                const match = line.match(/^\s*([□■]+)\s*(.*)$/)

                return match ?
                    <p key={index} className="customizationLine"><span className="customizationSquares">{match[1]}</span><span>{formatMarkup(match[2])}</span></p> :
                    <p key={index}>{formatMarkup(line)}</p>
            })}
        </div>
    )
}

// What the taboo list chosen changes on the card: ArkhamDB's text of the change (in English: its translated sites have none) or, for the
// entries that only change the experience, by how much (chained cards cost more, unchained ones less)
function TabooPanel(props) {
    const { entry } = props

    const t = useT()

    let text = null

    if (entry.text) text = <Paragraphs text={entry.text} />
    else if (entry.xp > 0) text = <p>{t('Chained: +{xp} XP', { xp: entry.xp })}</p>
    else if (entry.xp < 0) text = <p>{t('Unchained: −{xp} XP', { xp: -entry.xp })}</p>

    if (!text) return null

    return (
        <div className="overlayCustomizations overlayTaboo">
            <h3>{t('Taboo list')}</h3>
            {text}
        </div>
    )
}

// The column beside the card: the change of the taboo list, then the customizations
function SidePanels(props) {
    const { taboo, customizations } = props

    return (
        <div className="overlaySide">
            {taboo ? <TabooPanel entry={taboo} /> : null}
            {customizations ? <CustomizationsPanel text={customizations} /> : null}
        </div>
    )
}

// How the bonded cards are laid out next to a preview of the given height: one or two of them side by side, each 80% of the size of the
// previewed card. Three or more can't be that size in the height, so they go in one row that scrolls sideways (the strip): the room it
// needs is just that of two cards, and it is as wide as the room allows up to the whole row (fullTotal).
function bondedLayout(count, previewHeight) {
    if (count > 2) {
        const cardWidth = Math.floor(BONDED_SCALE * previewHeight * CARD_RATIO)
        const full = count * cardWidth + (count - 1) * BONDED_GAP

        return { strip: true, columns: count, width: cardWidth, total: Math.min(full, 2 * cardWidth + BONDED_GAP), fullTotal: full }
    }

    const columns = Math.min(count, 2)
    const rows = Math.ceil(count / columns)
    const width = Math.floor(Math.min(BONDED_SCALE * previewHeight, (previewHeight - (rows - 1) * BONDED_GAP) / rows) * CARD_RATIO)

    return { columns: columns, width: width, total: columns * width + (columns - 1) * BONDED_GAP }
}

// One bonded card, with how many copies
function BondedCard(props) {
    const { card, count, width } = props

    return (
        <div className="overlayBondedItem">
            <OverlayCardImage urls={cardImageUrls(card)} className="overlayBonded" style={{ width: width + 'px' }} />
            <CardTextOverlay card={card} />
            {count > 1 ? <span className="overlayBondedCount">×{count}</span> : null}
        </div>
    )
}

// The bonded cards in one row that scrolls sideways, when they are too many to be 80% of the card. The preview doesn't take the mouse (it
// follows the pointer), so the wheel is listened to on the window: while the preview is shown, it scrolls the row (and not the page) as long
// as the row doesn't fit. A thin bar under it shows where it is.
function BondedStrip(props) {
    const { cards, layout } = props

    const stripRef = useRef(null)
    const [view, setView] = useState(null)

    // where the visible part is, as fractions of the whole row; null when the row fits
    function measure() {
        const strip = stripRef.current

        if (!strip) return

        const next = strip.scrollWidth <= strip.clientWidth + 1 ? null : { start: strip.scrollLeft / strip.scrollWidth, size: strip.clientWidth / strip.scrollWidth }

        setView(previous => (previous === next || (previous && next && previous.start === next.start && previous.size === next.size)) ? previous : next)
    }

    // the room may change with every render
    useLayoutEffect(measure)

    useEffect(() => {
        function handleWheel(event) {
            const strip = stripRef.current

            if (!strip || strip.scrollWidth <= strip.clientWidth + 1) return

            const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? strip.clientWidth : 1

            event.preventDefault()
            strip.scrollLeft += (event.deltaY + event.deltaX) * unit
            measure()
        }

        window.addEventListener('wheel', handleWheel, { passive: false })

        return () => window.removeEventListener('wheel', handleWheel)
    }, [])

    return (
        <div className="overlayBondedBox" style={{ width: layout.fullTotal + 'px' }}>
            <div className="overlayBondedStrip" ref={stripRef}>
                {cards.map(({ card, count }) => <BondedCard card={card} count={count} width={layout.width} key={card.code} />)}
            </div>
            {view ?
                <div className="overlayBondedBar" aria-hidden="true">
                    <span style={{ left: (view.start * 100) + '%', width: (view.size * 100) + '%' }}></span>
                </div>
                : null}
        </div>
    )
}

// The cards bonded to the previewed one, with how many copies
function BondedCards(props) {
    const { cards, layout } = props

    if (layout.strip) return <BondedStrip cards={cards} layout={layout} />

    return (
        <div className="overlayBondedList" style={{ gridTemplateColumns: 'repeat(' + layout.columns + ', ' + layout.width + 'px)' }}>
            {cards.map(({ card, count }) => <BondedCard card={card} count={count} width={layout.width} key={card.code} />)}
        </div>
    )
}

// Width the pieces of the preview take at a given height of the card (a card wider than tall is as wide as it can be)
function widthNeeded(height, mainRatio, bondedCount, withBonded, withCustomizations, withText) {
    return Math.min(height * mainRatio, Math.min(0.92 * window.innerWidth, Math.max(0.575 * window.innerWidth, 525)))
        + (withBonded ? GAP + bondedLayout(bondedCount, height).total : 0)
        + (withCustomizations ? GAP + CUSTOMIZATIONS_WIDTH : 0)
        + (withText ? GAP + TEXT_WIDTH : 0)
}

// The largest card height, up to the full one, at which the pieces fit in the room; null when even the smallest doesn't
function fitHeight(room, fullHeight, mainRatio, bondedCount, withBonded, withCustomizations, withText) {
    if (widthNeeded(fullHeight, mainRatio, bondedCount, withBonded, withCustomizations, withText) <= room) return fullHeight
    if (widthNeeded(MIN_HEIGHT, mainRatio, bondedCount, withBonded, withCustomizations, withText) > room) return null

    let low = MIN_HEIGHT
    let high = fullHeight

    for (let i = 0; i < 14; i++) {
        const middle = (low + high) / 2

        if (widthNeeded(middle, mainRatio, bondedCount, withBonded, withCustomizations, withText) <= room) low = middle
        else high = middle
    }

    return Math.floor(low)
}

// The picture of a card with the translated texts over it. An investigator whose picture is portrait is turned (see OverlayCardImage), and the
// texts are placed over the frame it is turned in.
function PreviewPicture(props) {
    const { urls, card, side, imageClass, frameClass } = props

    const [turned, setTurned] = useState(false)

    return (
        <>
            <OverlayCardImage urls={urls} className={imageClass} rotate={card && card.type_code === 'investigator' ? side : null} frameClass={frameClass} onTurn={setTurned} />
            <CardTextOverlay card={card} side={side} turned={turned} />
        </>
    )
}

// A preview opened by a tap or a long press (touch screens): the card as large as the screen allows, with its bonded cards and its
// customizations under it (beside it when the screen is wide enough), in a layer that scrolls. Tapping anywhere closes it: the click
// reaches the backdrop around it.
function PinnedPreview(props) {
    const { urls, card, bonded, customizations, taboo, texts, textInPanel, mainRatio, side } = props

    const { cardName, cardSubname } = useCardName()

    useScrollLock(true)

    return (
        <div className="pinnedPreview">
            <div className="pinnedRow">
                <div className="pinnedMain" style={{ '--card-ratio': mainRatio }}>
                    <PreviewPicture urls={urls} card={card} side={side} imageClass="pinnedImage" frameClass="pinnedFrame" />
                </div>
                {textInPanel ? <TextPanel name={cardName(card)} subname={cardSubname(card)} texts={texts} /> : null}
                {bonded.length > 0 ?
                    <div className="pinnedBonded">
                        {bonded.map(({ card: bondedCard, count }) => (
                            <div className="overlayBondedItem" key={bondedCard.code}>
                                <OverlayCardImage urls={cardImageUrls(bondedCard)} className="overlayBonded" />
                                <CardTextOverlay card={bondedCard} />
                                {count > 1 ? <span className="overlayBondedCount">×{count}</span> : null}
                            </div>
                        ))}
                    </div>
                    : null}
                {taboo ? <TabooPanel entry={taboo} /> : null}
                {customizations ? <CustomizationsPanel text={customizations} /> : null}
            </div>
        </div>
    )
}

// The big card preview, drawn above everything else: beside the hovered element, on whichever side has more room, so it never covers
// it and stays inside the screen. The cards bonded to it and its list of customizations go along. When there isn't room for all of it:
// the bonded cards move to the other side of the hovered element and, failing that, everything is scaled down to fit. Centered on the
// screen when neither side has enough room for even the card.
function PreviewContents() {
    const urls = useSelector(state => state.settings.imagesrc)
    const anchor = useSelector(state => state.settings.imageanchor)
    const code = useSelector(state => state.settings.imagecode)
    const pinned = useSelector(state => state.settings.imagepinned)
    const cardData = useSelector(state => state.data.cardData)
    const tabooData = useSelector(state => state.data.tabooData)
    const selectedTaboo = useSelector(state => state.settings.selectedTaboo)
    const { customizationText, cardTexts, cardName, cardSubname } = useCardName()

    if (!urls) return null

    const card = cardData && code ? cardData.find(item => item.code === code) : null

    // the cards bonded to it, and (for a card that is researched) the other cards of its research family, shown the same way
    const bondedCards = card && card.bonded_cards ?
        card.bonded_cards.map(item => ({ card: cardData.find(other => other.code === item.code), count: item.count })).filter(item => item.card) : []
    const bonded = [...bondedCards, ...researchConnected(card, cardData).filter(other => !bondedCards.some(item => item.card.code === other.code)).map(other => ({ card: other, count: 1 }))]
    const customizations = card && card.customization_text ? customizationText(card) : null
    // (read from the taboo lists, not from the card: the card data only gets the taboo list when a draft starts)
    const tabooChange = card ? tabooEntry(card.code, tabooData, selectedTaboo) : null
    const taboo = tabooChange && (tabooChange.text || tabooChange.xp) ? tabooChange : null
    const texts = card ? cardTexts(card) : null

    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const fullHeight = Math.min(0.92 * viewportHeight, Math.max(0.6 * viewportHeight, 525))

    const hasBonded = bonded.length > 0
    // the column beside the card, with the change of the taboo list and the customizations
    const hasCustomizations = !!customizations || !!taboo
    // the translated text goes over the picture (CardTextOverlay) when the card's layout is known, otherwise beside it
    const showingBack = !!card && urls[0] === cardImageUrls(card, 'back')[0]
    const textBox = texts ? textBoxFor(card, showingBack ? 'back' : 'front') : null
    const hasText = !!texts && !textBox
    const mainRatio = card && card.type_code === 'investigator' ? LANDSCAPE_RATIO : CARD_RATIO

    if (pinned) {
        return <PinnedPreview urls={urls} card={card} bonded={bonded} customizations={customizations} taboo={taboo} texts={texts} textInPanel={hasText}
            mainRatio={mainRatio} side={showingBack ? 'back' : 'front'} />
    }

    // pieces of the preview that are shown, how tall the card is, and where they go
    let height = fullHeight
    let withBonded = hasBonded
    let withCustomizations = hasCustomizations
    let withText = hasText
    let side = null              // 'left' or 'right' of the hovered element; null = centered on the screen
    let bondedSide = null        // set when the bonded cards go to the other side of the hovered element
    let roomMain = viewportWidth - 2 * EDGE

    // scales everything down to fit the room, giving up the customizations, then the bonded cards and then the text if even that is not
    // enough
    const shrinkToFit = room => {
        let fitted = fitHeight(room, fullHeight, mainRatio, bonded.length, hasBonded, hasCustomizations, hasText)

        if (fitted === null && hasCustomizations) {
            withCustomizations = false
            fitted = fitHeight(room, fullHeight, mainRatio, bonded.length, hasBonded, false, hasText)
        }
        if (fitted === null && hasBonded) {
            withBonded = false
            fitted = fitHeight(room, fullHeight, mainRatio, bonded.length, false, false, hasText)
        }
        if (fitted === null && hasText) {
            withText = false
            fitted = fitHeight(room, fullHeight, mainRatio, bonded.length, false, false, false)
        }

        // last resort, the card alone in a really narrow room: as tall as the room allows, never wider than the screen
        height = fitted === null ? Math.max(1, Math.min(fullHeight, Math.floor(room / mainRatio))) : fitted
    }

    if (anchor) {
        const roomRight = viewportWidth - anchor.right - GAP - EDGE
        const roomLeft = anchor.left - GAP - EDGE

        if (Math.max(roomLeft, roomRight) >= MIN_WIDTH) {
            side = roomRight >= roomLeft ? 'right' : 'left'
            roomMain = Math.max(roomLeft, roomRight)

            const roomOther = Math.min(roomLeft, roomRight)

            if (widthNeeded(fullHeight, mainRatio, bonded.length, hasBonded, hasCustomizations, hasText) <= roomMain) {
                // everything fits side by side
            }
            else if (hasBonded && widthNeeded(fullHeight, mainRatio, 0, false, hasCustomizations, hasText) <= roomMain && bondedLayout(bonded.length, fullHeight).total <= roomOther) {
                // the bonded cards go to the other side of the hovered element
                withBonded = false
                bondedSide = side === 'right' ? 'left' : 'right'
            }
            else {
                shrinkToFit(roomMain)
            }
        }
    }

    if (side === null) shrinkToFit(roomMain)

    const sizeStyle = { '--preview-height': height + 'px' }

    // the style placing a container beside the hovered element, on the given side, with the height centered on the pointer and kept on screen
    const beside = (where, room) => {
        const style = where === 'right' ?
            { left: anchor.right + GAP, maxWidth: room } :
            { right: viewportWidth - anchor.left + GAP, maxWidth: room }

        style.top = 'clamp(calc(var(--preview-height) / 2 + ' + EDGE + 'px), ' + anchor.y + 'px, calc(100vh - var(--preview-height) / 2 - ' + EDGE + 'px))'

        return { ...style, ...sizeStyle }
    }

    const bondedLayoutNow = hasBonded ? bondedLayout(bonded.length, height) : null

    const content = (
        <div className={'previewRow' + (side === 'left' ? ' previewRowLeft' : '')}>
            <PreviewPicture urls={urls} card={card} side={showingBack ? 'back' : 'front'} />
            {withText ? <TextPanel name={cardName(card)} subname={cardSubname(card)} texts={texts} /> : null}
            {withBonded && hasBonded ? <BondedCards cards={bonded} layout={bondedLayoutNow} /> : null}
            {withCustomizations ? <SidePanels taboo={taboo} customizations={customizations} /> : null}
        </div>
    )

    if (side === null) return <div className="floatingImageCenter" style={sizeStyle}>{content}</div>

    return (
        <>
            <div className="floatingImageNear" style={beside(side, roomMain)}>{content}</div>
            {bondedSide ?
                <div className="floatingImageNear" style={beside(bondedSide, bondedSide === 'right' ? viewportWidth - anchor.right - GAP - EDGE : anchor.left - GAP - EDGE)}>
                    <div className={'previewRow' + (bondedSide === 'left' ? ' previewRowLeft' : '')}>
                        <BondedCards cards={bonded} layout={bondedLayoutNow} />
                    </div>
                </div>
                : null}
        </>
    )
}

// The preview, plus a backdrop when it was opened by a long press on a touch screen: tapping anywhere closes it (and does nothing else)
function CardPreview() {
    const t = useT()

    const pinned = useSelector(state => state.settings.imagepinned)
    const shown = useSelector(state => !!state.settings.imagesrc)
    const code = useSelector(state => state.settings.imagecode)
    const language = useSelector(state => state.settings.language)
    const isCard = useSelector(state => !!code && !!state.data.cardData && state.data.cardData.some(card => card.code === code))

    const dispatch = useDispatch()

    useOpenCardPage()

    return (
        <>
            {pinned && shown ?
                <div className="preview-backdrop" role="presentation" onClick={() => dispatch(updateImageOverlay({ imagesrc: null }))}>
                    <PreviewContents />
                    {isCard ?
                        <a className="previewLink" href={cardPageUrl(code, language)} target="_blank" rel="noopener noreferrer" aria-label="ArkhamDB" onClick={event => event.stopPropagation()}>
                            <ExternalLinkIcon />
                        </a>
                        : null}
                    <span className="preview-hint">{t('Tap anywhere to close')}</span>
                </div>
                : <PreviewContents />}
        </>
    )
}

export default CardPreview
