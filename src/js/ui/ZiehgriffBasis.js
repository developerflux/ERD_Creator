// gemeinsame grundlage für ziehgriffe, die eine größe per maus ändern und den wert im browser speichern
// abgeleitete klassen legen fest, was beim ziehen und beim zurücksetzen passiert

export class ZiehgriffBasis
{
    // #region Eigenschaften
    griffElement = null;
    speicherSchluessel = '';
    ziehKlasse = '';
    ziehtGerade = false;
    letzterDruckAufGriff = false;
    // #endregion

    // #region Assessoren/Modifikatoren
    // #endregion

    // #region Konstruktoren
    constructor(griffElement, speicherSchluessel, ziehKlasse)
    {
        if (new.target === ZiehgriffBasis) throw new Error('ZiehgriffBasis ist abstrakt und kann nicht direkt erzeugt werden!');

        this.griffElement = griffElement;
        this.speicherSchluessel = speicherSchluessel;
        this.ziehKlasse = ziehKlasse;
        if (!griffElement) return;

        this.griffElement.addEventListener('pointerdown', (ereignis) => this.zeigerGedrueckt(ereignis));
        this.griffElement.addEventListener('pointermove', (ereignis) => this.zeigerBewegt(ereignis));
        // wird nach pointerup und pointercancel ausgelöst, deckt also beide enden ab
        this.griffElement.addEventListener('lostpointercapture', () => this.zeigerLosgelassen());
        this.griffElement.addEventListener('dblclick', (ereignis) => this.doppelklickVerarbeiten(ereignis));
    }
    // #endregion

    // #region Methoden
    // überschreibbar, wenn nur ein teil des elements als griff zählt
    zielPruefen(ereignis)
    {
        return true;
    }

    ziehenBeginnen(ereignis)
    {
        throw new Error('ziehenBeginnen muss in der abgeleiteten Klasse überschrieben werden!');
    }

    ziehenAnwenden(ereignis)
    {
        throw new Error('ziehenAnwenden muss in der abgeleiteten Klasse überschrieben werden!');
    }

    zuruecksetzen()
    {
        throw new Error('zuruecksetzen muss in der abgeleiteten Klasse überschrieben werden!');
    }

    wertHolen()
    {
        throw new Error('wertHolen muss in der abgeleiteten Klasse überschrieben werden!');
    }

    zeigerGedrueckt(ereignis)
    {
        // merken, weil der doppelklick wegen pointer capture am element landet und nicht am griff
        this.letzterDruckAufGriff = ereignis.button === 0 && this.zielPruefen(ereignis);
        if (!this.letzterDruckAufGriff) return;

        // verhindert textauswahl und die mousedown-ereignisse, die sonst das verschieben der zeichenfläche starten
        ereignis.preventDefault();
        ereignis.stopPropagation();
        this.ziehtGerade = true;
        this.ziehenBeginnen(ereignis);
        this.griffElement.setPointerCapture(ereignis.pointerId);
        document.body.classList.add(this.ziehKlasse);
    }

    zeigerBewegt(ereignis)
    {
        if (!this.ziehtGerade) return;

        this.ziehenAnwenden(ereignis);
    }

    zeigerLosgelassen()
    {
        if (!this.ziehtGerade) return;

        this.ziehtGerade = false;
        document.body.classList.remove(this.ziehKlasse);
        this.wertSpeichern();
    }

    doppelklickVerarbeiten(ereignis)
    {
        if (!this.letzterDruckAufGriff) return;

        ereignis.stopPropagation();
        this.zuruecksetzen();
        this.wertSpeichern();
    }

    wertLaden()
    {
        let gespeicherterWert = null;
        try
        {
            gespeicherterWert = localStorage.getItem(this.speicherSchluessel);
        }
        catch (fehler)
        {
            console.warn(`Gespeicherter Wert "${this.speicherSchluessel}" konnte nicht geladen werden: ${fehler.message}!`);
            return null;
        }

        if (gespeicherterWert === null) return null;

        const gelesenerWert = Number.parseFloat(gespeicherterWert);
        if (!Number.isFinite(gelesenerWert)) return null;

        return gelesenerWert;
    }

    wertSpeichern()
    {
        try
        {
            localStorage.setItem(this.speicherSchluessel, String(this.wertHolen()));
        }
        catch (fehler)
        {
            console.warn(`Wert "${this.speicherSchluessel}" konnte nicht gespeichert werden: ${fehler.message}!`);
        }
    }
    // #endregion
}
