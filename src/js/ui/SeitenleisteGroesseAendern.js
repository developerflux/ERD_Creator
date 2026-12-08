// macht die rechte seitenleiste per ziehgriff in der breite veränderbar und merkt sich die breite im browser
// doppelklick auf den ziehgriff setzt die standardbreite zurück

export class SeitenleisteGroesseAendern
{
    // #region Eigenschaften
    static SPEICHER_SCHLUESSEL = 'erd_werkstatt_inspector_breite';
    static STANDARD_BREITE = 335;
    static MINDEST_BREITE = 260;
    static HOECHST_BREITE = 700;
    static TASTATUR_SCHRITT = 16;

    ziehgriff = null;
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
        if (!ziehgriff || !seitenleiste) return;

        this.ziehgriff = ziehgriff;
        this.seitenleiste = seitenleiste;

        this.ziehgriff.addEventListener('pointerdown', (ereignis) => this.ziehenStarten(ereignis));
        this.ziehgriff.addEventListener('pointermove', (ereignis) => this.ziehenBewegen(ereignis));
        // wird nach pointerup und pointercancel ausgelöst, deckt also beide enden ab
        this.ziehgriff.addEventListener('lostpointercapture', () => this.ziehenBeenden());
        this.ziehgriff.addEventListener('dblclick', () => this.breiteZuruecksetzen());
        this.ziehgriff.addEventListener('keydown', (ereignis) => this.tasteVerarbeiten(ereignis));
        // beim verkleinern des fensters darf die leiste nicht breiter als die hälfte bleiben
        window.addEventListener('resize', () => this.breiteAnwenden());

        // ohne gespeicherten wert bleibt die standardbreite aus dem css
        if (this.breiteLaden()) this.breiteAnwenden();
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
        this.ziehgriff.setAttribute('aria-valuenow', String(angewandteBreite));
        this.ziehgriff.setAttribute('aria-valuemax', String(this.hoechstBreiteBerechnen()));
    }

    breiteSetzen(neueBreite)
    {
        this.gewuenschteBreite = this.breiteBegrenzen(neueBreite);
        this.breiteAnwenden();
    }

    breiteLaden()
    {
        let gespeicherterWert = null;
        try
        {
            gespeicherterWert = localStorage.getItem(SeitenleisteGroesseAendern.SPEICHER_SCHLUESSEL);
        }
        catch (fehler)
        {
            console.warn(`Seitenleistenbreite konnte nicht geladen werden: ${fehler.message}!`);
            return false;
        }

        if (gespeicherterWert === null) return false;

        const geleseneBreite = Number.parseInt(gespeicherterWert, 10);
        if (Number.isNaN(geleseneBreite)) return false;

        this.gewuenschteBreite = geleseneBreite;
        return true;
    }

    breiteSpeichern()
    {
        try
        {
            localStorage.setItem(SeitenleisteGroesseAendern.SPEICHER_SCHLUESSEL, String(this.gewuenschteBreite));
        }
        catch (fehler)
        {
            console.warn(`Seitenleistenbreite konnte nicht gespeichert werden: ${fehler.message}!`);
        }
    }

    breiteZuruecksetzen()
    {
        this.breiteSetzen(SeitenleisteGroesseAendern.STANDARD_BREITE);
        this.breiteSpeichern();
    }

    ziehenStarten(ereignis)
    {
        if (ereignis.button !== 0) return;

        ereignis.preventDefault();
        // rechter rand bleibt beim ziehen fest, die breite ergibt sich aus dem abstand zum mauszeiger
        this.rechterRandBeimStart = this.seitenleiste.getBoundingClientRect().right;
        this.ziehgriff.setPointerCapture(ereignis.pointerId);
        document.body.classList.add('inspector-wird-gezogen');
    }

    ziehenBewegen(ereignis)
    {
        if (!this.ziehgriff.hasPointerCapture(ereignis.pointerId)) return;

        this.breiteSetzen(this.rechterRandBeimStart - ereignis.clientX);
    }

    ziehenBeenden()
    {
        if (!document.body.classList.contains('inspector-wird-gezogen')) return;

        document.body.classList.remove('inspector-wird-gezogen');
        this.breiteSpeichern();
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
        this.breiteSpeichern();
    }
    // #endregion
}
