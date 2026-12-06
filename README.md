# Steuertage

[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-Integration-41BDF5?logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)
[![Stabile Version](https://img.shields.io/badge/Stabile%20Version-v1.1.1-blue)](https://github.com/mongrelX15/Steuertage/releases/tag/v1.1.1)
[![Lizenz](https://img.shields.io/github/license/mongrelX15/Steuertage)](LICENSE)

**Steuertage** hilft dabei, Arbeitsstätte- und Homeoffice-Tage für die Steuererklärung in Home Assistant zu erfassen und auszuwerten. Die Integration erkennt Tage anhand deiner Zonen, optional deines Homeoffice-Signals und eines optionalen Arbeitskalenders. Im Seitenleisten-Panel kannst du Tage prüfen und manuell ändern, Auswertungen erstellen und deine Daten sichern.

**[Steuertage-Webseite besuchen](https://mongrelx15.github.io/Steuertage/)**

![Steuertage-Kalender mit Monats- und Jahresübersicht](docs/images/Steuertage-Kalender%20im%20Dezember%202026.png)

> Steuertage unterstützt die Erfassung von Arbeitstagen. Für die Richtigkeit und Vollständigkeit der Steuererklärung bist du selbst verantwortlich. Alle Angaben ohne Gewähr.

## Was Steuertage kann

- **Arbeitsstätte und Homeoffice automatisch erfassen.** Pro Person kannst du mehrere Arbeitsstätten und Arbeitsrechner hinterlegen. Überlappende Zeiten werden einmal gezählt. Regelmäßige Arbeitstage und Mindestdauer sind pro Person einstellbar.
- **Tage im Kalender prüfen und korrigieren.** Eigene Kalender für mehrere Personen, Monats- und Jahresstatistik, gesetzliche Feiertage sowie Mehrfach- und Bereichsauswahl helfen dir beim Überblick. Manuelle Tagesarten gelten für Kalender, Statistik und Export.
- **Auswertungen und Sicherungen erstellen.** Exportiere einen Zeitraum als CSV, TXT, HTML oder PDF. Vollsicherungen lassen sich manuell erstellen und wiederherstellen. Steuertage erstellt zudem wöchentlich eine lokale Sicherung.
- **Darstellung anpassen.** Wähle unter „Erscheinungsbild“ zwischen Standard, Erhöht und Hoch. Die Kontraststufe wird pro Home-Assistant-Benutzer gespeichert.
- **In Home Assistant nutzen.** Ein Einrichtungsassistent führt durch die Konfiguration. Die Oberfläche unterstützt Deutsch und Englisch, Desktop und Mobilgeräte sowie helle und dunkle Home-Assistant-Themes.

## Installation

Steuertage ist im offiziellen Marketplace (ehemals HACS) verfügbar.

1. Öffne den **Marketplace** in Home Assistant und suche nach **Steuertage**.
2. Lade die Integration herunter und starte Home Assistant neu.
3. Öffne **Einstellungen → Geräte & Dienste → Integration hinzufügen**, suche nach **Steuertage** und folge dem Einrichtungsdialog.
4. Öffne anschließend **Steuertage** über die Seitenleiste.

Falls Steuertage nicht in der Marketplace-Suche erscheint, kannst du alternativ `mongrelX15/Steuertage` über **Benutzerdefinierte Repositories** als Repository vom Typ **Integration** hinzufügen.

Die stabile Version findest du unter [v1.1.1 auf GitHub](https://github.com/mongrelX15/Steuertage/releases/tag/v1.1.1). Vorabversionen stehen auf der [Übersicht aller Releases](https://github.com/mongrelX15/Steuertage/releases). Für eine manuelle Installation kopiere `custom_components/steuertage` nach `<config>/custom_components/steuertage` und starte Home Assistant neu.

## Einrichtung und Arbeitsprofil

Der Einrichtungsassistent legt für jede Person ein eigenes Profil an. Danach können Administratoren die Einstellungen unter **Arbeitsprofil → Person bearbeiten** oder in den Home-Assistant-Integrationsoptionen ändern.

| Einstellung | Zweck |
| --- | --- |
| Home-Assistant-Person | Verknüpft den Verlauf mit einer Person. Für die automatische Standorterkennung braucht sie einen Standorttracker, etwa aus der Companion-App. [Personen in Home Assistant](https://www.home-assistant.io/integrations/person/) |
| Arbeitsstätten (Zonen) | Wähle die Zonen deiner Arbeitsorte. Steuertage addiert die Aufenthaltszeiten desselben Tages und zählt Überschneidungen einmal. [Zonen in Home Assistant](https://www.home-assistant.io/integrations/zone/) |
| Schwellwert und regelmäßige Arbeitstage | Lege fest, wann die automatische Erkennung läuft und wie lange ein Signal anliegen muss. Standardmäßig sind alle Wochentage und zwei Stunden eingestellt. |
| Arbeitskalender | Optionaler Home-Assistant-Kalender. Ist er ausgewählt, zählt die Anwesenheit an einer Arbeitsstätte während eines laufenden Arbeitstermins. Ganztägige und zeitgebundene Termine werden berücksichtigt. |
| Gesetzliche Feiertage | Wähle Land und gegebenenfalls Region für die Feiertagsmarkierungen im Kalender. |

![Individuelle Einstellungen im Arbeitsprofil von Gustav](docs/images/Steuertage%20Arbeitsprofil%20Gustav.png)

### Homeoffice erkennen

Aktiviere die optionale Homeoffice-Erfassung und wähle deine Home-Zone. Die Person muss sich für die automatische Erfassung dort aufhalten und die Mindestdauer mit dem gewählten Signal erreichen.

| Erkennungsmethode | Benötigtes Signal |
| --- | --- |
| Rechnererreichbarkeit | Mindestens eine ausgewählte Arbeitsrechner-Entität ist erreichbar. Du kannst mehrere Geräte oder die WLAN- und LAN-Tracker desselben Rechners auswählen. |
| Rechnererreichbarkeit und Arbeitsstatus | Mindestens ein Arbeitsrechner ist erreichbar und der Arbeitsstatus ist aktiv. |
| Arbeitsstatus | Ein geeignetes binäres Signal ist aktiv, zum Beispiel ein VPN-Sensor. |

Bei geeigneter IP-Adresse prüft Steuertage den Arbeitsrechner aktiv per Ping und übernimmt gemeldete Adressänderungen. Für Geräte, die dauerhaft keine Ping-Antwort liefern, kannst du je Rechner **Nur Entitätszustand verwenden** wählen. Das Arbeitsprofil zeigt die Prüfmethode, den Fortschritt bis zur Mindestdauer, Aufenthalte an Arbeitsstätten sowie die bestätigte Erreichbarkeitsdauer und den Tagesverlauf. Bei mehreren Rechnern sind gemeinsame und einzelne Erreichbarkeitszeiten sichtbar.

## Kalender und Auswertung

Das Seitenleisten-Panel enthält die Bereiche **Kalender**, **Arbeitsprofil** und **Daten & Export**. Die Oberfläche passt sich an das aktive Home-Assistant-Theme und den Hell-/Dunkelmodus an.

Im Kalender siehst du den Tagesstatus, die Monats- und Jahresstatistik, gesetzliche Feiertage und manuelle Änderungen. Am Desktop lassen sich mehrere Tage über Ziehen, Umschalt-Klick oder ⌘-Klick (Mac) beziehungsweise Strg-Klick (Windows/Linux) auswählen. Auf Mobilgeräten kannst du die Mehrfachauswahl aktivieren und einzelne Tage antippen. Für Ziehen und Umschalt-Klick kannst du die einzubeziehenden Wochentage pro Person festlegen, etwa „Wochenende auslassen“ oder ein individuelles Vier-Tage-Muster. Die Einstellung dient nur als Markierhilfe; einzelne Klicks und Feiertage bleiben auswählbar. Arbeitsstätte und Homeoffice können am selben Tag als Mischtag erfasst werden; dabei zählt der Tag insgesamt einmal in seiner Hauptkategorie. Eine manuelle Tagesart hat in Kalender, Statistik und Export Vorrang. Mit **Automatisch** übernimmst du wieder die gespeicherte automatische Erkennung.

Im Kalender kannst du Arbeitsstandorte direkt per Klick zu- und abwählen. Bei mehreren markierten Tagen ergänzt ein Klick einen aktiven Standort auf den Tagen, an denen er fehlt. Ist er auf allen markierten Tagen zugeordnet, entfernt ein Klick diese Zuordnung. Ein Bürotag ohne Standort erscheint als „Nicht zugeordnet“.

### Daten & Export

Im Bereich **Daten & Export** kannst du Steuerjahre oder eigene Zeiträume auswählen und als CSV, TXT, HTML oder PDF herunterladen. Monatsübersicht, Tagesliste und Änderungsverlauf lassen sich aufklappen. Die Exportdateien enthalten nur Tage, die Steuertage erfasst hat. Manuell als „Kein Arbeitstag“ markierte Tage werden nicht als Arbeitstage gezählt oder exportiert.

![Daten & Export im dunklen Design mit Zeitraumwahl und Exportformaten](docs/images/Auswertung%20fu%CC%88r%20Gustav%20%E2%80%93%20Unvera%CC%88nderte%20Benutzeroberfla%CC%88che.png)

Die Standortübersicht zählt jeden Bürotag genau einmal. Tage mit mehreren Standorten erscheinen als Kombination, etwa „Bonn + Berlin“. Der CSV-Tagesexport enthält alle besuchten Standorte in derselben Tageszeile. Historische Standorte erscheinen in der Auswertung, wenn sie im gewählten Zeitraum zugeordnet sind.

Unter **Historische Arbeitsstandorte** können Home-Assistant-Administratoren entfernte Standorte der ausgewählten Person über alle Steuerjahre einsehen und löschen. Steuertage sichert den Verlauf vor dem Löschen und entfernt nur die Standortzuordnungen. Tagestypen und andere Standorte bleiben erhalten.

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

## Sicherung und Wiederherstellung

Steuertage erstellt automatisch alle sieben Tage eine lokale Sicherung unter `/config/.storage/steuertage_backups/`. Die Dateien werden vier Wochen aufbewahrt. Nach einer erfolgreichen Sicherung löscht Steuertage ältere automatische Sicherungen. Administratoren können die Dateien direkt im Dialog **Sicherung & Wiederherstellung** auswählen und wiederherstellen. Diese zusätzliche Hilfe ersetzt die regulären Home-Assistant-Backups nicht und bietet keinen Schutz vor einem vollständigen Datenträgerausfall.

Manuelle und automatische Vollsicherungen verwenden dasselbe Format. Es enthält die Einstellungen, Verläufe, Arbeitsstätten und Zuordnungen aller eingerichteten Personen, inklusive Prüfvermerken und Änderungsprotokollen. Für das Erstellen und Wiederherstellen ist ein Home-Assistant-Administrator erforderlich.

Beim Wiederherstellen gibt es zwei Möglichkeiten:

- **Ergänzen:** Fehlende Einträge aus der Sicherung werden ergänzt. Neuere lokale Änderungen bleiben erhalten.
- **Ersetzen:** Einträge für Tage, die in der Sicherung enthalten sind, werden durch den Sicherungsstand ersetzt. Tage, die nicht in der Sicherung stehen, bleiben unverändert. Enthält die Sicherung Personeneinstellungen, werden sie ebenfalls übernommen.

Eine Wiederherstellung betrifft nur Personen, die aktuell in Steuertage eingerichtet sind. Die referenzierten Entitäten, Zonen und Arbeitskalender müssen in Home Assistant vorhanden sein. Zeiten der gerade laufenden Erkennung werden nur für den entsprechenden Kalendertag übernommen. Ein früherer Erreichbarkeits-Zeitpunkt wird aus einer Archivdatei nicht als Nachweis durchgehender Erreichbarkeit verwendet. Bewahre zusätzlich ein aktuelles Home-Assistant-Backup auf.

## Hilfe und Rückmeldungen

Fehler, Fragen und Vorschläge kannst du über [GitHub Issues](https://github.com/mongrelX15/Steuertage/issues) melden. Bitte füge keine Zugangsdaten, privaten Adressen oder personenbezogenen Kalenderdaten bei.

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

Administrators can edit each person under **Work profile → Edit person** or in the Home Assistant integration options. Regular workdays limit automatic detection. Manual entries are available on every day.

Home office detection supports computer reachability, a binary work status, or both. The home zone and minimum duration apply to each method. One reachable work computer entity is enough when computer reachability is enabled. Steuertage checks a suitable reported IP address over ICMP. Choose **Use entity state only** for computers that consistently fail to respond to ping. The work profile shows confirmed reachability duration and the daily history.

Manual day types take precedence in the calendar, statistics, and exports. Switch back to **Automatic** to use the stored automatic result. Full backups can include person settings, which are reapplied when restoring with **Replace**.
