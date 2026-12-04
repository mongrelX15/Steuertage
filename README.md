# Steuertage

**Vorabversion v1.1.0-beta.3.** Wähle die Beta unter den Vorabversionen in HACS aus.

[![Beta](https://img.shields.io/badge/Beta-v1.1.0--beta.3-orange)](https://github.com/mongrelX15/Steuertage/releases/tag/v1.1.0-beta.3)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-Integration-41BDF5?logo=homeassistant&logoColor=white)](https://www.home-assistant.io/)
[![Stabile Version](https://img.shields.io/github/v/release/mongrelX15/Steuertage)](https://github.com/mongrelX15/Steuertage/releases/latest)
[![Lizenz](https://img.shields.io/github/license/mongrelX15/Steuertage)](LICENSE)

**Steuertage** hilft dabei, Arbeitsstätte- und Homeoffice-Tage für die Steuererklärung in Home Assistant zu erfassen und auszuwerten. Die Integration erkennt Tage anhand deiner Zonen, optional deines Homeoffice-Signals und eines optionalen Arbeitskalenders. Im Seitenleisten-Panel kannst du Tage prüfen und manuell ändern, Auswertungen erstellen und deine Daten sichern.

![Steuertage-Dashboard mit Kalender und Monatsübersicht](docs/images/Dashboard.jpg)

> Steuertage unterstützt die Erfassung von Arbeitstagen. Für die Richtigkeit und Vollständigkeit der Steuererklärung bist du selbst verantwortlich. Alle Angaben ohne Gewähr.

## Was Steuertage kann

- **Kalender für mehrere Personen:** Jede eingerichtete Person erhält einen eigenen Verlauf. Die Ansicht wählt nach Möglichkeit automatisch die Person aus, die deinem Home-Assistant-Benutzer zugeordnet ist.
- **Automatische Erkennung:** Steuertage zeigt die erfassten Zeiten pro Arbeitsort und den Fortschritt bis zur Mindestdauer an. Der Standardwert beträgt 2 Stunden und lässt sich pro Person anpassen.
- **Arbeitsstätte:** Wähle eine oder mehrere Arbeitszonen pro Person. Aufenthalte an verschiedenen Standorten werden am selben Tag zusammengerechnet; überlappende Zonen zählen nur einmal.
  Jeder Standort erhält eine dauerhaft stabile Nummer. Besuchte Standorte werden pro Tag gespeichert und können im Kalender manuell geändert werden. Alte Bürotage ohne eindeutige Standortdaten bleiben „Nicht zugeordnet“.
- **Homeoffice, wenn benötigt:** Die Homeoffice-Erkennung ist optional. Bei Aktivierung werden Home-Zone und Erkennungsquelle konfiguriert; im Kalender und in der Auswertung erscheinen Homeoffice-Tage nur für Personen mit eingeschalteter Homeoffice-Erkennung.
- **Arbeitskalender, wenn benötigt:** Ein in Home Assistant eingebundener Kalender kann optional festlegen, wann ein Besuch einer der Arbeitszonen als Arbeitstag zählt. Zeitgebundene und ganztägige Arbeitstermine werden berücksichtigt.
- **Prüfen und korrigieren:** Offene Prüftage werden hervorgehoben. Du kannst einzelne Tage oder mehrere ausgewählte Tage manuell festlegen. Änderungen werden mit Zeitpunkt und Home-Assistant-Benutzer dokumentiert.
- **Auswertung und Sicherung:** CSV-, TXT- und HTML-Auswertungen enthalten Summen, Monatsübersicht, Tagesliste und Prüfhinweise. Eine JSON-Sicherung umfasst die Verläufe aller eingerichteten Personen.

## Installation

Steuertage ist im offiziellen Marketplace (ehemals HACS) verfügbar.

1. Öffne den **Marketplace** in Home Assistant und suche nach **Steuertage**.
2. Lade die Integration herunter und starte Home Assistant neu.
3. Öffne **Einstellungen → Geräte & Dienste → Integration hinzufügen**, suche nach **Steuertage** und folge dem Einrichtungsdialog.
4. Öffne anschließend **Steuertage** über die Seitenleiste.

Falls Steuertage nicht in der Marketplace-Suche erscheint, kannst du alternativ `mongrelX15/Steuertage` über **Benutzerdefinierte Repositories** als Repository vom Typ **Integration** hinzufügen.

Die stabile Version findest du unter [GitHub Releases](https://github.com/mongrelX15/Steuertage/releases/latest). Vorabversionen stehen auf der [Übersicht aller Releases](https://github.com/mongrelX15/Steuertage/releases). Für eine manuelle Installation kopiere `custom_components/steuertage` nach `<config>/custom_components/steuertage` und starte Home Assistant neu.

## Einrichtung

### Voraussetzungen für die automatische Erkennung

- **Person mit Standorterfassung:** Richte für jede erfasste Person in Home Assistant eine Personenentität mit einem Standorttracker ein, zum Beispiel über die Companion-App auf dem Smartphone. Steuertage nutzt den Standort dieser Person, um ihre Anwesenheit am Arbeitsort und zu Hause zu erkennen. [Personen in Home Assistant](https://www.home-assistant.io/integrations/person/)
- **Arbeitszonen:** Lege in Home Assistant Zonen für deine Arbeitsorte an und wähle sie in Steuertage als **Arbeitsstätten** aus. Die Auswahl ist optional; ohne Zone wird kein Bürotag automatisch erkannt. [Zonen in Home Assistant](https://www.home-assistant.io/integrations/zone/)
- **Homeoffice (optional):** Wenn du die Homeoffice-Erkennung aktivierst, wähle die Zone für dein Zuhause und einen Gerätetracker (`device_tracker`) für den Arbeitsrechner aus. Richte den Tracker vorher über eine passende Netzwerkintegration ein und prüfe, ob er erkennt, wann der Rechner im Heimnetz ist. Steuertage zählt die Zeit, in der die Person und der Arbeitsrechner gleichzeitig zu Hause erkannt werden. [FRITZ!Box Tools](https://www.home-assistant.io/integrations/fritz/) · [UniFi Network](https://www.home-assistant.io/integrations/unifi/)
- **Arbeitskalender (optional):** Wenn du diese Funktion aktivierst, wähle einen bereits in Home Assistant eingebundenen Arbeitskalender aus. Steuertage wertet die Anwesenheit in einer der Arbeitszonen dann nur während eines laufenden Termins.

Pro Person wird eine eigene Steuertage-Konfiguration angelegt. Die verfügbaren Einstellungen im Überblick:

| Einstellung | Erforderlich? | Zweck |
| --- | --- | --- |
| Home-Assistant-Person | Ja | Ordnet Standorterkennung und Verlauf der ausgewählten Person zu. |
| Arbeitsstätten (Zonen) | Nein | Erkennt Anwesenheit an beliebigen ausgewählten Arbeitsorten. |
| Erkennungsschwelle | Ja | Mindestdauer eines passenden Signals. Standard: 2 Stunden. |
| Homeoffice-Erkennung | Nein | Schaltet Homeoffice als Tagestyp hinzu. Bei Aktivierung werden die Home-Zone und der Gerätetracker des Arbeitsrechners benötigt. |
| Arbeitskalender | Nein | Begrenzt die automatische Wertung einer der Arbeitszonen auf Arbeitstermine im eingebundenen Home-Assistant-Kalender. |

Ohne Arbeitskalender zählt die erkannte Anwesenheit in einer der Arbeitszonen. Ist ein Arbeitskalender ausgewählt, zählen Aufenthalte in den Arbeitszonen nur während eines passenden laufenden Termins. Ein Homeoffice-Gerät, das nach der Arbeit ausgeschaltet oder nicht erreichbar ist, gilt nicht als Homeoffice-Signal.

![Konfiguration der Steuertage-Integration](docs/images/Konfiguration.PNG)

## Kalender und Auswertung

Das Seitenleisten-Panel enthält die Bereiche **Kalender**, **Arbeitsprofil** und **Daten & Export**. Die Oberfläche passt sich an das aktive Home-Assistant-Theme und den Hell-/Dunkelmodus an.

Im Kalender siehst du Tagesstatus, Monatsstatistik, Wochenenden und Hinweise auf manuelle Änderungen. Am Desktop lassen sich mehrere Tage über Ziehen, Umschalt-Klick oder ⌘-Klick (Mac) beziehungsweise Strg-Klick (Windows/Linux) auswählen. Auf Mobilgeräten kannst du die Mehrfachauswahl aktivieren und einzelne Tage antippen. Für Ziehen und Umschalt-Klick kannst du die einzubeziehenden Wochentage pro Person festlegen, etwa „Wochenende auslassen“ oder ein individuelles Vier-Tage-Muster. Die Einstellung dient nur als Markierhilfe; einzelne Klicks und Feiertage bleiben auswählbar. Arbeitsstätte und Homeoffice können am selben Tag als Mischtag erfasst werden; dabei zählt der Tag insgesamt nur einmal.

Im Kalender kannst du Arbeitsstandorte direkt per Klick zu- und abwählen. Bei mehreren markierten Tagen ergänzt ein Klick einen aktiven Standort auf den Tagen, an denen er fehlt. Ist er auf allen markierten Tagen zugeordnet, entfernt ein Klick diese Zuordnung. Ein Bürotag ohne Standort erscheint als „Nicht zugeordnet“.

![Dialog zum manuellen Erfassen eines Arbeitstags](docs/images/Arbeitstag_erfassen.jpg)

Im Bereich **Daten & Export** kannst du Steuerjahre oder eigene Zeiträume auswählen. Monatsübersicht, Tagesliste und Änderungsverlauf lassen sich aufklappen. Die Exportdateien enthalten nur Tage, die Steuertage erfasst hat. Manuell als „Kein Arbeitstag“ markierte Tage werden nicht als Arbeitstage gezählt oder exportiert.

Die Standortübersicht zählt jeden Bürotag genau einmal. Tage mit mehreren Standorten erscheinen als Kombination, etwa „Bonn + Koblenz“. Der CSV-Tagesexport enthält alle besuchten Standorte in derselben Tageszeile. Historische Standorte erscheinen in der Auswertung, wenn sie im gewählten Zeitraum zugeordnet sind.

Unter **Historische Arbeitsstandorte** können Home-Assistant-Administratoren entfernte Standorte der ausgewählten Person über alle Steuerjahre einsehen und löschen. Steuertage sichert den Verlauf vor dem Löschen und entfernt nur die Standortzuordnungen. Tagestypen und andere Standorte bleiben erhalten.

![Daten und Export in Steuertage](docs/images/Export.PNG)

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

![Informationsdialog in Steuertage](docs/images/Informationen.PNG)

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

### Arbeitstage und Homeoffice-Erkennung / Workdays and home office detection

Administratoren können bestehende Personen unter **Arbeitsprofil → Person bearbeiten** oder
in den Home-Assistant-Integrationsoptionen bearbeiten. Regelmäßige Arbeitstage begrenzen
die Automatik, während manuelle Einträge an jedem Wochentag möglich bleiben. Ohne
Einschränkung prüft Steuertage alle Tage.

Für Homeoffice stehen Rechnererreichbarkeit, Rechnererreichbarkeit mit zusätzlichem
Binärsignal und ein individuelles Binärsignal ohne Rechnertracker zur Verfügung.
Home-Zone und Mindestdauer gelten weiterhin. Wähle pro Person eine oder mehrere
Arbeitsrechner-Entitäten. Das kann etwa ein Rechner mit WLAN- und LAN-Tracker oder
mehrere Arbeitsrechner sein. Eine erreichbare Entität genügt. Steuertage zählt die
Homeoffice-Zeit pro Person einmal und führt bei einem nahtlosen Wechsel denselben
Erreichbarkeitstimer weiter. Im Arbeitsprofil kannst du die Prüfmethode pro Rechner auf **Nur Entitätszustand verwenden** setzen. Im Home-Assistant-Einrichtungsassistenten gilt der entsprechende Schalter für alle ausgewählten Arbeitsrechner.
Vorhandene Einzelzuordnungen und ältere Sicherungen werden weiterhin gelesen.

Liefert der Arbeitsrechner-Tracker eine
geeignete IP-Adresse, prüft Steuertage diese automatisch per ICMP und übernimmt
Adressänderungen. Eine Prüfung umfasst drei Versuche und wird im Regeltakt etwa
einmal pro Minute erneuert. Liefert die Entität anfangs keine nutzbare IP-Adresse,
verwendet Steuertage ihren Zustand. Sobald die aktive IP-Prüfung begonnen hat,
wechselt Steuertage bei fehlenden Antworten oder technischen Prüffehlern nicht
automatisch zum Entitätszustand zurück. Kurzzeitig fehlende IP-Angaben werden
überbrückt. Bleibt die Adresse aus, pausiert die Erfassung bis zur nächsten gültigen Prüfung. Unter **Arbeitsprofil** siehst du die Quelle und ihren aktuellen Status.
Reagiert der Rechner eingeschaltet dauerhaft nicht auf ICMP, kannst du in den
Personeneinstellungen die Entität unter **Nur den Entitätszustand verwenden** auswählen. Die
IP-Prüfung zeigt, ob die gemeldete Adresse antwortet. Sie kann weder die Identität
des Rechners noch seine berufliche Nutzung bestätigen. Richte im Router eine feste
DHCP-Zuweisung für den Arbeitsrechner ein, damit die Adresse demselben Gerät zugeordnet
bleibt. Steuertage kann einen IP-Wechsel erst übernehmen, wenn die Entität ihn meldet.

Unter **Arbeitsprofil** zeigt Steuertage den Beginn und die bestätigte Dauer der
aktuellen Erreichbarkeitsphase. Bei einer einzelnen Rechnerentität mit aktiver IP-Prüfung steht dort zusätzlich der
Zeitpunkt der letzten erfolgreichen Prüfung. Die Dauer ist unabhängig von der erfassten
Homeoffice-Zeit. Bei technischen Fehlern pausiert die Anzeige. Nach einer kurzen
Unterbrechung kann die Phase mit einer erneuten Bestätigung innerhalb von drei Minuten
fortgesetzt werden. Nach mehr als 16 Stunden erscheint bei reiner Rechnererkennung
ein Hinweis in der Personenkonfiguration. Die Regel markiert keine neuen Kalendertage
zur Prüfung. Vorhandene Tagesdaten und Prüfmarkierungen bleiben erhalten.

Eine vollständige Sicherung enthält Personeneinstellungen. Beim Wiederherstellen mit
**Ersetzen** werden diese mit übernommen.

Administrators can edit people in **Work profile → Edit person** or the Home Assistant
integration options. Regular workdays limit automatic detection. Manual entries are
available every day, and the default schedule covers all seven days.

Home office can use computer reachability, reachability with a binary signal, or a custom
binary signal on its own. The home zone and minimum duration still apply. Select one or more
work computer entities per person. These can be Wi-Fi and Ethernet trackers for the
same computer or trackers for separate computers. One reachable entity is enough.
Home office time counts once per person, and the same timer continues through a
seamless handoff. **Use entity state only** lets you skip active IP checks for selected
computer entities. Existing single selections and older backups are still supported.

If the work computer tracker provides a suitable IP address, Steuertage checks it over ICMP
and picks up address changes automatically. Each check sends three requests and normally
refreshes about once a minute. If the entity initially provides no usable IP address,
Steuertage uses its state. Once active IP checks have started, missing replies or
technical failures do not switch detection back to the entity state automatically.
A brief loss of address data is tolerated. If the address remains missing, tracking
pauses until the next valid check. **Work profile** shows the
current method and status. If the computer is on but consistently fails to respond to
ICMP, select the entity under **Use entity state only** in the person settings. The IP check shows whether the reported address responds. It cannot verify the
computer's identity or work use. Reserve a DHCP address for the work computer in your
router so the address stays assigned to the same device. Steuertage can pick up an
address change once the entity reports it.

**Work profile** shows when the current reachability period began and its confirmed
duration. For a single computer entity, active IP checks also show the time of the last successful check. This duration
is independent of recorded home office time. The display pauses during technical
failures. A brief interruption can be bridged when reachability is confirmed again
within three minutes. After more than 16 hours, reachability-only mode shows a hint in
the person settings. This rule creates no new calendar review flags. Existing calendar
records and review flags are preserved.

Full backups include person settings, which are reapplied when restoring with **Replace**.
