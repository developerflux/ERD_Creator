// macht die rechte seitenleiste per ziehgriff in der breite veränderbar und merkt sich die breite im browser
// doppelklick auf den ziehgriff setzt die standardbreite zurück

import { ZiehgriffBasis } from './ZiehgriffBasis.js';

export class SeitenleisteGroesseAendern extends ZiehgriffBasis
{
    // #region Eigenschaften
    static SPEICHER_SCHLUESSEL = 'erd_werkstatt_inspector_breite';
    static STANDARD_BREITE = 335;
    static MINDEST_BREITE = 260;
    static HOECHST_BREITE = 700;
    static TASTATUR_SCHRITT = 16;

    seitenleiste = null;
    gewuenschteBreite = SeitenleisteGroesseAendern.STANDARD_BREITE;
    rechterRandBeimStart = 0;
    // #endregion

    // #region Assessoren/Modifikatoren
    get breite()
    {
        return this.breiteBegrenzen(this.gewuenschteBreite);
    }
    // #endregion

    // #region Konstruktoren
    constructor(ziehgriff, seitenleiste)
    {
        super(ziehgriff, SeitenleisteGroesseAendern.SPEICHER_SCHLUESSEL, 'inspector-wird-gezogen');
        if (!ziehgriff || !seitenleiste) return;

        this.seitenleiste = seitenleiste;
        this.griffElement.addEventListener('keydown', (ereignis) => this.tasteVerarbeiten(ereignis));
        // beim verkleinern des fensters darf die leiste nicht breiter als die hälfte bleiben
        window.addEventListener('resize', () => this.breiteAnwenden());

        // ohne gespeicherten wert bleibt die standardbreite aus dem css
        const gespeicherteBreite = this.wertLaden();
        if (gespeicherteBreite === null) return;

        this.gewuenschteBreite = gespeicherteBreite;
        this.breiteAnwenden();
    }
    // #endregion

    // #region Methoden
    hoechstBreiteBerechnen()
    {
        const halbeFensterBreite = Math.floor(window.innerWidth / 2);
        return Math.max(SeitenleisteGroesseAendern.MINDEST_BREITE, Math.min(SeitenleisteGroesseAendern.HOECHST_BREITE, halbeFensterBreite));
    }

    breiteBegrenzen(breite)
    {
        const gerundeteBreite = Math.round(breite);
        return Math.min(this.hoechstBreiteBerechnen(), Math.max(SeitenleisteGroesseAendern.MINDEST_BREITE, gerundeteBreite));
    }

    breiteAnwenden()
    {
        const angewandteBreite = this.breite;
        // als css-variable, damit die klasse collapsed mit width: 0 weiterhin greift
        this.seitenleiste.style.setProperty('--inspector-breite', `${angewandteBreite}px`);
        this.griffElement.setAttribute('aria-valuenow', String(angewandteBreite));
        this.griffElement.setAttribute('aria-valuemax', String(this.hoechstBreiteBerechnen()));
    }

    breiteSetzen(neueBreite)
    {
        this.gewuenschteBreite = this.breiteBegrenzen(neueBreite);
        this.breiteAnwenden();
    }

    ziehenBeginnen(ereignis)
    {
        // rechter rand bleibt beim ziehen fest, die breite ergibt sich aus dem abstand zum mauszeiger
        this.rechterRandBeimStart = this.seitenleiste.getBoundingClientRect().right;
    }

    ziehenAnwenden(ereignis)
    {
        this.breiteSetzen(this.rechterRandBeimStart - ereignis.clientX);
    }

    zuruecksetzen()
    {
        this.breiteSetzen(SeitenleisteGroesseAendern.STANDARD_BREITE);
    }

    wertHolen()
    {
        return this.gewuenschteBreite;
    }

    tasteVerarbeiten(ereignis)
    {
        let aenderung = 0;
        // griff sitzt links an der leiste, pfeil nach links macht sie also breiter
        if (ereignis.key === 'ArrowLeft') aenderung = SeitenleisteGroesseAendern.TASTATUR_SCHRITT;
        if (ereignis.key === 'ArrowRight') aenderung = -SeitenleisteGroesseAendern.TASTATUR_SCHRITT;
        if (aenderung === 0) return;

        ereignis.preventDefault();
        // verhindert, dass die globalen tastenkürzel die taste zusätzlich auswerten
        ereignis.stopPropagation();
        this.breiteSetzen(this.breite + aenderung);
        this.wertSpeichern();
    }
    // #endregion
}
