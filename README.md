<p align="center"><img src="docs/images/Titelbild.PNG" alt="Steuertage – Automatische Erfassung von Arbeitstagen für die Steuererklärung – Homeoffice und Arbeitsstätten" width="100%"></p>

<p align="center">
<a href="https://www.home-assistant.io/"><img src="https://img.shields.io/badge/Home%20Assistant-Integration-41BDF5?logo=homeassistant&logoColor=white" alt="Home Assistant"></a>
<a href="https://github.com/mongrelX15/Steuertage/releases/latest"><img src="https://img.shields.io/github/v/release/mongrelX15/Steuertage?label=Version" alt="Version"></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/mongrelX15/Steuertage" alt="Lizenz"></a>
</p>

<h3 align="center">Einmal einrichten. Automatisch erfassen. Einfach exportieren.</h3>

<p align="center"><a href="https://mongrelx15.github.io/Steuertage/">Produktwebseite besuchen</a></p>

<p align="center"><a href="#funktionen">Funktionen</a> · <a href="#installation">Installation</a> · <a href="#einrichtung">Einrichtung</a> · <a href="#bedienung">Bedienung</a> · <a href="#daten--export">Export</a> · <a href="#datensicherung">Datensicherung</a> · <a href="#faq">FAQ</a> · <a href="#hilfe-und-rückmeldungen">Support</a></p>

**Steuertage** ist eine Home-Assistant-Integration, die dich dabei unterstützt, deine Arbeitstage im Homeoffice und an unterschiedlichen Arbeitsstätten über das gesamte Jahr hinweg zu dokumentieren – damit du bei der Steuererklärung nicht jeden einzelnen Tag nachträglich rekonstruieren musst.

- **Automatisch erfassen:** Steuertage nutzt deine vorhandenen Standort- und Gerätesignale sowie optional einen Arbeitskalender, um Arbeitstage zu erkennen. Du kannst Einträge jederzeit manuell ergänzen oder korrigieren.
- **Den Überblick behalten:** Kalender, Monats- und Jahresstatistiken zeigen dir, wie viele Tage du im Homeoffice, an einer Arbeitsstätte oder beispielsweise im Urlaub oder krank warst. Mehrere Personen lassen sich getrennt verwalten.
- **Für die Steuererklärung exportieren:** Wähle ein Steuerjahr oder einen individuellen Zeitraum und erstelle eine übersichtliche Zusammenstellung der erfassten Arbeitstage, einschließlich der Homeoffice- und Arbeitsstättentage. Die Berichte stehen als **PDF, CSV, HTML und TXT** zur Verfügung – zum Nachschlagen, Weiterverarbeiten oder zur Vorbereitung der Steuererklärung.

Alle erfassten Daten bleiben lokal in Home Assistant. Steuertage hilft dir, die benötigten Tageszahlen zum Jahresende griffbereit zu haben, ohne dafür eine separate Liste führen zu müssen.

> Steuertage unterstützt die Erfassung von Arbeitstagen. Für die Richtigkeit und Vollständigkeit der Steuererklärung bist du selbst verantwortlich. Alle Angaben ohne Gewähr.

## Funktionen

Steuertage verbindet die in Home Assistant bereits vorhandenen Standort- und Gerätesignale mit einem persönlichen Arbeitskalender. Ziel ist, nach einer passenden Einrichtung möglichst wenig von Hand nachtragen zu müssen. Du kannst die Ergebnisse jederzeit prüfen, korrigieren und für die Steuererklärung exportieren. Für jedes eingerichtete Personenprofil werden die Tage getrennt erfasst.


| Funktion | Beschreibung |
| --- | --- |
| Arbeitsstätte | Automatische Erfassung mehrerer Arbeitsorte; Überschneidungen zählen einmal. |
| Homeoffice | Rechnererreichbarkeit, Arbeitsstatus oder beide Signale; mehrere Arbeitsrechner möglich. |
| Arbeitsprofile | Individuelle Personen, regelmäßige Arbeitstage und Mindestdauer. |
| Kalender | Automatische und manuelle Erfassung, Feiertage, Mehrfach- und Bereichsauswahl. |
| Statistik | Monats- und Jahresübersichten pro Person. |
| Export | CSV, TXT, HTML und PDF. |
| Datensicherung | Wöchentliche lokale Sicherung und manuelle Vollsicherung. |
| Home Assistant | Einrichtungsassistent, Deutsch und Englisch, Desktop und Mobilgeräte, helle und dunkle Themes. |

## Installation

[![In HACS öffnen](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mongrelX15&repository=Steuertage&category=integration)

Steuertage ist im Marketplace (ehemals HACS) verfügbar.

1. Öffne den **Marketplace** in Home Assistant und suche nach **Steuertage**.
2. Lade die Integration herunter und starte Home Assistant neu.
3. Öffne **Einstellungen → Geräte & Dienste → Integration hinzufügen**, suche nach **Steuertage** und folge dem Einrichtungsdialog.
4. Öffne anschließend **Steuertage** über die Seitenleiste.

Falls Steuertage nicht in der Marketplace-Suche erscheint, kannst du alternativ `mongrelX15/Steuertage` über **Benutzerdefinierte Repositories** als Repository vom Typ **Integration** hinzufügen.

Alle veröffentlichten Versionen und Installationsdateien findest du unter [GitHub Releases](https://github.com/mongrelX15/Steuertage/releases). Für eine manuelle Installation kopiere `custom_components/steuertage` nach `<config>/custom_components/steuertage` und starte Home Assistant neu.

## Neuigkeiten

In **1.1.2** bekommt Berta mehrere Persönlichkeiten und mehr Sprüche. Unter „Personalisierung“ kannst du ihren Ton wählen oder Berta deaktivieren. Die [Steuertage-Webseite](https://mongrelx15.github.io/Steuertage/) bietet Anleitungen und einen [interaktiven Einrichtungsassistenten](https://mongrelx15.github.io/Steuertage/setup.html).

In **1.2.0** kannst du unter **Daten & Export** einen Fehlerbericht vorbereiten. Auf Mobilgeräten wechselt ein Tipp zwischen Berta und dem Steuertage-Logo.

Aktuelle und frühere Änderungen findest du in den [Release Notes](https://github.com/mongrelX15/Steuertage/releases).

## Einrichtung

Der Einrichtungsassistent legt für jede Person ein eigenes Profil an. Danach können Administratoren die Einstellungen unter **Konfiguration → Person bearbeiten** oder in den Home-Assistant-Integrationsoptionen ändern.

### 1. Voraussetzungen und Grundangaben

Für die automatische Erfassung benötigst du eine Home-Assistant-Person und geeignete Standortinformationen. Lege vor der Einrichtung die Zonen deiner Arbeitsstätten an. Für Homeoffice kommen je nach gewählter Methode weitere Entitäten hinzu.

| Einstellung | Voraussetzung | Bedeutung |
| --- | --- | --- |
| Person | Erforderlich | Home-Assistant-Person (`person.*`), deren Arbeitstage erfasst werden. Für die Standorterkennung benötigt sie einen geeigneten Standorttracker, beispielsweise aus der Companion-App. |
| Arbeitsstätten (Zonen) | Für die Arbeitsstättenerkennung | Eine oder mehrere Home-Assistant-Zonen (`zone.*`) für deine Arbeitsorte. Aufenthaltszeiten desselben Tages werden addiert, Überschneidungen nur einmal berücksichtigt. |
| Mindestdauer in Stunden | Grundangabe; Standard: 2 Stunden | Bestimmt, ab welcher Dauer ein Tag automatisch erkannt wird. Die Mindestdauer gilt getrennt für Arbeitsstätte und Homeoffice. |
| Regelmäßige Arbeitstage | Grundangabe; standardmäßig alle Wochentage | Bestimmt, an welchen Wochentagen die automatische Erkennung arbeitet. Bei einer klassischen Arbeitswoche beispielsweise Montag bis Freitag auswählen. Manuelle Einträge bleiben auch außerhalb dieser Tage möglich. |

Weitere Informationen: [Personen in Home Assistant](https://www.home-assistant.io/integrations/person/) · [Zonen in Home Assistant](https://www.home-assistant.io/integrations/zone/).

### 2. Homeoffice-Erkennung (optional)

Aktiviere die optionale Homeoffice-Erfassung und wähle deine Home-Zone. Die Person muss sich für die automatische Erfassung dort aufhalten und die Mindestdauer mit dem gewählten Signal erreichen.

| Erkennungsmethode | Benötigtes Signal |
| --- | --- |
| Rechnererreichbarkeit | Mindestens eine ausgewählte Arbeitsrechner-Entität ist erreichbar. Du kannst mehrere Geräte oder die WLAN- und LAN-Tracker desselben Rechners auswählen. |
| Rechnererreichbarkeit und Arbeitsstatus | Mindestens ein Arbeitsrechner ist erreichbar und der Arbeitsstatus ist aktiv. |
| Arbeitsstatus | Ein geeignetes binäres Signal ist aktiv, zum Beispiel ein VPN-Sensor. |

Bei geeigneter IP-Adresse prüft Steuertage den Arbeitsrechner aktiv per Ping und übernimmt gemeldete Adressänderungen. Für Geräte, die dauerhaft keine Ping-Antwort liefern, kannst du je Rechner **Nur Entitätszustand verwenden** wählen. Das Arbeitsprofil zeigt die Prüfmethode, den Fortschritt bis zur Mindestdauer, Aufenthalte an Arbeitsstätten sowie die bestätigte Erreichbarkeitsdauer und den Tagesverlauf. Bei mehreren Rechnern sind gemeinsame und einzelne Erreichbarkeitszeiten sichtbar.

#### Welche Einstellungen benötige ich?

| Einstellung | Wann benötigt? | Erklärung |
| --- | --- | --- |
| Homeoffice-Erkennung verwenden | Für automatische Homeoffice-Tage | Aktiviert die optionale Erkennung. |
| Erkennungsmethode | Bei aktivierter Homeoffice-Erkennung | Wähle eine der drei oben beschriebenen Methoden passend zu deinem Arbeitsalltag. |
| Home-Zone | Bei jeder Homeoffice-Methode | Die Zone, in der sich die Person beim Arbeiten zu Hause aufhalten muss. |
| Arbeitsrechner | Rechnererreichbarkeit oder kombinierte Methode | Eine oder mehrere geeignete Entitäten, beispielsweise `device_tracker.*` aus FRITZ!Box Tools oder UniFi Network. Mindestens eine muss erreichbar sein. |
| Nur den Entitätszustand verwenden | Optional bei Rechnererreichbarkeit | Verwendet den von Home Assistant gemeldeten Zustand statt der aktiven IP-Prüfung. Im nativen Einrichtungsdialog gilt die Option für alle ausgewählten Rechner; im Arbeitsprofil lässt sich die Prüfmethode individuell einstellen. |
| Arbeitsstatus | Arbeitsstatus oder kombinierte Methode | Eine Entität mit An/Aus-Zustand: `binary_sensor.*`, `input_boolean.*`, `switch.*` oder `light.*`. An bedeutet Homeoffice-Arbeit, aus bedeutet keine Homeoffice-Arbeit. |

#### Welche Methode passt zu mir?

| Alltag | Geeigneter Ansatz |
| --- | --- |
| Separater Arbeitsrechner, der nur während der Arbeit erreichbar ist | Rechnererreichbarkeit |
| Rechner wird auch privat genutzt oder antwortet im Standby auf Ping | Rechnererreichbarkeit und ein verlässlicher Arbeitsstatus |
| Arbeitsbeginn und Arbeitsende lassen sich bereits über eine Automation oder einen Helfer abbilden | Arbeitsstatus |

WLAN und LAN desselben Rechners können unterschiedliche IP- und MAC-Adressen besitzen und als getrennte Tracker erscheinen. Wähle bei Bedarf beide Entitäten aus. Gleichzeitige Erreichbarkeit wird nicht doppelt gezählt. Ein erreichbarer Rechner allein beweist nicht, dass tatsächlich gearbeitet wird. Prüfe deshalb, ob die gewählte Methode deinen Arbeitsalltag zuverlässig abbildet.

### 3. Arbeitskalender (optional)

Aktiviere **Arbeitskalender verwenden**, wenn die Anwesenheit an einer Arbeitsstätte nur während eines passenden Arbeitstermins berücksichtigt werden soll. Wähle dafür einen in Home Assistant eingebundenen Kalender (`calendar.*`). Zeitgebundene und ganztägige Termine werden berücksichtigt. Ohne diese Option ist kein Arbeitskalender erforderlich.

### 4. Gesetzliche Feiertage (optional)

Aktiviere **Gesetzliche Feiertage anzeigen** und wähle das gewünschte Land. Das Bundesland- oder Regionskürzel ist optional; ohne Kürzel werden nur landesweite Feiertage angezeigt.

Für Deutschland stehen folgende Kürzel zur Verfügung:

| Kürzel | Bundesland | Kürzel | Bundesland |
| --- | --- | --- | --- |
| BW | Baden-Württemberg | BY | Bayern |
| BE | Berlin | BB | Brandenburg |
| HB | Bremen | HH | Hamburg |
| HE | Hessen | MV | Mecklenburg-Vorpommern |
| NI | Niedersachsen | NW | Nordrhein-Westfalen |
| RP | Rheinland-Pfalz | SL | Saarland |
| SN | Sachsen | ST | Sachsen-Anhalt |
| SH | Schleswig-Holstein | TH | Thüringen |

### 5. Einrichtung überprüfen

Im Arbeitsprofil kannst du die konfigurierten Signale, die Aufenthaltsdauer an Arbeitsstätten, die Rechnererreichbarkeit und den Fortschritt der automatischen Erkennung nachvollziehen. Prüfe nach der Einrichtung, ob die Signale zu deinem tatsächlichen Arbeitsalltag passen.

![Konfiguration und individuelle Arbeitsprofile](docs/images/Konfiguration.PNG)

*KI-gestützte Produktvorschau mit anonymisierten Beispieldaten.*

## Bedienung

### Kalender und Arbeitstage

Das Seitenleisten-Panel enthält die Bereiche **Kalender**, **Konfiguration** und **Daten & Export**. Die Personentabs wechseln die ausgewählte Person für alle drei Ansichten. In der Konfiguration wird das Arbeitsprofil der ausgewählten Person angezeigt. Die Oberfläche passt sich an das aktive Home-Assistant-Theme und den Hell-/Dunkelmodus an.

Im Kalender siehst du den Tagesstatus, die Monats- und Jahresstatistik, gesetzliche Feiertage und manuelle Änderungen. Am Desktop lassen sich mehrere Tage über Ziehen, Umschalt-Klick oder ⌘-Klick (Mac) beziehungsweise Strg-Klick (Windows/Linux) auswählen. Auf Mobilgeräten kannst du die Mehrfachauswahl aktivieren und einzelne Tage antippen. Für Ziehen und Umschalt-Klick kannst du die einzubeziehenden Wochentage pro Person festlegen, etwa „Wochenende auslassen“ oder ein individuelles Vier-Tage-Muster. Die Einstellung dient nur als Markierhilfe; einzelne Klicks und Feiertage bleiben auswählbar. Arbeitsstätte und Homeoffice können am selben Tag als Mischtag erfasst werden; dabei zählt der Tag insgesamt einmal in seiner Hauptkategorie. Eine manuelle Tagesart hat in Kalender, Statistik und Export Vorrang. Mit **Automatisch** übernimmst du wieder die gespeicherte automatische Erkennung.

Im Kalender kannst du Arbeitsstandorte direkt per Klick zu- und abwählen. Bei mehreren markierten Tagen ergänzt ein Klick einen aktiven Standort auf den Tagen, an denen er fehlt. Ist er auf allen markierten Tagen zugeordnet, entfernt ein Klick diese Zuordnung. Ein Bürotag ohne Standort erscheint als „Nicht zugeordnet“.

![Kalender mit Monats- und Jahresübersicht](docs/images/Kalender.PNG)

*KI-gestützte Produktvorschau mit anonymisierten Beispieldaten.*

## Daten & Export

Im Bereich **Daten & Export** kannst du Steuerjahre oder eigene Zeiträume auswählen und als CSV, TXT, HTML oder PDF herunterladen. Monatsübersicht, Tagesliste und Änderungsverlauf lassen sich aufklappen. Die Exportdateien enthalten nur Tage, die Steuertage erfasst hat. Manuell als „Kein Arbeitstag“ markierte Tage werden nicht als Arbeitstage gezählt oder exportiert.


Die Standortübersicht zählt jeden Bürotag genau einmal. Tage mit mehreren Standorten erscheinen als Kombination, etwa „Standort A + Standort B“. Der CSV-Tagesexport enthält alle besuchten Standorte in derselben Tageszeile. Historische Standorte erscheinen in der Auswertung, wenn sie im gewählten Zeitraum zugeordnet sind.

Unter **Historische Arbeitsstandorte** können Home-Assistant-Administratoren entfernte Standorte der ausgewählten Person über alle Steuerjahre einsehen und löschen. Steuertage sichert den Verlauf vor dem Löschen und entfernt nur die Standortzuordnungen. Tagestypen und andere Standorte bleiben erhalten.

![Daten & Export](docs/images/Daten.PNG)

*KI-gestützte Produktvorschau mit anonymisierten Beispieldaten.*

## Entitäten für eigene Dashboards und Automatisierungen

Jedes eingerichtete Personenprofil erhält ein eigenes Steuertage-Gerät mit nativen Entitäten. Der bestehende Tagestyp-Sensor wird weiterverwendet; bestehende Entitätskennungen bleiben erhalten. Die tatsächlichen Entitäts-IDs kannst du unter **Einstellungen → Geräte & Dienste → Steuertage** ablesen und in Karten, Vorlagen oder Automatisierungen auswählen.

| Entität | Wert |
| --- | --- |
| Heutiger Tagestyp | Effektiver Tagestyp nach automatischer Erkennung oder manueller Korrektur |
| Heutige Arbeitsstätten | Namen der heutigen Standorte; die vollständigen Standortlisten stehen auch in den Attributen. Ohne zugeordnete Arbeitsstätte ist der Wert unbekannt. |
| Homeoffice-Tage / Arbeitsstätten-Tage im aktuellen Monat und Jahr | Anzahl der Tage pro Person; mehrere Standorte am selben Tag zählen nur einmal |
| Offene Überprüfungen | Anzahl aller noch als „Bitte prüfen“ eingestuften Tage |
| Überprüfung erforderlich | Ein, sobald mindestens ein solcher Tag vorhanden ist |
| Letzte automatische Erkennung | Zeitpunkt der letzten automatischen Auswertung; vor der ersten Auswertung unbekannt |

Die Entitäten aktualisieren sich bei Erkennung, manuellen Änderungen und Wiederherstellungen. Jeder Home-Assistant-Benutzer mit entsprechendem Zugriff auf Entitäten kann diese personenbezogenen Informationen sehen.

## Datensicherung

Steuertage erstellt automatisch alle sieben Tage eine lokale Sicherung unter `/config/.storage/steuertage_backups/`. Die Dateien werden vier Wochen aufbewahrt. Nach einer erfolgreichen Sicherung löscht Steuertage ältere automatische Sicherungen. Administratoren können die Dateien direkt im Dialog **Sicherung & Wiederherstellung** auswählen und wiederherstellen. Diese zusätzliche Hilfe ersetzt die regulären Home-Assistant-Backups nicht und bietet keinen Schutz vor einem vollständigen Datenträgerausfall.

Manuelle und automatische Vollsicherungen verwenden dasselbe Format. Es enthält die Einstellungen, Verläufe, Arbeitsstätten und Zuordnungen aller eingerichteten Personen, inklusive Prüfvermerken und Änderungsprotokollen. Für das Erstellen und Wiederherstellen ist ein Home-Assistant-Administrator erforderlich.

Beim Wiederherstellen gibt es zwei Möglichkeiten:

- **Ergänzen:** Fehlende Einträge aus der Sicherung werden ergänzt. Neuere lokale Änderungen bleiben erhalten.
- **Ersetzen:** Einträge für Tage, die in der Sicherung enthalten sind, werden durch den Sicherungsstand ersetzt. Tage, die nicht in der Sicherung stehen, bleiben unverändert. Enthält die Sicherung Personeneinstellungen, werden sie ebenfalls übernommen.

Eine Wiederherstellung betrifft nur Personen, die aktuell in Steuertage eingerichtet sind. Die referenzierten Entitäten, Zonen und Arbeitskalender müssen in Home Assistant vorhanden sein. Zeiten der gerade laufenden Erkennung werden nur für den entsprechenden Kalendertag übernommen. Ein früherer Erreichbarkeits-Zeitpunkt wird aus einer Archivdatei nicht als Nachweis durchgehender Erreichbarkeit verwendet. Bewahre zusätzlich ein aktuelles Home-Assistant-Backup auf.

## FAQ

<details>
<summary>Warum wird mein MacBook im Standby als erreichbar erkannt?</summary>

Ein Gerät kann auch im Ruhezustand auf Ping antworten. Erreichbarkeit allein ist kein Nachweis tatsächlicher Arbeit. Verwende bei Bedarf zusätzlich einen geeigneten Arbeitsstatus.

</details>

<details>
<summary>Wie werden Mischtage gezählt?</summary>

Ein Tag mit Arbeitsstätte und Homeoffice zählt einmal in seiner Hauptkategorie.

</details>

<details>
<summary>Kann ich automatisch erfasste Tage korrigieren?</summary>

Ja. Manuelle Tagesarten haben Vorrang. Mit **Automatisch** wechselst du zurück zur gespeicherten automatischen Erkennung.

</details>

## Datenschutz

Arbeitstage und Sicherungen werden lokal in Home Assistant gespeichert. Achte beim Weitergeben von Exporten und Fehlerberichten auf personenbezogene Informationen.

## Hilfe und Rückmeldungen

Unter **Daten & Export → Fehlerbericht erstellen** kannst du einen E-Mail-Entwurf an [steuertage@schulzex.de](mailto:steuertage@schulzex.de) mit den installierten Versionen öffnen oder die Supportadresse und die Vorlage kopieren. Als Home-Assistant-Administrator kannst du zusätzlich eine lokal erzeugte Diagnosedatei für alle Arbeitsprofile ansehen und herunterladen. Prüfe sie vor dem Versand und hänge sie bei Bedarf selbst an deine E-Mail an.

Fragen und Vorschläge kannst du über [GitHub Issues](https://github.com/mongrelX15/Steuertage/issues) melden. Bitte füge keine Zugangsdaten, privaten Adressen oder personenbezogenen Kalenderdaten bei.

## Projekt unterstützen

[GitHub Sponsors](https://github.com/sponsors/mongrelX15) · [Buy Me a Coffee](https://buymeacoffee.com/mongrelx15)

## Lizenz

**Copyright © 2026 mongrelX15 (Steuertage-Projektbeiträge).**

**Deutsch**

Steuertage ist freie Software unter der **GNU General Public License, Version 3 (GPLv3)**. Die Lizenz erlaubt auch die kommerzielle Nutzung. Du darfst Steuertage nach ihren Bedingungen ändern und weitergeben. Bei der Weitergabe gelten insbesondere die Lizenz- und Quellcodepflichten der GPLv3. Der vollständige Lizenztext steht in [LICENSE](LICENSE).

Steuertage wird ohne Gewährleistung bereitgestellt, soweit das anwendbare Recht dies zulässt. Zwingende gesetzliche Ansprüche und Haftungsregeln bleiben unberührt.

Steuertage unterstützt die Erfassung und Auswertung von Arbeitsstätte- und Homeoffice-Tagen und bietet keine Steuerberatung. Prüfe die erfassten Daten vor der Übernahme in deine Steuererklärung. Für deren Richtigkeit und Vollständigkeit bist du selbst verantwortlich.

**English**

Steuertage is free software under the **GNU General Public License, version 3 (GPLv3)**. The license also permits commercial use. You may modify and distribute Steuertage under its terms. When distributing the software, the GPLv3 licensing and source code obligations apply. The full license text is available in [LICENSE](LICENSE).

Steuertage is provided without warranty to the extent permitted by applicable law. Mandatory statutory rights and liability rules remain unaffected.

Steuertage helps you record and review days worked on site and from home and does not provide tax advice. Check the recorded data before using it in your tax return. You are responsible for the accuracy and completeness of your return.

## Entwicklung

Steuertage entsteht mit KI-Unterstützung und wird zunächst im `beta`-Zweig erprobt. Geprüfte Änderungen werden später als stabile Version in `main` veröffentlicht. Beta-Versionen können unvollständig sein oder Fehler enthalten.

Änderungen pro Version findest du in den [GitHub Release Notes](https://github.com/mongrelX15/Steuertage/releases).

### Workdays and home office detection

Administrators can edit each person under **Configuration → Edit person** or in the Home Assistant integration options. Regular workdays limit automatic detection. Manual entries are available on every day.

Home office detection supports computer reachability, a binary work status, or both. The home zone and minimum duration apply to each method. One reachable work computer entity is enough when computer reachability is enabled. Steuertage checks a suitable reported IP address over ICMP. Choose **Use entity state only** for computers that consistently fail to respond to ping. The work profile shows confirmed reachability duration and the daily history.

Manual day types take precedence in the calendar, statistics, and exports. Switch back to **Automatic** to use the stored automatic result. Full backups can include person settings, which are reapplied when restoring with **Replace**.
