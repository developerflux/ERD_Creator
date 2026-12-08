// macht die krähenfuß-legende über einen griff in der oberen linken ecke größer oder kleiner
// die skalierung wird im browser gespeichert, doppelklick auf den griff setzt sie auf 100 % zurück

import { ZiehgriffBasis } from './ZiehgriffBasis.js';

export class LegendeGroesseAendern extends ZiehgriffBasis
{
    // #region Eigenschaften
    static SPEICHER_SCHLUESSEL = 'erd_werkstatt_legende_skalierung';
    static STANDARD_SKALIERUNG = 1;
    static MINDEST_SKALIERUNG = 0.7;
    static HOECHST_SKALIERUNG = 1.8;

    legende = null;
    skalierung = LegendeGroesseAendern.STANDARD_SKALIERUNG;
    skalierungBeimStart = LegendeGroesseAendern.STANDARD_SKALIERUNG;
    breiteBeimStart = 0;
    startX = 0;
    startY = 0;
    // #endregion

    // #region Assessoren/Modifikatoren
    // #endregion

    // #region Konstruktoren
    constructor(legende)
    {
        // die legende selbst nimmt die zeigerereignisse an, weil ihr inhalt bei jedem rendern neu erzeugt wird
        super(legende, LegendeGroesseAendern.SPEICHER_SCHLUESSEL, 'legende-wird-gezogen');
        if (!legende) return;

        this.legende = legende;

        const gespeicherteSkalierung = this.wertLaden();
        if (gespeicherteSkalierung === null) return;

        this.skalierungSetzen(gespeicherteSkalierung);
    }
    // #endregion

    // #region Methoden
    zielPruefen(ereignis)
    {
        if (!(ereignis.target instanceof Element)) return false;

        return ereignis.target.closest('.legende-groesse-griff') !== null;
    }

    skalierungSetzen(neueSkalierung)
    {
        const begrenzteSkalierung = Math.min(LegendeGroesseAendern.HOECHST_SKALIERUNG, Math.max(LegendeGroesseAendern.MINDEST_SKALIERUNG, neueSkalierung));
        this.skalierung = Math.round(begrenzteSkalierung * 100) / 100;
        this.legende.style.setProperty('--legende-skalierung', String(this.skalierung));
    }

    ziehenBeginnen(ereignis)
    {
        this.startX = ereignis.clientX;
        this.startY = ereignis.clientY;
        this.skalierungBeimStart = this.skalierung;
        // offsetWidth ist ungeskaliert, deshalb mit der aktuellen skalierung multiplizieren
        this.breiteBeimStart = this.legende.offsetWidth * this.skalierung;
    }

    ziehenAnwenden(ereignis)
    {
        if (this.breiteBeimStart <= 0) return;

        // legende hängt unten rechts, ziehen nach links oder oben macht sie größer
        const zuwachs = ((this.startX - ereignis.clientX) + (this.startY - ereignis.clientY)) / 2;
        const neueBreite = this.breiteBeimStart + zuwachs;
        this.skalierungSetzen(this.skalierungBeimStart * neueBreite / this.breiteBeimStart);
    }

    zuruecksetzen()
    {
        this.skalierungSetzen(LegendeGroesseAendern.STANDARD_SKALIERUNG);
    }

    wertHolen()
    {
        return this.skalierung;
    }
    // #endregion
}
