const panelAsset = new URL(import.meta.url);
const FRONTEND_VERSION = panelAsset.searchParams.get("version");
const PANEL_COMPONENT = panelAsset.pathname.match(/\/steuertage_frontend\/([a-f0-9]{16})\//)?.[1];

const SUPPORT_EMAIL = "steuertage@schulzex.de";

const CONTRAST_LEVELS = ["standard", "enhanced", "high"];

function mixColor(from, to, amount) {
  return from.map((channel, index) => channel + (to[index] - channel) * amount);
}

function luminance(color) {
  const linear = color.map(channel => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
}

function contrastRatio(a, b) {
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function readableColor(color, surfaces, minimum = 4.5, lighten = false) {
  const backgrounds = surfaces.map(luminance);
  const score = candidate => Math.min(...backgrounds.map(value => contrastRatio(value, luminance(candidate))));
  let best = color;
  let bestScore = score(color);
  if (bestScore >= minimum) return color;
  const endpoints = lighten ? [[255, 255, 255]] : [[0, 0, 0], [255, 255, 255]];
  for (let step = 1; step <= 40; step++) {
    for (const endpoint of endpoints) {
      const candidate = mixColor(color, endpoint, step / 40).map(Math.round);
      const ratio = score(candidate);
      if (ratio >= minimum) return candidate;
      if (ratio > bestScore) { best = candidate; bestScore = ratio; }
    }
  }
  return best;
}

// Overlay the clock face while keeping the original brand artwork underneath.
const bertaMarkup = (gradientId, paths = "<path/><path/><path/>") => `<svg viewBox="0 0 256 256" aria-hidden="true">
        <defs>
          <linearGradient id="${gradientId}" gradientUnits="userSpaceOnUse" x1="113" y1="91" x2="156" y2="168">
            <stop stop-color="#fcca0e"/>
            <stop offset=".55" stop-color="#fcc202"/>
            <stop offset="1" stop-color="#f9b701"/>
          </linearGradient>
        </defs>
        <path d="M127 101v36l26 18" fill="none" stroke="url(#${gradientId})"
              stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
        <g data-face fill="none" stroke="#181719" stroke-linecap="round" stroke-linejoin="round">${paths}</g>
</svg>`;
const BERTA_MARKUP = bertaMarkup("berta-clock-gold");

const BERTA_FACES = {
  clock: [[127,101,127,110,127,119],[127,119,127,128,127,137],[127,137,140,146,153,155]],
  smile: [[108,118,108,124,108,130],[146,118,146,124,146,130],[109,146,127,172,145,146]],
  blink: [[101,124,108,124,115,124],[139,124,146,124,153,124],[109,146,127,172,145,146]],
  surprise: [[108,111,108,119,108,127],[146,111,146,119,146,127],[121,150,127,172,133,150]],
  wink: [[101,125,108,116,115,125],[146,118,146,124,146,130],[109,146,127,172,145,146]],
  content: [[101,124,108,124,115,124],[139,124,146,124,153,124],[112,148,127,167,142,148]],
  curious: [[107,112,107,121,107,130],[148,120,148,125,148,130],[118,149,130,165,141,148]],
  pondering: [[105,117,105,124,105,130],[141,119,141,125,141,130],[113,153,124,152,135,153]],
  sad: [[105,117,105,124,105,130],[141,119,141,125,141,130],[113,154,123,149,133,153]],
  happy: [[99,123,108,108,117,123],[137,123,146,108,155,123],[105,144,127,177,149,144]],
};
const BERTA_DEFAULT_STROKES = [9, 9, 6];
const BERTA_PREVIEW_MARKUP = bertaMarkup("berta-preview-clock-gold");
const BERTA_PREVIEW_EXPRESSIONS = {
  factual: ["smile"],
  cheeky: ["wink", "happy"],
  wry: ["pondering", "content"],
  off: ["clock"],
};
const BERTA_EXPRESSIONS = ["smile", "happy", "curious", "surprise", "wink", "content"];
const BERTA_TIMERS = ["cycleTimer", "blinkTimer", "lookTimer", "ambientSpeechTimer", "speechTimer"];
const BERTA_SLIM_EXPRESSIONS = new Set(["blink", "content", "happy"]);
const BERTA_LINES = [
  ["Ich behalte deine Arbeitstage im Blick.", "I keep an eye on your workdays."],
  ["Schon wieder ein Tag für die Statistik.", "Another day for the statistics."],
  ["Mein Arbeitsweg beträgt drei Pixel.", "My commute is three pixels."],
  ["Keine Sorge, ich zähle mit.", "Don’t worry, I’m keeping count."],
  ["Ich habe die Tage im Blick.", "I’ve got my eye on the days."],
  ["Ein guter Tag zum Zählen.", "A good day for counting."],
  ["Mein Büro passt in einen Browser-Tab.", "My office fits in a browser tab."],
  ["Ich arbeite rund um die Uhr. Fast.", "I work around the clock. Almost."],
  ["Homeoffice oder Büro? Ich passe auf.", "Home or office? I’m paying attention."],
  ["Klein, aber ziemlich gut im Zählen.", "Small, but pretty good at counting."],
  ["Briefmarken? Ich sammle lieber Arbeitstage.", "Stamps? I prefer collecting workdays."],
  ["Mein Lieblingssport? Tage zählen.", "My favorite sport? Counting days."],
  ["Steuern sind ernst. Ein Lächeln geht immer.", "Taxes are serious. A smile still helps."],
  ["Auch Zahlen freuen sich über Gesellschaft.", "Numbers enjoy a little company too."],
  ["Ich mag Kalender. Die haben so viele Fächer.", "I like calendars. So many little boxes."],
  ["Kaffeepause? Ich bleibe am Zähler.", "Coffee break? I’ll keep an eye on the count."],
];
// Each reaction uses the panel's existing German/English language selection.
const BERTA_REACTIONS = {
  home_office: ["content", ["Homeoffice ist notiert!", "Home office noted!"], ["Homeoffice notiert. Kurzer Arbeitsweg, kurzer Eintrag!", "Home office noted. Short commute, short entry!"]],
  office: ["content", ["Bürotag eingetragen!", "Office day recorded!"], ["Heute mal wieder die Kollegen besucht?", "Visited the colleagues for a change?"]],
  office_and_home_office: ["happy", ["Büro und Homeoffice? Hab ich!", "Office and home office? Got it!"], ["Der Mischtag ist eingetragen.", "The mixed day is recorded."]],
  vacation: ["happy", ["Urlaub eingetragen. Viel Erholung!", "Vacation recorded. Enjoy the break!"], ["Die Auszeit steht im Kalender!", "Your time off is on the calendar!"]],
  sick_leave: ["smile", ["Gute Besserung!", "Get well soon!"], ["Krankentag eingetragen. Erhol dich gut.", "Sick day recorded. Take care."]],
  business_trip: ["smile", ["Dienstreise notiert. Gute Reise!", "Business trip noted. Safe travels!"], ["Die Reise steht im Kalender.", "The trip is on the calendar."]],
  no_work: ["content", ["Als arbeitsfrei eingetragen.", "Marked as a day off."], ["Der freie Tag ist notiert.", "Your day off is noted."]],
  automatic: ["content", ["Die Automatik übernimmt wieder!", "Automatic detection takes over again!"], ["Jetzt doch anders? Na gut, die Automatik übernimmt!", "Changed your mind? All right, automation takes over!"]],
  days: ["content", ["Die Tage sind eingetragen!", "The days are recorded!"], ["Kalender auf dem neuesten Stand.", "The calendar is up to date."]],
  undo: ["content", ["Änderung rückgängig gemacht.", "Change undone."], ["Der vorherige Eintrag ist wieder da.", "The previous entry is back."]],
  redo: ["content", ["Änderung wiederhergestellt.", "Change restored."], ["Die Änderung ist wieder im Kalender.", "The change is back on the calendar."]],
  site: ["content", ["Standort aktualisiert!", "Workplace updated!"], ["Die Standortänderung ist gespeichert.", "The workplace change is saved."]],
  pdf: ["happy", ["PDF ist bereit. Papierkram erledigt!", "Your PDF is ready. Paperwork sorted!"], ["Dein PDF ist bereit. Ich bin stolz auf uns!", "Your PDF is ready. I’m proud of us!"]],
  csv: ["happy", ["Deine CSV-Datei ist bereit!", "Your CSV file is ready!"], ["Alles in Reih und Spalte.", "Everything in rows and columns."]],
  txt: ["happy", ["Alles sauber aufgeschrieben!", "All neatly written down!"], ["Deine Textdatei ist fertig.", "Your text file is ready."]],
  html: ["happy", ["Deine HTML-Auswertung ist bereit!", "Your HTML report is ready!"], ["Die Auswertung fürs Browserfenster ist fertig.", "Your report is ready to open in a browser."]],
  backup: ["content", ["Sicher ist sicher!", "Better safe than sorry!"], ["Die Sicherung ist bereit.", "Your backup is ready."]],
  restore: ["content", ["Wiederherstellung abgeschlossen!", "Restore complete!"], ["Die Sicherung ist eingelesen.", "Your backup has been imported."]],
  profile: ["content", ["Alles eingestellt!", "All set!"], ["Damit kann ich arbeiten!", "I can work with that!"]],
  detection: ["content", ["Erkennungsmethode gespeichert.", "Detection method saved."], ["Die neue Methode ist eingestellt.", "The new detection method is set."]],
  computers: ["content", ["Die Arbeitsrechner sind aktualisiert.", "Your work computers are updated."], ["Die Rechnerliste ist gespeichert.", "Your computer list is saved."]],
  workplaces: ["content", ["Die Arbeitsstätten sind gespeichert.", "Your workplaces are saved."], ["Die Standortliste ist aktualisiert.", "The workplace list is updated."]],
  workdays: ["content", ["Die regelmäßigen Arbeitstage sind gespeichert.", "Your regular workdays are saved."], ["Deine Arbeitswoche ist aktualisiert.", "Your workweek is updated."]],
  error: ["pondering", ["Hm, da ist etwas schiefgelaufen.", "Hmm, something went wrong."], ["Schau kurz auf den Hinweis.", "Take a look at the message."]],
  calendar: ["curious", ["Hier ist der Kalender.", "Here’s the calendar."], ["Schauen wir auf die Tage.", "Let’s look at the days."]],
  config: ["curious", ["Hier findest du das Arbeitsprofil.", "Here’s the work profile."], ["Ein Blick auf die Einstellungen?", "A look at the settings?"]],
  export: ["curious", ["Zeit für einen Blick auf die Auswertung.", "Time to look at the report."], ["Hier sind die Daten fürs Steuerjahr.", "Here’s where your tax-year data lives."]],
  person: ["curious", ["Ein anderes Arbeitsprofil.", "A different work profile."], ["Schauen wir in dieses Profil.", "Let’s look at this profile."]],
  period: ["curious", ["Ein neuer Zeitraum im Blick.", "A new period in view."], ["Blättern kann ich auch.", "I can turn the pages too."]],
  detail: ["curious", ["Schauen wir genauer hin.", "Let’s take a closer look."], ["Hier stehen die Details.", "Here are the details."]],
};
const BERTA_REPORT_LINES = [
  ["Ordnung ist das halbe Steuerleben.", "A little order goes a long way at tax time."],
  ["Zahlen im Blick. Kaffee wäre trotzdem nett.", "The numbers are in sight. Coffee would still be nice."],
  ["Eine gute Übersicht spart Sucherei.", "A clear overview saves a lot of searching."],
];
const BERTA_PERSONALITIES = ["off", "factual", "cheeky", "wry"];
const BERTA_TONES = {
  home_office: [[["Homeoffice-Tag eingetragen.","Home office day recorded."],["Homeoffice gespeichert.","Home office saved."]],[["Vom Bett zum Schreibtisch. Den Berufsverkehr überlebt?","Bed to desk. Survived rush hour?"],["Der Schreibtisch war heute ja erstaunlich nah.","The desk was remarkably close today."]]],
  office: [[["Bürotag eingetragen.","Office day recorded."],["Bürotag gespeichert.","Office day saved."]],[["Du weißt also doch noch, wo das Büro ist.","So you do remember where the office is."],["Das Büro gibt es noch. Gut zu wissen.","The office still exists. Good to know."]]],
  office_and_home_office: [[["Mischtag eingetragen.","Mixed day recorded."],["Büro und Homeoffice gespeichert.","Office and home office saved."]],[["Zwei Arbeitsorte an einem Tag. Einer wäre wohl zu einfach gewesen.","Two workplaces in one day. One would have been too easy."],["Büro und Homeoffice. Wenigstens musste ich mich nicht entscheiden.","Office and home office. At least I didn’t have to choose."]]],
  vacation: [[["Urlaub eingetragen.","Vacation recorded."],["Urlaub gespeichert. Gute Erholung!","Vacation saved. Enjoy the break!"]],[["Der Kalender hat die Abwesenheitsnotiz verstanden.","The calendar got the out-of-office message."],["Endlich mal ein Termin, der sich nach Pause anhört.","Finally, an appointment that sounds like a break."]]],
  business_trip: [[["Dienstreise eingetragen.","Business trip recorded."],["Dienstreise gespeichert.","Business trip saved."]],[["Ein Arbeitsweg mit Zugabe. Die Dienstreise ist notiert.","A commute with an encore. Business trip recorded."],["Dienstreise notiert. Selbst der Kalender kommt hier herum.","Business trip noted. Even the calendar gets around."]]],
  no_work: [[["Als arbeitsfrei gespeichert.","Saved as a day off."],["Ein freier Tag ist eingetragen.","A day off was recorded."]],[["Kaum trägt man nichts ein, ist es doch ein Eintrag.","Even a day off makes it into the paperwork."],["Ein freier Tag mit Aktenvermerk. Sehr gründlich.","A day off with a paper trail. Very thorough."]]],
  automatic: [[["Manuelle Eintragung zurückgesetzt.","Manual entry reset."],["Die automatische Erfassung übernimmt wieder.","Automatic detection will take over again."]],[["Erst ändern, dann zurücknehmen. Du hältst mich auf Trab.","Change it, then undo it. You keep me busy."],["Die Automatik darf wieder ran. Sie hat geduldig gewartet.","Automation is back on duty. It’s been waiting patiently."]]],
  days: [[["Alle ausgewählten Tage wurden gespeichert.","All selected days were saved."],["Die Sammeländerung wurde gespeichert.","The batch change was saved."]],[["Gleich mehrere Tage. Einzelarbeit war wohl zu gemütlich.","Several days at once. One by one was too relaxing."],["Ein ganzer Stapel erledigt. Fast wie am Fließband.","A whole stack done. Practically an assembly line."]]],
  pdf: [[["Der PDF-Export ist bereit.","The PDF export is ready."],["Die PDF-Auswertung wurde erstellt.","The PDF report was created."]],[["Na endlich. Ich dachte, das wird ein Lebenswerk.","Finally. I thought this might become a life’s work."],["Dein PDF ist bereit. Die Bürokratie darf kurz applaudieren.","Your PDF is ready. Bureaucracy may now applaud."]]],
  csv: [[["Der CSV-Export ist bereit.","The CSV export is ready."],["Die CSV-Datei wurde erstellt.","The CSV file was created."]],[["Alles in Spalten. Jetzt kann sich keine Zahl mehr rausreden.","Everything in columns. The numbers are out of excuses."],["Eine CSV. Chaos hat Hausverbot.","A CSV. Chaos has been shown the door."]]],
  txt: [[["Der TXT-Export ist bereit.","The TXT export is ready."],["Die Textdatei wurde erstellt.","The text file was created."]],[["Text ohne Glanz. Der Inhalt muss wohl allein überzeugen.","Plain text. The content will have to do the heavy lifting."],["Eine Textdatei. Mehr Luxus braucht Papierkram offenbar nicht.","A text file. Apparently paperwork needs no more luxury."]]],
  profile: [[["Das Arbeitsprofil wurde gespeichert.","The work profile was saved."],["Die Einstellungen wurden übernommen.","The settings were applied."]],[["Gespeichert. Die Einstellungen haben jetzt offiziell das Sagen.","Saved. The settings are officially in charge."],["Die Regeln stehen. Mal sehen, wie lange sie so bleiben.","The rules are set. Let’s see how long they last."]]],
  navigation: [[["Die Ansicht wurde gewechselt.","The view has changed."],["Die gewählte Ansicht ist geöffnet.","The selected view is open."]],[["Eine weitere Ansicht. Der Kalender war wohl schon zu vertraut.","Another view. The calendar was getting too familiar."],["Wir wechseln die Perspektive. Sehr entschlossen.","A change of perspective. Very decisive."]]],
  export: [[["Die Auswertung ist geöffnet.","The report is open."],["Hier findest du deine Auswertung.","You can review your report here."]],[["Zeit für Zahlen. Die tun wenigstens so, als wäre alles eindeutig.","Time for numbers. At least they pretend everything is clear."],["Die Auswertung wartet. Ausreden haben heute frei.","The report awaits. Excuses have the day off."]]],
  ambient: [[["Ich behalte deine Einträge im Blick.","I’m keeping track of your entries."],["Hier findest du deine Arbeitstage im Überblick.","Your workdays are here at a glance."]],[["Ich sehe Papierkram. Er sieht mich zum Glück nicht.","I see paperwork. Luckily it doesn’t see me."],["Ich zähle Tage. Bürokratie nennt das vermutlich Strategie.","I count days. Bureaucracy probably calls it strategy."]]],
  report: [[["Hier kannst du deine Einträge prüfen.","You can review your entries here."],["Die Auswertung fasst deine Einträge zusammen.","The report summarizes your entries."]],[["Zahlen in Reih und Glied. Fast schon verdächtig.","Numbers in formation. Almost suspiciously orderly."],["Die Statistik macht hier einen sehr beschäftigten Eindruck.","The report looks very busy indeed."]]],
  undo: [[["Änderung rückgängig gemacht.","Change undone."],["Der vorherige Stand ist wiederhergestellt.","The previous state has been restored."]],[["Die Änderung hatte einen kurzen Auftritt.","That change had a short run."],["Zurück auf Anfang. Für diese Änderung jedenfalls.","Back to square one. For that change, anyway."]]],
};
const BERTA_TONE_GROUP = {
  calendar: "navigation", config: "navigation", person: "navigation", period: "navigation", detail: "navigation",
  detection: "profile", computers: "profile", workplaces: "profile", workdays: "profile",
};
const BERTA_PRIORITY = { navigation: 1, error: 2, success: 3 };
const BERTA_EXTRA_LINES = {
  factual: {
    home_office: [
      ["Dein Homeoffice-Tag ist erfasst.","Your home office day is recorded."],
      ["Ein weiterer Tag im Homeoffice ist dokumentiert.","Another work-from-home day is on file."],
      ["Alles gespeichert. Der Arbeitsort ist zugeordnet.","Saved. The workplace is assigned."],
      ["Der Arbeitstag zu Hause ist jetzt berücksichtigt.","Your day working from home is now included."],
      ["Deine Homeoffice-Erfassung wurde aktualisiert.","Your home office record is up to date."],
    ],
    office: [
      ["Der Bürotag wurde im Kalender ergänzt.","The office day was added to the calendar."],
      ["Deine Anwesenheit im Büro ist dokumentiert.","Your time at the office is recorded."],
      ["Der Arbeitsort wurde entsprechend eingetragen.","The workplace was entered accordingly."],
      ["Die Büroanwesenheit ist im Kalender hinterlegt.","Your office attendance is in the calendar."],
      ["Dein Bürotag wurde erfolgreich übernommen.","Your office day was saved successfully."],
    ],
    office_and_home_office: [
      ["Büro und Homeoffice wurden für diesen Tag erfasst.","Office and home office are recorded for this day."],
      ["Beide Arbeitsorte sind dokumentiert.","Both workplaces are on record."],
      ["Die Kombination beider Arbeitsorte ist gespeichert.","The combination of both workplaces is saved."],
      ["Der Tag berücksichtigt jetzt Büro und Homeoffice.","The day now reflects office and home office."],
    ],
    vacation: [
      ["Dein Urlaubstag ist eingetragen. Gute Erholung!","Your vacation day is recorded. Enjoy the break!"],
      ["Die geplante Auszeit ist gespeichert.","Your planned time off is saved."],
      ["Der Urlaub ist für den ausgewählten Zeitraum vorgemerkt.","Vacation is marked for the selected period."],
      ["Deine freien Tage sind entsprechend gekennzeichnet.","Your days off are marked accordingly."],
    ],
    business_trip: [
      ["Die Dienstreise wurde erfasst.","The business trip was recorded."],
      ["Dein dienstlicher Reisetag ist dokumentiert.","Your business travel day is on file."],
      ["Die Reise wurde deinem Arbeitskalender hinzugefügt.","The trip was added to your work calendar."],
    ],
    no_work: [
      ["Der Tag wurde als arbeitsfrei markiert.","The day was marked as a day off."],
      ["Für diesen Tag ist keine Arbeit erfasst.","No work is recorded for this day."],
      ["Der ausgewählte Tag ist als arbeitsfrei hinterlegt.","The selected day is saved as a day off."],
    ],
    reversal: [
      ["Der vorherige Zustand wurde wiederhergestellt.","The previous state was restored."],
    ],
    automatic: [
      ["Die automatische Erfassung ist wieder zuständig.","Automatic detection is in charge again."],
      ["Die automatische Erkennung wird wieder verwendet.","Automatic detection is being used again."],
      ["Die manuelle Zuordnung wurde aufgehoben.","The manual assignment was cleared."],
    ],
    days: [
      ["Die ausgewählten Kalendertage wurden aktualisiert.","The selected calendar days were updated."],
      ["Alle Änderungen wurden gemeinsam übernommen.","All changes were applied together."],
    ],
    exportFile: [
      ["Deine Auswertung steht zum Herunterladen bereit.","Your report is ready to download."],
      ["Der Export wurde erfolgreich erstellt.","The export was created successfully."],
    ],
    pdf: [
      ["Die PDF-Datei wurde für den Export vorbereitet.","The PDF was prepared for export."],
    ],
    csv: [
      ["Die Tabellendaten stehen als CSV bereit.","The tabular data is ready as CSV."],
    ],
    txt: [
      ["Die Textübersicht wurde erstellt.","The text summary was created."],
    ],
    profile: [
      ["Deine Einstellungen wurden aktualisiert.","Your settings were updated."],
      ["Das Arbeitsprofil ist auf dem neuesten Stand.","The work profile is up to date."],
      ["Die Änderungen an deinem Arbeitsprofil sind gespeichert.","Changes to your work profile are saved."],
      ["Deine Erfassungseinstellungen wurden aktualisiert.","Your detection settings were updated."],
    ],
    navigation: [
      ["Die gewünschte Ansicht ist jetzt geöffnet.","The requested view is now open."],
    ],
    report: [
      ["Die aktuelle Auswertung steht zur Ansicht bereit.","The current report is ready to view."],
    ],
    undo: [
      ["Die letzte Änderung wurde zurückgenommen.","The last change was undone."],
    ],
    ambient: [
      ["Ich behalte deine Einträge weiterhin im Blick.","I’ll keep an eye on your entries."],
      ["Eine aktuelle Übersicht erleichtert die Steuererklärung.","An up-to-date overview makes tax time easier."],
      ["Deine Arbeitstage sind hier übersichtlich dokumentiert.","Your workdays are clearly recorded here."],
      ["Deine erfassten Tage bleiben jederzeit nachvollziehbar.","You can review your recorded days at any time."],
    ],
  },
  cheeky: {
    home_office: [
      ["Stau auf dem Weg zur Kaffeemaschine gehabt?","Traffic on the way to the coffee machine?"],
      ["Heute wieder mit Hausschuhen Karriere gemacht?","Climbing the career ladder in slippers again?"],
      ["Der kürzeste Arbeitsweg ist eben der schönste.","The shortest commute is the sweetest."],
      ["Hoffentlich hat der Kühlschrank dich nicht zu oft abgelenkt.","Hope the fridge wasn’t too distracting."],
      ["Heute wieder vom Schlafzimmer direkt ins Management?","Straight from the bedroom to the boardroom again?"],
      ["Dein Arbeitsweg passt vermutlich auf einen Bierdeckel.","Your commute could fit on a coaster."],
      ["Die Kaffeemaschine ist heute wohl deine wichtigste Kollegin.","The coffee machine might be your most important colleague today."],
    ],
    office: [
      ["Na, haben dich die Kollegen wiedererkannt?","Did your colleagues still recognize you?"],
      ["Heute durfte die Büropflanze dich auch mal sehen.","Even the office plant got to see you today."],
      ["Ein echter Bürotag! Ich bin fast beeindruckt.","A real office day! I’m almost impressed."],
      ["Die Kaffeemaschine im Büro hatte dich bestimmt vermisst.","The office coffee machine must have missed you."],
      ["Na, heute mal wieder echte Menschen statt Videokacheln?","Actual people instead of video tiles today?"],
      ["Dein Bürostuhl hat bestimmt schon Entzugserscheinungen.","Your office chair was probably suffering withdrawal."],
      ["Ich hoffe, du hast deinen Ausweis noch gefunden.","I hope you found your badge."],
    ],
    office_and_home_office: [
      ["Zwei Arbeitsorte? Du kommst ja ganz schön rum.","Two workplaces? You get around."],
      ["Erst Büro, dann Homeoffice. Abwechslung muss sein!","Office first, home office next. Variety is good!"],
      ["Heute war wohl Arbeitsort-Hopping angesagt.","A spot of workplace hopping today."],
      ["Zwei Arbeitsorte an einem Tag? Du bist ja kaum zu bremsen!","Two workplaces in a day? There’s no stopping you!"],
      ["Erst pendeln, dann pantoffeln. Läuft!","Commute first, slippers second. Nicely done!"],
    ],
    vacation: [
      ["Na endlich! Ich dachte schon, du arbeitest freiwillig.","At last! I was starting to think you worked for fun."],
      ["Sonnencreme statt Tabellen? Gute Entscheidung.","Sunscreen instead of spreadsheets? Good call."],
      ["Ich halte hier die Stellung. Du machst dir einen schönen Tag.","I’ll hold the fort. You go have a lovely day."],
      ["Abwesenheitsnotiz an, gute Laune an!","Out-of-office on, good mood on!"],
      ["Ich übernehme die Zahlen, du die Sonnenstunden.","I’ll take the numbers, you take the sunshine."],
      ["Heute hat der Wecker hoffentlich auch Urlaub.","I hope the alarm clock is on vacation too."],
    ],
    business_trip: [
      ["Berta bleibt hier, du darfst die Welt erkunden.","Berta stays here while you go explore the world."],
      ["Hauptsache, du vergisst die Reisekosten nicht!","Just remember those travel expenses!"],
      ["Einmal unterwegs sein und dafür bezahlt werden. Nicht schlecht!","Getting paid to go places. Not bad!"],
      ["Neue Stadt, gleicher Kalender. Ich komme gedanklich mit!","New town, same calendar. I’m there in spirit!"],
      ["Dienstreise eingetragen. Gute Fahrt und starken Kaffee!","Business trip logged. Safe travels and strong coffee!"],
    ],
    no_work: [
      ["Heute wird also professionell entspannt?","So today you’re relaxing professionally?"],
      ["Ein freier Tag. Der Kalender gönnt dir die Pause.","A day off. The calendar approves."],
      ["Nichtstun ist auch eine Kunst.","Doing nothing is an art too."],
      ["Heute steht Nichtstun ganz oben auf der To-do-Liste.","Doing nothing is at the top of today’s to-do list."],
      ["Ein freier Tag? Ich gebe dir schriftlich frei!","A day off? You have my permission in writing!"],
    ],
    reversal: [
      ["Ach, jetzt doch anders? Ich bin flexibel.","Changed your mind? I’m flexible."],
      ["Einmal zurückspulen, bitte!","Rewind, please!"],
      ["Kein Problem. Ich hab einen Rückwärtsgang.","No problem. I have a reverse gear."],
    ],
    automatic: [
      ["Autopilot wieder eingeschaltet. Hände weg vom Kalender!","Autopilot is back on. Hands off the calendar!"],
      ["Berta übernimmt wieder das Steuer. Wortwörtlich fast.","Berta’s back in the driver’s seat. Almost literally."],
    ],
    days: [
      ["Großeinkauf im Kalender? Alles eingepackt!","A calendar shopping spree? All packed!"],
      ["Gleich mehrere Tage auf einmal – du denkst ja in Serien!","Several days at once. You’re thinking in box sets!"],
    ],
    undo: [
      ["Schwamm drüber! Ich hab's zurückgedreht.","Water under the bridge. I rolled it back."],
      ["Ein Klick zurück in die Vergangenheit!","One click back to the past!"],
    ],
    exportFile: [
      ["Frisch exportiert! Fast noch warm.","Freshly exported! Practically still warm."],
      ["Ich liefere die Zahlen, du erntest den Ruhm.","I bring the numbers, you take the glory."],
      ["Eine Datei voller Fleiß. Zumindest auf dem Papier.","A file full of hard work. On paper, anyway."],
    ],
    pdf: [
      ["Frisch aus der digitalen Druckerei!","Fresh off the digital press!"],
      ["Deine Arbeitstage haben sich für den roten Teppich herausgeputzt.","Your workdays dressed up for the red carpet."],
    ],
    csv: [
      ["Spaltenweise gute Nachrichten!","Good news, one column at a time!"],
      ["Die Zahlen stehen jetzt hübsch in Reih und Glied.","The numbers are all lined up nicely."],
    ],
    txt: [
      ["Ganz ohne Schnickschnack. Die Zahlen sprechen für sich!","No frills. The numbers speak for themselves!"],
      ["Schlicht, schnell und steuerbereit!","Simple, speedy and ready for tax time!"],
    ],
    profile: [
      ["Neue Regeln? Ich lerne schnell!","New rules? I’m a fast learner!"],
      ["Schon wieder Feintuning? Ich mag deinen Ehrgeiz.","More fine-tuning? I like your ambition."],
      ["Einstellungen gespeichert. Ich bin bereit!","Settings saved. I’m ready!"],
      ["Ein kleines Update für deine Arbeitswelt!","A little update for your working world!"],
      ["Neue Einstellungen, neue Möglichkeiten. Ich bleibe dran!","New settings, new possibilities. I’ll keep up!"],
    ],
    navigation: [
      ["Nächster Halt: eine andere Ansicht!","Next stop: another view!"],
      ["Ich kenne hier inzwischen jeden Winkel.","I know every corner of this place by now."],
    ],
    report: [
      ["Jetzt wird gezählt, was zählt!","Time to count what counts!"],
      ["Zahlen können spannend sein. Ich gebe mein Bestes!","Numbers can be exciting. I’m doing my best!"],
    ],
    ambient: [
      ["Ich bin übrigens nicht neugierig. Ich bin dateninteressiert.","I’m not nosy. I’m data-curious."],
      ["Mein Traumjob? Maskottchen mit Gleitzeit.","My dream job? Mascot with flexible hours."],
      ["Ich habe heute schon mehr Tage gezählt als Kaffee getrunken.","I’ve counted more days than I’ve had cups of coffee."],
      ["Manche sammeln Briefmarken. Ich sammle Bürobesuche.","Some collect stamps. I collect office visits."],
      ["Meine Lieblingszeit? Wenn alles richtig eingetragen ist.","My favorite time? When everything’s logged correctly."],
      ["Ich bin zwar klein, aber mein Kalendergedächtnis ist riesig.","I may be small, but my calendar memory is huge."],
      ["Andere haben einen Bürohund. Du hast mich.","Some people have an office dog. You have me."],
    ],
  },
  wry: {
    home_office: [
      ["Beeindruckend. Du hast es bis zum Schreibtisch geschafft.","Impressive. You made it all the way to the desk."],
      ["Homeoffice? Mutig, bei der Entfernung zur Couch.","Working from home? Brave, given the distance to the sofa."],
      ["Die Pendlerpauschale für den Flur wird schwierig.","Claiming mileage for the hallway might be tricky."],
      ["Hoffentlich war der Weg vom Bett nicht zu beschwerlich.","I hope the journey from bed wasn’t too strenuous."],
      ["Die Hausschuhe haben heute wohl wieder Überstunden gemacht.","The slippers must have put in overtime again."],
      ["Ich hoffe, du hast für den Weg zur Kaffeemaschine genug Pausen eingeplant.","I hope you scheduled enough breaks on the way to the coffee machine."],
      ["Du hast heute also wieder den längsten Arbeitsweg der Welt vermieden.","You’ve dodged the world’s longest commute again."],
      ["Die größte Herausforderung war vermutlich, den richtigen Stuhl zu finden.","The biggest challenge was probably finding the right chair."],
      ["Homeoffice eingetragen. Der Berufsverkehr wird dich schmerzlich vermissen.","Home office recorded. Rush hour will miss you dearly."],
      ["Ein weiterer Arbeitstag ohne Schuhe. Die Karriereleiter kennt keine Grenzen.","Another workday without shoes. The career ladder knows no bounds."],
    ],
    office: [
      ["Ach, das Gebäude steht also tatsächlich noch.","Oh, so the building is still standing."],
      ["Büro? Ich dachte, das wäre nur eine Legende.","The office? I thought it was an urban legend."],
      ["Haben sie deinen Schreibtisch schon anderweitig vergeben?","Have they given your desk away yet?"],
      ["Ein Bürotag. Soll ich einen Feiertag daraus machen?","An office day. Shall I declare a public holiday?"],
      ["Ein Bürobesuch! Soll ich die Kollegen vorwarnen?","An office visit! Shall I warn your colleagues?"],
      ["Dein Schreibtisch musste bestimmt erst entstaubt werden.","Your desk probably needed dusting first."],
      ["Ich hoffe, du hast beim Betreten des Gebäudes keine Führung gebraucht.","I hope you didn’t need a guided tour when you got there."],
      ["Deine Kollegen werden sich fragen, ob heute Besuchertag ist.","Your colleagues will wonder if it’s visiting day."],
      ["Ein Bürotag. Das dürfte die Anwesenheitsstatistik ordentlich überraschen.","An office day. That should give the attendance figures a shock."],
      ["Du warst tatsächlich vor Ort? Ich brauche einen Moment, um das zu verarbeiten.","You actually went in? Give me a moment to process that."],
    ],
    office_and_home_office: [
      ["Konntest du dich mal wieder nicht entscheiden?","Couldn’t decide again?"],
      ["Zwei Arbeitsorte und trotzdem nur ein Arbeitstag. Schade eigentlich.","Two workplaces and still only one workday. A shame, really."],
      ["Du wechselst den Arbeitsort häufiger als andere ihre Meinung.","You change workplaces more often than some people change their minds."],
      ["Ein Arbeitsort allein war dir wohl nicht kompliziert genug.","One workplace alone wasn’t complicated enough, evidently."],
      ["Erst Büro, dann Homeoffice. Hauptsache, der Kalender kommt noch mit.","Office first, home office next. Let’s hope the calendar keeps up."],
      ["Zwei Arbeitsorte. Für einen einzigen Tag erstaunlich viel Aufwand.","Two workplaces. A surprising amount of effort for one day."],
      ["Du hast offenbar beschlossen, beide Kaffeemaschinen zu kontrollieren.","Apparently both coffee machines needed inspecting."],
      ["Erst Büro, dann Homeoffice. Wenigstens war dein Kalender gut beschäftigt.","Office first, home office next. At least the calendar kept busy."],
    ],
    vacation: [
      ["Schon wieder Urlaub? Dein Kalender lebt gefährlich.","Vacation again? Your calendar lives dangerously."],
      ["Kaum hat man sich ans Arbeiten gewöhnt, ist schon wieder Pause.","Just as we get used to working, it’s time for another break."],
      ["Urlaub eingetragen. Ich arbeite dann wohl allein weiter.","Vacation recorded. I suppose I’ll carry on alone."],
      ["Du hast frei? Wie überraschend. Ich versuche, meine Begeisterung zu verbergen.","A day off? How surprising. I’ll try to contain my excitement."],
      ["Der Kalender hat sich gerade erleichtert zurückgelehnt.","The calendar just leaned back in relief."],
      ["Urlaub eingetragen. Dein Kalender hat sich vorsichtshalber hingesetzt.","Vacation recorded. Your calendar sat down, just in case."],
      ["Ich sehe, deine Erholungsstrategie wird konsequent verfolgt.","I see the relaxation strategy is being pursued with dedication."],
      ["Du machst Urlaub. Ich mache weiter. Irgendwie einseitig, findest du nicht?","You take a vacation. I carry on. A little one-sided, don’t you think?"],
    ],
    business_trip: [
      ["Dienstreise? Dein Schreibtisch wird dich kaum vermissen.","Business trip? Your desk will barely miss you."],
      ["Hoffentlich ist das Hotel organisierter als dein Kalender.","I hope the hotel is better organized than your calendar."],
      ["Du nennst es Dienstreise, ich nenne es Büro mit Aussicht.","You call it a business trip. I call it an office with a view."],
      ["Ein anderer Schreibtisch macht die Arbeit natürlich gleich aufregender.","A different desk makes work so much more exciting, obviously."],
      ["Dienstreise? Na, hoffentlich gibt es wenigstens ordentlichen Kaffee.","Business trip? Let’s hope there’s decent coffee, at least."],
      ["Ein Ortswechsel macht aus einer Besprechung noch kein Abenteuer.","A change of scenery doesn’t make a meeting an adventure."],
      ["Dienstreise gespeichert. Hoffentlich war die Tagesordnung spannender als die Anreise.","Business trip saved. I hope the agenda was more exciting than the journey."],
    ],
    no_work: [
      ["Nicht gearbeitet? Das trage ich natürlich ganz diskret ein.","No work? I’ll record that discreetly, of course."],
      ["Ein Tag ohne Arbeit. Hoffentlich war das nicht zu anstrengend.","A day off. I hope it wasn’t too exhausting."],
      ["Ich sehe schon: Der Kalender hat heute mehr geleistet.","I see the calendar put in more effort today."],
      ["Heute also keine Arbeit. Ich dokumentiere diese Höchstleistung.","No work today. I’ll document this outstanding achievement."],
      ["Ein freier Tag? Gut, dass wenigstens ich den Überblick behalte.","A day off? Good thing one of us is keeping track."],
      ["Du hast heute nichts vor? Immerhin hast du es ordentlich dokumentiert.","Nothing planned today? At least it’s neatly documented."],
      ["Ein freier Tag. Das wird deinen Schreibtisch schwer treffen.","A day off. Your desk will be devastated."],
      ["Manche sammeln Überstunden. Du dokumentierst lieber die Gegenbewegung.","Some collect overtime. You prefer to document the reverse."],
    ],
    reversal: [
      ["Du weißt schon, was du willst. Irgendwann bestimmt.","You know what you want. Eventually, I’m sure."],
      ["Erst ändern, dann zurücknehmen. Mein Lieblingssport.","Change it, then undo it. My favorite sport."],
      ["Ich hätte es ja gleich so gelassen, aber mich fragt keiner.","I’d have left it as it was, but nobody asks me."],
    ],
    automatic: [
      ["Die Automatik übernimmt wieder. Sie war ohnehin geduldiger als ich.","Automatic detection is back. It was more patient than I am anyway."],
      ["Du hast deine Meinung geändert? Das hätte ich jetzt wirklich nicht erwartet.","You changed your mind? I really didn’t see that coming."],
      ["Die Automatik darf wieder arbeiten. Sie beschwert sich wenigstens nicht.","Automatic detection can get back to work. At least it doesn’t complain."],
      ["Du überlässt die Entscheidung wieder mir? Ein seltener Moment der Vernunft.","You’re leaving the decision to me again? A rare moment of reason."],
    ],
    days: [
      ["Gleich ein ganzer Stapel Änderungen. Du machst keine halben Sachen. Leider.","A whole stack of changes. You don’t do things by halves. Unfortunately."],
      ["So viele Tage auf einmal? Ich hoffe, du weißt noch, welcher heute ist.","That many days at once? I hope you still know which one is today."],
      ["So viele Einträge auf einmal. Hat sich da etwa etwas angesammelt?","So many entries at once. Has something been piling up?"],
      ["Eine Sammeländerung. Offenbar war Aufschieben bisher die bevorzugte Methode.","A batch update. Apparently procrastination was the preferred method."],
    ],
    exportFile: [
      ["So ordentlich sehen deine Arbeitstage sonst selten aus.","Your workdays rarely look this orderly."],
      ["Die Zahlen sind fertig. Jetzt musst nur noch du fertig werden.","The numbers are ready. Now it’s your turn."],
      ["Export erledigt. Das Finanzamt darf sich freuen. Vielleicht.","Export done. The tax office can rejoice. Perhaps."],
      ["Eine wunderschöne Datei. Bürokratie kann so romantisch sein.","A beautiful file. Bureaucracy can be so romantic."],
    ],
    pdf: [
      ["Ein PDF! Jetzt sieht sogar dein Papierkram professionell aus.","A PDF! Even your paperwork looks professional now."],
      ["Die Datei ist fertig. Der schwierigste Teil bleibt wohl das Abschicken.","The file is ready. Sending it might still be the hard part."],
      ["Jetzt sieht das Ganze immerhin offiziell aus.","At least it looks official now."],
      ["Ein PDF macht aus Zahlen noch keine spannende Geschichte.","A PDF doesn’t turn numbers into a gripping story."],
      ["Die Datei ist fertig. Ich hoffe, du hast einen ebenso guten Plan für den Rest.","The file is ready. I hope your plan for the rest is just as good."],
    ],
    csv: [
      ["Eine CSV-Datei. Endlich darf Excel deine Entscheidungen beurteilen.","A CSV file. Finally Excel can judge your decisions."],
      ["Ich habe alles ordentlich sortiert. Versuch bitte, es so zu lassen.","I sorted everything neatly. Please try to keep it that way."],
      ["Endlich sind deine Arbeitstage wenigstens tabellarisch diszipliniert.","At least your workdays are well behaved in a spreadsheet."],
      ["Eine CSV. Da kann man das Chaos wenigstens filtern.","A CSV. You can filter the chaos, at least."],
    ],
    txt: [
      ["Eine Textdatei. Minimalismus oder fehlende Fantasie?","A text file. Minimalism or a lack of imagination?"],
      ["Weniger Formatierung geht kaum. Aber immerhin sind die Zahlen drin.","Hardly any formatting. At least the numbers made it in."],
      ["Eine Textdatei. Da hat sich die Designabteilung richtig ausgetobt.","A text file. The design department really went wild."],
      ["Die Datei ist schlicht. Ich wollte gerade sagen: passend.","The file is plain. I was about to say: fitting."],
    ],
    profile: [
      ["Die Einstellungen ändern sich häufiger als das Wetter.","The settings change more often than the weather."],
      ["Schon wieder umgestellt? Langweilig wird es mit dir nicht.","More changes? Never a dull moment with you."],
      ["Ich schreibe die Regeln mit Bleistift. Sicher ist sicher.","I write the rules in pencil. Better safe than sorry."],
      ["Neue Einstellungen? Ich sollte mir langsam einen Radiergummi zulegen.","New settings? I should invest in an eraser."],
      ["Kaum habe ich mir deine Regeln gemerkt, werden sie wieder geändert.","Just when I remember your rules, they change again."],
      ["Noch eine Konfigurationsänderung. Ich halte den Bleistift schon bereit.","Another settings change. I’ve got the pencil ready."],
      ["Dein Arbeitsprofil entwickelt sich offenbar zu einem Langzeitprojekt.","Your work profile is turning into a long-term project."],
    ],
    navigation: [
      ["Schon wieder woanders? Du bist heute aber entscheidungsfreudig.","Somewhere else already? You’re very decisive today."],
      ["Ein weiterer Klick. Ich hoffe, wir kommen irgendwann auch irgendwo an.","Another click. I hope we get somewhere eventually."],
      ["Du suchst noch? Ich hätte die Ansicht längst gefunden.","Still looking? I’d have found the view by now."],
      ["Schon wieder ein anderer Bereich. Ich hoffe, wir haben einen Plan.","Yet another section. I hope we have a plan."],
    ],
    export: [
      ["Jetzt wird abgerechnet. Ich hoffe, du bist auf die Zahlen vorbereitet.","Time to settle the score. I hope you’re ready for the numbers."],
      ["Die Statistik ist geöffnet. Sie verspricht, nicht über dich zu urteilen. Ich schon.","The report is open. It promises not to judge you. I make no such promise."],
    ],
    report: [
      ["So viele Zahlen. Und trotzdem steht nirgendwo, wie fleißig ich bin.","So many numbers. And not one says how hard I work."],
      ["Die Statistik lügt nicht. Das macht sie gelegentlich unangenehm.","Statistics don’t lie. Occasionally that’s inconvenient."],
      ["Die Zahlen sind da. Sie haben um ein vertrauliches Gespräch gebeten.","The numbers are in. They’ve asked for a private word."],
      ["Eine beeindruckende Statistik. Zumindest in Sachen Tabellenumfang.","An impressive report. At least in terms of table size."],
    ],
    undo: [
      ["Die Änderung ist weg. Sie hatte ohnehin keine große Zukunft.","The change is gone. It never had much of a future anyway."],
      ["Rückgängig gemacht. Ein kurzer, aber intensiver Ausflug in die Entscheidungsfindung.","Undone. A brief but intense journey into decision-making."],
      ["Eine weitere Entscheidung, die ihre Probezeit nicht überstanden hat.","Another decision that didn’t make it through probation."],
      ["Zurückgenommen. Dein Kalender ist inzwischen einiges gewohnt.","Undone. Your calendar is used to quite a lot by now."],
    ],
    ambient: [
      ["Ich wollte gerade produktiv sein. Dann kamst du.","I was just about to be productive. Then you arrived."],
      ["Dein Kalender und ich haben einiges zu besprechen.","Your calendar and I have a few things to discuss."],
      ["Ich habe schon wieder mitgezählt. Einer muss es ja tun.","I’ve been counting again. Someone has to."],
      ["Du klickst, ich denke. Faire Arbeitsteilung, oder?","You click, I think. Fair division of labor, right?"],
      ["Ich zähle deine Arbeitstage. Du könntest wenigstens so tun, als wäre das spannend.","I count your workdays. You could at least pretend it’s exciting."],
      ["Manchmal frage ich mich, wer hier eigentlich wen beschäftigt.","Sometimes I wonder who’s keeping whom busy."],
      ["Ich habe heute schon mehr gezählt, als du vermutlich ahnst.","I’ve already counted more today than you probably realize."],
      ["Mein Kalender ist ordentlich. Über deinen reden wir später.","My calendar is tidy. We’ll talk about yours later."],
      ["Ich wollte gerade Pause machen. Aber irgendwer muss hier schließlich arbeiten.","I was about to take a break. But someone has to work around here."],
      ["Die Steuererklärung erledigt sich nicht von allein. Leider habe ich das auch schon bemerkt.","Tax returns don’t do themselves. I’ve noticed that too, unfortunately."],
      ["Ich bin nur eine kleine Uhr. Trotzdem läuft hier ohne mich wenig.","I’m just a little clock. Still, not much runs around here without me."],
      ["Du schaust schon wieder nach deinen Arbeitstagen? Ich fühle mich beobachtet.","Checking your workdays again? I feel watched."],
      ["Manche nennen es Organisation. Ich nenne es Schadensbegrenzung.","Some call it organization. I call it damage control."],
      ["Ich hoffe, du bist mit deinem Kalender zufrieden. Ich arbeite noch daran.","I hope you’re happy with your calendar. I’m still working on mine."],
      ["Du hast geklickt. Ich habe gerechnet. Wir sind ein großartiges Team. Angeblich.","You clicked. I calculated. We’re a great team. Allegedly."],
      ["Mein Humor ist trocken. Genau wie manche deiner Statistiken.","My humor is dry. Much like some of your statistics."],
      ["Ich könnte jetzt etwas Nettes sagen. Aber wir haben doch Hämisch eingestellt.","I could say something nice. But you did select Sarcastic."],
      ["Manchmal glaube ich, mein größter Job ist es, deine Entscheidungen zu kommentieren.","Sometimes I think my main job is commenting on your decisions."],
    ],
  },
};
const BERTA_NAVIGATION_EVENTS = new Set(["calendar", "config", "person", "period", "detail"]);
const BERTA_EXPORT_EVENTS = new Set(["pdf", "csv", "txt", "html"]);
const STEUERTAGE_WEBSITE = "https://mongrelx15.github.io/Steuertage/";
const STEUERTAGE_SETUP = STEUERTAGE_WEBSITE + "setup.html";
const bertaMix = (from, to, amount) => from + (to - from) * amount;
const bertaCurveMidpoint = (start, control, end) => (start + 2 * control + end) / 4;
const bertaEase = value => value * value * (3 - 2 * value);

// Share rotation across panel and mascot recreation in this browser page.
const bertaRotations = new Map();

function nextBertaLine(rotation, group, lines, localize) {
  const available = new Map(lines.map(line => [line[0], line]));
  if (!available.size) return;
  let bag = rotation.groups.get(group);
  if (!bag) {
    bag = { known: new Set(), remaining: [], last: null };
    rotation.groups.set(group, bag);
  }
  bag.remaining = bag.remaining.filter(key => available.has(key));
  const added = [...available.keys()].filter(key => !bag.known.has(key));
  bag.known = new Set(available.keys());
  const refill = added.length ? added : !bag.remaining.length ? [...available.keys()] : [];
  for (const key of refill) {
    const index = Math.floor(Math.random() * (bag.remaining.length + 1));
    bag.remaining.splice(index, 0, key);
  }
  const different = key => localize(...available.get(key)) !== rotation.last;
  let index = bag.remaining.findIndex(key => key !== bag.last && different(key));
  if (index < 0) index = bag.remaining.findIndex(key => key !== bag.last);
  const key = bag.remaining.splice(Math.max(0, index), 1)[0];
  bag.last = key;
  rotation.last = localize(...available.get(key));
  return rotation.last;
}

class BertaFace {
  constructor(overlay, markup) {
    this.overlay = overlay;
    this.markup = markup;
    this.motion = matchMedia("(prefers-reduced-motion: reduce)");
  }

  resetFace() {
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.gazeFrame);
    this.pausedAt = null;
    this.pausedDuration = 0;
    this.frame = this.gazeFrame = null;
    this.morphTick = this.gazeTick = null;
    this.gazeX = this.gazeY = this.targetX = this.targetY = 0;
    this.angle = 0;
    this.spinning = false;
    this.target = "clock";
    this.coords = BERTA_FACES.clock;
    this.widths = [13.5, 13.5, 13.5];
    this.overlay.replaceChildren();
    this.face = this.paths = null;
  }

  ensureFace() {
    if (this.face) return;
    this.overlay.innerHTML = this.markup;
    this.face = this.overlay.querySelector("[data-face]");
    this.paths = [...this.face.children];
  }

  faceWidths(mood) {
    return mood === "clock" ? [13.5, 13.5, 13.5]
      : BERTA_SLIM_EXPRESSIONS.has(mood) ? [6, 6, 6] : BERTA_DEFAULT_STROKES;
  }

  morph(mood, done) {
    if (this.motion.matches) return this.reset();
    if (this.target === mood && !done) return;
    cancelAnimationFrame(this.frame);
    this.ensureFace();
    const from = this.coords;
    const widths = this.widths;
    const initialAngle = this.angle;
    const spin = this.spinning = this.target === "clock" || mood === "clock" || this.spinning;
    const endAngle = spin ? 360 : 0;
    this.target = mood;
    if (mood === "clock") this.setGaze(0, 0);
    const targetWidths = this.faceWidths(mood);
    const duration = spin ? 2050 : mood === "blink" ? 120 : 360;
    const start = performance.now() - this.pausedDuration;
    const tick = now => {
      if (this.morphTick !== tick || this.pausedAt !== null) return;
      if (this.motion.matches) return this.reset();
      const progress = Math.min(1, Math.max(0, (now - this.pausedDuration - start) / duration));
      const drift = bertaEase(progress);
      const blend = spin ? bertaEase(Math.min(1, Math.max(0, (drift - .08) / .84))) : drift;
      this.angle = progress === 1 ? 0 : bertaMix(initialAngle, endAngle, drift);
      this.coords = from.map((line, i) => line.map((value, j) => bertaMix(value, BERTA_FACES[mood][i][j], blend)));
      this.widths = widths.map((value, i) => bertaMix(value, targetWidths[i], blend));
      this.draw();
      if (progress < 1) this.frame = requestAnimationFrame(tick);
      else {
        this.frame = this.morphTick = null;
        this.spinning = false;
        if (mood === "clock") {
          this.overlay.replaceChildren();
          this.face = this.paths = null;
        }
        done?.();
      }
    };
    this.morphTick = tick;
    tick(performance.now());
  }

  setGaze(x, y) {
    this.targetX = x;
    this.targetY = y;
    if (this.pausedAt !== null || this.gazeTick || (x === this.gazeX && y === this.gazeY)) return;
    let previous = performance.now() - this.pausedDuration;
    const tick = now => {
      if (this.gazeTick !== tick || this.pausedAt !== null) return;
      if (this.motion.matches) return this.reset();
      const step = 1 - Math.exp(-Math.max(0, now - this.pausedDuration - previous) / 52);
      previous = now - this.pausedDuration;
      const ease = (value, target) => Math.abs(value - target) < .003 ? target : bertaMix(value, target, step);
      this.gazeX = ease(this.gazeX, this.targetX);
      this.gazeY = ease(this.gazeY, this.targetY);
      if (this.overlay.firstChild) this.draw();
      if (this.gazeX === this.targetX && this.gazeY === this.targetY) this.gazeFrame = this.gazeTick = null;
      else this.gazeFrame = requestAnimationFrame(tick);
    };
    this.gazeTick = tick;
    this.gazeFrame = requestAnimationFrame(tick);
  }

  // Berta’s spherical projection and Bézier sampling come from pages/js/mascot.js.
  draw() {
    const x = this.gazeX;
    const y = this.gazeY;
    const yaw = x * 42 * Math.PI / 180;
    const pitch = y * 28 * Math.PI / 180;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const shiftX = x * 2.6;
    const shiftY = y * 1.8;
    this.face.setAttribute("transform", `rotate(${this.angle} 127 137)`);

    // Lift each point of the original Bézier onto the same sphere before rotating it.
    const rotatePoint = (px, py) => {
      const u = px - 127;
      const v = py - 137;
      const depth = Math.sqrt(Math.max(0, 58 ** 2 - u ** 2 - v ** 2));
      const turnedDepth = depth * cosYaw - u * sinYaw;
      return [127 + u * cosYaw + depth * sinYaw + shiftX,
        137 + v * cosPitch + turnedDepth * sinPitch + shiftY,
        turnedDepth * cosPitch - v * sinPitch];
    };

    this.paths.forEach((path, index) => {
      const [sx,sy,cx,cy,ex,ey] = this.coords[index];
      let width = this.widths[index];
      let d = `M${sx} ${sy}Q${cx} ${cy} ${ex} ${ey}`;
      if ((x || y) && index === 2) {
        // Project the mouth's center onto the sphere, then foreshorten its curve
        // locally so larger gaze angles cannot invert the smile.
        const mx = bertaCurveMidpoint(sx, cx, ex);
        const my = bertaCurveMidpoint(sy, cy, ey);
        const [px, py] = rotatePoint(mx, my);
        const mouthPoint = (u, v) => {
          const offset = u - mx;
          return `${px + offset * cosYaw} ${py + (v - my) * cosPitch - offset * sinYaw * sinPitch}`;
        };
        d = `M${mouthPoint(sx, sy)}Q${mouthPoint(cx, cy)} ${mouthPoint(ex, ey)}`;
      } else if (x || y) {
        const point = t => {
          const i = 1 - t;
          return rotatePoint(i * i * sx + 2 * i * t * cx + t * t * ex,
            i * i * sy + 2 * i * t * cy + t * t * ey);
        };
        let [leftX, leftY] = point(0);
        d = `M${leftX} ${leftY}`;
        // Four short quadratic segments capture curvature through the turn.
        for (let segment = 0; segment < 4; segment++) {
          const [mx, my] = point((segment + .5) / 4);
          const [rightX, rightY] = point((segment + 1) / 4);
          d += `Q${2 * mx - (leftX + rightX) / 2} ${2 * my - (leftY + rightY) / 2} ${rightX} ${rightY}`;
          leftX = rightX;
          leftY = rightY;
        }
        // Modulate stroke thickness by the change in depth of the surface normal.
        const neutralDepth = Math.sqrt(58 ** 2 - (bertaCurveMidpoint(sx, cx, ex) - 127) ** 2
          - (bertaCurveMidpoint(sy, cy, ey) - 137) ** 2);
        width *= Math.max(.28, Math.min(1.12, point(.5)[2] / neutralDepth));
      }
      path.setAttribute("d", d);
      path.setAttribute("stroke-width", width);
    });
  }
}

class BertaPreview extends BertaFace {
  constructor(element) {
    super(element.querySelector("[data-berta-preview-face]"), BERTA_PREVIEW_MARKUP);
    this.element = element;
    this.resetFace();
  }

  show(mode) {
    if (this.mode === mode) return;
    const initial = this.mode === undefined;
    this.mode = mode;
    const expressions = BERTA_PREVIEW_EXPRESSIONS[mode];
    if (initial || this.motion.matches) {
      this.reset();
      return;
    }
    const [first, last] = expressions;
    this.morph(first, last ? () => this.morph(last) : undefined);
  }

  reset() {
    this.resetFace();
    const mood = BERTA_PREVIEW_EXPRESSIONS[this.mode].at(-1);
    if (mood === "clock") return;
    this.target = mood;
    this.coords = BERTA_FACES[mood];
    this.widths = this.faceWidths(mood);
    this.ensureFace();
    this.draw();
  }
}

class HeaderBerta extends BertaFace {
  constructor(panel, button, speech) {
    super(button.querySelector("[data-berta-face]"), BERTA_MARKUP);
    this.panel = panel;
    this.button = button;
    this.speech = speech;
    this.mobile = speech === null;
    this.listeners = new AbortController();
    const options = { signal: this.listeners.signal };
    this.reset();
    this.motion.addEventListener("change", () => {
      this.reset();
      this.updateVisibility();
    }, options);
    document.addEventListener("visibilitychange", () => this.updateVisibility(), options);
    if (!this.mobile) {
      panel.addEventListener("pointermove", event => this.lookAt(event), { ...options, passive: true });
      panel.addEventListener("pointerleave", () => this.setGaze(0, 0), options);
    }
    button.addEventListener("click", () => {
      if (this.motion.matches) this.reset();
      else if (this.mobile && this.target !== "clock") {
        this.mobileLogoHeld = true;
        this.reaction = this.pendingReaction = null;
        this.returnToLogo();
      } else this.wake(true);
    }, options);
    this.observer = new IntersectionObserver(([entry]) => {
      if (this.listeners.signal.aborted) return;
      this.visible = entry.isIntersecting;
      this.updateVisibility();
    });
    this.observer.observe(button);
  }

  updateVisibility() {
    const now = performance.now();
    if (!this.visible || document.hidden) {
      if (this.pausedAt !== null) return;
      this.pausedAt = now;
      cancelAnimationFrame(this.frame);
      cancelAnimationFrame(this.gazeFrame);
      this.frame = this.gazeFrame = null;
      for (const name of BERTA_TIMERS) {
        const timer = this[name];
        if (!timer) continue;
        clearTimeout(timer.id);
        timer.remaining = Math.max(0, timer.deadline - now);
        timer.id = null;
      }
      return;
    }
    if (this.pausedAt !== null) {
      this.pausedDuration += now - this.pausedAt;
      this.pausedAt = null;
      for (const name of BERTA_TIMERS) if (this[name]) this.armTimer(name);
      if (this.morphTick) this.frame = requestAnimationFrame(this.morphTick);
      if (this.gazeTick) this.gazeFrame = requestAnimationFrame(this.gazeTick);
      else this.setGaze(this.targetX, this.targetY);
    }
    if (!this.started && !this.motion.matches) {
      this.started = true;
      this.rest(...(this.mobile ? [5000, 12000] : [3000, 8000]));
    }
    const pending = this.pendingReaction;
    this.pendingReaction = null;
    if (pending && now <= pending.expires && pending.valid()) this.presentReaction(pending);
  }

  scheduleTimer(name, callback, remaining) {
    this.clearTimer(name);
    this[name] = { callback, remaining, id: null };
    if (this.pausedAt === null) this.armTimer(name);
  }

  armTimer(name) {
    const timer = this[name];
    timer.deadline = performance.now() + timer.remaining;
    const id = setTimeout(() => {
      if (this[name] !== timer || timer.id !== id || this.pausedAt !== null) return;
      this[name] = null;
      timer.callback();
    }, timer.remaining);
    timer.id = id;
  }

  clearTimer(name) {
    clearTimeout(this[name]?.id);
    this[name] = null;
  }

  reset() {
    for (const name of BERTA_TIMERS) this.clearTimer(name);
    this.resetFace();
    this.started = false;
    this.mobileLogoHeld = false;
    this.reaction = this.pendingReaction = null;
    this.lastPointerMove = -Infinity;
    if (this.speech) this.speech.textContent = "";
  }

  destroy() {
    this.listeners.abort();
    this.observer.disconnect();
    this.reset();
  }

  rest(minimum, maximum) {
    this.scheduleTimer("cycleTimer", () => this.wake(), bertaMix(minimum, maximum, Math.random()));
  }

  wake(clicked = false) {
    if (!this.visible || document.hidden || this.motion.matches || this.reaction) return;
    this.mobileLogoHeld = false;
    if (this.target === "clock") {
      this.scheduleTimer("cycleTimer", () => this.returnToLogo(), bertaMix(150000, 240000, Math.random()));
      this.scheduleSpeech(12000, 24000);
    }
    if (clicked) {
      const speakAfterMorph = this.target === "clock" || this.spinning;
      this.react(this.lastExpression === "wink" ? "happy" : "wink",
        speakAfterMorph ? () => this.say() : undefined);
      if (!speakAfterMorph) this.say();
      this.scheduleSpeech();
    } else {
      this.morph("smile");
      this.scheduleIdle();
    }
  }

  chooseExpression() {
    const speaking = Boolean(this.speech?.textContent);
    const choices = BERTA_EXPRESSIONS.filter(mood => mood !== this.lastExpression && !(speaking && mood === "surprise"));
    return choices[Math.floor(Math.random() * choices.length)];
  }

  returnToLogo() {
    this.clearTimer("ambientSpeechTimer");
    // A due cycle leaves its timer empty until the current line has finished.
    if (this.speechTimer || this.reaction) return;
    this.clearTimer("blinkTimer");
    this.clearTimer("lookTimer");
    if (this.speech) this.speech.textContent = "";
    this.morph("clock");
    // Include the return morph before holding the original artwork for 4–8 seconds.
    this.rest(6050, 10050);
  }

  react(mood, ready, finished) {
    this.clearTimer("blinkTimer");
    this.lastExpression = mood;
    this.morph(mood, () => {
      const hold = mood === "blink" ? 130 : 650;
      this.scheduleTimer("blinkTimer", () => {
        this.morph("smile");
        this.scheduleIdle();
        finished?.();
      }, hold);
      ready?.();
    });
  }

  scheduleIdle() {
    this.scheduleTimer("blinkTimer", () => {
      if (Math.random() < .6) {
        this.react("blink");
        return;
      }
      this.react(this.chooseExpression());
      if (performance.now() - this.lastPointerMove > 3000) {
        const direction = Math.random() < .5 ? -1 : 1;
        this.setGaze(direction * bertaMix(.16, .36, Math.random()), bertaMix(-.18, .18, Math.random()));
        this.scheduleTimer("lookTimer", () => this.setGaze(0, 0), bertaMix(650, 1400, Math.random()));
      }
    }, bertaMix(4100, 8500, Math.random()));
  }

  respond(key, kind, valid) {
    if (this.motion.matches || this.mobileLogoHeld || !Object.hasOwn(BERTA_REACTIONS, key)) return;
    const now = performance.now();
    const priority = BERTA_PRIORITY[kind];
    const visible = this.visible && !document.hidden && this.pausedAt === null;
    if (kind === "navigation" &&
        (!visible || this.speechTimer || now - (this.lastContextAt ?? -Infinity) < 75000 || Math.random() >= .12)) return;
    const current = this.pendingReaction?.expires >= now && this.pendingReaction.valid()
      ? this.pendingReaction : this.reaction;
    if (priority < (current?.priority ?? 0) ||
        (this.lastContextKey === key && now - this.lastContextAt < 3000)) return;

    const response = { key, priority, time: now, expires: now + 12000, valid };
    this.lastContextKey = key;
    this.lastContextAt = now;
    if (visible) this.presentReaction(response);
    else this.pendingReaction = response;
  }

  presentReaction(response) {
    if (this.motion.matches) return;
    const [mood] = BERTA_REACTIONS[response.key];
    // Keep an in-progress logo morph. Its completion will use the latest result.
    if (this.spinning && this.reaction && !this.reaction.started) {
      this.reaction = response;
      return;
    }
    this.reaction = response;
    this.clearTimer("speechTimer");
    if (this.speech) this.speech.textContent = "";
    if (this.target === "clock" || !this.cycleTimer) {
      this.scheduleTimer("cycleTimer", () => this.returnToLogo(), bertaMix(150000, 240000, Math.random()));
    }
    let active;
    const finish = () => {
      if (this.reaction !== active) return;
      this.reaction = null;
      if (!this.cycleTimer) this.returnToLogo();
    };
    this.react(mood, () => {
      active = this.reaction;
      active.started = true;
      if (!active.valid()) {
        finish();
        return;
      }
      const [expression, ...lines] = BERTA_REACTIONS[active.key];
      if (expression !== mood) this.morph(expression);
      if (this.speech) this.writeSpeech(this.linesFor(active.key, lines), finish, active.key);
    }, this.speech ? undefined : finish);
    this.scheduleSpeech();
  }

  scheduleSpeech(minimum = 55000, maximum = 90000) {
    if (!this.speech || !this.cycleTimer) return;
    this.scheduleTimer("ambientSpeechTimer", () => {
      if (this.motion.matches) return this.reset();
      const report = this.panel._tab === "export";
      const group = report ? "report" : "ambient";
      this.say(this.linesFor(group, report ? BERTA_REPORT_LINES : BERTA_LINES), group);
      this.scheduleSpeech();
    }, bertaMix(minimum, maximum, Math.random()));
  }

  linesFor(key, fallback) {
    const group = BERTA_TONE_GROUP[key] || key;
    const tones = BERTA_TONES[group];
    const base = (this.personality === "factual" ? tones?.[0] :
      this.personality === "wry" ? tones?.[1] : undefined) ?? fallback;
    const additions = BERTA_EXTRA_LINES[this.personality];
    if (!additions) return base;
    const shared = BERTA_EXPORT_EVENTS.has(key) ? additions.exportFile :
      key === "undo" || key === "automatic" ? additions.reversal : undefined;
    const extra = BERTA_NAVIGATION_EVENTS.has(key) ? additions.navigation : additions[group];
    return [...base, ...(shared || []), ...(extra || [])];
  }

  say(lines = this.linesFor("ambient", BERTA_LINES), group = "ambient") {
    if (!this.speech || !this.cycleTimer || this.target === "clock" || this.spinning || this.motion.matches || this.reaction) return;
    if (["surprise", "pondering", "sad"].includes(this.target)) {
      this.morph("smile");
      this.scheduleIdle();
    }
    this.writeSpeech(lines, undefined, group);
  }

  writeSpeech(lines, finished, event) {
    const user = this.panel._activeUserId;
    let rotation = user ? bertaRotations.get(user) : this.rotation;
    if (!rotation) {
      rotation = { groups: new Map(), last: null };
      if (user) bertaRotations.set(user, rotation);
      else this.rotation = rotation;
    }
    const toneGroup = BERTA_TONE_GROUP[event] || event;
    const shared = this.personality !== "cheeky" && Object.hasOwn(BERTA_TONES, toneGroup);
    const group = this.personality + ":" + (shared ? toneGroup : event);
    const text = nextBertaLine(rotation, group, lines, (de, en) => this.panel._settingsText(de, en));
    if (text === undefined) { finished?.(); return; }
    this.clearTimer("speechTimer");
    let count = 1;
    const type = () => {
      this.speech.textContent = text.slice(0, count++);
      if (count <= text.length) this.scheduleTimer("speechTimer", type, text[count - 2] === " " ? 64 : 34);
      else this.scheduleTimer("speechTimer", () => {
        this.speech.textContent = "";
        if (finished) finished();
        else if (!this.cycleTimer) this.returnToLogo();
      }, 3400);
    };
    type();
  }

  lookAt(event) {
    if (event.pointerType === "touch" || this.target === "clock" || this.angle || !this.visible) return;
    this.lastPointerMove = performance.now();
    this.clearTimer("lookTimer");
    const { left, top, width, height } = this.button.getBoundingClientRect();
    const bounds = this.panel.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const limit = value => Math.max(-1, Math.min(1, value));
    this.setGaze(
      limit((event.clientX - x) / Math.max(x - bounds.left, bounds.right - x, 1)),
      limit((event.clientY - y) / Math.max(y - bounds.top, bounds.bottom - y, 1)),
    );
  }


}

class SteuertagePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._fullDayTimelines = new Set();
    this._personTabsObserver = new ResizeObserver(() => this._syncPersonTabs(true));
    this._timelineAxes = new Set();
    this._timelineResizeObserver = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) this._drawTimelineAxis(target, contentRect.width);
    });
    this.shadowRoot.addEventListener("click", (event) => this._selectTimelineSpan(event));
    this._tab = "calendar";
    this._month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    this._calendarEntityId = null;
    this._activeUserId = null;
    this._calendarSignature = "";
    this._reachabilitySignature = "";
    this._hasReceivedHass = false;
    this._haThemeVariables = new Set();
    this._events = [];
    this._holidayRequestKey = "";
    this._holidayRegionKey = "";
    this._holidayDates = {};
    this._loadedCalendarYear = "";
    this._busy = false;
    this._siteQueue = Promise.resolve();
    this._pendingSiteEdits = 0;
    this._historicalSites = null;
    this._historicalRequest = null;
    this._historicalStatus = "";
    this._message = "";
    this._messageTimer = undefined;
    this._backupNotice = null;
    this._preparedBackup = null;
    this._pendingRestore = null;
    this._backupRestoring = false;
    this._automaticBackups = null;
    this._styles = this.shadowRoot.appendChild(document.createElement("style"));
    this._view = this.shadowRoot.appendChild(document.createElement("div"));
    this._dialogs = new Map();
    this._unsubscribe = undefined;
    this._exportEvents = null;
    this._exportKey = "";
    this._exportUnsubscribe = undefined;
    this._exportYear = new Date().getFullYear();
    this._exportFrom = this._exportYear + "-01-01";
    this._exportTo = this._exportYear + "-12-31";
    this._multiSelectMode = false;
    this._clearDateSelection();
    this._rangeWeekdaySettings = null;
    this._editHistoryByPerson = new Map();
    this._openDisclosures = new Set();
  }

  set hass(hass) {
    const previousWorkdays = this._hass ? [...this._regularWorkdays()].sort().join() : null;
    this._hass = hass;
    this._loadAppearance();
    this._applyHomeAssistantTheme();
    const activeUserId = hass?.user?.id || null;
    const userChanged = activeUserId !== this._activeUserId;
    this._activeUserId = activeUserId;
    const calendars = this._calendarEntities();
    this._updateFrontendNotice(hass, calendars);
    const signature = calendars.map((item) => [
      item.entity_id,
      item.attributes.worklog_person_entity,
      item.attributes.worklog_person_name,
      this._personPicture(item),
      item.attributes.worklog_user_id,
      item.attributes.worklog_homeoffice_enabled,
      item.attributes.worklog_homeoffice_method,
      item.attributes.worklog_homeoffice_signal,
      JSON.stringify(item.attributes.worklog_regular_workdays ?? null),
      JSON.stringify(item.attributes.worklog_homeoffice_years || []),
      item.attributes.worklog_home_zone_entity,
      JSON.stringify(item.attributes.worklog_device_trackers || item.attributes.worklog_device_tracker),
      item.attributes.worklog_legacy_signal,
      (item.attributes.worklog_office_zone_entities || [item.attributes.worklog_office_zone_entity]).join(","),
      JSON.stringify(item.attributes.worklog_office_sites || []),
      item.attributes.worklog_threshold_hours,
      item.attributes.worklog_work_calendar_entity,
      item.attributes.worklog_holiday_country,
      item.attributes.worklog_holiday_subdivision,
    ].join(":")).join("|");
    const reachabilitySignature = JSON.stringify(calendars.map(({ attributes }) => [
      attributes.worklog_computer_reachability,
      attributes.worklog_homeoffice_diagnostics,
      (attributes.worklog_device_trackers?.length ? attributes.worklog_device_trackers :
        [attributes.worklog_device_tracker || attributes.worklog_legacy_signal])
        .map((id) => hass.states[id]?.attributes?.friendly_name),
    ]));
    const reachabilityChanged = reachabilitySignature !== this._reachabilitySignature;
    this._reachabilitySignature = reachabilitySignature;
    const progressSignature = JSON.stringify(calendars.map(({ attributes }) => attributes.worklog_detection_progress));
    const progressChanged = progressSignature !== this._progressSignature;
    this._progressSignature = progressSignature;
    const initial = !this._hasReceivedHass;
    const listChanged = signature !== this._calendarSignature;
    let selectionChanged = false;

    if (userChanged && this._hasReceivedHass) {
      this._setCalendarSelection(this._preferredCalendarEntity(calendars)?.entity_id ?? null);
      selectionChanged = true;
    } else if (this._calendarEntityId && !calendars.some(item => item.entity_id === this._calendarEntityId)) {
      const remaining = this._preferredCalendarEntity(calendars) ?? calendars[0];
      this._setCalendarSelection(remaining?.entity_id ?? null);
      selectionChanged = true;
    } else if (!this._calendarEntityId) {
      const preferred = this._preferredCalendarEntity(calendars);
      if (preferred) {
        this._setCalendarSelection(preferred.entity_id);
        selectionChanged = true;
      }
    }

    this._calendarSignature = signature;
    this._hasReceivedHass = true;
    if (initial || listChanged || selectionChanged) {
      if (!selectionChanged && this._rangeSelectionBounds &&
          previousWorkdays !== [...this._regularWorkdays()].sort().join()) {
        const { from, to } = this._rangeSelectionBounds;
        this._applyFilteredRange(from, to);
      }
      this._render();
    } else if (this._tab === "config" && (reachabilityChanged || progressChanged)) {
      this._updateReachabilityMarkup(calendars);
    }
    if (this._tab === "config" && !initial && !listChanged && !selectionChanged) {
      this._updateConfigurationFeedback(calendars);
    }
    if (this._tab !== "config" && progressChanged && !initial && !listChanged && !selectionChanged) this._updateWorkProgressMarkup();
    if (this._tab === "calendar" && (initial || listChanged || selectionChanged)) {
      this._loadEvents();
    } else if (this._tab === "export" && (listChanged || selectionChanged)) {
      this._loadExportEvents();
    }
  }

  _updateFrontendNotice(hass, calendars) {
    const versions = new Set(calendars
      .filter(({ state }) => !["unavailable", "unknown"].includes(state))
      .map(({ attributes }) => attributes.worklog_backend_version)
      .filter(Boolean));
    this._frontendMismatch = Boolean(hass.connected && FRONTEND_VERSION &&
      versions.size === 1 && !versions.has(FRONTEND_VERSION));
    const notice = this.shadowRoot.querySelector("[data-frontend-update]");
    if (notice) notice.hidden = !this._frontendMismatch;
  }

  _frontendNoticeMarkup() {
    const t = (de, en) => this._settingsText(de, en);
    return "<aside class='frontend-update' data-frontend-update" + (this._frontendMismatch ? "" : " hidden") +
      "><div role='status'><strong>" + t("Steuertage wurde aktualisiert", "Steuertage has been updated") +
      "</strong><p>" + t("Du verwendest noch eine ältere Ansicht. Bitte lade die Seite neu, damit alle Änderungen sichtbar werden.",
        "You are using an older view. Reload the page to see all changes.") +
      "</p></div><button type='button' class='text-button' data-action='reload-frontend'>" +
      t("Seite neu laden", "Reload page") + "</button></aside>";
  }

  _applyHomeAssistantTheme() {
    const tokens = [
      "--primary-color", "--accent-color", "--app-header-background-color", "--lovelace-background", "--primary-background-color",
      "--secondary-background-color", "--card-background-color", "--ha-card-background",
      "--primary-text-color", "--secondary-text-color", "--text-primary-color",
      "--divider-color", "--state-icon-color", "--info-color", "--success-color",
      "--warning-color", "--error-color", "--ha-card-box-shadow", "--ha-card-border-radius",
      "--ha-card-border-width", "--paper-font-body1_-_font-family",
    ];
    const applied = new Map();
    // Read resolved values by name instead of relying on CSSStyleDeclaration
    // enumeration, which can omit inherited variables across HA shadow roots.
    for (
      let element = this.parentElement;
      element;
      element = element.parentElement || element.getRootNode?.().host || null
    ) {
      const computed = getComputedStyle(element);
      for (const name of tokens) {
        if (applied.has(name)) continue;
        const value = computed.getPropertyValue(name).trim();
        if (value) applied.set(name, value);
      }
    }
    const themes = this._hass?.themes || {};
    const selected = this._hass?.selectedTheme || {};
    const themeName = themes.theme || selected.theme;
    const isDark = typeof themes.darkMode === "boolean"
      ? themes.darkMode
      : (selected.dark ?? window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);
    const themeDefinition = themes.themes?.[themeName] || {};
    const { modes, ...common } = themeDefinition;
    for (const [name, value] of Object.entries(common)) {
      if (typeof value === "string") applied.set("--" + name, value);
    }
    for (const [name, value] of Object.entries(modes?.[isDark ? "dark" : "light"] || {})) {
      if (typeof value === "string") applied.set("--" + name, value);
    }
    if (selected.primaryColor) applied.set("--primary-color", selected.primaryColor);
    if (selected.accentColor) applied.set("--accent-color", selected.accentColor);

    const fallback = isDark
      ? { page: "#111318", card: "#1d2027", text: "#f1f3f8", muted: "#aeb4c0", divider: "#373b45" }
      : { page: "#f5f6f8", card: "#ffffff", text: "#202124", muted: "#5f6368", divider: "#dadce0" };
    const value = (name, fallbackValue) => applied.get(name) || fallbackValue;
    applied.set("--steuertage-page-background", value("--lovelace-background", value("--primary-background-color", fallback.page)));
    applied.set("--steuertage-card-background", value("--ha-card-background", value("--card-background-color", fallback.card)));
    applied.set("--steuertage-dialog-base", fallback.card);
    applied.set("--steuertage-text", value("--primary-text-color", fallback.text));
    applied.set("--steuertage-muted", value("--secondary-text-color", fallback.muted));
    applied.set("--steuertage-divider", value("--divider-color", fallback.divider));

    const previousContrast = this._contrastColors;
    this._applyContrast(applied, fallback, isDark);
    for (const name of this._haThemeVariables) {
      if (!applied.has(name)) this.style.removeProperty(name);
    }
    for (const [name, val] of applied) this.style.setProperty(name, val);
    this._haThemeVariables = new Set(applied.keys());
    this.style.colorScheme = isDark ? "dark" : "light";
    if (previousContrast !== this._contrastColors) this._syncEnhancedInk();
  }
  _applyContrast(applied, fallback, isDark) {
    const mode = this._appearance?.mode ?? "standard";
    this.toggleAttribute("data-high-contrast", mode === "high");
    this.toggleAttribute("data-dark-enhanced", isDark && mode === "enhanced");
    const inputs = [
      mode, applied.get("--primary-color"), applied.get("--primary-background-color"),
      applied.get("--steuertage-page-background"), applied.get("--steuertage-card-background"),
      applied.get("--secondary-background-color"), applied.get("--steuertage-muted"),
      fallback.page, fallback.card, fallback.text,
      applied.get("--steuertage-text"), applied.get("--steuertage-divider"),
      applied.get("--app-header-background-color"), applied.get("--card-background-color"),
      applied.get("--info-color"), applied.get("--success-color"), applied.get("--warning-color"), applied.get("--error-color"),
    ];
    const key = JSON.stringify([isDark, inputs, inputs.some(value => value?.includes("var(")) ? [...applied] : null]);
    if (this._contrastColors?.key === key) {
      for (const [name, value] of this._contrastColors.values) applied.set(name, value);
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    let probe;
    const sample = color => {
      if (!color || !CSS.supports("color", color)) return [0, 0, 0, 0];
      if (color.includes("var(")) {
        if (!probe) {
          probe = document.createElement("span");
          probe.hidden = true;
          for (const [name, value] of applied) probe.style.setProperty(name, value);
          this.shadowRoot.append(probe);
        }
        probe.style.color = color;
        color = getComputedStyle(probe).color;
      }
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = "transparent";
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    const resolve = (color, behind) => {
      const [r, g, b, alpha] = sample(color);
      return mixColor(behind, [r, g, b], alpha / 255);
    };
    const rgb = color => "rgb(" + color.map(Math.round).join(", ") + ")";
    const base = resolve(fallback.page, [0, 0, 0]);
    const page = resolve(inputs[3], resolve(inputs[2], base));
    const card = resolve(inputs[4], page);
    const secondary = resolve(inputs[5], card);
    const accent = resolve(inputs[1], resolve(fallback.text, base));
    const black = [0, 0, 0], white = [255, 255, 255];
    const buttonText = contrastRatio(luminance(accent), 0) >= contrastRatio(luminance(accent), 1) ? black : white;
    const values = new Map([["--steuertage-contrast-button-text", rgb(buttonText)]]);
    // A dark mode flag alone does not establish whether the actual surfaces are dark.
    const darkSurface = background => isDark && luminance(background) <= .179;
    const accentOn = background => rgb(readableColor(accent, [background], 4.5, darkSurface(background)));
    if (mode !== "standard" && !(isDark && mode === "enhanced")) {
      const backgrounds = [page, card, secondary];
      values.set("--steuertage-accent-text", rgb(readableColor(accent, backgrounds, 4.5, backgrounds.every(darkSurface))));
    }
    const dialog = resolve(inputs[4], resolve(fallback.card, base));
    if (mode === "high") {
      const primary = resolve(inputs[10], resolve(fallback.text, base));
      const muted = resolve(inputs[6], primary);
      const divider = resolve(inputs[11], card);
      const nativeCard = sample(inputs[4]);
      const nativeControl = sample(inputs[13] || inputs[4]);
      const nativeSecondary = sample(inputs[5]);
      // Keep the tint before compositing: a small theme alpha must not erase the hue.
      const surface = (source, parent, depth) => {
        const [r, g, b, alpha] = source;
        if (alpha) {
          const tint = [r, g, b];
          const coverage = alpha / 255;
          // Flatten a bright glass tint over its dark base without turning it into a light card.
          const minimum = darkSurface(parent) && luminance(tint) > luminance(parent) + .12 ? .22 : .82;
          return mixColor(parent, tint, Math.max(minimum, coverage));
        }
        return mixColor(parent, readableColor(primary, [parent]), depth);
      };
      const main = surface(nativeCard, page, .035);
      const navigation = surface(nativeSecondary, page, .075);
      const header = surface(inputs[12] ? sample(inputs[12]) : nativeCard, page, .02);
      const nested = surface(nativeSecondary, main, .055);
      const control = surface(nativeControl, nested, .08);
      const field = surface(nativeControl, main, .12);
      const day = surface(nativeControl, main, .025);
      const layers = { page, header, navigation, card: main, nested, control, field, day, dialog };
      for (const [layer, color] of Object.entries(layers)) {
        const background = color.map(Math.round);
        const prefix = "--steuertage-high-" + layer;
        values.set(prefix + "-background", rgb(background));
        values.set(prefix + "-text", rgb(readableColor(primary, [background])));
        values.set(prefix + "-muted", rgb(readableColor(muted, [background])));
        values.set(prefix + "-accent", accentOn(background));
        const border = darkSurface(background)
          ? mixColor(background, readableColor(divider, [background], 2), .8)
          : readableColor(divider, [background], 3);
        values.set(prefix + "-divider", rgb(border));
      }
      const semantic = [
        ["office", inputs[14] || "#039be5"], ["home", inputs[15] || "#43a047"],
        ["vacation", inputs[16] || "#fbc02d"], ["error", inputs[17] || "#db4437"],
        ["business", "#943875"], ["tracking", "#8b5cf6"],
      ];
      for (const [name, color] of semantic) {
        const background = resolve(color, day).map(Math.round);
        values.set("--steuertage-high-day-" + name, rgb(readableColor(primary, [background])));
      }
      values.set("--steuertage-high-status-ok", rgb(readableColor(resolve(semantic[1][1], nested), [nested])));
      values.set("--steuertage-high-status-warning", rgb(readableColor(resolve(semantic[3][1], nested), [nested])));
    }
    probe?.remove();
    this._contrastColors = { key, values };
    for (const [name, value] of values) applied.set(name, value);
  }

  _clearEnhancedInk() {
    this.removeAttribute("data-enhanced-ink-ready");
    for (const node of this.shadowRoot.querySelectorAll("[data-enhanced-ink]")) {
      node.removeAttribute("data-enhanced-ink");
      node.style.removeProperty("--steuertage-enhanced-ink");
      if (!node.style.length) node.removeAttribute("style");
    }
  }

  _syncEnhancedInk() {
    this.removeAttribute("data-enhanced-ink-ready");
    if (!this.hasAttribute("data-dark-enhanced")) return;
    const root = this.shadowRoot;
    const nodes = root.querySelectorAll([
      ".eyebrow", ".tabs button.active", ".person-tab[aria-pressed='true']", ".text-button",
      ".restore-progress", ".config-title a", ".config-info-links a", ".config-view .muted a",
      ".weekday.range-weekday.active", ".regular-workday.active",
    ].join(","));
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    const colors = new Map();
    const sample = color => {
      if (!colors.has(color)) {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = "transparent";
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        colors.set(color, [...context.getImageData(0, 0, 1, 1).data]);
      }
      return colors.get(color);
    };
    const backgrounds = new Map();
    const composite = (front, back) => {
      const alpha = front[3] / 255;
      const weight = back[3] / 255 * (1 - alpha);
      const total = alpha + weight;
      if (!total) return [0, 0, 0, 0];
      return [
        ...front.slice(0, 3).map((value, i) => (value * alpha + back[i] * weight) / total),
        total * 255,
      ];
    };
    const backgroundBehind = node => {
      if (!node) return null;
      if (backgrounds.has(node)) return backgrounds.get(node);
      const style = getComputedStyle(node);
      let color = sample(style.backgroundColor);
      if (style.backgroundImage !== "none") {
        // Browsers serialize the uniform dialog fill as a two-stop gradient.
        const uniform = /^linear-gradient\((rgba?\([^)]*\)), \1\)$/.exec(style.backgroundImage);
        color = uniform ? composite(sample(uniform[1]), color) : null;
      }
      if (color && Number(style.opacity) !== 1) color = null;
      if (color && color[3] < 255) {
        const parent = backgroundBehind(node.parentElement || node.getRootNode().host);
        color = parent ? composite(color, parent) : null;
      }
      backgrounds.set(node, color);
      return color;
    };
    const changes = [];
    for (const node of nodes) {
      if (!node.getClientRects().length) continue;
      const background = backgroundBehind(node);
      if (!background) continue;
      const original = sample(getComputedStyle(node).color);
      const backdrop = luminance(background.slice(0, 3));
      const ratio = color => contrastRatio(luminance(composite(color, background).slice(0, 3)), backdrop);
      const originalRatio = ratio(original);
      if (originalRatio >= 4.5) continue;
      const candidate = readableColor(original.slice(0, 3), [background.slice(0, 3)], 4.5, backdrop <= .179);
      if (ratio([...candidate, 255]) > originalRatio) changes.push([node, candidate]);
    }
    this._clearEnhancedInk();
    for (const [node, color] of changes) {
      node.style.setProperty("--steuertage-enhanced-ink", "rgb(" + color.join(", ") + ")");
      node.setAttribute("data-enhanced-ink", "");
    }
    this.setAttribute("data-enhanced-ink-ready", "");
  }

  _loadAppearance() {
    const user = this._hass?.user?.id;
    const connection = this._hass?.connection;
    if (!user || !connection || !(FRONTEND_VERSION || this._panel?.config?.version)) return;
    if (this._appearance?.user === user && this._appearance.connection === connection) return;
    if (this._appearance && this._appearance.user !== user) {
      this._berta?.destroy();
      this._berta = null;
      this._bertaPreview?.resetFace();
      this._bertaPreview = null;
    }
    const state = { user, connection, mode: "standard", berta: "cheeky", pending: true };
    this._appearance = state;
    const update = (result, failed = false) => {
      if (this._appearance !== state) return;
      state.mode = CONTRAST_LEVELS.includes(result?.contrast) ? result.contrast : "standard";
      state.berta = BERTA_PERSONALITIES.includes(result?.berta) ? result.berta : "cheeky";
      state.pending = false;
      state.error = failed;
      this._applyHomeAssistantTheme();
      this._render();
    };
    connection.sendMessagePromise({ type: "steuertage/appearance" }).then(
      result => update(result), () => update(null, true));
  }

  async _setAppearance(mode) {
    const state = this._appearance;
    if (!state || state.pending || state.saving || state.mode === mode || !CONTRAST_LEVELS.includes(mode)) return;
    const previous = state.mode;
    state.mode = mode;
    state.saving = true;
    state.error = false;
    this._applyHomeAssistantTheme();
    this._render();
    try {
      const result = await state.connection.sendMessagePromise({ type: "steuertage/appearance", contrast: mode });
      state.mode = CONTRAST_LEVELS.includes(result?.contrast) ? result.contrast : "standard";
    } catch {
      state.mode = previous;
      state.error = true;
    } finally {
      state.saving = false;
      if (state === this._appearance) {
        this._applyHomeAssistantTheme();
        this._render();
      }
    }
  }

  async _setBertaPersonality(mode) {
    const state = this._appearance;
    if (!state || state.pending || state.bertaSaving || state.berta === mode || !BERTA_PERSONALITIES.includes(mode)) return;
    const previous = state.berta;
    state.berta = mode;
    state.bertaSaving = true;
    state.bertaError = false;
    this._render();
    try {
      const result = await state.connection.sendMessagePromise({ type: "steuertage/appearance", berta: mode });
      if (result?.berta !== mode) throw new Error("Berta preference was not saved");
    } catch {
      state.berta = previous;
      state.bertaError = true;
    } finally {
      state.bertaSaving = false;
      if (state === this._appearance) this._render();
    }
  }

  set narrow(value) {
    this._narrow = value;
    this._render();
  }

  set panel(value) {
    this._panel = value;
    this._loadAppearance();
    this._render();
  }

  _isoDate(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  _calendarEntities() {
    const states = Object.values(this._hass?.states || {});
    const liveByEntry = new Map(states.filter(item => item.entity_id.startsWith("sensor.") &&
      item.state !== "unavailable" && item.attributes.worklog_live_diagnostics)
      .map(item => [item.attributes.worklog_entry_id, item.attributes.worklog_live_diagnostics]));
    return states
      .filter(item => item.entity_id.startsWith("calendar.") && item.attributes.worklog_person_entity)
      .map(item => {
        const live = liveByEntry.get(item.attributes.worklog_entry_id);
        return live ? { ...item, attributes: { ...item.attributes, ...live } } : item;
      })
      .sort((a, b) =>
        (a.attributes.worklog_person_name || a.entity_id).localeCompare(
          b.attributes.worklog_person_name || b.entity_id,
          this._hass?.locale?.language || "de-DE"
        )
      );
  }

  _preferredCalendarEntity(calendars = this._calendarEntities()) {
    return calendars.find((item) => item.attributes.worklog_user_id &&
      item.attributes.worklog_user_id === this._activeUserId) ||
      (calendars.length === 1 ? calendars[0] : undefined);
  }

  _calendarEntity() {
    const calendars = this._calendarEntities();
    return calendars.find((item) => item.entity_id === this._calendarEntityId) ||
      this._preferredCalendarEntity(calendars);
  }

  _setCalendarSelection(id) {
    if (this._calendarEntityId !== id) this._bertaViewScope = Symbol();
    this._pendingExportPerson = null;
    this._calendarEntityId = id;
    this._calendarRequest = null;
    this._loadedCalendarYear = "";
    this._events = [];
    this._calendarYearTotals = null;
    this._exportRequest = null;
    this._exportKey = "";
    this._exportEvents = null;
    this._refreshingExport = false;
    this._historicalSites = null;
    this._historicalRequest = null;
    this._historicalStatus = "";
    this._clearDateSelection();
  }

  _personTabsMarkup(calendars) {
    if (calendars.length < 2) return "";
    const preferred = this._preferredCalendarEntity(calendars);
    const locale = this._hass?.locale?.language || "de-DE";
    const ordered = [...calendars].sort((a, b) => {
      if (a === preferred) return -1;
      if (b === preferred) return 1;
      return this._calendarLabel(a).localeCompare(this._calendarLabel(b), locale);
    });
    const label = this._settingsText("Person auswählen", "Select person");
    const arrow = (direction, text, glyph) => "<button type='button' class='person-tabs-arrow' data-person-scroll='" +
      direction + "' aria-label='" + text + "'>" + glyph + "</button>";
    return "<div class='person-navigation'>" +
      arrow("left", this._settingsText("Weitere Personen links", "More people to the left"), "‹") +
      "<div class='person-tabs' role='group' aria-label='" + label + "'>" + ordered.map(item =>
      "<button type='button' class='person-tab' data-calendar='" + item.entity_id + "' aria-pressed='" +
      (item.entity_id === this._calendarEntityId) + "'" +
      (item.entity_id === this._pendingExportPerson ? " aria-busy='true'" : "") +
      ">" + this._escape(this._calendarLabel(item)) + "</button>"
    ).join("") + "</div>" +
      arrow("right", this._settingsText("Weitere Personen rechts", "More people to the right"), "›") +
      "</div>";
  }

  _syncPersonTabs(reveal = false) {
    const navigation = this._personNavigation;
    if (!navigation) return;
    const tabs = navigation.querySelector(".person-tabs");
    navigation.toggleAttribute("data-overflow", tabs.scrollWidth > navigation.clientWidth + 1);
    if (reveal) {
      const active = tabs.querySelector("[aria-pressed='true']")?.getBoundingClientRect();
      const bounds = tabs.getBoundingClientRect();
      if (active && (active.left < bounds.left || active.right > bounds.right)) {
        const offset = active.left < bounds.left || active.width > tabs.clientWidth
          ? active.left - bounds.left : active.right - bounds.right;
        tabs.scrollBy({ left: offset, behavior: "instant" });
      }
    }
    navigation.toggleAttribute("data-scroll-left", tabs.scrollLeft > 1);
    navigation.toggleAttribute("data-scroll-right", tabs.scrollLeft < tabs.scrollWidth - tabs.clientWidth - 1);
  }

  _viewHeader(eyebrow, title, description = "", detail = "") {
    return "<header class='view-header'><div><span class='eyebrow'>" + this._escape(eyebrow) +
      "</span><h2>" + this._escape(title) + "</h2>" +
      (description ? "<p>" + this._escape(description) + "</p>" : "") + "</div>" + detail + "</header>";
  }

  _homeOfficeEnabled(calendar = this._calendarEntity()) {
    const value = calendar?.attributes?.worklog_homeoffice_enabled;
    return value !== false && value !== "false";
  }

  _calendarLabel(calendar) {
    return calendar.attributes.worklog_person_name ||
      calendar.attributes.friendly_name ||
      calendar.entity_id;
  }

  _holidayRegion() {
    const attrs = this._calendarEntity()?.attributes;
    const country = attrs?.worklog_holiday_country;
    const subdivision = attrs?.worklog_holiday_subdivision || "";
    return country ? { country, subdivision, key: country + ":" + subdivision } : null;
  }

  async _loadHolidays() {
    const region = this._holidayRegion();
    const connection = this._hass?.connection;
    if (!region || !connection) {
      this._holidayRequestKey = "";
      return;
    }
    const year = this._month.getFullYear();
    const key = region.key + ":" + year;
    if (key === this._holidayRequestKey) return;
    this._holidayRequestKey = key;
    try {
      const dates = await connection.sendMessagePromise({
        type: "steuertage/holidays", country: region.country, subdivision: region.subdivision, year,
      });
      if (this._holidayRequestKey !== key) return;
      this._holidayRegionKey = region.key;
      this._holidayDates = dates;
      if (this._tab === "calendar") this._render({ preserveEditorPosition: true });
    } catch {
      if (this._holidayRequestKey === key) this._holidayRequestKey = "";
    }
  }

  async _loadEvents({ refresh = false } = {}) {
    this._loadHolidays();
    const entityId = this._calendarEntity()?.entity_id;
    const year = this._month.getFullYear();
    const yearKey = entityId + ":" + year;
    const sameYear = this._loadedCalendarYear === yearKey;
    if (entityId && (!this._hass?.connection || (sameYear && !refresh))) return;

    // Keep the current calendar visible until the refreshed subscription responds.
    const keepEvents = refresh && sameYear;
    const request = Symbol();
    this._calendarRequest = request;
    const unsubscribe = this._unsubscribe;
    this._unsubscribe = undefined;
    this._loadedCalendarYear = entityId ? yearKey : "";
    if (!keepEvents) {
      this._events = [];
      this._calendarYearTotals = null;
      this._render();
    }

    try {
      await unsubscribe?.();
      if (!entityId || this._calendarRequest !== request) return;

      // One subscription covers the tax year and the spillover cells of its calendar grids.
      const start = new Date(year, 0, -5);
      const end = new Date(year + 1, 0, 42);
      const nextUnsubscribe = await this._hass.connection.subscribeMessage(
        (message) => {
          if (this._calendarRequest !== request || this._calendarEntityId !== entityId) return;
          this._events = Array.isArray(message?.events)
            ? message.events
            : Array.isArray(message?.event?.events)
              ? message.event.events
              : [];
          this._calendarYearTotals = { entityId, year, totals: this._monthStats(String(year) + "-") };
          if (!this._pendingSiteEdits) this._render({ preserveEditorPosition: keepEvents });
        },
        {
          type: "calendar/event/subscribe",
          entity_id: entityId,
          start: start.toISOString(),
          end: end.toISOString(),
        }
      );
      if (this._calendarRequest === request) this._unsubscribe = nextUnsubscribe;
      else await nextUnsubscribe();
    } catch (error) {
      if (this._calendarRequest !== request) return;
      this._loadedCalendarYear = "";
      this._message = "Der Kalender konnte nicht geladen werden.";
      this._render({ preserveEditorPosition: keepEvents });
    }
  }

  _type(event) {
    const summary = (event?.summary || "").toLowerCase();
    if (summary.includes("büro- und") || summary.includes("arbeitsstätte + homeoffice") || summary.includes("arbeit vor ort + homeoffice")) {
      const primary = (event?.description || "").match(/STEUERTAGE_PRIMARY:(office|home_office)/);
      return primary?.[1] || "office";
    }
    if (summary.includes("homeoffice")) return "home_office";
    if (summary.includes("bürotag") || summary.includes("arbeitsstätte") || summary.includes("arbeit vor ort")) return "office";
    if (summary.includes("dienstreise")) return "business_trip";
    if (summary.includes("urlaub")) return "vacation";
    if (summary.includes("krankheit")) return "sick_leave";
    if (summary.includes("prüfen")) return "needs_review";
    if (summary.includes("erkennung läuft")) return "tracking";
    if (summary.includes("arbeitstag")) return "no_work";
    return "";
  }

  _isMixedEvent(event) {
    return Boolean(event) && (
      (event.description || "").includes("STEUERTAGE_MIXED:true") ||
      /büro- und|arbeit vor ort \+ homeoffice/i.test(event.summary || "")
    );
  }

  _formatDate(value, options = { dateStyle: "medium" }) {
    if (!value) return "";
    const date = new Date(value.slice(0, 10) + "T12:00:00");
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(this._hass?.locale?.language || "de-DE", options).format(date);
  }

  _label(type) {
    return ({
      no_work: "Kein Arbeitstag",
      tracking: "Erkennung läuft",
      home_office: "Homeoffice-Tag",
      office: "Arbeitsstätte",
      office_and_home_office: "Arbeitsstätte + Homeoffice",
      needs_review: "Bitte prüfen",
      business_trip: "Dienstreise",
      vacation: "Urlaub",
      sick_leave: "Krankheit",
    })[type] || "Noch kein Eintrag";
  }

  _eventForDay(day) {
    if (!day) return undefined;
    return this._events.find((event) => (event.start || "").slice(0, 10) === day);
  }

  _officeSites() {
    return [...(this._calendarEntity()?.attributes?.worklog_office_sites || [])]
      .filter((site) => site?.id && Number.isInteger(site.number))
      .sort((a, b) => a.number - b.number);
  }

  _siteIds(event) {
    const marker = (event?.description || "").match(/(?:^|\n)STEUERTAGE_SITES:(\[[^\n]*\])/);
    if (!marker) return [];
    try { const ids = JSON.parse(marker[1]); return Array.isArray(ids) ? ids : []; }
    catch { return []; }
  }

  _orderedSites(ids, extraSite) {
    const sites = new Map(this._officeSites().map((site) => [site.id, site]));
    if (extraSite) sites.set(extraSite.id, extraSite);
    return [...new Set(ids)].map((id) => sites.get(id) || { id, name: id + " (historisch)" })
      .sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.id.localeCompare(b.id));
  }

  _siteNumber(site) {
    return Number.isInteger(site.number) ? "<span class='office-site-number'>" + site.number + "</span>" : "";
  }

  _siteNames(ids, { markup = false, extraSite, includeNumbers = true } = {}) {
    return this._orderedSites(ids, extraSite).map((site) => markup
      ? "<span class='office-site-label'>" + this._siteNumber(site) + "<span>" + this._escape(site.name) + "</span></span>"
      : site.name + (includeNumbers && Number.isInteger(site.number) ? " (" + site.number + ")" : ""));
  }

  _siteChangeMarkup(entry) {
    const oldIds = entry.old_office_site_ids;
    const newIds = entry.new_office_site_ids;
    if (!Array.isArray(oldIds) || !Array.isArray(newIds) || oldIds.join(",") === newIds.join(",")) return "";
    const options = { markup: true, extraSite: entry.deleted_office_site };
    return " · Standorte " + (this._siteNames(oldIds, options).join(", ") || "Nicht zugeordnet") +
      " → " + (this._siteNames(newIds, options).join(", ") || "Nicht zugeordnet");
  }

  _siteBreakdown(rows) {
    const groups = new Map();
    const add = (ids) => {
      const sortedIds = [...new Set(ids)].sort();
      const key = JSON.stringify(sortedIds);
      if (!groups.has(key)) groups.set(key, { ids: sortedIds, days: 0 });
      return groups.get(key);
    };
    this._officeSites().filter((site) => site.active).forEach((site) => add([site.id]));
    for (const row of rows) {
      if (row.type === "office") add(row.officeSiteIds).days++;
    }
    return [...groups.values()];
  }

  _relevantSiteCount(groups) {
    return new Set(groups.flatMap(({ ids }) => ids)).size;
  }

  _historicalSitesMarkup() {
    const person = this._calendarEntity()?.attributes?.worklog_person_entity;
    const data = this._historicalSites?.person === person ? this._historicalSites : null;
    if (!this._hass.user?.is_admin || !data?.sites.length) return "";
    return "<details class='data-disclosure' data-disclosure-id='historical-sites' " +
      (this._openDisclosures.has("historical-sites") ? "open" : "") +
      "><summary><span>Historische Arbeitsstandorte</span><small>" + data.sites.length + "</small></summary>" +
      "<div class='disclosure-content'><div class='table-wrap'><table><thead><tr><th>Arbeitsstandort</th>" +
      "<th>Tage über alle Steuerjahre</th><th></th></tr></thead><tbody>" +
      data.sites.map((site) => "<tr><td>" + this._siteNumber(site) + " " + this._escape(site.name) +
        "</td><td>" + site.days + "</td><td><button type='button' class='export-button site-delete' data-delete-site='" +
        this._escape(site.id).replaceAll("'", "&#39;") + "' aria-label='Arbeitsstandort löschen' title='Arbeitsstandort löschen'>" +
        "<ha-icon icon='mdi:trash-can-outline' aria-hidden='true'></ha-icon></button></td></tr>").join("") +
      "</tbody></table></div></div></details>";
  }

  async _requestHistoricalSites(person) {
    const result = await this._hass.connection.sendMessagePromise({
      type: "steuertage/historical_office_sites", person_entity: person,
    });
    return { person, ...result };
  }

  async _loadHistoricalSites() {
    const person = this._calendarEntity()?.attributes?.worklog_person_entity;
    if (!person || !this._hass.user?.is_admin || this._historicalSites?.person === person || this._historicalRequest?.person === person) return;
    const request = { person, user: this._activeUserId };
    this._historicalRequest = request;
    try {
      const result = await this._requestHistoricalSites(person);
      if (this._historicalRequest !== request || this._activeUserId !== request.user) return;
      this._historicalSites = result;
      if (this._tab === "export") this._render();
    } catch {
      if (this._historicalRequest === request && this._tab === "export") {
        this._historicalStatus = "Historische Arbeitsstandorte konnten nicht geladen werden.";
        this._render();
      }
    } finally {
      if (this._historicalRequest === request) this._historicalRequest = null;
    }
  }

  async _deleteHistoricalSite(siteId) {
    const data = this._historicalSites;
    const calendar = this._calendarEntity();
    const site = data?.sites.find((item) => item.id === siteId);
    if (this._deletingSite || !site || data.person !== calendar?.attributes?.worklog_person_entity) return;
    if (!window.confirm("Arbeitsstandort „" + site.name + "“ endgültig löschen?\n\nBetroffene Arbeitstage: " +
      site.days + ". Die Arbeitstage und ihre Tagestypen bleiben erhalten.")) return;
    const feedback = this._bertaFeedbackForView();
    this._deletingSite = true;
    this.shadowRoot.querySelectorAll("[data-download]").forEach((button) => { button.disabled = true; });
    try {
      const result = await this._hass.connection.sendMessagePromise({
        type: "steuertage/historical_office_sites", person_entity: data.person,
        site_id: site.id, confirmed_days: site.days,
      });
      const history = this._editHistoryByPerson.get(data.person);
      if (history) {
        const retainsValidSites = ({ days }) => days.every(({ beforeSites, afterSites }) =>
          !beforeSites?.includes(site.id) && !afterSites?.includes(site.id));
        history.undo = history.undo.filter(retainsValidSites);
        history.redo = history.redo.filter(retainsValidSites);
      }
      if (this._calendarEntity()?.attributes?.worklog_person_entity !== data.person) return;
      this._historicalSites = { person: data.person, ...result };
      this._historicalStatus = "Arbeitsstandort gelöscht.";
      feedback("site");
      if (this._tab !== "calendar") this._loadedCalendarYear = "";
      this._exportKey = "";
      if (this._tab === "calendar") await this._loadEvents({ refresh: true });
      else if (this._tab === "export") await this._loadExportEvents({ keepEvents: true });
    } catch (error) {
      if (this._calendarEntity()?.attributes?.worklog_person_entity !== data.person) return;
      this._historicalStatus = error?.message || "Der Arbeitsstandort konnte nicht gelöscht werden.";
      feedback("error", "error");
      this._historicalSites = null;
      await this._loadHistoricalSites();
    } finally {
      this._deletingSite = false;
      if (this._calendarEntity()?.attributes?.worklog_person_entity === data.person) this._render();
    }
  }

  _changeHistory(event) {
    const marker = "STEUERTAGE_HISTORY:";
    const description = event?.description || "";
    const index = description.indexOf(marker);
    if (index < 0) return [];
    try {
      const history = JSON.parse(description.slice(index + marker.length));
      return Array.isArray(history) ? history : [];
    } catch (error) {
      return [];
    }
  }

  _editHistoryForCurrentPerson() {
    const person = this._calendarEntity()?.attributes?.worklog_person_entity || "unbekannt";
    if (!this._editHistoryByPerson.has(person)) {
      this._editHistoryByPerson.set(person, { undo: [], redo: [] });
    }
    return this._editHistoryByPerson.get(person);
  }

  _isManualWorkday(event, type = this._type(event)) {
    return Boolean(event?.description?.includes("Manuell geändert zu:")) &&
      ["office", "home_office", "business_trip", "office_and_home_office"].includes(type);
  }

  _manualOverrideForDate(date) {
    const event = this._eventForDay(date);
    const description = event?.description || "";
    if (!description.includes("Manuell geändert")) return "automatic";
    const latest = this._changeHistory(event).at(-1);
    const knownTypes = new Set([
      "no_work", "tracking", "home_office", "office", "office_and_home_office",
      "needs_review", "business_trip", "vacation", "sick_leave",
    ]);
    if (knownTypes.has(latest?.new_value)) return latest.new_value;
    if (/Manuell geändert zu: Arbeitsstätte \+ Homeoffice/i.test(description)) {
      return "office_and_home_office";
    }
    return this._type(event) || "automatic";
  }

  async _applyEditHistory(direction) {
    if (this._busy || this._pendingSiteEdits) return;
    const calendar = this._calendarEntity();
    const personEntity = calendar?.attributes?.worklog_person_entity;
    const history = this._editHistoryForCurrentPerson();
    const source = direction === "undo" ? history.undo : history.redo;
    const target = direction === "undo" ? history.redo : history.undo;
    const operation = source.at(-1);
    if (!personEntity || !operation) return;

    const feedback = this._bertaFeedbackForView();
    this._beginCalendarEdit(direction === "undo" ? "Mache Änderung rückgängig …" : "Wiederhole Änderung …");
    let message;
    try {
      for (const day of operation.days) {
        await this._hass.callService("steuertage", "set_day_override", {
          person_entity: personEntity,
          date: day.date,
          day_type: direction === "undo" ? day.before : day.after,
          office_site_ids: direction === "undo" ? day.beforeSites : day.afterSites,
        });
      }
      source.pop();
      target.push(operation);
      this._historicalSites = null;
      message = direction === "undo" ? "Änderung rückgängig gemacht." : "Änderung wiederhergestellt.";
      feedback(direction);
    } catch (error) {
      message = "Die Aktion konnte nicht vollständig ausgeführt werden. Du kannst es erneut versuchen.";
      feedback("error", "error");
    } finally {
      await this._loadEvents({ refresh: true });
      this._finishCalendarEdit(message);
    }
  }

  _queueSiteEdit({ personEntity, siteId, days }) {
    if (!personEntity) return;
    const editHistory = this._editHistoryForCurrentPerson();
    const feedback = this._bertaFeedbackForView();
    this._pendingSiteEdits++;
    this._siteQueue = this._siteQueue.catch(() => {}).then(async () => {
      try {
        const changed = await this._hass.connection.sendMessagePromise({
          type: "steuertage/toggle_office_site", person_entity: personEntity, site_id: siteId, dates: days,
        });
        if (changed.length) {
          this._siteEditChanged = true;
          editHistory.undo.push({ days: changed });
          if (editHistory.undo.length > 50) editHistory.undo.shift();
          editHistory.redo = [];
          this._historicalSites = null;
        }
      } catch (error) {
        this._siteEditError = error?.message || "Arbeitsstandort konnte nicht gespeichert werden.";
      } finally {
        if (--this._pendingSiteEdits === 0) {
          const error = this._siteEditError;
          const changed = this._siteEditChanged;
          const message = error || "Arbeitsstandorte gespeichert.";
          this._siteEditError = "";
          this._siteEditChanged = false;
          if (this._tab === "calendar") await this._loadEvents({ refresh: true });
          else if (this._tab === "export") {
            this._exportKey = "";
            await this._loadExportEvents({ keepEvents: true });
          }
          if (this._calendarEntity()?.attributes?.worklog_person_entity === personEntity) {
            this._showMessage(message, { preserveEditorPosition: true });
            if (error) feedback("error", "error");
            else if (changed) feedback("site");
          }
        }
      }
    });
  }

  _monthStats(prefix = this._isoDate(this._month).slice(0, 7)) {
    const days = new Map();
    this._events.forEach((event) => {
      const date = (event.start || "").slice(0, 10);
      if (!date.startsWith(prefix)) return;
      const type = this._type(event);
      if (!type) return;
      if (!days.has(date)) days.set(date, new Set());
      days.get(date).add(type);
      if (this._isMixedEvent(event)) days.get(date).add("mixed_day");
    });
    const entries = [...days.values()];
    const workTypes = new Set(["office", "home_office", "business_trip"]);
    return {
      workdays: entries.filter((types) => [...types].some((type) => workTypes.has(type))).length,
      office: entries.filter((types) => types.has("office")).length,
      homeOffice: entries.filter((types) => types.has("home_office")).length,
      mixed: entries.filter((types) => types.has("mixed_day")).length,
      businessTrips: entries.filter((types) => types.has("business_trip")).length,
      vacation: entries.filter((types) => types.has("vacation")).length,
      sick: entries.filter((types) => types.has("sick_leave")).length,
    };
  }

  _regularWorkdays(calendar = this._calendarEntity()) {
    const days = calendar?.attributes?.worklog_regular_workdays;
    // Configuration starts on Monday; Date.getDay() starts on Sunday.
    return new Set(Array.isArray(days)
      ? days.filter((day) => /^[0-6]$/.test(day)).map((day) => (Number(day) + 1) % 7)
      : [1, 2, 3, 4, 5, 6, 0]);
  }

  _rangeWeekdays() {
    const calendar = this._calendarEntity();
    const defaults = this._regularWorkdays(calendar);
    const key = JSON.stringify([calendar?.entity_id, [...defaults].sort()]);
    if (this._rangeWeekdaySettings?.key !== key) {
      this._rangeWeekdaySettings = { key, days: defaults };
    }
    return this._rangeWeekdaySettings.days;
  }

  _setRangeWeekdays(days) {
    this._rangeWeekdays();
    const selected = new Set(days);
    this._rangeWeekdaySettings.days = selected;
    this.shadowRoot?.querySelectorAll(".day[data-weekday]").forEach((cell) => {
      cell.classList.toggle("weekday-filtered", !selected.has(Number(cell.dataset.weekday)));
    });
    if (!this._rangeSelectionBounds && this._selectedDates.size < 2 && !this._filteredMultiDates?.size) {
      this.shadowRoot?.querySelectorAll("[data-range-weekday]").forEach((button) => {
        const active = selected.has(Number(button.dataset.rangeWeekday));
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      });
      return;
    }
    if (this._rangeSelectionBounds) {
      const { from, to } = this._rangeSelectionBounds;
      this._applyFilteredRange(from, to);
    } else if (this._multiSelectMode || this._selectedDates.size > 1) {
      const candidates = new Set([...this._selectedDates, ...this._filteredMultiDates]);
      const visibleDates = new Set();
      this._filteredMultiDates.clear();
      for (const date of candidates) {
        if (selected.has(new Date(date + "T12:00:00").getDay())) {
          visibleDates.add(date);
        } else if (this._multiSelectMode) {
          this._filteredMultiDates.add(date);
        }
      }
      this._setDateSelection(visibleDates, this._selected);
    }
    this._render();
  }

  _flashWeekdayColumn(day) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const grid = this.shadowRoot.querySelector(".calendar-view .grid");
    if (!grid) return;
    grid.querySelector(".weekday-column-flash")?.remove();
    const overlay = document.createElement("span");
    overlay.className = "weekday-column-flash";
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.gridColumn = ((day + 6) % 7 + 1) + " / span 1";
    grid.append(overlay);
    overlay.animate([{ opacity: 0, easing: "ease-out" }, { opacity: 1, offset: 0.3, easing: "ease-in-out" }, { opacity: 0 }], {
      duration: 1100,
    }).finished.then(() => overlay.remove(), () => overlay.remove());
  }

  _setDateSelection(dates, target, range = null) {
    const ordered = [...dates].sort();
    this._selectedDates = dates;
    this._selected = dates.has(target) ? target : ordered.at(-1) ?? null;
    this._rangeAnchorDate = range?.from ?? this._selected;
    this._rangeSelectionBounds = range;
    this._selectionMode = range ? "range" : dates.size > 1 ? "multiple" : "single";
    this._correctionFrom = range ? (range.from < range.to ? range.from : range.to) : ordered[0] ?? "";
    this._correctionTo = range ? (range.from > range.to ? range.from : range.to) : ordered.at(-1) ?? "";
  }

  _selectDate(date, toggle = this._multiSelectMode) {
    const dates = toggle ? new Set(this._selectedDates) : new Set();
    this._filteredMultiDates.delete(date);
    if (dates.has(date)) dates.delete(date);
    else dates.add(date);
    this._setDateSelection(dates, date);
  }

  _applyFilteredRange(from, to, { baseDates = null, filteredDates = this._filteredMultiDates, remove = false } = {}) {
    const start = new Date((from < to ? from : to) + "T12:00:00");
    const end = new Date((from > to ? from : to) + "T12:00:00");
    const weekdays = this._rangeWeekdays();
    const dates = new Set(baseDates);
    const hiddenDates = new Set(filteredDates);
    for (let cursor = new Date(start), limit = 0; cursor <= end && limit < 366; cursor.setDate(cursor.getDate() + 1), limit++) {
      const date = this._isoDate(cursor);
      const included = weekdays.has(cursor.getDay());
      if (remove) {
        hiddenDates.delete(date);
        if (included) dates.delete(date);
      } else if (included) {
        dates.add(date);
        hiddenDates.delete(date);
      } else if (baseDates && !dates.has(date)) {
        hiddenDates.add(date);
      }
    }
    if (baseDates) this._filteredMultiDates = hiddenDates;
    this._setDateSelection(dates, to, baseDates ? null : { from, to });
  }

  _mobileMultiSelectLabel(count) {
    if (!this._multiSelectMode) return this._settingsText("Mehrfachauswahl", "Multiple selection");
    return count >= 2 ? this._settingsText("Mehrfachauswahl aufheben", "Clear selection")
      : this._settingsText("Mehrfachauswahl aktiv", "Multiple selection on");
  }

  _desktopMultiSelectLabel() {
    return this._multiSelectMode ? "Mehrfachauswahl beenden" : "Mehrfachauswahl aktivieren";
  }

  _selectionTitle(dates) {
    const ordered = [...dates].sort();
    const numericDate = (date) => this._formatDate(date, {
      day: "2-digit", month: "2-digit", year: "numeric",
    });
    if (ordered.length === 1) return numericDate(ordered[0]);

    // ISO dates represent calendar days. UTC keeps adjacent days 24 hours apart across DST changes.
    const consecutive = ordered.length > 1 && ordered.every((date, index) =>
      index === 0 || Date.parse(date) - Date.parse(ordered[index - 1]) === 86_400_000);
    if (consecutive) {
      return numericDate(ordered[0]) + this._settingsText(" bis ", " to ") + numericDate(ordered.at(-1));
    }
    return this._settingsText(ordered.length + " ausgewählte Tage", ordered.length + " selected days");
  }

  _selectionStatusMarkup(dates, event = this._eventForDay(this._selected)) {
    if (dates.size !== 1) return "";
    const progress = this._calendarEntity()?.attributes?.worklog_detection_progress;
    const manual = (event?.description || "").includes("Manuell geändert zu:");
    if (!manual && !progress?.manual && progress?.threshold && progress.date === this._selected &&
        [progress.office, progress.home].some(area => this._isWorkProgressRunning(area))) {
      return this._workProgressRunningStatus();
    }
    const type = this._type(event);
    const label = type && type !== "tracking" ? this._label(type) : this._settingsText("Noch kein Eintrag", "No entry yet");
    return this._escape(label +
      (this._isMixedEvent(event) ? " · Mischtag" : "") +
      (this._requiresReachabilityReview(event) ? this._settingsText(" · Bitte prüfen", " · Review required") : ""));
  }

  _updateVisibleDateSelection(dates) {
    this.shadowRoot.querySelectorAll("[data-date]").forEach((cell) => {
      const selected = dates.has(cell.dataset.date);
      cell.classList.toggle("range-selected", selected);
      cell.classList.toggle("selected", cell.dataset.date === this._selected);
    });
    const multiButton = this.shadowRoot.querySelector("[data-action='multi-select']");
    if (multiButton) {
      multiButton.setAttribute("aria-pressed", String(this._multiSelectMode));
      multiButton.textContent = this._desktopMultiSelectLabel();
    }
    const clearButton = this.shadowRoot.querySelector("[data-action='clear-selection']");
    if (clearButton) clearButton.hidden = dates.size < 2;
    const mobileButton = this.shadowRoot.querySelector("[data-action='mobile-multi-select']");
    if (mobileButton) {
      mobileButton.setAttribute("aria-pressed", String(this._multiSelectMode));
      mobileButton.querySelector(".mobile-multi-label").textContent = this._mobileMultiSelectLabel(dates.size);
    }
    const mobileCount = this.shadowRoot.querySelector(".mobile-range-count");
    if (mobileCount) {
      mobileCount.hidden = dates.size === 0;
      mobileCount.textContent = " (" + dates.size + ")";
    }
    const title = this.shadowRoot.querySelector(".selection-card-header h3");
    if (title) title.textContent = this._selectionTitle(dates);
    this._updateWorkProgressMarkup();
    this.shadowRoot.querySelectorAll(".range-filter-count").forEach((filterCount) => {
      filterCount.textContent = dates.size + (dates.size === 1 ? " Tag ausgewählt" : " Tage ausgewählt");
    });
  }


  _clearDateSelection() {
    this._filteredMultiDates = new Set();
    this._setDateSelection(new Set(), null);
  }

  _updateCalendarEditMessage() {
    const status = this.shadowRoot.querySelector(".selection-card .message");
    if (!status) return;
    status.textContent = this._message;
    status.hidden = !this._message;
  }

  _beginCalendarEdit(message) {
    if (this._messageTimer) clearTimeout(this._messageTimer);
    this._messageTimer = undefined;
    this._busy = true;
    this._message = message;
    this._updateCalendarEditMessage();
    this.shadowRoot.querySelectorAll("[data-type], .history-button").forEach((button) => {
      button.setAttribute("aria-disabled", "true");
    });
  }

  _finishCalendarEdit(message) {
    this._busy = false;
    this._showMessage(message, { preserveEditorPosition: true });
  }

  _showMessage(message, { preserveEditorPosition = false } = {}) {
    if (this._messageTimer) clearTimeout(this._messageTimer);
    this._message = message;
    this._render({ preserveEditorPosition });
    this._messageTimer = setTimeout(() => {
      this._message = "";
      this._messageTimer = undefined;
      if (preserveEditorPosition) this._updateCalendarEditMessage();
      else this._render();
    }, 3000);
  }

  _escape(value) {
    return String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
  }


  _configuredHomeofficeMethod(calendar) {
    const a = calendar.attributes;
    if (!this._homeOfficeEnabled(calendar)) return "disabled";
    if (a.worklog_homeoffice_method) return a.worklog_homeoffice_method;
    // Accept calendars from older integration versions during a frontend reload.
    const computer = a.worklog_device_trackers?.length || a.worklog_device_tracker;
    if (a.worklog_homeoffice_signal) return computer ? "combined" : "signal";
    return a.worklog_legacy_signal && !computer ? "legacy" : "reachability";
  }

  _configuredComputers(calendar) {
    const a = calendar.attributes;
    return a.worklog_device_trackers?.length ? a.worklog_device_trackers
      : a.worklog_device_tracker ? [a.worklog_device_tracker] : [];
  }

  _configIssues(calendar, calendars) {
    const a = calendar.attributes;
    const states = this._hass.states;
    const issues = new Map();
    const add = (code, severity) => issues.set(code, { code, severity });
    const unavailable = entity => entity && ["unknown", "unavailable"].includes(entity.state);
    const check = (id, kind, ...domains) => {
      if (!id) add(kind + "_unset", "warning");
      else if (!states[id]) add(kind + "_missing", "error");
      else if (domains.length && !domains.includes(id.split(".")[0])) add(kind + "_invalid", "error");
      else return states[id];
      return null;
    };
    const method = this._configuredHomeofficeMethod(calendar);
    const usesHomeZone = method !== "disabled" && method !== "legacy";
    const usesComputer = method === "reachability" || method === "combined";
    const usesWorkStatus = ["signal", "combined", "legacy"].includes(method);
    const offices = a.worklog_office_zone_entities || (a.worklog_office_zone_entity ? [a.worklog_office_zone_entity] : []);
    const person = check(a.worklog_person_entity, "person", "person");
    const needsLocation = usesHomeZone || offices.length > 0;
    const trackerMissing = needsLocation && person && Array.isArray(person.attributes?.device_trackers) &&
      person.attributes.device_trackers.length === 0;
    if (trackerMissing) add("tracker_missing", "warning");
    else if (needsLocation && unavailable(person)) add("location_unavailable", "info");

    const zones = offices.map(zone => check(zone, "office", "zone"));
    if (usesHomeZone) zones.push(check(a.worklog_home_zone_entity, "home_zone", "zone"));
    if (person && !trackerMissing && zones.some(unavailable)) add("location_unavailable", "info");

    if (usesComputer) {
      const computers = this._configuredComputers(calendar);
      if (!computers.length) add("computer_unset", "warning");
      const existing = computers.map(id => check(id, "computer", "device_tracker", "binary_sensor")).filter(Boolean);
      const signal = a.worklog_homeoffice_diagnostics?.inputs?.computer;
      const diagnostic = a.worklog_computer_reachability;
      if (existing.length && (signal?.state === null || diagnostic?.status === "unavailable" ||
          (!signal && !diagnostic && existing.every(unavailable)))) {
        add("computer_unavailable", "info");
      }
    }

    if (usesWorkStatus) {
      const entity = method === "legacy" ? check(a.worklog_legacy_signal, "work_status", "binary_sensor")
        : check(a.worklog_homeoffice_signal, "work_status", "binary_sensor", "input_boolean", "switch", "light");
      if (entity && !["on", "off"].includes(entity.state)) add("work_status_unavailable", "info");
    }

    const assignedDevices = profile => {
      const mode = this._configuredHomeofficeMethod(profile);
      if (mode === "legacy") return [profile.attributes.worklog_legacy_signal].filter(Boolean);
      return mode === "reachability" || mode === "combined" ? this._configuredComputers(profile) : [];
    };
    const devices = assignedDevices(calendar);
    if (devices.length && calendars.some(other => other.entity_id !== calendar.entity_id &&
        assignedDevices(other).some(id => devices.includes(id)))) {
      add(method === "legacy" ? "legacy_signal_shared" : "computer_shared", "warning");
    }

    if (a.worklog_work_calendar_entity) {
      const workCalendar = check(a.worklog_work_calendar_entity, "work_calendar", "calendar");
      if (workCalendar?.attributes?.worklog_person_entity) add("work_calendar_invalid", "error");
      else if (unavailable(workCalendar)) add("work_calendar_unavailable", "info");
    }
    return [...issues.values()];
  }

  _configStatusBadge(severity, label) {
    const icons = {
      ok: "mdi:check-circle-outline", warning: "mdi:alert-outline",
      error: "mdi:close-circle-outline", info: "mdi:information-outline",
    };
    return "<span class='header-badge config-status-badge " + severity + "'>" +
      "<ha-icon icon='" + icons[severity] + "' aria-hidden='true'></ha-icon><strong>" + this._escape(label) + "</strong></span>";
  }

  _configStatusSummary(issues) {
    const t = (de, en) => this._settingsText(de, en);
    const labels = {
      error: t("Konfigurationsfehler", "Configuration error"),
      warning: t("Handlungsbedarf", "Action needed"),
      info: t("Signal nicht verfügbar", "Signal unavailable"),
      ok: t("Konfiguration OK", "Configuration OK"),
    };
    const severity = ["error", "warning", "info"].find(level => issues.some(issue => issue.severity === level)) || "ok";
    return this._configStatusBadge(severity, labels[severity]);
  }

  _configFeedbackMarkup(calendar, calendars, issues = this._configIssues(calendar, calendars)) {
    const t = (de, en) => this._settingsText(de, en);
    const settings = t("Prüfe die Auswahl unter „Person bearbeiten“.", "Check the selection under “Edit person”.");
    const messages = {
      person_unset: [t("Person nicht konfiguriert", "Person not configured"), settings],
      person_missing: [t("Person nicht mehr vorhanden", "Person no longer exists"), settings],
      person_invalid: [t("Personenauswahl ungültig", "Invalid person selection"), settings],
      tracker_missing: [t("Standort-Tracker fehlt", "Location tracker missing"), t(
        "Der ausgewählten Person ist kein Standort-Tracker zugeordnet. Hinterlege in Home Assistant unter „Personen“ einen Tracker, damit Steuertage den Standort erkennen kann.",
        "No location tracker is assigned to this person. Assign a tracker under People in Home Assistant so Steuertage can determine their location.")],
      office_unset: [t("Arbeitsstätte nicht ausgewählt", "Workplace not selected"), settings],
      office_missing: [t("Arbeitsstätte nicht mehr vorhanden", "Workplace no longer exists"), settings],
      office_invalid: [t("Arbeitsstätte ungültig", "Invalid workplace"), settings],
      home_zone_unset: [t("Home-Zone nicht konfiguriert", "Home zone not configured"), settings],
      home_zone_missing: [t("Home-Zone nicht mehr vorhanden", "Home zone no longer exists"), settings],
      home_zone_invalid: [t("Home-Zone ungültig", "Invalid home zone"), settings],
      computer_unset: [t("Arbeitsrechner nicht konfiguriert", "Work computer not configured"), settings],
      computer_missing: [t("Arbeitsrechner nicht mehr vorhanden", "Work computer no longer exists"), settings],
      computer_invalid: [t("Arbeitsrechner ungültig", "Invalid work computer"), settings],
      work_status_unset: [t("Arbeitsstatus nicht konfiguriert", "Work status not configured"), settings],
      work_status_missing: [t("Arbeitsstatus nicht mehr vorhanden", "Work status no longer exists"), settings],
      work_status_invalid: [t("Arbeitsstatus ungültig", "Invalid work status"), settings],
      work_calendar_missing: [t("Arbeitskalender nicht mehr vorhanden", "Work calendar no longer exists"), settings],
      work_calendar_invalid: [t("Arbeitskalender ungültig", "Invalid work calendar"), t(
        "Wähle einen Kalender außerhalb von Steuertage.", "Select a calendar outside Steuertage.")],
      computer_shared: [t("Arbeitsrechner mehrfach zugeordnet", "Work computer assigned to multiple people"), t(
        "Prüfe, ob derselbe Rechner für mehrere Personen verwendet werden soll.", "Check whether the same computer should be used for multiple people.")],
      legacy_signal_shared: [t("Erkennungssignal mehrfach zugeordnet", "Detection signal assigned to multiple people"), t(
        "Prüfe, ob dasselbe Signal für mehrere Personen verwendet werden soll.", "Check whether the same signal should be used for multiple people.")],
      location_unavailable: [t("Standort derzeit nicht verfügbar", "Location temporarily unavailable"), t(
        "Für mindestens einen benötigten Standort liegen derzeit keine Informationen vor. Steuertage prüft weiter, sobald wieder Standortdaten vorliegen.",
        "At least one required location currently has no data. Steuertage will resume checking when location data returns.")],
      computer_unavailable: [t("Rechnerstatus derzeit nicht verfügbar", "Computer status temporarily unavailable"), t(
        "Der Rechnerstatus lässt sich derzeit nicht bestimmen. Einzelheiten stehen unter „Erkennungsdetails“.",
        "The computer status is currently unknown. See Detection details for more information.")],
      work_status_unavailable: [t("Arbeitsstatus derzeit nicht verfügbar", "Work status temporarily unavailable"), t(
        "Die ausgewählte Entität meldet derzeit keinen aktiven oder inaktiven Zustand.",
        "The selected entity currently reports neither an active nor an inactive state.")],
      work_calendar_unavailable: [t("Arbeitskalender derzeit nicht verfügbar", "Work calendar temporarily unavailable"), t(
        "Der ausgewählte Kalender liefert derzeit keine Daten.", "The selected calendar currently supplies no data.")],
      checked: [t("Konfiguration erfolgreich geprüft.", "Configuration checked successfully."),
        t("Alle erforderlichen Einstellungen sind vorhanden.", "All required settings are present.")],
    };
    const items = issues.length ? issues : [{ code: "checked", severity: "ok" }];
    return "<div class='config-feedback' role='status' data-validation-calendar='" +
      this._escape(calendar.entity_id).replaceAll("'", "&#39;") + "' data-validation-key='" +
      issues.map(issue => issue.code).join(",") + "'>" +
      items.map(({ code, severity }) => {
        const [title, detail] = messages[code];
        return "<div class='config-feedback-item " + severity + "' data-validation-code='" + code + "'>" +
          this._configStatusBadge(severity, title) + (detail ? "<small>" + this._escape(detail) + "</small>" : "") + "</div>";
      }).join("") + "</div>";
  }

  _updateConfigurationFeedback(calendars) {
    const byId = new Map(calendars.map(calendar => [calendar.entity_id, calendar]));
    for (const row of this.shadowRoot.querySelectorAll("[data-validation-calendar]")) {
      const calendar = byId.get(row.dataset.validationCalendar);
      if (!calendar) continue;
      const issues = this._configIssues(calendar, calendars);
      const key = issues.map(issue => issue.code).join(",");
      if (row.dataset.validationKey === key) continue;
      const template = document.createElement("template");
      template.innerHTML = this._configFeedbackMarkup(calendar, calendars, issues);
      this._updateViewChildren(row, template.content.firstElementChild);
      row.dataset.validationKey = key;
      const summary = row.closest("[data-profile-id]")?.querySelector("[data-profile-status]");
      if (summary) {
        template.innerHTML = this._configStatusSummary(issues);
        this._updateViewChildren(summary, template.content);
      }
    }
  }

  _bindDialogClose(dialog, close) {
    dialog.addEventListener("click", event => {
      if (event.target.closest(".dialog-close-header > .dialog-close-button")) close();
    });
  }

  _renderDialog(opener, markup, bindContent, onOpen) {
    const cached = this._dialogs.get(opener);
    let dialog = cached?.dialog;
    if (cached?.markup !== markup) {
      const template = document.createElement("template");
      template.innerHTML = markup;
      const updated = template.content.firstElementChild;
      if (dialog) {
        const strategy = dialog.querySelector("input[name='restore-strategy']:checked")?.value;
        const scrollTop = dialog.scrollTop;
        const content = dialog.firstElementChild;
        const nextContent = updated.firstElementChild;
        const header = content.firstElementChild;
        const nextHeader = nextContent.firstElementChild;
        // A backup response can arrive between pointerdown and click. Keep the
        // close button connected while replacing the body and its event handlers.
        if (header.isEqualNode(nextHeader)) {
          while (header.nextSibling) header.nextSibling.remove();
          content.append(...Array.from(nextContent.childNodes).filter(node => node !== nextHeader));
        } else {
          dialog.replaceChildren(...updated.childNodes);
        }
        dialog.scrollTop = scrollTop;
        if (strategy) {
          dialog.querySelectorAll("input[name='restore-strategy']").forEach((input) => {
            input.checked = input.value === strategy;
          });
        }
      } else {
        dialog = updated;
        // Keep native modal elements mounted while the main view rerenders.
        this.shadowRoot.appendChild(dialog);
        this._bindDialogClose(dialog, () => dialog.close());
        dialog.addEventListener("click", event => {
          if (event.target === dialog) dialog.close();
        });
        dialog.addEventListener("close", () => {
          if (!dialog.open) this.shadowRoot.querySelector(opener)?.focus();
        });
      }
      bindContent?.(dialog);
      this._dialogs.set(opener, { dialog, markup });
    }
    this._view.querySelector(opener)?.addEventListener("click", () => {
      dialog.showModal();
      this._syncEnhancedInk();
      onOpen?.();
    }, {
      signal: this._viewListeners.signal,
    });
  }

  _bindBackupActions(dialog) {
    dialog.querySelector("[data-backup]")?.addEventListener("click", () => this._downloadBackup());
    dialog.querySelector("[data-save-backup]")?.addEventListener("click", () => this._savePreparedBackup());
    dialog.querySelector("[data-restore]")?.addEventListener("click", () => dialog.querySelector("[data-restore-file]")?.click());
    dialog.querySelector("[data-restore-file]")?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      await this._prepareRestore(file);
      event.target.value = "";
    });
    dialog.querySelectorAll("[data-automatic-backup]").forEach((button) =>
      button.addEventListener("click", () => this._prepareRestore(null, button.dataset.automaticBackup)));
    dialog.querySelector("[data-restore-cancel]")?.addEventListener("click", () => this._cancelRestore());
    dialog.querySelector("[data-restore-confirm]")?.addEventListener("click", () => this._restoreBackup());
  }

  _configInfoMarkup() {
    const t = (de, en) => this._settingsText(de, en);
    const title = t("So funktioniert die automatische Erkennung", "How automatic detection works");
    const info = (label, content) => "<li><b>" + label + "</b> " + content + "</li>";
    const explained = [
      info(t("Arbeitsstätte", "Workplace"), t(
        "Aufenthalte an konfigurierten Arbeitsstätten werden pro Kalendertag addiert. Überschneidungen zählen einmal. Mit Arbeitskalender zählt nur die Zeit während passender Termine, auch ganztägiger.",
        "Time at configured workplaces is added up per day. Overlaps count once. With a work calendar, only time during matching events counts, including all-day events.")),
      info(t("Homeoffice", "Home office"), t(
        "Die Person muss zu Hause sein. Je nach Methode zählen Rechnererreichbarkeit, Arbeitsstatus oder beides zusammen. Bei mehreren Arbeitsrechnern zählen Überschneidungen nur einmal. Ältere Profile können weiterhin einen Binärsensor nutzen.",
        "The person must be at home. Depending on the method, computer reachability, work status, or both are required. Overlaps across multiple computers count once. Older profiles may still use a binary sensor.")),
      info(t("Reguläre Arbeitstage", "Regular workdays"), t(
        "Die automatische Erkennung erfolgt an den im Arbeitsprofil festgelegten Arbeitstagen. Eine manuelle Erfassung ist jederzeit möglich.",
        "Automatic detection runs on the workdays configured in the work profile. You can record days manually at any time.")),
      info(t("Mindestdauer", "Minimum duration"), t(
        "Arbeitsstätte und Homeoffice werden zeitlich getrennt betrachtet. Die Mindestdauer lässt sich pro Person einstellen.",
        "Workplace and home office time are tracked separately. The minimum duration can be set for each person.")),
      info(t("Mischtage", "Mixed days"), t(
        "Werden beide Arbeitsorte erkannt und erreicht mindestens einer die Mindestdauer, entscheidet die längere erfasste Dauer. Bei Gleichstand hat die Arbeitsstätte Vorrang.",
        "If both work locations are detected and at least one meets the minimum duration, the longer recorded duration determines the assignment. Ties count as workplace days.")),
      info(t("Manuelle Erfassung", "Manual entry"), t(
        "Du kannst Tage einzeln oder gebündelt bearbeiten und Änderungen rückgängig machen. Manuelle Einträge haben Vorrang. Die automatische Zuordnung kann wiederhergestellt werden.",
        "You can edit days individually or together and undo changes. Manual entries take precedence. You can restore the automatic assignment.")),
      info(t("Erkennungsstatus", "Detection status"), t(
        "Laufende Erkennungen und Prüftage werden im Kalender gekennzeichnet. Im Arbeitsprofil siehst du die aktuellen Voraussetzungen und den Fortschritt.",
        "Ongoing detection and days to review are marked in the calendar. The work profile shows the current requirements and progress.")),
    ].join("");
    const support = /^en(?:-|$)/i.test(this._hass?.locale?.language || "")
      ? ["Support the project", "You can voluntarily contribute to the continued development of Steuertage. All features remain free."]
      : ["Projekt unterstützen", "Du kannst die Weiterentwicklung von Steuertage freiwillig finanziell unterstützen. Alle Funktionen bleiben kostenlos."];
    return "<dialog class='config-info-dialog' data-config-info-dialog aria-label='" + title +
      "'><div class='config-info-dialog-content'><header class='config-info-header dialog-close-header'><div><span class='eyebrow'>" +
      t("ERKENNUNG", "DETECTION") + "</span><h3 tabindex='-1' autofocus>" + title +
      "</h3></div><button type='button' class='dialog-close-button' data-action='config-info-close' aria-label='" +
      t("Information schließen", "Close information") + "'>×</button></header>" +
      "<section class='info-card explanation-card'><p>" +
      t("Steuertage erfasst deine Arbeitsorte automatisch anhand deines individuellen Arbeitsprofils. Erkannte Arbeitstage werden im Kalender, in der Statistik und im Export berücksichtigt.",
        "Steuertage detects your work locations automatically using your work profile. Detected workdays are included in the calendar, statistics, and exports.") +
      "</p><ul>" + explained + "</ul></section><nav class='config-info-links' aria-label='" +
      t("Weitere Informationen", "Further information") + "'><a href='https://github.com/mongrelX15/Steuertage' target='_blank' rel='noopener noreferrer'>" +
      t("Repository öffnen", "Open repository") +
      "</a><a href='" + STEUERTAGE_WEBSITE + "' target='_blank' rel='noopener noreferrer'>" +
      "<ha-icon class='config-info-link-icon' icon='mdi:open-in-new' aria-hidden='true'></ha-icon>" +
      t("Steuertage-Webseite", "Steuertage website") +
      "</a><a href='https://github.com/mongrelX15/Steuertage/issues/new' target='_blank' rel='noopener noreferrer'>" +
      t("Frage oder Änderungswunsch stellen", "Ask a question or request a change") + "</a></nav>" +
      "<section class='config-info-support' aria-labelledby='config-info-support-title'>" +
      "<h4 id='config-info-support-title'>" + support[0] + "</h4><p>" + support[1] + "</p>" +
      "<div class='config-info-links'><a href='https://github.com/sponsors/mongrelX15' target='_blank' rel='noopener noreferrer'>" +
      "<span class='config-info-link-icon' aria-hidden='true'>♡</span><span>GitHub Sponsors</span></a>" +
      "<a href='https://buymeacoffee.com/mongrelx15' target='_blank' rel='noopener noreferrer'>" +
      "<span class='config-info-link-icon' aria-hidden='true'>☕</span><span>Buy Me a Coffee</span></a></div></section></div></dialog>";
  }

  _settingsText(de, en) {
    return /^en(?:-|$)/i.test(this._hass?.locale?.language || "") ? en : de;
  }

  _requiresReachabilityReview(event) {
    return (event?.description || "").includes("STEUERTAGE_REVIEW:reachability");
  }

  _personSettingsPicker(dialog) {
    // All choices live inside the same modal. HA's entity picker can open a
    // second modal and make the editor inert until the nested overlay closes.
    const popup = dialog.querySelector("[data-settings-options]");
    const search = popup.querySelector("input");
    const list = popup.querySelector("[data-settings-items]");
    const empty = popup.querySelector("[data-settings-empty]");
    let active;
    let items = [];
    let itemButtons = [];

    const close = (restoreFocus = false) => {
      if (!active) return false;
      const { button } = active;
      active = undefined;
      button.setAttribute("aria-expanded", "false");
      popup.hidden = true;
      if (restoreFocus) button.focus({ preventScroll: true });
      return true;
    };
    const viewport = window.visualViewport;
    const position = () => {
      if (!active) return;
      const anchor = active.button.getBoundingClientRect();
      const bounds = dialog.getBoundingClientRect();
      if (!anchor.width || anchor.bottom <= bounds.top || anchor.top >= bounds.bottom) {
        close();
        return;
      }
      const viewportTop = viewport?.offsetTop ?? 0;
      const top = Math.max(bounds.top, viewportTop + 8);
      const bottom = Math.min(bounds.bottom, viewportTop + (viewport?.height ?? window.innerHeight) - 8);
      const gap = 4;
      const above = Math.max(0, anchor.top - top - gap);
      const below = Math.max(0, bottom - anchor.bottom - gap);
      const left = Math.max(bounds.left + 4, anchor.left);
      const width = Math.min(Math.max(anchor.width, 200), bounds.right - left - 4);
      popup.style.left = left + "px";
      popup.style.width = width + "px";
      const desiredHeight = Math.min(280, list.scrollHeight + search.offsetHeight + empty.offsetHeight + 20);
      const opensAbove = below < desiredHeight && above > below;
      const height = Math.min(280, opensAbove ? above : below);
      popup.style.maxHeight = height + "px";
      popup.style.top = (opensAbove ? anchor.top - gap - popup.offsetHeight : anchor.bottom + gap) + "px";
    };
    const filter = () => {
      const term = search.value.trim().toLocaleLowerCase();
      let matches = 0;
      items.forEach(([value, name], index) => {
        const match = (name + " " + value).toLocaleLowerCase().includes(term);
        itemButtons[index].hidden = !match;
        matches += Number(match);
      });
      empty.hidden = matches > 0;
      list.scrollTop = 0;
      position();
    };
    search.addEventListener("input", filter);
    list.addEventListener("click", event => {
      const item = event.target.closest("button[data-settings-choice]");
      if (!active || !item) return;
      const picker = active;
      const value = item.dataset.settingsChoice;
      if (!picker.multiple) close(true);
      picker.change(value);
      if (picker.multiple) item.setAttribute("aria-pressed", picker.selected().has(value));
    });
    dialog.addEventListener("click", event => {
      if (active && !popup.contains(event.target) && !active.button.contains(event.target)) close();
    });
    dialog.addEventListener("scroll", position, { passive: true });
    const resize = new ResizeObserver(position);
    resize.observe(dialog);
    const viewportListeners = new AbortController();
    for (const event of ["resize", "scroll"]) viewport?.addEventListener(event, position, { signal: viewportListeners.signal });
    dialog.addEventListener("close", () => {
      resize.disconnect();
      viewportListeners.abort();
    }, { once: true });
    popup.addEventListener("keydown", event => {
      if (event.key === "Tab") {
        close(true);
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      if (event.target === search && ["Home", "End"].includes(event.key)) return;
      const visible = itemButtons.filter(button => !button.hidden);
      if (!visible.length) return;
      event.preventDefault();
      const index = visible.indexOf(event.target);
      const next = event.key === "Home" ? 0 : event.key === "End" ? visible.length - 1 :
        event.key === "ArrowDown" ? Math.min(index + 1, visible.length - 1) :
          index <= 0 ? visible.length - 1 : index - 1;
      visible[next].focus();
    });
    const register = (button, { label, choices, selected, change, searchable = false, multiple = false }) => {
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-controls", popup.id);
      const open = () => {
        close();
        active = { button, selected, change, multiple };
        items = choices();
        const values = selected();
        itemButtons = items.map(([value, name]) => {
          const item = document.createElement("button");
          item.type = "button";
          item.dataset.settingsChoice = value;
          item.textContent = name;
          item.setAttribute("aria-pressed", values.has(value));
          return item;
        });
        list.replaceChildren(...itemButtons);
        list.setAttribute("aria-label", label);
        search.hidden = !searchable;
        search.value = "";
        popup.hidden = false;
        button.setAttribute("aria-expanded", "true");
        filter();
        const focus = searchable ? search : itemButtons.find(item => values.has(item.dataset.settingsChoice)) || itemButtons[0];
        (focus || empty).focus({ preventScroll: true });
      };
      button.addEventListener("click", () => {
        if (active?.button === button) close(true);
        else open();
      });
      button.addEventListener("keydown", event => {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        open();
      });
    };
    return { register, close };
  }

  async _editPersonSettings(entryId) {
    if (this._personSettingsLoading || this.shadowRoot.querySelector("[data-person-settings-dialog]")) return;
    this._personSettingsLoading = true;
    const t = (de, en) => this._settingsText(de, en);
    const send = (settings) => this._hass.connection.sendMessagePromise({
      type: "steuertage/person_settings", entry_id: entryId, ...(settings ? { settings } : {}),
    });
    let config, workStatusDomains, holidayHelpByLanguage;
    try {
      ({ settings: config, work_status_domains: workStatusDomains,
        holiday_region_help: holidayHelpByLanguage } = await send());
    } catch (error) {
      this._message = t("Die Einstellungen konnten nicht geladen werden.", "Could not load person settings.");
      this._render();
      return;
    } finally {
      this._personSettingsLoading = false;
    }
    if (!this.isConnected) return;
    const dialog = document.createElement("dialog");
    dialog.className = "config-info-dialog";
    dialog.dataset.personSettingsDialog = "";
    dialog.setAttribute("aria-label", t("Personeneinstellungen", "Person settings"));
    const esc = (value) => this._escape(String(value)).replaceAll("'", "&#39;");
    const label = (name, control) => "<label>" + esc(name) + " " + control + "</label>";
    const input = (key, name, extra = "") => label(name, "<input name='" + key + "' value='" + esc(config[key] ?? "") + "' " + extra + ">");
    const checkbox = (key, name) => label(name, "<input type='checkbox' name='" + key + "'" + (config[key] ? " checked" : "") + ">");
    const chooseLabel = t("Auswählen", "Select");
    const entityName = id => this._hass.states[id]?.attributes?.friendly_name || id;
    const entityOptions = (domains, selected, filter = () => true) =>
      Object.values(this._hass.states)
        .filter(state => domains.includes(state.entity_id.split(".")[0]) && filter(state))
        .map(state => [state.entity_id, entityName(state.entity_id)])
        .concat([...selected].filter(id => id && !this._hass.states[id]).map(id => [id, id]))
        .sort((a, b) => a[1].localeCompare(b[1], this._hass.locale?.language, { sensitivity: "base" }) ||
          a[0].localeCompare(b[0]));
    const pickerButton = (key, value) => "<button type='button' class='person-picker-trigger' id='person-picker-" + key +
      "' data-setting-picker='" + key + "'>" + esc(value) + "</button>";
    const pickerField = (key, name, value, display) => "<div class='person-picker-field'>" +
      "<label id='person-picker-label-" + key + "' for='person-picker-" + key + "'>" + esc(name) + "</label>" +
      (value === undefined ? "" : "<input type='hidden' name='" + key + "' value='" + esc(value) + "'>") +
      pickerButton(key, display) + "</div>";
    const officeLabel = t("Arbeitsstätten (Zonen)", "Workplaces (zones)");
    const offices = new Set(config.office_zone || []);
    const officeOptions = entityOptions(["zone"], offices);
    const officeFields = "<fieldset class='person-office-checkboxes'><legend>" + esc(officeLabel) + "</legend>" +
      officeOptions.map(([id, name]) => "<label><input type='checkbox' data-office-zone value='" + esc(id) + "'" +
        (offices.has(id) ? " checked" : "") + "> " + esc(name) + "</label>").join("") +
      (officeOptions.length ? "" : "<small>" + t("Keine Zonen verfügbar.", "No zones available.") + "</small>") + "</fieldset>" +
      "<div class='person-office-select'>" + pickerField("office_zone", officeLabel, undefined, chooseLabel) + "</div>";
    const entityFields = {
      home_zone: { label: t("Home-Zone", "Home zone"), domains: ["zone"] },
      homeoffice_signal: { label: t("Arbeitsstatus", "Work status"), domains: workStatusDomains },
      work_calendar: { label: t("Kalender", "Calendar"), domains: ["calendar"], filter: state => !state.attributes.worklog_person_entity },
    };
    const entityField = key => pickerField(key, entityFields[key].label, config[key] || "",
      config[key] ? entityName(config[key]) : chooseLabel);
    const asList = value => [...new Set([value].flat().filter(id => typeof id === "string" && id))];
    const computerIds = asList(config.homeoffice_device);
    const entityOnly = new Set(config.force_entity_reachability === true ? computerIds :
      asList(config.force_entity_reachability).filter(id => computerIds.includes(id)));
    const computerDomains = ["device_tracker", "binary_sensor"];
    const computerLabel = t("Arbeitsrechner", "Work computers");
    const checkLabel = t("Prüfmethode", "Check method");
    const checkMethods = [
      ["auto", t("Automatisch (Ping bevorzugt)", "Automatic (prefer ping)")],
      ["entity", t("Nur Entitätszustand verwenden", "Use entity state only")],
    ];
    const addLabel = t("Entität hinzufügen", "Add entity");
    const removeLabel = t("Entität entfernen", "Remove entity");
    const mode = config.homeoffice_method;
    const methods = [
      ["reachability", t("Rechnererreichbarkeit", "Computer reachability")],
      ["combined", t("Rechnererreichbarkeit und Arbeitsstatus", "Computer reachability and work status")],
      ["signal", t("Arbeitsstatus", "Work status")],
      ...(mode === "legacy" ? [["legacy", t("Bisheriger Arbeitsstatus", "Existing work status")]] : []),
    ];
    const detectionLabel = t("Erkennungsmethode", "Detection method");
    const initialMethod = methods.find(([value]) => value === mode) || methods[0];
    const weekdayNames = t(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    let days = new Set(config.regular_workdays ?? weekdayNames.map((_, i) => String(i)));
    const help = (de, en) => "<p class='person-settings-help'>" + t(de, en) + "</p>";
    const section = (name, content) => "<fieldset class='person-settings-section'><legend>" +
      esc(name) + "</legend><div class='person-settings-group'>" + content + "</div></fieldset>";
    const holidayHelp = t(holidayHelpByLanguage?.de, holidayHelpByLanguage?.en);
    const holidayDescription = holidayHelp ? esc(holidayHelp.description)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\x60([A-Z]{2})\x60/g, "<code><strong>$1</strong></code>")
      .replace(/\[([^\]]+)\]\(\{regions_url\}\)/g, (_, title) =>
        "<a href='" + esc(holidayHelp.url) + "' target='_blank' rel='noopener noreferrer' style='color:var(--primary-color)'>" + title + "</a>")
      .split("\n\n").map((paragraph) =>
        "<p class='person-settings-help'>" + paragraph.replaceAll("\n", "<br>") + "</p>").join("") : "";
    const methodHelp = {
      reachability: t("Die Zeit zählt, solange die Person zu Hause und mindestens ein Arbeitsrechner erreichbar ist.",
        "Time counts while the person is at home and at least one work computer is reachable."),
      combined: t("Die Person muss zu Hause, mindestens ein Arbeitsrechner erreichbar und der Arbeitsstatus aktiv sein.",
        "The person must be at home, at least one work computer reachable, and work status active."),
      signal: t("Die Person muss in der Home-Zone sein und der Arbeitsstatus muss aktiv sein, zum Beispiel über einen VPN-Sensor.",
        "The person must be in the home zone while work status is active, for example a VPN binary sensor."),
      legacy: t("Die bisherige Erkennung über den eingerichteten Binärsensor wird weiterverwendet.",
        "The configured legacy binary sensor is still used for detection."),
    };
    dialog.innerHTML = "<div class='config-info-dialog-content'><header class='config-info-header dialog-close-header'><h3 tabindex='-1' autofocus>" +
      t("Personeneinstellungen", "Person settings") +
      "</h3><button type='button' class='dialog-close-button' aria-label='" + t("Schließen", "Close") + "'>×</button></header>" +
      "<form class='person-settings-form'>" +
      section(t("Arbeitstage und Arbeitsstätten", "Workdays and workplaces"),
        help("Wähle die Arbeitszonen der Person. Zeiten in ihren Arbeitszonen werden zusammengezählt.",
          "Select the person's workplace zones. Time in those zones is added together.") +
        officeFields +
        input("threshold_hours", t("Mindestdauer in Stunden", "Minimum duration in hours"), "type='number' min='0.5' max='24' step='0.5' required") +
        help("Lege fest, wie lange du mindestens an der Arbeitsstätte oder im Homeoffice arbeiten musst, damit Steuertage den Tag automatisch erkennt. Die Mindestdauer gilt für beide Arbeitsorte getrennt.",
          "Set how long you need to work at your workplace or from home for Steuertage to detect the workday automatically. The minimum applies to the workplace and home office separately.") +
        "<div class='range-filter-presets' role='group' aria-label='" + t("Regelmäßige Arbeitstage", "Regular workdays") + "'>" +
        weekdayNames.map((name, i) => "<button type='button' class='multi-select-toggle' data-workday='" + i +
          "' aria-pressed='" + days.has(String(i)) + "'>" + name + "</button>").join("") + "</div>" +
        help("Die Automatik erfasst nur ausgewählte Wochentage. Manuelle Einträge sind jederzeit möglich.",
          "Automatic detection uses the selected weekdays. Manual entries are available on every day.") +
        help("Manuell erfasste Urlaubstage werden auch an Wochenenden und gesetzlichen Feiertagen in der Urlaubsstatistik berücksichtigt. Dadurch unterstützt Steuertage unterschiedliche Arbeitszeitmodelle, beispielsweise Schichtarbeit.",
          "Manually recorded vacation days are also included in the vacation statistics on weekends and public holidays. This allows Steuertage to support different working schedules, including shift work.")) +
      section("Homeoffice", checkbox("homeoffice_enabled", t("Homeoffice erkennen", "Detect home office")) +
        "<div class='person-settings-group' data-homeoffice-fields>" +
        entityField("home_zone") +
        pickerField("homeoffice_method", detectionLabel, ...initialMethod) +
        "<p class='person-settings-help' data-method-help></p>" +
        "<div class='person-settings-group' data-reachability-field>" +
        "<div class='person-computers-heading'><strong>" + computerLabel +
        "</strong><span role='status' data-computer-count></span></div>" +
        "<div data-computer-rows></div><div class='actions person-add-computer'>" +
        "<button type='button' data-add-computer>+ " + addLabel + "</button></div>" +
        help("Du kannst mehrere Netzwerkverbindungen desselben Rechners auswählen, etwa WLAN und LAN. Automatisch bevorzugt Ping und kann bei fehlender geeigneter IP-Adresse den Entitätszustand verwenden.",
          "You can select several network connections for the same computer, such as Wi-Fi and Ethernet. Automatic prefers ping and can use the entity state when no suitable IP address is available.") + "</div>" +
        "<div class='person-settings-group' data-signal-field>" + entityField("homeoffice_signal") +
        help("Wähle eine Entität mit An/Aus-Zustand, etwa einen Binärsensor, Umschalt-Helfer, Schalter oder ein Licht. An bedeutet, dass du im Homeoffice arbeitest.",
          "Choose an on/off entity such as a binary sensor, toggle helper, switch, or light. On means you are working from home.") + "</div></div>") +
      section(t("Arbeitskalender", "Work calendar"),
        help("Wenn du einen Arbeitskalender verwendest, berücksichtigt Steuertage deine Anwesenheit an einer Arbeitsstätte nur während eines passenden Kalendereintrags. Auch ganztägige Termine werden berücksichtigt.",
          "When you use a work calendar, Steuertage counts time at a workplace only during a matching calendar event. All-day events also count.") +
        checkbox("work_calendar_enabled", t("Arbeitskalender verwenden", "Use a work calendar")) +
        entityField("work_calendar")) +
      section(t("Feiertage", "Public holidays"),
        help("Wähle Land und bei Bedarf Region, um Feiertage im Kalender zu markieren.",
          "Choose a country and an optional region to mark public holidays in the calendar.") +
        checkbox("show_holidays", t("Feiertage anzeigen", "Show public holidays")) +
        input("holiday_country", t("Land (Ländercode)", "Country (country code)")) +
        input("holiday_subdivision", holidayHelp?.label ?? t("Region (optional)", "Region (optional)")) +
        holidayDescription) +
      "<div class='actions'><button type='button' data-person-cancel>" + t("Abbrechen", "Cancel") +
      "</button><button type='submit'>" + t("Speichern", "Save") + "</button></div>" +
      "<p role='status' data-person-save-status></p></form></div>" +
      "<div class='person-discard' data-person-discard hidden><div class='actions'>" +
      "<strong>" + t("Ungespeicherte Änderungen verwerfen?", "Discard unsaved changes?") + "</strong>" +
      "<button type='button' data-person-continue>" + t("Weiter bearbeiten", "Keep editing") + "</button>" +
      "<button type='button' data-person-discard-confirm>" + t("Verwerfen", "Discard") + "</button></div></div>" +
      "<div class='person-settings-options' id='person-settings-options' data-settings-options hidden>" +
      "<input type='search' aria-label='" + t("Entitäten suchen", "Search entities") + "' placeholder='" +
      t("Entitäten suchen", "Search entities") + "'>" +
      "<div role='group' data-settings-items></div><p tabindex='-1' data-settings-empty>" +
      t("Keine Einträge gefunden.", "No options found.") + "</p></div>";
    const form = dialog.querySelector("form");
    const fields = form.elements;
    const picker = this._personSettingsPicker(dialog);
    const trigger = key => form.querySelector("[data-setting-picker='" + key + "']");
    for (const button of form.querySelectorAll("[data-setting-picker]")) {
      button.setAttribute("aria-labelledby", "person-picker-label-" + button.dataset.settingPicker + " " + button.id);
    }
    const setValue = (key, value, label) => {
      fields[key].value = value;
      trigger(key).textContent = label;
    };
    for (const [key, { label, domains, filter }] of Object.entries(entityFields)) {
      picker.register(trigger(key), {
        label, searchable: true,
        choices: () => [["", t("Keine Auswahl", "No selection")],
          ...entityOptions(domains, new Set([fields[key].value]), filter)],
        selected: () => new Set([fields[key].value]),
        change: value => setValue(key, value, value ? entityName(value) : chooseLabel),
      });
    }
    const officeCheckboxes = [...form.querySelectorAll("[data-office-zone]")];
    const syncOffices = () => {
      for (const field of officeCheckboxes) field.checked = offices.has(field.value);
      trigger("office_zone").textContent = [...offices].map(entityName).join(", ") || chooseLabel;
    };
    const toggleOffice = id => {
      if (!offices.delete(id)) offices.add(id);
      syncOffices();
    };
    for (const field of officeCheckboxes) field.addEventListener("change", () => toggleOffice(field.value));
    picker.register(trigger("office_zone"), {
      label: officeLabel, multiple: true, choices: () => officeOptions,
      selected: () => offices, change: toggleOffice,
    });
    syncOffices();

    const computerRows = form.querySelector("[data-computer-rows]");
    const addComputer = form.querySelector("[data-add-computer]");
    const count = form.querySelector("[data-computer-count]");
    const updateCount = () => {
      const quantity = computerIds.length;
      count.textContent = quantity === 1 ? t("1 Entität", "1 entity") : t(quantity + " Entitäten", quantity + " entities");
    };
    const computerOptions = current => {
      const blocked = new Set(computerIds.filter(id => id !== current));
      return entityOptions(computerDomains, new Set([current]), state => !blocked.has(state.entity_id));
    };
    const appendComputer = initialId => {
      let id = initialId;
      const row = document.createElement("div");
      row.className = "person-computer-row";
      row.innerHTML = "<div class='person-computer-entity'><button type='button' class='person-picker-trigger' data-computer-entity></button>" +
        "<button type='button' class='dialog-close-button' data-remove-computer>×</button></div>" +
        "<span class='person-check-label'>" + checkLabel + "</span>" +
        "<button type='button' class='person-picker-trigger' data-computer-method></button>";
      const entity = row.querySelector("[data-computer-entity]");
      const method = row.querySelector("[data-computer-method]");
      const remove = row.querySelector("[data-remove-computer]");
      const syncRow = () => {
        row.dataset.computerRow = id;
        const name = entityName(id);
        const selected = entityOnly.has(id) ? checkMethods[1] : checkMethods[0];
        entity.textContent = name;
        entity.setAttribute("aria-label", computerLabel + " · " + name);
        method.textContent = selected[1];
        method.setAttribute("aria-label", checkLabel + " · " + name + " · " + selected[1]);
        remove.setAttribute("aria-label", removeLabel + " · " + name);
        remove.title = removeLabel;
      };
      picker.register(entity, {
        label: computerLabel, searchable: true, choices: () => computerOptions(id),
        selected: () => new Set([id]),
        change: value => {
          if (value === id || computerIds.includes(value)) return;
          computerIds[computerIds.indexOf(id)] = value;
          entityOnly.delete(id);
          id = value;
          syncRow();
        },
      });
      picker.register(method, {
        label: checkLabel, choices: () => checkMethods,
        selected: () => new Set([entityOnly.has(id) ? "entity" : "auto"]),
        change: value => {
          if (value === "entity") entityOnly.add(id);
          else entityOnly.delete(id);
          syncRow();
        },
      });
      remove.addEventListener("click", () => {
        const next = (row.nextElementSibling || row.previousElementSibling)?.querySelector("[data-computer-entity]");
        computerIds.splice(computerIds.indexOf(id), 1);
        entityOnly.delete(id);
        row.remove();
        updateCount();
        (next || addComputer).focus({ preventScroll: true });
      });
      syncRow();
      computerRows.append(row);
    };
    computerIds.forEach(appendComputer);
    updateCount();
    picker.register(addComputer, {
      label: addLabel, searchable: true, choices: () => computerOptions(),
      selected: () => new Set(),
      change: value => {
        if (computerIds.includes(value)) return;
        computerIds.push(value);
        appendComputer(value);
        updateCount();
      },
    });

    const updateFields = () => {
      dialog.querySelector("[data-homeoffice-fields]").hidden = !fields.homeoffice_enabled.checked;
      const method = fields.homeoffice_method.value;
      dialog.querySelector("[data-method-help]").textContent = methodHelp[method] || "";
      dialog.querySelector("[data-reachability-field]").hidden = !["reachability", "combined"].includes(method);
      dialog.querySelector("[data-signal-field]").hidden = !["signal", "combined"].includes(method);
    };
    picker.register(trigger("homeoffice_method"), {
      label: detectionLabel, choices: () => methods,
      selected: () => new Set([fields.homeoffice_method.value]),
      change: method => {
        setValue("homeoffice_method", method, methods.find(([value]) => value === method)[1]);
        updateFields();
      },
    });
    fields.homeoffice_enabled.addEventListener("change", () => {
      picker.close();
      updateFields();
    });
    updateFields();
    for (const button of form.querySelectorAll("[data-workday]")) {
      button.addEventListener("click", () => {
        const day = button.dataset.workday;
        if (!days.delete(day)) days.add(day);
        button.setAttribute("aria-pressed", days.has(day));
      });
    }
    const readSettings = () => {
      const result = {};
      for (const field of form.querySelectorAll("[name]")) {
        result[field.name] = field.type === "checkbox" ? field.checked
          : field.type === "number" ? field.valueAsNumber : field.value.trim();
      }
      result.office_zone = [...offices];
      for (const key of Object.keys(entityFields)) result[key] ||= null;
      result.homeoffice_device = [...computerIds];
      result.force_entity_reachability = computerIds.filter(id => entityOnly.has(id));
      result.regular_workdays = days.size === 7 ? null : [...days].sort();
      return result;
    };
    const originalSettings = readSettings();
    const initialSettings = JSON.stringify(originalSettings);
    const submit = form.querySelector("[type='submit']");
    const content = dialog.querySelector(".config-info-dialog-content");
    const discard = dialog.querySelector("[data-person-discard]");
    const status = form.querySelector("[data-person-save-status]");
    let returnFocus;
    const keepEditing = () => {
      discard.hidden = true;
      content.inert = false;
      returnFocus?.focus({ preventScroll: true });
    };
    const requestClose = () => {
      if (submit.disabled || !discard.hidden) return;
      picker.close(true);
      if (JSON.stringify(readSettings()) === initialSettings) {
        dialog.close();
        return;
      }
      returnFocus = this.shadowRoot.activeElement;
      content.inert = true;
      discard.hidden = false;
      discard.querySelector("[data-person-continue]").focus({ preventScroll: true });
    };
    const onBackdrop = event => {
      if (event.target !== dialog) return false;
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
    };
    let pressedBackdrop = false;
    dialog.addEventListener("pointerdown", event => { pressedBackdrop = onBackdrop(event); });
    dialog.addEventListener("pointercancel", () => { pressedBackdrop = false; });
    dialog.addEventListener("click", event => {
      if (pressedBackdrop && onBackdrop(event)) requestClose();
      pressedBackdrop = false;
    });
    const handleEscape = event => {
      event.preventDefault();
      if (picker.close(true)) return;
      if (!discard.hidden) keepEditing();
      else requestClose();
    };
    dialog.addEventListener("keydown", event => {
      if (event.key === "Escape") handleEscape(event);
    });
    dialog.addEventListener("cancel", handleEscape);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (submit.disabled || !discard.hidden) return;
      picker.close();
      const result = readSettings();
      const feedback = this._bertaFeedbackForView();
      submit.disabled = true;
      form.inert = true;
      status.textContent = "";
      let errorField = submit;
      try {
        const response = await send(result);
        if (!response.errors) {
          const changed = Object.keys(result).filter(key => JSON.stringify(result[key]) !== JSON.stringify(originalSettings[key]));
          const reactions = {
            homeoffice_method: "detection", homeoffice_device: "computers",
            office_zone: "workplaces", regular_workdays: "workdays",
          };
          dialog.close();
          feedback(changed.length === 1 ? reactions[changed[0]] || "profile" : "profile");
          return;
        }
        const errorKey = Object.keys(response.errors)[0];
        errorField = trigger(errorKey) || (errorKey === "homeoffice_device" && addComputer) || fields[errorKey] || submit;
        const fieldLabel = errorField.labels?.[0]?.textContent?.trim() ||
          (errorKey === "homeoffice_device" ? computerLabel : t("Personeneinstellungen", "Person settings"));
        status.textContent = t("Bitte prüfe die Eingabe", "Please check the field") + " · " + fieldLabel;
        feedback("error", "error");
      } catch (error) {
        status.textContent = t("Speichern fehlgeschlagen.", "Could not save settings.");
        feedback("error", "error");
      } finally {
        submit.disabled = false;
        form.inert = false;
        if (dialog.open) errorField.focus({ preventScroll: true });
      }
    });
    this._bindDialogClose(dialog, requestClose);
    form.querySelector("[data-person-cancel]").addEventListener("click", requestClose);
    discard.querySelector("[data-person-continue]").addEventListener("click", keepEditing);
    discard.querySelector("[data-person-discard-confirm]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    this.shadowRoot.append(dialog);
    dialog.showModal();
    this._syncEnhancedInk();
  }

  _regularWorkdaysMarkup(calendar) {
    const active = this._regularWorkdays(calendar);
    const locale = this._hass?.locale?.language || "de-DE";
    const short = new Intl.DateTimeFormat(locale, { weekday: "short" });
    const full = new Intl.DateTimeFormat(locale, { weekday: "long" });
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(2024, 0, index + 1);
      const enabled = active.has(date.getDay());
      const status = enabled ? this._settingsText("Arbeitstag", "Workday") : this._settingsText("Kein regulärer Arbeitstag", "Non-working day");
      const label = this._escape(full.format(date) + " · " + status).replaceAll("'", "&#39;");
      return "<span class='regular-workday" + (enabled ? " active" : "") + "'><span aria-hidden='true' title='" +
        label + "'>" + this._escape(short.format(date)) + "</span><span class='regular-workday-label'>" + label + "</span></span>";
    }).join("");
    return "<div class='regular-workdays-card'><dt>" + this._settingsText("Regelmäßige Arbeitstage", "Regular workdays") +
      "</dt><dd class='regular-workdays'>" + days + "</dd></div>";
  }

  _updateReachabilityMarkup(calendars) {
    const rows = new Map([...this.shadowRoot.querySelectorAll("[data-detection-calendar]")]
      .map(row => [row.dataset.detectionCalendar, row]));
    for (const calendar of calendars) {
      const row = rows.get(calendar.entity_id);
      if (!row) continue;
      const template = document.createElement("template");
      template.innerHTML = this._personDetectionMarkup(calendar);
      this._updateViewChildren(row, template.content.firstElementChild);
    }
    this._syncTimelineAxes();
  }

  _homeofficeSignalLabel(key) {
    return {
      home_zone: this._settingsText("Home-Zone", "Home zone"),
      work_status: this._settingsText("Arbeitsstatus", "Work status"),
      computer: this._settingsText("Rechnererreichbarkeit", "Computer reachability"),
      credited: this._settingsText("Angerechnetes Homeoffice", "Credited home office"),
    }[key];
  }

  _homeofficeConditions(calendar) {
    const inputs = calendar?.attributes?.worklog_homeoffice_diagnostics?.inputs;
    if (!inputs) return "";
    return "<ul class='homeoffice-conditions'>" + Object.entries(inputs).map(([key, {state}]) =>
      "<li>" + (state == null ? "" : "<span>" + this._homeofficeSignalLabel(key) + "</span>") + this._workProgressStatus(
        this._homeofficeConditionStatus(key, state), state ? "reachable" : ""
      ) + "</li>"
    ).join("") + "</ul>";
  }

  _homeofficeConditionStatus(key, state) {
    const t = (de, en) => this._settingsText(de, en);
    if (state == null) {
      if (key === "home_zone") return t("Standort nicht verfügbar", "Location unavailable");
      if (key === "computer") return t("Rechnerstatus nicht verfügbar", "Computer status unavailable");
      return t("Arbeitsstatus nicht verfügbar", "Work status unavailable");
    }
    if (key === "home_zone") return state ? t("Anwesend", "Present") : t("Abwesend", "Away");
    if (key === "computer") return state ? t("Erreichbar", "Reachable") : t("Nicht erreichbar", "Unreachable");
    return state ? t("Aktiv", "Active") : t("Inaktiv", "Inactive");
  }

  _homeofficeSignalDetails(calendar) {
    const diagnostic = calendar.attributes.worklog_homeoffice_diagnostics;
    if (!diagnostic) return "";
    const t = (de, en) => this._settingsText(de, en);
    const dateTime = new Intl.DateTimeFormat(this._hass.locale?.language || "de-DE", {
      dateStyle: "medium", timeStyle: "short", timeZone: this._hass.config?.time_zone,
    });
    const details = Object.entries(diagnostic.inputs).filter(([key]) => key !== "computer").map(([key, input]) => {
      const name = this._hass.states[input.entity]?.attributes?.friendly_name || input.entity || "–";
      const label = this._homeofficeConditionStatus(key, input.state);
      const time = input.since ? "<small>" + t("Beobachtet seit", "Observed since") + " · " +
        this._escape(dateTime.format(new Date(input.since))) + "</small>" : "";
      const duration = input.duration_seconds != null ? "<strong>" +
        this._workProgressDuration(input.duration_seconds) + "</strong>" : "";
      const total = input.today_seconds != null ? "<small>" + t("Heute beobachtet", "Observed today") + " · " +
        this._workProgressDuration(input.today_seconds) + "</small>" : "";
      return "<div class='homeoffice-signal'><strong>" + this._homeofficeSignalLabel(key) +
        "</strong><div class='reachability-header'><div class='reachability-device'>" + this._escape(name) + "</div>" +
        this._workProgressStatus(label, input.state ? "reachable" : "") +
        "</div>" + duration + time + total + "</div>";
    }).join("");
    return details ? "<div class='homeoffice-details'>" + details + "</div>" : "";
  }

  _homeofficeHistoryMarkup(calendar) {
    const attributes = calendar.attributes;
    const diagnostic = attributes.worklog_homeoffice_diagnostics;
    if (!diagnostic) return attributes.worklog_computer_reachability?.timeline
      ? this._reachabilityTimelineMarkup(calendar, attributes.worklog_computer_reachability) : "";
    const computer = calendar.attributes.worklog_computer_reachability?.timeline;
    const timeline = {
      ...diagnostic.timeline,
      entities: Object.keys(diagnostic.inputs).filter(key => key !== "computer"),
      sources: { ...diagnostic.timeline.sources },
      combined: [],
    };
    if (diagnostic.inputs.computer && computer) {
      timeline.entities.push(...computer.entities);
      Object.assign(timeline.sources, computer.sources);
      timeline.combined = computer.combined;
    }
    return this._reachabilityTimelineMarkup(calendar, { timeline }, true);
  }

  _personDetectionMarkup(calendar) {
    const status = this._settingsText("Erkennungsstatus", "Detection status");
    const office = calendar.attributes.worklog_detection_progress?.office;
    const sites = (calendar.attributes.worklog_office_sites || [])
      .filter(site => site.active || office?.sites?.[site.id]?.visited);
    const workplaces = office?.sites && sites.length > 1
      ? "<div class='homeoffice-signal'><strong>" + this._settingsText("Arbeitsstandorte", "Workplaces") +
        "</strong>" + this._workProgressSitesMarkup(sites, office.sites, { statuses: true }) + "</div>" : "";
    const computer = this._computerReachabilityMarkup(calendar, false);
    const signals = this._homeofficeSignalDetails(calendar);
    const details = workplaces || computer || signals
      ? "<details class='detection-details reachability-timeline'><summary>" +
        this._settingsText("Erkennungsdetails", "Detection details") +
        "</summary><div class='timeline-content'>" + workplaces + (computer ? "<dl>" + computer + "</dl>" : "") +
        signals + "</div></details>" : "";
    return "<section class='person-detection' data-detection-calendar='" + this._escape(calendar.entity_id) +
      "' aria-label='" + status + "'><h4>" + status + "</h4><dl>" +
      this._workProgressMarkup("config", calendar) + "</dl>" + details + this._homeofficeHistoryMarkup(calendar) + "</section>";
  }

  _workProgressDuration(seconds) {
    return this._escape(seconds === 0 ? this._settingsText("0 Min.", "0 min") : this._formatReachabilityDuration(seconds));
  }

  _workProgressAreaLabel(kind) {
    return kind === "office" ? this._settingsText("Arbeitsstätte", "Workplace") : this._settingsText("Homeoffice", "Home office");
  }

  _workProgressBar(kind, area, threshold, showWait = false) {
    const time = this._workProgressDuration(area.seconds) + " / " + this._workProgressDuration(threshold);
    const value = area.remaining === 0 ? threshold : Math.min(area.seconds, threshold);
    let timeRow = "<span class='work-progress-time'>" + time + "</span>";
    if (showWait) {
      const remaining = this._workProgressDuration(area.remaining);
      timeRow = "<div class='work-progress-time-row'>" + timeRow +
        "<span class='work-progress-wait work-progress-wait-desktop'>" +
        this._settingsText("Noch " + remaining + " warten", "Wait another " + remaining) + "</span>" +
        "<span class='work-progress-wait work-progress-wait-mobile'>" +
        this._settingsText("Bitte warten", "Please wait") + "</span></div>";
    }
    return timeRow +
      "<span role='progressbar' class='work-progress-bar " + kind + "' aria-label='" + this._workProgressAreaLabel(kind) +
      "' aria-valuemin='0' aria-valuemax='" + threshold + "' aria-valuenow='" + value + "' aria-valuetext='" +
      time + "'><span style='width:" + (value / threshold * 100) + "%'></span></span>";
  }

  _workProgressStatus(label, state) {
    return "<span class='reachability-status " + state + "'>" + label + "</span>";
  }

  _isWorkProgressRunning(area) {
    return Boolean(area?.valid && area.active && area.remaining > 0);
  }

  _workProgressRunningStatus() {
    return '<span class="reachability-status reachable work-progress-running"><span>' +
      this._settingsText("Erkennung läuft", "Detection in progress") + "</span></span>";
  }

  _workProgressAreaMarkup(kind, area, threshold, mode, unavailable = !area.valid, date) {
    const t = (de, en) => this._settingsText(de, en);
    const label = this._workProgressAreaLabel(kind);
    const complete = area.remaining === 0;
    const present = kind === "office" && area.present;
    const active = area.active && (mode === "config" || !unavailable);
    const status = active ? t(present ? "Anwesend" : "Erkennung läuft", present ? "Present" : "Detection in progress")
      : unavailable ? t("Erkennung derzeit nicht möglich", "Detection currently unavailable")
      : present ? t("Anwesend", "Present")
      : kind === "office" ? t("Nicht anwesend", "Away") : t("Erkennung inaktiv", "Detection inactive");
    const siteCount = mode === "calendar" && kind === "office" && area.visited > 1
      ? " · " + t(area.visited + " Standorte besucht", area.visited + " workplaces visited") : "";
    const title = mode === "detail" && complete
      ? (kind === "office" ? t("Arbeitsstätte erfasst", "Workplace recorded") : t("Homeoffice erfasst", "Home office recorded"))
      : mode === "config" && kind === "office" && Object.keys(area.sites || {}).length > 1
        ? t("Arbeitsstätten · Anwesenheitsdauer heute gesamt", "Workplaces · total attendance today")
        : label;
    const remaining = this._workProgressDuration(area.remaining);
    const hint = complete ? (mode === "config" ? t("Mindestdauer erreicht", "Minimum duration reached") : "") : active
      ? t("Noch " + remaining + " bis zur automatischen Erfassung", remaining + " until automatic recording")
      : !unavailable ? t("Erfassung pausiert", "Detection paused") : "";
    let statusMarkup = "";
    if (mode === "calendar") statusMarkup = this._workProgressRunningStatus();
    else if (mode === "config" || (!complete && !this._isWorkProgressRunning(area))) {
      statusMarkup = this._workProgressStatus(status, active ? "reachable" : "");
    }
    const heading = "<strong>" + title + siteCount + "</strong>" + statusMarkup;
    const header = date
      ? "<button type='button' class='work-progress-calendar-title' data-progress-date='" + date + "'>" +
        "<span class='work-progress-heading'>" + heading + "</span></button>"
      : "<div class='work-progress-heading'>" + heading + "</div>";
    return "<div class='work-progress-area'>" + header + this._workProgressBar(kind, area, threshold, mode === "calendar") +
      (hint && mode !== "calendar" && (active || area.seconds > 0 || present) ? "<small>" + hint + "</small>" : "") + "</div>";
  }

  _workProgressSitesMarkup(sites, data, { statuses, visitOnly = false } = {}) {
    const t = (de, en) => this._settingsText(de, en);
    return "<ul class='work-progress-sites'>" + sites
      .filter((site) => data[site.id] && (!visitOnly || data[site.id].visited))
      .map((site) => {
        const { valid, present, visited, seconds } = data[site.id];
        const status = !valid ? t("Standort nicht verfügbar", "Location unavailable")
          : present ? t("Anwesend", "Present")
          : visited ? t("Verlassen · zuvor anwesend", "Left · previously present")
          : t("Heute nicht besucht", "Not visited today");
        return "<li" + (present && valid && statuses ? " class='work-progress-present'" : "") +
          "><span class='office-site-label'>" + this._siteNumber(site) + "<span>" + this._escape(site.name) +
          "</span></span>" + (statuses ? "<small>" + status + "</small>" : "") +
          "<span class='work-progress-site-time'>" + (seconds == null ? t("Dauer unbekannt", "Duration unknown")
            : this._workProgressDuration(seconds)) + "</span></li>";
      }).join("") + "</ul>";
  }

  _workProgressContent(mode, calendar = this._calendarEntity()) {
    const progress = calendar?.attributes?.worklog_detection_progress;
    const sites = calendar?.attributes?.worklog_office_sites || [];
    const t = (de, en) => this._settingsText(de, en);
    if (mode === "detail") {
      if (this._selectedDates?.size !== 1) return "";
      const event = this._eventForDay(this._selected);
      if ((event?.description || "").includes("Manuell geändert zu:")) return "";
      if (this._selected !== progress?.date) {
        const marker = (event?.description || "").match(/(?:^|\n)STEUERTAGE_TIMES:(\{[^\n]*\})/);
        if (!marker) return "";
        let times;
        try { times = JSON.parse(marker[1]); } catch { return ""; }
        const visited = [...new Set([...this._siteIds(event), ...Object.keys(times.office_site_seconds || {})])];
        const details = Object.fromEntries(visited.map((id) => [id, { visited: true, seconds: times.office_site_seconds?.[id] }]));
        return [["office", times.office_seconds], ["home", times.homeoffice_seconds]].map(([kind, seconds]) =>
          seconds ? "<div class='work-progress-area'><div class='work-progress-heading'><strong>" +
            this._workProgressAreaLabel(kind) + "</strong><span>" + this._workProgressDuration(seconds) + "</span></div>" +
            (kind === "office" && visited.length > 1 ? this._workProgressSitesMarkup(sites, details) : "") + "</div>" : ""
        ).join("");
      }
    }
    if (!progress?.threshold) return mode === "config"
      ? "<small>" + t("Noch keine Daten vorhanden", "No data yet") + "</small>" : "";
    if (mode !== "config" && progress.manual) return "";
    const areas = [["office", progress.office], ["home", progress.home]].filter(([, area]) => area);
    if (mode === "calendar") {
      if (!progress.date.startsWith(this._isoDate(this._month).slice(0, 7))) return "";
      return areas.filter(([, area]) => this._isWorkProgressRunning(area))
        .map(([kind, area], index) => this._workProgressAreaMarkup(
          kind, area, progress.threshold, mode, false, index === 0 ? progress.date : null
        )).join("");
    }

    return areas.filter(([, area]) => mode === "config" || area.seconds > 0 || area.active)
      .map(([kind, area]) => {
        const officeSites = sites.filter((site) => site.active || area.sites?.[site.id]?.visited);
        const showSites = kind === "office" && mode !== "config" && area.visited > 1;
        const unknownHomeSignal = kind === "home" && Object.values(
          calendar?.attributes?.worklog_homeoffice_diagnostics?.inputs || {}
        ).some(input => input.state == null);
        const unavailable = !area.valid || unknownHomeSignal;
        const duplicated = mode === "detail" && this._isWorkProgressRunning(area) &&
          progress.date.startsWith(this._isoDate(this._month).slice(0, 7));
        const summary = duplicated ? "" : this._workProgressAreaMarkup(kind, area, progress.threshold, mode, unavailable);
        return summary +
          (kind === "home" && mode === "config" ? this._homeofficeConditions(calendar) : "") +
          (showSites ? this._workProgressSitesMarkup(officeSites, area.sites, {
            statuses: mode === "config", visitOnly: mode === "detail",
          }) : "");
      }).join("");
  }

  _workProgressMarkup(mode, calendar, content = this._workProgressContent(mode, calendar)) {
    const tag = mode === "config" ? "div" : "section";
    return "<" + tag + " class='work-progress " + mode + "-progress' data-work-progress='" + mode + "'" +
      (mode === "config" ? " data-progress-calendar='" + this._escape(calendar.entity_id).replaceAll("'", "&#39;") + "'" : "") +
      (content ? "" : " hidden") + ">" +
      (mode === "config" ? "<dt>" + this._settingsText("Automatische Erfassung heute", "Automatic detection today") +
        "</dt><dd>" + content + "</dd>" : content) + "</" + tag + ">";
  }

  _updateWorkProgressMarkup() {
    this.shadowRoot.querySelectorAll("[data-work-progress]").forEach((row) => {
      const template = document.createElement("template");
      template.innerHTML = this._workProgressMarkup(row.dataset.workProgress, this._hass.states[row.dataset.progressCalendar]);
      const next = template.content.firstElementChild;
      row.hidden = next.hidden;
      this._updateViewChildren(row, next);
    });
    const status = this.shadowRoot.querySelector(".selection-card-header .selection-status");
    if (status) {
      status.hidden = this._selectedDates.size !== 1;
      const markup = this._selectionStatusMarkup(this._selectedDates);
      if (status.innerHTML !== markup) status.innerHTML = markup;
    }
  }

  _formatReachabilityDuration(seconds) {
    if (seconds == null) return "–";
    const t = (de, en) => this._settingsText(de, en);
    const totalMinutes = Math.floor(seconds / 60);
    if (totalMinutes < 1) return t("< 1 Min.", "< 1 min");
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor(totalMinutes / 60) % 24;
    const minutes = totalMinutes % 60;
    const parts = [];
    if (days) parts.push(days + " " + (days === 1 ? t("Tag", "day") : t("Tage", "days")));
    if (hours) parts.push(hours + " " + t("Std.", "h"));
    if (minutes) parts.push(minutes + " " + t("Min.", "min"));
    return parts.join(" ");
  }

  connectedCallback() {
    this._syncTimelineAxes();
    this._syncBerta();
    this._syncBertaPreview();
  }

  disconnectedCallback() {
    this._bertaViewport?.removeEventListener("change", this._onBertaViewportChange);
    this._bertaViewport = null;
    this._onBertaViewportChange = null;
    this._berta?.destroy();
    this._berta = null;
    this._bertaPreviewObserver?.disconnect();
    this._bertaPreviewObserver = this._bertaPreviewElement = null;
    this._bertaPreview?.resetFace();
    this._bertaPreview = null;
    this._personTabsObserver.disconnect();
    this._personNavigation = null;
    this._timelineResizeObserver.disconnect();
    this._timelineAxes.clear();
    this.shadowRoot.querySelector("[data-person-settings-dialog]")?.close();
  }

  _bertaFeedbackForView() {
    const berta = this._berta;
    const user = this._activeUserId;
    const tab = this._tab;
    const person = this._calendarEntityId;
    const month = this._month;
    const scope = this._bertaViewScope;
    const valid = () => Boolean(berta && this._berta === berta && this.isConnected &&
      this._activeUserId === user && this._bertaViewScope === scope && this._tab === tab && this._calendarEntityId === person &&
      (tab !== "calendar" || this._month === month));
    return (key, kind = "success") => {
      if (valid()) berta.respond(key, kind, valid);
    };
  }

  _bertaNavigate(key) {
    this._bertaFeedbackForView()(key, "navigation");
  }

  _syncBertaPreview() {
    if (!this.isConnected) return;
    const element = this._view.querySelector(".berta-preview");
    if (element !== this._bertaPreviewElement) {
      this._bertaPreviewObserver?.disconnect();
      this._bertaPreview?.resetFace();
      this._bertaPreview = null;
      this._bertaPreviewElement = element;
      if (element) {
        this._bertaPreviewObserver ??= new ResizeObserver(() => this._syncBertaPreview());
        this._bertaPreviewObserver.observe(element);
      }
    }
    if (!element?.offsetWidth || this._appearance?.pending) {
      this._bertaPreview?.resetFace();
      this._bertaPreview = null;
      return;
    }
    this._bertaPreview ??= new BertaPreview(element);
    this._bertaPreview.show(this._appearance?.berta ?? "cheeky");
  }

  _syncBerta() {
    if (!this.isConnected || !this._view) return;
    const personality = this._appearance?.berta ?? "cheeky";
    if (personality === "off") {
      this._berta?.destroy();
      this._berta = null;
      this._bertaViewport?.removeEventListener("change", this._onBertaViewportChange);
      this._bertaViewport = this._onBertaViewportChange = null;
      return;
    }
    if (!this._bertaViewport) {
      this._bertaViewport = matchMedia("(max-width: 650px), (hover: none) and (pointer: coarse)");
      this._onBertaViewportChange = () => this._syncBerta();
      this._bertaViewport.addEventListener("change", this._onBertaViewportChange);
    }
    const button = this._view.querySelector("[data-action='berta']");
    const mobile = this._bertaViewport.matches;
    if (this._berta?.button === button && this._berta.mobile === mobile && this._berta.personality === personality) return;
    this._berta?.destroy();
    this._berta = button
      ? new HeaderBerta(this, button, mobile ? null : this._view.querySelector("[data-berta-speech]"))
      : null;
    if (this._berta) this._berta.personality = personality;
  }

  _syncTimelineAxes() {
    const axes = new Set(this.shadowRoot.querySelectorAll("[data-timeline-axis]"));
    for (const axis of this._timelineAxes) {
      if (!axes.has(axis)) this._timelineResizeObserver.unobserve(axis);
    }
    for (const axis of axes) {
      if (!this._timelineAxes.has(axis)) this._timelineResizeObserver.observe(axis);
      this._drawTimelineAxis(axis, axis.clientWidth);
    }
    this._timelineAxes = axes;
  }

  _drawTimelineAxis(axis, width) {
    if (!width) return;
    const { dayStart, dayEnd, start, end } = axis.dataset;
    const from = Number(start);
    const to = Number(end);
    const origin = Number(dayStart);
    const duration = to - from;
    const minSpace = 46;
    const hour = 3600000;
    const step = ([.25, .5, 1, 2, 3, 4, 6, 12].find((hours) =>
      hours * hour / duration * width >= minSpace) || 24) * hour;
    const formatter = new Intl.DateTimeFormat(this._hass.locale?.language || "de-DE", {
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: this._hass.config?.time_zone,
    });
    const stamps = [from];
    for (let tick = origin + Math.ceil((from - origin) / step) * step; tick < to; tick += step) {
      if (Math.min(tick - from, to - tick) / duration * width >= minSpace) stamps.push(tick);
    }
    stamps.push(to);
    const labels = stamps.map((stamp) => stamp === Number(dayEnd) ? "24:00" : formatter.format(stamp));
    const repeated = new Map();
    const markup = stamps.map((stamp, index) => {
      const label = labels[index];
      const duplicate = labels.indexOf(label) !== labels.lastIndexOf(label);
      const ordinal = (repeated.get(label) || 0) + 1;
      repeated.set(label, ordinal);
      return '<span style="inset-inline-start:' + (stamp - from) / duration * 100 + '%">' +
        this._escape(label) + (duplicate ? '<sup>' + ordinal + '</sup>' : "") + '</span>';
    }).join("");
    if (axis.innerHTML !== markup) axis.innerHTML = markup;
  }

  _timelineWindow(timeline, fullDay) {
    const start = Date.parse(timeline.start);
    const end = Date.parse(timeline.end);
    if (fullDay) return [start, end];
    const now = Math.min(end, Math.max(start, Date.parse(timeline.now)));
    let first = Infinity;
    for (const entries of Object.values(timeline.sources)) {
      for (const [status, from] of entries) {
        const stamp = Date.parse(from);
        if (status === "reachable" && stamp >= start && stamp <= now) first = Math.min(first, stamp);
      }
    }
    if (!Number.isFinite(first)) return [start, end];
    const quarter = 15 * 60000;
    return [
      Math.max(start, first - 30 * 60000),
      Math.min(end, start + Math.ceil((now - start) / quarter) * quarter + 60 * 60000),
    ];
  }

  _selectTimelineSpan(event) {
    const mode = event.target.closest?.("[data-timeline-mode]");
    if (mode) {
      const id = mode.closest("[data-timeline-calendar]").dataset.timelineCalendar;
      if (mode.dataset.timelineMode === "day") this._fullDayTimelines.add(id);
      else this._fullDayTimelines.delete(id);
      const calendar = this._calendarEntities().find(item => item.entity_id === id);
      if (calendar) this._updateReachabilityMarkup([calendar]);
      return;
    }
    const track = event.target.closest?.("[data-timeline-track]");
    if (!track) return;
    const timeline = track.closest("[data-reachability-phase]");
    const spans = [...track.querySelectorAll("[data-timeline-span]")];
    const previous = spans.findIndex((span) => span.dataset.timelineSpan === this._timelineSelection?.span);
    const selected = event.target.closest("[data-timeline-span]") ||
      spans[(previous + 1) % spans.length];
    if (!selected) return;
    this._timelineSelection = {
      phase: timeline.dataset.reachabilityPhase,
      source: track.dataset.timelineTrack,
      span: selected.dataset.timelineSpan,
    };
    timeline.querySelector("output").textContent = selected.title;
  }

  _reachabilityTimelineMarkup(calendar, diagnostic, detection = false) {
    const { timeline } = diagnostic;
    if (!timeline || (!detection && !timeline.entities.length)) return "";
    const fullDay = this._fullDayTimelines.has(calendar.entity_id);
    const [start, end] = this._timelineWindow(timeline, fullDay);
    const dayStart = Date.parse(timeline.start);
    const dayEnd = Date.parse(timeline.end);
    const now = Math.min(end, Math.max(start, Date.parse(timeline.now)));
    if (!Number.isFinite(now) || end <= start) return "";
    const t = (de, en) => this._settingsText(de, en);
    const esc = (value) => this._escape(value);
    const locale = this._hass.locale?.language || "de-DE";
    const timeZone = this._hass.config?.time_zone;
    const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
    const detailFormat = new Intl.DateTimeFormat(locale, dayEnd - dayStart === 86400000
      ? { dateStyle: "medium", timeStyle: "short", timeZone }
      : { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
          timeZoneName: "shortOffset", timeZone });
    const labels = {
      running: t("Erreichbar · läuft", "Reachable · ongoing"),
      reachable: t("Erreichbar · beendet", "Reachable · ended"),
      unreachable: t("Nicht erreichbar", "Unreachable"),
      unknown: t("Unbekannt", "Unknown"),
      future: t("Zukünftig", "Future"),
    };
    const phase = calendar.entity_id + ":" + timeline.start;
    let message = t("Abschnitt antippen oder per Tastatur auswählen.", "Tap a segment or select it with the keyboard.");
    const proportion = (value) => (value - start) / Math.max(1, end - start) * 100;
    const lane = (id, name, entries, combined = false) => {
      const signalLabels = detection && ["credited", "home_zone", "work_status"].includes(id)
        ? { running: t("Aktiv · läuft", "Active · ongoing"), reachable: t("Aktiv · beendet", "Active · ended"),
            unreachable: t("Inaktiv", "Inactive") } : {};
      const pieces = [];
      let cursor = start;
      for (const [status, from, until, ongoing] of entries) {
        const left = Math.max(start, cursor, Date.parse(from));
        const right = Math.min(now, Date.parse(until));
        if (!Number.isFinite(left) || !Number.isFinite(right) || right < left) continue;
        if (left > cursor) pieces.push(["unknown", cursor, left]);
        pieces.push([ongoing ? "running" : status, left, right]);
        cursor = right;
      }
      if (cursor < now) pieces.push(["unknown", cursor, now]);
      if (now < end) pieces.push(["future", now, end]);
      const segments = pieces.map(([status, left, right]) => {
        const key = status + ":" + left;
        const text = name + " · " + (signalLabels[status] || labels[status]) + " · " + detailFormat.format(left) + " – " +
          detailFormat.format(right) + " · " + this._formatReachabilityDuration((right - left) / 1000);
        const selection = this._timelineSelection;
        if (selection?.phase === phase && selection.source === id && selection.span === key) message = text;
        return '<span class="timeline-segment ' + status + '" data-timeline-span="' + key +
          '" title="' + esc(text) + '" style="inset-inline-start:min(calc(100% - 1px),' + proportion(left) +
          '%);inline-size:' + (proportion(right) - proportion(left)) + '%"></span>';
      }).join("");
      return '<div class="timeline-lane' + (combined ? ' timeline-combined' : '') + '"><span>' + esc(name) +
        '</span><button type="button" class="timeline-track" data-timeline-track="' + esc(id) +
        '" aria-label="' + esc(name + " · " + t("Abschnitte durchgehen", "Cycle through segments")) +
        '">' + segments + '<span class="timeline-now" aria-hidden="true" style="inset-inline-start:min(calc(100% - 1px),' +
        proportion(now) + '%)"></span></button></div>';
    };
    const computerIds = timeline.entities.filter(id => id !== "home_zone" && id !== "work_status");
    const individual = timeline.entities.map((id) =>
      lane(id, (detection && this._homeofficeSignalLabel(id)) || this._hass.states[id]?.attributes?.friendly_name || id,
        timeline.sources[id] || [])
    ).join("");
    const combined = computerIds.length > 1
      ? lane("group", detection ? t("Rechner gemeinsam", "Computers combined") : t("Gemeinsam", "Combined"),
        timeline.combined, true) : "";
    const lanes = (detection ? lane("credited", this._homeofficeSignalLabel("credited"), timeline.sources.credited, true) : "") +
      (detection ? individual + combined : combined + individual);
    const modeName = t("Zeitausschnitt", "Time range");
    const modes = '<div class="timeline-modes" role="group" aria-label="' + modeName + '">' +
      '<button type="button" data-timeline-mode="auto" aria-pressed="' + !fullDay + '">' +
      t("Automatisch", "Automatic") + '</button><button type="button" data-timeline-mode="day" aria-pressed="' +
      fullDay + '">' + t("Ganzer Tag", "Full day") + '</button></div>';
    const axis = '<div class="timeline-axis" data-timeline-axis data-day-start="' + dayStart +
      '" data-day-end="' + dayEnd + '" data-start="' + start + '" data-end="' + end + '"></div>';
    const elapsed = timeline.duration_seconds === 0 ? t("0 Min.", "0 min") :
      this._formatReachabilityDuration(timeline.duration_seconds);
    const legendLabels = detection ? { ...labels,
      running: t("Aktiv · läuft", "Active · ongoing"), reachable: t("Aktiv · beendet", "Active · ended"),
      unreachable: t("Inaktiv / nicht erreichbar", "Inactive / unreachable") } : labels;
    const legend = Object.entries(legendLabels).map(([status, label]) =>
      '<span><i class="timeline-swatch ' + status + '" aria-hidden="true"></i>' + esc(label) + '</span>'
    ).join("");
    return '<details class="reachability-timeline" data-timeline-calendar="' + esc(calendar.entity_id) +
      '" data-reachability-phase="' + esc(phase) + '"><summary><ha-icon icon="mdi:chart-timeline-variant" aria-hidden="true"></ha-icon>' +
      (detection ? t("Erkennungsverlauf", "Detection history") : t("Erreichbarkeitsverlauf", "Reachability history")) + '</summary><div class="timeline-content">' + modes + lanes +
      axis + '<small>' + t("Jetzt", "Now") + ' · ' +
      esc(time.format(now)) + '</small><div class="timeline-total">' +
      (detection ? t("Homeoffice heute angerechnet", "Home office credited today")
        : t("Erreichbarkeit heute gesamt", "Total reachability today")) + ' · <strong>' + esc(elapsed) +
      '</strong></div><div class="timeline-legend">' + legend +
      '</div><output aria-live="polite">' + esc(message) + '</output></div></details>';
  }

  _computerReachabilityMarkup(calendar, showTimeline = true) {
    const attributes = calendar.attributes;
    const diagnostic = attributes.worklog_computer_reachability;
    if (!diagnostic) return "";
    const t = (de, en) => this._settingsText(de, en);
    const entityId = attributes.worklog_device_tracker || attributes.worklog_legacy_signal;
    const name = this._hass.states[entityId]?.attributes?.friendly_name || entityId;
    const active = diagnostic.method === "icmp";
    const group = diagnostic.sources?.length;
    const status = {
      reachable: t("Erreichbar", "Reachable"),
      previously_reachable: t("Nicht mehr erreichbar", "Previously reachable"),
      unreachable: t("Nicht erreichbar", "Unreachable"),
      unavailable: this._homeofficeConditionStatus("computer", null),
    };
    const hints = {
      address_missing: t("Die Entität liefert vorübergehend keine nutzbare IP-Adresse.",
        "The entity is currently missing a usable IP address."),
      address_changed: t("Die IP-Adresse hat sich während der Prüfung erneut geändert.",
        "The IP address changed again during the check."),
      probe_unavailable: t("Home Assistant kann die aktive IP-Prüfung derzeit technisch nicht ausführen. Bei Bedarf kannst du in den Personeneinstellungen den Entitätszustand verwenden.",
        "Home Assistant is currently unable to run the active IP check. If needed, use the entity state in the person settings."),
      unconfirmed: t("Bisher hat der Rechner nicht auf die IP-Prüfung geantwortet. Ist er eingeschaltet und blockiert ICMP, kannst du in den Personeneinstellungen den Entitätszustand verwenden.",
        "The computer has not replied to the IP check. If it is on and blocks ICMP, you can use the entity state in the person settings."),
    };
    const dateTime = new Intl.DateTimeFormat(this._hass.locale?.language || "de-DE", {
      dateStyle: "medium", timeStyle: "short", timeZone: this._hass.config?.time_zone,
    });
    const displayTime = (value) => value ? dateTime.format(new Date(value)) : "–";
    const datePart = new Intl.DateTimeFormat(this._hass.locale?.language || "de-DE", {
      dateStyle: "short", timeZone: this._hass.config?.time_zone,
    });
    const timePart = new Intl.DateTimeFormat(this._hass.locale?.language || "de-DE", {
      timeStyle: "short", timeZone: this._hass.config?.time_zone,
    });
    const timer = (interval, label) => {
      const completed = Boolean(interval.until);
      const duration = this._formatReachabilityDuration(interval.duration_seconds);
      let period;
      if (completed) {
        const start = new Date(interval.since);
        const end = new Date(interval.until);
        const format = datePart.format(start) === datePart.format(end) ? timePart : dateTime;
        const from = format.format(start);
        const to = format.format(end);
        period = t("Erreichbar von " + from + " bis " + to, "Reachable from " + from + " to " + to);
      } else {
        period = t("Erreichbar seit", "Reachable since") + " · " + displayTime(interval.since);
      }
      return "<div class='reachability-timer'><span>" +
        (completed ? t("Letzte Erreichbarkeitsdauer", "Last reachability duration") :
          interval.duration_paused && interval.duration_seconds != null
            ? t("Zuletzt bestätigte Dauer", "Last confirmed duration") : label) +
        "</span><strong>" + this._escape(duration) + "</strong><small>" +
        this._escape(period) + "</small></div>";
    };
    const individualLabel = t("Erreichbarkeitsdauer", "Reachability duration");
    const timing = group
      ? (diagnostic.show_group_duration
        ? timer(diagnostic, t("Gemeinsame Erreichbarkeitsdauer", "Combined reachability duration")) +
          "<small class='reachability-explanation'>" + t("In diesem Zeitraum war jederzeit mindestens eine Entität erreichbar. Überschneidungen werden nur einmal berücksichtigt.",
            "Throughout this period, there was always at least one reachable entity. Overlapping periods count only once.") + "</small>"
        : "")
      : (Object.hasOwn(diagnostic, "duration_seconds") ? timer(diagnostic, individualLabel) : "");
    const lastCheck = active ? "<div class='reachability-last-check'>" +
      "<ha-icon icon='mdi:clock-check-outline' aria-hidden='true'></ha-icon><small>" +
      t("Letzte erfolgreiche Prüfung", "Last successful check") + " · " +
      this._escape(displayTime(diagnostic.last_success)) + "</small></div>" : "";
    const longReachability = diagnostic.long_reachability ? "<small>" +
      t("Dein Arbeitsrechner ist seit mehr als 16 Stunden erreichbar. Wenn du ihn auch außerhalb deiner Arbeitszeit eingeschaltet lässt, kannst du in den Homeoffice-Einstellungen zusätzlich eine Arbeitsstatus-Entität hinterlegen.",
        "Your work computer has been reachable for more than 16 hours. If you also leave it on outside work hours, you can add a work-status entity in your home office settings.") +
      "</small>" : "";
    const state = Object.hasOwn(status, diagnostic.status) ? diagnostic.status : "unavailable";
    const methodLabel = (method) => method === "icmp" ? t("Aktive IP-Prüfung", "Active IP check") :
      t("Entitätsbasierte Erkennung", "Entity-based detection");
    const method = group ? t("Mindestens eine Entität muss erreichbar sein", "At least one entity must be reachable")
      : methodLabel(diagnostic.method);
    const details = group ? "<section class='reachability-sources'><strong>" +
      t("Einzelne Entitäten", "Individual entities") + "</strong>" + diagnostic.sources.map((source) => {
      const id = source.entity_id;
      const name = this._hass.states[id]?.attributes?.friendly_name || id;
      return "<div><div class='reachability-header'><div class='reachability-device'><strong>" + this._escape(name) +
        "</strong><small>" + methodLabel(source.method) + (source.address ? " · " + this._escape(source.address) : "") +
        "</small>" + (hints[source.issue] ? "<small>" + hints[source.issue] + "</small>" : "") +
        "</div><span class='reachability-status source-status " + (source.status === "unavailable" && source.issue !== "probe_unavailable" ? "" : source.status) + "'>" +
        this._escape(status[source.status] || status.unavailable) + "</span></div>" +
        (source.duration_seconds != null ? timer(source, individualLabel) : "") + "</div>";
    }).join("") + "</section>" : "";
    return "<div class='computer-reachability' data-computer-reachability='" + this._escape(calendar.entity_id) +
      "'><dt>" + t("Rechnererreichbarkeit", "Computer reachability") + "</dt><dd>" +
      "<div class='reachability-header'><ha-icon class='reachability-monitor' icon='mdi:monitor' aria-hidden='true'></ha-icon>" +
      "<div class='reachability-device'><strong>" + this._escape(group ? t("Arbeitsrechner", "Work computers") : name || "–") + "</strong><small>" + method +
      (active && diagnostic.address ? " · " + this._escape(diagnostic.address) : "") + "</small></div>" +
      "<span class='reachability-status " + (state === "unavailable" && diagnostic.issue !== "probe_unavailable" ? "" : state) +
      "'>" + this._escape(status[state]) + "</span></div>" +
      timing + lastCheck + details + (!showTimeline || attributes.worklog_homeoffice_diagnostics ? "" :
        this._reachabilityTimelineMarkup(calendar, diagnostic)) + longReachability +
      (hints[diagnostic.issue] ? "<small>" + hints[diagnostic.issue] + "</small>" : "") + "</dd></div>";
  }

  _personPicture(calendar) {
    return this._hass.states[calendar.attributes.worklog_person_entity]?.attributes?.entity_picture;
  }

  _profileAvatar(calendar) {
    const picture = this._personPicture(calendar);
    return typeof picture === "string" && picture
      ? "<img class='profile-avatar' alt='' src='" + this._escape(picture).replaceAll("'", "&#39;") + "'>"
      : "<ha-icon class='profile-avatar' icon='mdi:account-circle-outline' aria-hidden='true'></ha-icon>";
  }

  _configMarkup(calendars, personTabs) {
    const calendar = this._calendarEntity();
    const profile = calendar ? (() => {
      const a = calendar.attributes || {};
      const homeofficeEnabled = a.worklog_homeoffice_enabled !== false && a.worklog_homeoffice_enabled !== "false";
      const workCalendar = a.worklog_work_calendar_entity
        ? (this._hass.states[a.worklog_work_calendar_entity]?.attributes?.friendly_name || a.worklog_work_calendar_entity)
        : "Nicht ausgewählt – reine Zonenerkennung";
      const thresholdHours = Number(a.worklog_threshold_hours ?? (a.worklog_threshold_minutes != null ? a.worklog_threshold_minutes / 60 : 2));
      const thresholdLabel = thresholdHours.toLocaleString(this._hass?.locale?.language || "de-DE", { maximumFractionDigits: 1 });
      const rows = [["Person", a.worklog_person_entity],
        ["Homeoffice-Erfassung", homeofficeEnabled ? "Aktiv" : "Deaktiviert"],
        ...(homeofficeEnabled ? [["Home-Zone", a.worklog_home_zone_entity],
          ...(!a.worklog_computer_reachability ? [["Homeoffice-Gerät", (() => {
            const entityId = a.worklog_device_tracker || a.worklog_legacy_signal || a.worklog_homeoffice_signal;
            const state = entityId ? this._hass.states[entityId] : null;
            const name = state?.attributes?.friendly_name || entityId || "Nicht eingerichtet";
            return state && ["unknown", "unavailable"].includes(state.state)
              ? name + " (derzeit nicht erreichbar; bei ausgeschaltetem Gerät normal)"
              : name;
          })()]] : [])] : []),
        ["Arbeitsstätten (Zonen)", (a.worklog_office_zone_entities || (a.worklog_office_zone_entity ? [a.worklog_office_zone_entity] : [])).join(", ") || "Nicht eingerichtet"],
        ["Arbeitskalender", workCalendar],
        ["Gesetzliche Feiertage", a.worklog_holiday_country
          ? [a.worklog_holiday_country, a.worklog_holiday_subdivision].filter(Boolean).join(" · ")
          : "Ausgeblendet"],
        ["Schwellwert", thresholdLabel + " Stunden"]];
      const settings = this._settingsText("Konfiguration", "Configuration");
      const id = a.worklog_entry_id || calendar.entity_id;
      const issues = this._configIssues(calendar, calendars);
      const avatar = this._profileAvatar(calendar);
      return "<article class='config-card' data-profile-id='" + this._escape(id).replaceAll("'", "&#39;") +
        "'><header class='section-heading config-title'>" +
        avatar + "<span class='profile-identity'><h3>" + this._escape(this._calendarLabel(calendar)) +
        "</h3><span data-profile-status>" + this._configStatusSummary(issues) + "</span></span>" + (this._hass.user?.is_admin
          ? "<button type='button' class='settings-link text-button' data-edit-person='" +
            this._escape(a.worklog_entry_id || "").replaceAll("'", "&#39;") + "'>" +
            this._settingsText("Person bearbeiten", "Edit person") + "</button>" : "") +
        "</header>" +
        "<div class='profile-body'>" +
        "<section class='person-configuration' aria-label='" + settings + "'><h4>" + settings + "</h4><dl>" +
        rows.map(([k,v]) => "<div><dt>" + k + "</dt><dd>" + this._escape(v || "Nicht eingerichtet") + "</dd></div>").join("") +
        this._regularWorkdaysMarkup(calendar) + "</dl>" +
        this._configFeedbackMarkup(calendar, calendars, issues) +
        (!(a.worklog_office_zone_entities?.length || a.worklog_office_zone_entity) ? "<p class='muted'>Keine Arbeitszone hinterlegt: Bürotage werden nicht automatisch erkannt.</p>" : "") +
        "</section>" + this._personDetectionMarkup(calendar) + "</div></article>";
    })() : "";
    const t = (de, en) => this._settingsText(de, en);
    const badge = "<span class='header-badge'>" + calendars.length + " " +
      (calendars.length === 1 ? t("Person", "Person") : t("Personen", "People")) + "</span>";
    const manage = this._hass.user?.is_admin
      ? "<p class='muted'><a href='/config/integrations'>" +
        t("Personen in Geräte &amp; Dienste hinzufügen oder entfernen",
          "Add or remove people in Devices &amp; services") + "</a></p>"
      : "";
    const prompt = calendars.length
      ? t("Wähle eine Person aus, um ihr Arbeitsprofil anzuzeigen.", "Select a person to view their work profile.")
      : t("Richte zuerst eine Person über Einstellungen → Geräte &amp; Dienste → Integration hinzufügen → Steuertage ein.",
          "Set up a person under Settings → Devices &amp; services → Add integration → Steuertage.");
    return "<ha-card class='config-view'>" +
      this._viewHeader(t("PERSONEN & EINSTELLUNGEN", "PEOPLE & SETTINGS"), t("Konfiguration", "Configuration"),
        t("Personen verwalten, individuelle Arbeitsprofile konfigurieren und die automatische Erkennung überprüfen.",
          "Manage people, configure individual work profiles, and review automatic detection."), badge) +
      personTabs + (profile || "<p>" + prompt + "</p>") + manage +
      "<p class='muted'><strong>" + t("Hilfe bei der Einrichtung", "Setup help") + "</strong><br>" +
      t("Der Einrichtungsassistent auf unserer Webseite unterstützt dich Schritt für Schritt bei der Konfiguration von Steuertage.",
        "The setup advisor on our website guides you through configuring Steuertage step by step.") +
      " <a href='" + STEUERTAGE_SETUP + "' target='_blank' rel='noopener noreferrer'>" +
      t("Einrichtungsassistent öffnen", "Open setup advisor") + "</a></p>" +
      "<section class='personalization' aria-labelledby='personalization-title'>" +
      "<div class='section-heading'><h3 id='personalization-title'>" + t("Personalisierung", "Personalization") + "</h3></div>" +
      this._bertaSettingsMarkup() + this._appearanceMarkup() + "</section></ha-card>";
  }

  _bindAppearanceSlider(selector, attribute, values, save) {
    const track = this.shadowRoot.querySelector(selector);
    if (!track) return;
    const options = { signal: this._viewListeners.signal };
    let pointer;
    let suppressClick = false;
    const reset = () => {
      pointer = undefined;
      track.removeAttribute("data-dragging");
      track.style.removeProperty("--contrast-position");
    };
    track.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0 || track.querySelector(`[${attribute}][aria-disabled="true"]`)) return;
      suppressClick = false;
      const button = event.target.closest(`[${attribute}][aria-pressed="true"]`);
      if (!button) return;
      pointer = {
        id: event.pointerId, x: event.clientX, y: event.clientY,
        index: values.indexOf(button.getAttribute(attribute)),
        width: track.clientWidth - 4,
      };
    }, options);
    track.addEventListener("pointermove", event => {
      if (pointer?.id !== event.pointerId) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      if (!pointer.dragging) {
        if (Math.abs(dy) > 5 && Math.abs(dy) >= Math.abs(dx)) { reset(); return; }
        if (Math.abs(dx) < 5) return;
        pointer.dragging = true;
        track.setAttribute("data-dragging", "");
        track.setPointerCapture(event.pointerId);
      }
      pointer.position = Math.max(0, Math.min(values.length - 1, pointer.index + dx * values.length / pointer.width));
      track.style.setProperty("--contrast-position", pointer.position);
    }, options);
    track.addEventListener("pointerup", event => {
      if (pointer?.id !== event.pointerId) return;
      const index = pointer.dragging ? Math.round(pointer.position) : null;
      suppressClick = index !== null;
      reset();
      if (index !== null) save(values[index]);
    }, options);
    track.addEventListener("pointercancel", reset, options);
    track.addEventListener("lostpointercapture", reset, options);
    track.addEventListener("pointerleave", () => { if (!pointer?.dragging) reset(); }, options);
    track.addEventListener("click", event => {
      const button = event.target.closest(`[${attribute}]`);
      if (button && (!suppressClick || event.detail === 0)) save(button.getAttribute(attribute));
    }, options);
    track.addEventListener("keydown", event => {
      const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (!step || track.querySelector(`[${attribute}][aria-disabled="true"]`)) return;
      event.preventDefault();
      const selected = track.querySelector(`[${attribute}][aria-pressed="true"]`);
      const index = values.indexOf(selected?.getAttribute(attribute));
      const next = values[Math.max(0, Math.min(values.length - 1, index + step))];
      save(next);
      track.querySelector(`[${attribute}="${next}"]`)?.focus({ preventScroll: true });
    }, options);
  }

  _brandLogoMarkup() {
    return "<img src='/steuertage_brand/icon.png?v=" + encodeURIComponent(this._panel?.config?.version || "") + "' alt='' loading='lazy'>";
  }

  _bertaSettingsMarkup() {
    const t = (de, en) => this._settingsText(de, en);
    const state = this._appearance;
    const mode = state?.berta ?? "cheeky";
    const choices = [
      [t("Berta aus", "Berta off"), t("Berta bleibt ausgeschaltet. Das Steuertage-Logo wird ohne Animationen angezeigt.",
        "Berta stays off. The Steuertage logo is displayed without animation.")],
      [t("Sachlich", "Matter-of-fact"), t("„Der Homeoffice-Tag wurde erfolgreich eingetragen.“",
        "“The home office day was recorded successfully.”")],
      [t("Frech (Standard)", "Cheeky (default)"), t("„Heute war der Arbeitsweg wieder besonders lang, was?“",
        "“Another especially long commute today, huh?”")],
      [t("Hämisch", "Sarcastic"), t("„Vom Bett zum Schreibtisch. Hoffentlich hast du den Berufsverkehr überlebt!“",
        "“From bed to desk. I hope you survived rush hour!”")],
    ];
    return "<section class='export-period berta-settings' aria-labelledby='berta-settings-title'>" +
      "<div class='section-heading'><div><h4 id='berta-settings-title'>" + t("Bertas Persönlichkeit", "Berta’s personality") + "</h4>" +
      "<div class='berta-intro'><div><p>" +
      t("Berta ist das Steuertage-Maskottchen. Sie begleitet dich durch die Anwendung und reagiert auf deine Aktionen.",
        "Berta is the Steuertage mascot. She accompanies you through the app and reacts to your actions.") +
      "</p><p>" + t("Wähle ihren Tonfall oder schalte sie aus. Die Auswahl gilt für dein Home-Assistant-Konto.",
        "Choose her tone or turn her off. This setting applies to your Home Assistant account.") +
      "</p></div><span class='berta-preview' aria-hidden='true'>" + this._brandLogoMarkup() + "<span data-berta-preview-face></span></span></div>" +
      "</div></div><div class='appearance-options' role='group' aria-labelledby='berta-settings-title'>" +
      choices.map(([label], index) => {
        const value = BERTA_PERSONALITIES[index];
        return "<button type='button' class='contrast-segment' data-berta-personality='" + value + "' aria-pressed='" +
          (value === mode) + "'" + (!state || state.pending || state.bertaSaving ? " aria-disabled='true'" : "") +
          ">" + label + "</button>";
      }).join("") + "</div><p class='muted' data-berta-example aria-live='polite'>" + choices[BERTA_PERSONALITIES.indexOf(mode)][1] +
      (state?.bertaError ? " " + t("Die Auswahl konnte nicht gespeichert werden.", "Could not save your selection.") : "") + "</p></section>";
  }

  _appearanceMarkup() {
    const t = (de, en) => this._settingsText(de, en);
    const levels = [
      [t("Standard", "Standard"), t("Unveränderte Darstellung deines Home-Assistant-Themes.", "Original appearance of your Home Assistant theme.")],
      [t("Erhöht", "Enhanced"), t("Verbesserter Schriftkontrast bei unveränderten Hintergründen.", "Improved text contrast with unchanged backgrounds.")],
      [t("Hoch", "High"), t("Verbesserter Schriftkontrast und weniger transparente Hintergründe.", "Improved text contrast and less transparent backgrounds.")],
    ];
    const state = this._appearance;
    const mode = state?.mode ?? "standard";
    const title = t("Kontrast & Lesbarkeit", "Contrast & Readability");
    return "<section class='export-period appearance-settings'><div class='section-heading'><div>" +
      "<h4 id='appearance-title'>" + this._escape(title) + "</h4><p>" +
      t("Passe die Darstellung an dein Home-Assistant-Theme an.", "Adjust the appearance to suit your Home Assistant theme.") +
      "</p></div></div><div class='appearance-options' role='group' aria-labelledby='appearance-title'>" +
      levels.map(([label], index) => {
        const value = CONTRAST_LEVELS[index];
        return "<button type='button' class='contrast-segment' data-contrast='" + value + "' aria-pressed='" +
          (value === mode) + "'" + (state?.saving ? " aria-disabled='true'" : "") +
          ">" + label + "</button>";
      }).join("") + "</div><p class='muted' aria-live='polite'>" + levels[CONTRAST_LEVELS.indexOf(mode)][1] +
      (state?.error ? " " + t("Die Einstellung konnte nicht gespeichert oder geladen werden.",
        "The preference could not be saved or loaded.") : "") + "</p><p class='muted appearance-help'>" +
      t("Da Home-Assistant-Themes sehr individuell gestaltet sein können, bieten die Kontraststufen eine optionale Verbesserung der Lesbarkeit. Wenn du mit der Darstellung zufrieden bist, kannst du den Standard-Modus beibehalten.",
        "As Home Assistant themes can vary significantly in appearance, the contrast levels offer an optional way to improve readability. If you are satisfied with the appearance, you can keep the Standard mode enabled.") +
      "</p></section>";
  }

  _automaticBackupMarkup() {
    if (!this._hass.user?.is_admin) return "";
    const locale = this._hass.locale?.language || "de-DE";
    const [title, loading, empty, latest, unavailable] = /^en(?:-|$)/i.test(locale)
      ? ["Automatic backups", "Loading backups …", "No automatic backups yet.", "Latest", "Could not load automatic backups."]
      : ["Automatische Sicherungen", "Sicherungen werden geladen …", "Noch keine automatischen Sicherungen vorhanden.", "Neueste", "Automatische Sicherungen konnten nicht geladen werden."];
    const date = (value) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
    const backups = this._automaticBackups;
    let content = "<small>" + (backups === null ? loading : backups === false ? unavailable : empty) + "</small>";
    if (Array.isArray(backups) && backups.length) {
      content = backups.map(({ filename, created_at }, index) =>
        "<div class='backup-actions'><button type='button' class='export-button' data-automatic-backup='" +
        this._escape(filename) + "'>" + this._escape(date(created_at)) + "</button>" +
        (index === 0 ? "<small>" + latest + "</small>" : "") + "</div>").join("");
    }
    return "<fieldset class='restore-options'><legend>" + title + "</legend>" + content + "</fieldset>";
  }

  async _loadAutomaticBackups() {
    if (!this._hass.user?.is_admin) return;
    try {
      this._automaticBackups = await this._hass.connection.sendMessagePromise({ type: "steuertage/automatic_backups" });
    } catch {
      this._automaticBackups = false;
    }
    this._render();
  }

  _dataManagementMarkup(calendars) {
    const backupContent = this._pendingRestore
      ? "<section class='restore-review-card'><span class='eyebrow'>SICHERUNG WIEDERHERSTELLEN</span><h3>Import prüfen</h3>" +
        "<p class='restore-summary'><strong>" + this._escape(this._pendingRestore.filename) + "</strong><br>" +
        this._pendingRestore.recordCount + " gespeicherte Tage für " + this._pendingRestore.matched.length + " eingerichtete Personen." +
        (this._pendingRestore.backup.coverage?.from && this._pendingRestore.backup.coverage?.to
          ? " Zeitraum: " + this._formatDate(this._pendingRestore.backup.coverage.from) + " bis " + this._formatDate(this._pendingRestore.backup.coverage.to) + "."
          : "") +
        (this._pendingRestore.backup.created_at ? " Erstellt am " + this._escape(new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(new Date(this._pendingRestore.backup.created_at))) + "." : "") +
        (this._pendingRestore.skipped ? " " + this._pendingRestore.skipped + " weitere Personen werden übersprungen." : "") + "</p>" +
        (this._pendingRestore.automaticFilename ? "<p>" +
          (/^en(?:-|$)/i.test(this._hass.locale?.language || "") ? "Restore this automatic backup?" : "Diese automatische Sicherung wiederherstellen?") + "</p>" : "") +
        "<fieldset class='restore-options' " + (this._backupRestoring ? "disabled" : "") + "><legend>Wie sollen die gesicherten Tage eingetragen werden?</legend>" +
        "<label class='restore-option'><input type='radio' name='restore-strategy' value='merge_newer' checked><span><strong>Ergänzen</strong><small>Fehlende Tage hinzufügen und neuere lokale Änderungen behalten.</small></span></label>" +
        "<label class='restore-option'><input type='radio' name='restore-strategy' value='replace'><span><strong>Ersetzen</strong><small>Tage aus der Sicherung überschreiben. Tage, die nicht in der Sicherung stehen, bleiben unverändert.</small></span></label></fieldset>" +
        (this._backupRestoring ? "<p class='restore-progress' role='status'>Wiederherstellung läuft …</p>" : "") +
        "<div class='restore-dialog-actions'><button class='export-button' data-restore-cancel " + (this._backupRestoring ? "disabled" : "") + ">Abbrechen</button>" +
        "<button class='export-button primary' data-restore-confirm " + (this._backupRestoring ? "disabled" : "") + ">Jetzt wiederherstellen</button></div></section>"
      : "<section class='backup-card'><p>Die Sicherung enthält die Verläufe aller in Steuertage eingerichteten Personen – unabhängig von der aktuell ausgewählten Person. Beim Wiederherstellen werden nur aktuell eingerichtete Personen berücksichtigt. Dafür ist ein Home-Assistant-Administrator erforderlich.</p>" +
        "<p>„Ergänzen“ fügt fehlende Tage hinzu und behält neuere lokale Änderungen. „Ersetzen“ überschreibt die gesicherten Tage; Tage, die nicht in der Sicherung stehen, bleiben unverändert.</p>" +
        this._automaticBackupMarkup() +
        "<h3>" + (/^en(?:-|$)/i.test(this._hass.locale?.language || "") ? "Your own backup file" : "Eigene Sicherungsdatei") + "</h3>" +
        "<div class='backup-actions'><button class='export-button' data-backup " + (!calendars.length ? "disabled" : "") + ">Sicherung erstellen</button>" +
        "<button class='export-button' data-restore " + (!calendars.length ? "disabled" : "") + ">Sicherung auswählen</button></div>" +
        (this._backupNotice ? "<div class='backup-feedback " + this._backupNotice.kind + "' role='status'><span class='backup-feedback-icon' aria-hidden='true'>" +
          (this._backupNotice.kind === "success" ? "✓" : this._backupNotice.kind === "error" ? "!" : "↓") +
          "</span><div><strong>" + this._escape(this._backupNotice.title) + "</strong><p>" + this._escape(this._backupNotice.text) + "</p>" +
          (this._preparedBackup ? "<button class='export-button primary' data-save-backup>Datei speichern…</button>" : "") +
          "</div></div>" : "") +
        "<input data-restore-file type='file' accept='application/json,.json' hidden></section>";
    return "<dialog class='data-management-dialog' data-data-management-dialog aria-labelledby='data-management-title'><div class='data-management-content'>" +
      "<header class='data-management-header dialog-close-header'><div><span class='eyebrow'>DATENVERWALTUNG</span><h2 id='data-management-title' tabindex='-1' autofocus>Sicherung &amp; Wiederherstellung</h2><p>Verläufe aller eingerichteten Personen sichern oder aus einer Datei wiederherstellen.</p></div>" +
      "<button type='button' class='dialog-close-button' data-action='data-management-close' aria-label='Datenverwaltung schließen'>×</button></header>" +
      backupContent + "</div></dialog>";
  }

  _bugReportCard() {
    const t = (de, en) => this._settingsText(de, en);
    return "<section class='info-card bug-report-card'><h3>" + t("Fehlerbericht", "Error report") +
      "</h3><p>" + t(
        "Du hast ein Problem mit Steuertage festgestellt? Erstelle einen datenschutzfreundlichen Fehlerbericht, um den Entwickler bei der Fehlersuche zu unterstützen.",
        "Found a problem with Steuertage? Create a privacy-conscious error report to help the developer investigate.",
      ) + "</p><button type='button' class='export-button' data-open-bug-report>" +
      t("Fehlerbericht erstellen", "Create error report") + "</button></section>";
  }

  _bugReportEmail() {
    const t = (de, en) => this._settingsText(de, en);
    const unknown = t("unbekannt", "unknown");
    const version = this._panel?.config?.version || FRONTEND_VERSION || unknown;
    const haVersion = this._hass?.config?.version || unknown;
    const subject = t("Steuertage – Fehlerbericht – Version ", "Steuertage – Error report – Version ") + version;
    const body = [
      t("Hallo,", "Hello,"),
      "",
      t("ich habe ein Problem bei der Verwendung von Steuertage festgestellt.",
        "I ran into a problem while using Steuertage."),
      "",
      t("Systeminformationen:", "System information:"),
      t("- Steuertage-Version: ", "- Steuertage version: ") + version,
      t("- Home-Assistant-Version: ", "- Home Assistant version: ") + haVersion,
      "",
      t("Fehlerbeschreibung:", "Problem description:"),
      t("[Bitte beschreibe das aufgetretene Problem.]", "[Please describe the problem.]"),
      "",
      t("Erwartetes Verhalten:", "Expected behavior:"),
      t("[Was hätte stattdessen passieren sollen?]", "[What should have happened instead?]"),
      "",
      t("Schritte zur Reproduktion:", "Steps to reproduce:"),
      t("[Wie lässt sich das Problem nachvollziehen?]", "[How can the problem be reproduced?]"),
      "",
      t("Häufigkeit des Problems:", "Frequency:"),
      t("[Einmalig, gelegentlich oder dauerhaft?]", "[Once, occasionally, or every time?]"),
      "",
      t("Weitere Informationen:", "Additional information:"),
      t("[Optionale Ergänzungen]", "[Optional details]"),
      "",
      t("Diagnosedatei:", "Diagnostic file:"),
      t("[Bitte die zuvor geprüfte Diagnosedatei bei Bedarf als Anhang hinzufügen.]",
        "[If helpful, attach the diagnostic file after reviewing it.]"),
      "",
      t("Vielen Dank!", "Thank you!"),
    ].join("\n");
    return { subject, body, template: t("Betreff: ", "Subject: ") + subject + "\n\n" + body };
  }

  _bugReportMarkup() {
    const t = (de, en) => this._settingsText(de, en);
    const title = t("Fehlerbericht erstellen", "Create error report");
    const close = t("Schließen", "Close");
    const button = (action, label) =>
      "<button type='button' class='export-button' data-bug-report='" + action + "'>" + label + "</button>";
    const diagnosis = this._hass.user?.is_admin
      ? "<div class='backup-actions'>" +
          button("preview", t("Diagnosedatei ansehen", "View diagnostic file")) +
          button("download", t("Diagnosedatei herunterladen", "Download diagnostic file")) +
        "</div><pre tabindex='0' aria-label='" + t("Vorschau der Diagnosedatei", "Diagnostic file preview") +
          "' data-diagnostic-preview hidden></pre>"
      : "<p>" + t("Die Diagnosedatei für alle Arbeitsprofile kann ein Home-Assistant-Administrator erstellen.",
        "A Home Assistant administrator can create the diagnostic file for all work profiles.") + "</p>";

    const { subject, body, template } = this._bugReportEmail();
    const mailto = "mailto:" + SUPPORT_EMAIL + "?subject=" + encodeURIComponent(subject) +
      "&body=" + encodeURIComponent(body.replaceAll("\n", "\r\n"));

    return "<dialog class='data-management-dialog' data-bug-report-dialog aria-labelledby='bug-report-title'>" +
      "<div class='data-management-content bug-report-content'>" +
        "<header class='data-management-header dialog-close-header'><div>" +
          "<h2 id='bug-report-title' tabindex='-1' autofocus>" + title + "</h2></div>" +
          "<button type='button' class='dialog-close-button' aria-label='" + close + "'>×</button></header>" +
        "<section class='backup-card'><h3>" + t("E-Mail an den Support", "Email support") + "</h3>" +
          "<p><strong><a data-bug-report-mailto href=\"" + this._escape(mailto) + "\">" + SUPPORT_EMAIL + "</a></strong></p>" +
          "<p>" + t("Öffne den E-Mail-Entwurf über die Adresse oder kopiere die Vorlage. Ergänze deine Fehlerbeschreibung vor dem Versand in deinem E-Mail-Programm.",
            "Open the email draft using the address or copy the template. Add your problem description in your email app before sending.") + "</p>" +
          "<textarea rows='8' readonly aria-label='" + t("E-Mail-Vorlage", "Email template") +
          "' data-bug-report-email>" + this._escape(template) + "</textarea>" +
          "<div class='backup-actions'>" + button("address", t("E-Mail-Adresse kopieren", "Copy email address")) +
          button("email", t("E-Mail-Text kopieren", "Copy email text")) + "</div></section>" +
        "<section class='backup-card'><h3>" + t("Diagnosedatei", "Diagnostic file") + "</h3>" +
          "<p><strong>" + t("Deine Daten bleiben unter deiner Kontrolle.", "Your data stays under your control.") + "</strong></p>" +
          "<p>" + t(
            "Die Diagnosedatei wird lokal in deiner Home-Assistant-Installation erstellt. Steuertage versucht, personenbezogene und sensible Informationen aus dem Export auszuschließen.",
            "The diagnostic file is created locally in your Home Assistant installation. Steuertage aims to exclude personal and sensitive information from the export.",
          ) + "</p><p>" + t(
            "Bitte prüfe die Datei vor dem Versand sorgfältig auf Informationen, die du nicht weitergeben möchtest. Du kannst die heruntergeladene Datei bei Bedarf bearbeiten oder deinen Fehlerbericht vollständig ohne Diagnosedatei versenden.",
            "Before sending, review the file carefully for information you would prefer to keep private. You can edit the downloaded file or send your error report without it.",
          ) + "</p><p>" + t(
            "Es werden keine Informationen automatisch an den Entwickler oder an externe Dienste übertragen.",
            "No information is automatically sent to the developer or to external services.",
          ) + "</p>" + diagnosis + "</section>" +
        "<p role='status' data-bug-report-status></p>" +
        "<div class='restore-dialog-actions'>" + button("close", close) + "</div>" +
      "</div></dialog>";
  }

  _bindBugReportActions(dialog) {
    const t = (de, en) => this._settingsText(de, en);
    const status = dialog.querySelector("[data-bug-report-status]");
    const preview = dialog.querySelector("[data-diagnostic-preview]");
    const email = dialog.querySelector("[data-bug-report-email]");
    const buttons = ["preview", "download"].map(action => dialog.querySelector("[data-bug-report='" + action + "']"));
    let session = {};

    this._resetBugReport = () => {
      session = {};
      status.textContent = "";
      if (preview) {
        preview.hidden = true;
        preview.textContent = "";
        buttons.forEach(button => { button.disabled = false; });
      }
    };
    dialog.onclose = () => {
      if (!dialog.open) this._resetBugReport();
    };
    dialog.querySelector("[data-bug-report='close']").addEventListener("click", () => dialog.close());

    const copy = async (value) => {
      const current = session;
      try {
        await navigator.clipboard.writeText(value);
        if (current !== session || !dialog.open) return;
        status.textContent = t("In die Zwischenablage kopiert.", "Copied to the clipboard.");
      } catch {
        if (current !== session || !dialog.open) return;
        if (value === email.value) email.select();
        status.textContent = t("Die Zwischenablage ist nicht verfügbar. Kopiere den Inhalt bitte manuell.",
          "The clipboard is unavailable. Please copy the content manually.");
      }
    };
    dialog.querySelector("[data-bug-report='address']").addEventListener("click", () => copy(SUPPORT_EMAIL));
    dialog.querySelector("[data-bug-report='email']").addEventListener("click", () => copy(email.value));

    const showDiagnostic = async (download) => {
      const current = session;
      try {
        if (!current.json) {
          buttons.forEach(button => { button.disabled = true; });
          status.textContent = t("Diagnosedatei wird erstellt …", "Creating diagnostic file …");
          const { filename, report } = await this._hass.connection.sendMessagePromise({ type: "steuertage/diagnostics" });
          if (current !== session || !dialog.open || !preview.isConnected) return;
          current.json = JSON.stringify(report, null, 2) + "\n";
          current.filename = filename;
        }
        if (download) {
          const url = URL.createObjectURL(new Blob([current.json], { type: "application/json" }));
          const link = document.createElement("a");
          link.href = url;
          link.download = current.filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          status.textContent = t("Download gestartet.", "Download started.");
        } else {
          preview.textContent = current.json;
          preview.hidden = false;
          preview.focus();
          status.textContent = t("Vorschau geöffnet.", "Preview opened.");
        }
      } catch {
        if (current === session && dialog.open) {
          status.textContent = t("Die Diagnosedatei konnte nicht bereitgestellt werden. Bitte versuche es erneut.",
            "The diagnostic file could not be prepared. Please try again.");
        }
      } finally {
        if (current === session) buttons.forEach(button => { button.disabled = false; });
      }
    };
    buttons[0]?.addEventListener("click", () => showDiagnostic(false));
    buttons[1]?.addEventListener("click", () => showDiagnostic(true));
  }

  _exportRows() {
    const byDate = new Map();
    (this._exportEvents || []).forEach((event) => {
      const date = (event.start || "").slice(0, 10);
      if (date >= this._exportFrom && date <= this._exportTo && !byDate.has(date)) byDate.set(date, event);
    });
    return [...byDate.entries()]
      .filter(([, event]) => this._type(event) !== "no_work")
      .sort((a,b) => a[0].localeCompare(b[0])).map(([date,event]) => ({
        date, type: this._type(event), label: this._label(this._type(event)),
        mixed: this._isMixedEvent(event),
        officeSiteIds: this._siteIds(event),
        manual: (event.description || "").includes("Manuell geändert"),
        review: this._requiresReachabilityReview(event),
      }));
  }

  _countsForRows(rows) {
    const homeofficeEnabled = this._homeOfficeEnabled();
    const counts = { office: 0, home_office: 0, mixed: 0, business_trip: 0, sick_leave: 0, vacation: 0, needs_review: 0, tracking: 0 };
    rows.forEach((row) => {
      if (row.review && row.type !== "needs_review") counts.needs_review++;
      if (row.type === "home_office" && !homeofficeEnabled) return;
      if (row.type in counts && row.type !== "mixed") counts[row.type]++;
      if (homeofficeEnabled && row.mixed) counts.mixed++;
    });
    counts.workdays = counts.office + counts.home_office + counts.business_trip;
    counts.manual = rows.filter((row) => row.manual).length;
    return counts;
  }

  _monthlySummary(rows) {
    const months = new Map();
    rows.forEach((row) => {
      const month = row.date.slice(0, 7);
      if (!months.has(month)) months.set(month, []);
      months.get(month).push(row);
    });
    return [...months.entries()].map(([month, monthRows]) => ({ month, ...this._countsForRows(monthRows) }));
  }

  _exportMarkup(personTabs) {
    const t = (de, en) => this._settingsText(de, en);
    const header = this._viewHeader(t("AUSWERTUNG & DATENSICHERUNG", "REPORTS & BACKUPS"),
      t("Daten & Export", "Data & Export"),
      t("Steuerlich relevante Tage auswerten, exportieren und Verläufe sichern oder wiederherstellen.",
        "Review and export days for tax purposes, or back up and restore your history."),
      "<span class='header-badge'>CSV · TXT · HTML · PDF</span>");
    const backups = "<div class='backup-launch'><button type='button' class='export-button' data-open-data-management>" +
      t("Sicherung &amp; Wiederherstellung verwalten", "Manage backup &amp; restore") + "</button></div>";
    const overview = "<ha-card class='export-view'>" + header + personTabs;
    if (!this._calendarEntity()) {
      return overview + "<p>" + t("Wähle eine Person aus, um ihre Auswertung anzuzeigen.",
        "Select a person to view their report.") + "</p>" + backups + this._bugReportCard() + "</ha-card>";
    }
    const rows = this._exportEvents === null ? null : this._exportRows();
    const homeofficeEnabled = this._homeOfficeEnabled();
    const counts = this._countsForRows(rows || []);
    const stat = (label,value) => "<div class='stat'><span>" + label + "</span><strong>" + (rows === null ? "–" : value) + "</strong></div>";
    const openItems = (rows || []).filter((row) => row.review || row.type === "needs_review" || row.type === "tracking");
    const checklist = rows === null ? "<p>Prüfliste wird geladen …</p>" : openItems.length
      ? "<ul class='checklist'>" + openItems.map((row) => "<li><button class='text-button' data-review-date='" + row.date + "'>" +
        this._formatDate(row.date) + " · " + this._escape(row.review || row.type === "needs_review" ? this._settingsText("Bitte prüfen", "Review required") : "Erkennung läuft") + "</button></li>").join("") + "</ul>"
      : "<p class='validation ok'>Keine offenen Hinweise zur Prüfung in diesem Zeitraum.</p>";
    const monthly = rows === null ? [] : this._monthlySummary(rows);
    const siteGroups = this._siteBreakdown(rows || []);
    const siteSummary = this._relevantSiteCount(siteGroups) > 1
      ? "<details class='data-disclosure' data-disclosure-id='sites' " +
        (this._openDisclosures.has("sites") ? "open" : "") +
        "><summary><span>Arbeitsstätten</span><small>" + counts.office + " Bürotage</small></summary>" +
        "<div class='disclosure-content'><div class='table-wrap'><table><thead><tr><th>Arbeitsstandort</th><th>Tage</th></tr></thead><tbody>" +
        siteGroups.map(({ ids, days }) => "<tr><td>" +
          (this._siteNames(ids, { markup: true }).join(" + ") || "Nicht zugeordnet") +
          "</td><td>" + days + "</td></tr>").join("") +
        "<tr><th>Arbeitsstätte gesamt</th><td>" + counts.office + "</td></tr></tbody></table></div></div></details>"
      : "";
    const monthlyHead = "<th>Monat</th><th>Arbeitsstätte</th>" +
      (homeofficeEnabled ? "<th>Homeoffice</th><th>Mischtage (Info)</th>" : "") +
      "<th>Dienstreisen</th><th>Krank</th><th>Urlaub</th><th>Arbeitstage gesamt</th>";
    const monthlyRows = monthly.map((m) => "<tr><td>" + m.month + "</td><td>" + m.office + "</td>" +
      (homeofficeEnabled ? "<td>" + m.home_office + "</td><td>" + m.mixed + "</td>" : "") +
      "<td>" + m.business_trip + "</td><td>" + m.sick_leave + "</td><td>" + m.vacation + "</td><td>" + m.workdays + "</td></tr>").join("");
    const monthlyTable = rows === null ? "<p>Lade gespeicherte Tage …</p>" : monthly.length ? "<div class='table-wrap'><table><thead><tr>" + monthlyHead +
      "</tr></thead><tbody>" + monthlyRows + "</tbody></table></div>" :
      "<p>Für den gewählten Zeitraum gibt es keine gespeicherten Tage.</p>";
    let table = "<p>Lade gespeicherte Tage …</p>";
    if (rows !== null) table = rows.length ? "<div class='table-wrap'><table><thead><tr><th>Datum</th><th>Erkannter Typ</th><th>Hinweis</th></tr></thead><tbody>" +
      rows.map((r) => "<tr class='" + (r.review || r.type === "needs_review" ? "needs-review" : r.type === "tracking" ? "tracking-row" : "") +
      "'><td>" + this._formatDate(r.date) + "</td><td>" + this._escape(r.label) + (r.mixed ? " <span class='mixed-tag'>Mischtag</span>" : "") + (r.manual ? " <span class='manual-tag'>Manuell geändert</span>" : "") +
      "</td><td>" + (r.review || r.type === "needs_review" ? "<button class='text-button' data-review-date='" + r.date + "'>Bitte im Kalender prüfen</button>" :
      r.type === "tracking" ? "Erkennung noch nicht abgeschlossen" : "—") + "</td></tr>").join("") + "</tbody></table></div>" :
      "<p>Für den gewählten Zeitraum gibt es keine gespeicherten Tage.</p>";
    const disabled = rows === null || this._pendingExportPerson || this._deletingSite || this._refreshingExport ? "disabled" : "";
    const currentPerson = this._calendarEntity()?.attributes?.worklog_person_entity;
    const deletions = this._hass.user?.is_admin && this._historicalSites?.person === currentPerson
      ? this._historicalSites?.deletions || [] : [];
    const logEntries = rows === null ? [] : (this._exportEvents || []).flatMap((event) => {
      const date = (event.start || "").slice(0, 10);
      if (date < this._exportFrom || date > this._exportTo) return [];
      return this._changeHistory(event).map((entry) => ({ ...entry, date }));
    });
    logEntries.push(...deletions);
    logEntries.sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
    const changeLabel = (value) => value === "automatic" ? "Automatik" : this._label(value);
    const currentYear = new Date().getFullYear();
    return overview +
      "<section class='info-card export-check " + (openItems.length ? "has-issues" : "all-clear") + "'><h3>Vor dem Export prüfen</h3>" + checklist + (rows === null ? "" : "<p class='muted'>" + counts.manual + " manuell geänderte Tage im Zeitraum.</p>") + "</section>" +
      "<section class='export-period'><div class='section-heading'><div><span class='eyebrow'>ZEITRAUM</span><h3>Auswertung eingrenzen</h3></div></div><div class='export-controls'>" +
      "<div class='preset-row'>" +
      [currentYear, currentYear - 1, currentYear - 2].map((year) => "<button class='export-button' data-period='year' data-year='" + year + "'>Steuerjahr " + year + "</button>").join("") +
      "<button class='export-button' data-period='month'>Dieser Monat</button><button class='export-button' data-period='week'>Diese Woche</button></div>" +
      "<label>Von <input data-export-from type='date' value='" + this._exportFrom + "'></label>" +
      "<label>Bis <input data-export-to type='date' value='" + this._exportTo + "'></label>" +
      "<button class='export-button' data-download='csv' " + disabled + ">CSV herunterladen</button>" +
      "<button class='export-button' data-download='txt' " + disabled + ">TXT herunterladen</button>" +
      "<button class='export-button' data-download='html' " + disabled + ">HTML herunterladen</button>" +
      "<button class='export-button' data-download='pdf' " + disabled + ">PDF herunterladen</button></div></section>" +
      "<p class='muted'>" + (homeofficeEnabled ? "Mischtage sind in ihrer Hauptkategorie enthalten und werden als Zusatzinformation ausgewiesen. " : "") + "Nur durch diese App erfasste Tage können in der Auswertung berücksichtigt werden.</p>" +
      "<div class='stats export-stats'>" + stat("Tage mit Arbeitsstätte",counts.office) +
      (homeofficeEnabled ? stat("Homeoffice-Tage",counts.home_office) + stat("Davon Mischtage (Info)",counts.mixed) : "") +
      stat("Dienstreisen",counts.business_trip) + stat("Krankheitstage",counts.sick_leave) + stat("Urlaubstage",counts.vacation) +
      stat("Arbeitstage gesamt",counts.workdays) + stat("Bitte prüfen",counts.needs_review) + stat("Erkennung läuft",counts.tracking) + "</div>" +
      siteSummary + this._historicalSitesMarkup() +
      (this._historicalStatus ? "<p role='status'>" + this._escape(this._historicalStatus) + "</p>" : "") +
      "<details class='data-disclosure' data-disclosure-id='monthly' " + (this._openDisclosures.has("monthly") ? "open" : "") + "><summary><span>Monatsübersicht</span><small>" + (rows === null ? "–" : monthly.length + (monthly.length === 1 ? " Monat" : " Monate")) + "</small></summary><div class='disclosure-content'>" + monthlyTable + "</div></details>" +
      "<details class='data-disclosure' data-disclosure-id='daily' " + (this._openDisclosures.has("daily") ? "open" : "") + "><summary><span>Tagesliste</span><small>" + (rows === null ? "–" : rows.length + (rows.length === 1 ? " Tag" : " Tage")) + "</small></summary><div class='disclosure-content'>" + table + "</div></details>" +
      "<details class='data-disclosure change-log' data-disclosure-id='history' " + (this._openDisclosures.has("history") ? "open" : "") + "><summary><span>Änderungslogbuch</span><small>" + logEntries.length + (logEntries.length === 1 ? " Änderung" : " Änderungen") + "</small></summary><div class='disclosure-content'>" +
      "<p class='muted'>Manuelle Änderungen der ausgewählten Person im gewählten Zeitraum.</p>" +
      (logEntries.length ? "<ol class='change-log-list'>" + logEntries.map((entry) => {
        const stamp = entry.timestamp ? new Date(entry.timestamp) : null;
        const timeLabel = stamp && !Number.isNaN(stamp.getTime())
          ? new Intl.DateTimeFormat(this._hass?.locale?.language || "de-DE", { dateStyle: "medium", timeStyle: "short" }).format(stamp)
          : this._formatDate(entry.date);
        const changedBy = entry.changed_by_name || entry.changed_by || "Home-Assistant-Benutzer";
        const title = entry.date
          ? this._escape(entry.deleted_office_site ? "Standortzuordnung entfernt" :
            changeLabel(entry.old_value || "") + " → " + changeLabel(entry.new_value || ""))
          : this._siteNumber(entry) + " " + this._escape(entry.name) + " gelöscht";
        const details = entry.date ? this._siteChangeMarkup(entry) : " · " + entry.days + " betroffene Arbeitstage";
        return "<li><span><strong>" + title + "</strong><small>" + this._escape(timeLabel) +
          " · " + this._escape(changedBy) + details + "</small></span></li>";
      }).join("") + "</ol>" : "<p>Für diesen Zeitraum sind keine manuellen Änderungen gespeichert.</p>") + "</div></details>" +
      backups + this._bugReportCard() + "</ha-card>";
  }

  async _loadExportEvents({ keepEvents = false } = {}) {
    const pending = this._calendarEntities().find(item => item.entity_id === this._pendingExportPerson);
    if (!pending) {
      this._pendingExportPerson = null;
      this._loadHistoricalSites();
    }
    const entity = pending ?? this._calendarEntity(), entityId = entity?.entity_id;
    const key = entityId + ":" + this._exportFrom + ":" + this._exportTo;
    if (!entityId || !this._hass?.connection) { this._exportEvents = []; this._render(); return; }
    if (key === this._exportKey && (this._exportRequest || this._exportEvents !== null)) return;
    const from = new Date(this._exportFrom + "T00:00:00");
    const lastDay = new Date(this._exportTo + "T00:00:00");
    const queryStart = new Date(from);
    queryStart.setDate(queryStart.getDate() - 1);
    if (Number.isNaN(from.getTime()) || Number.isNaN(lastDay.getTime()) || lastDay < from) {
      this._exportEvents = [];
      this._render();
      return;
    }
    const end = new Date(lastDay);
    end.setDate(end.getDate() + 2);
    this._exportKey = key;
    const request = Symbol();
    this._exportRequest = request;
    this._refreshingExport = keepEvents;
    if (!keepEvents && !pending) this._exportEvents = null;
    const connection = this._hass.connection;
    const person = pending?.attributes.worklog_person_entity;
    const historical = person && this._hass.user?.is_admin
      ? this._requestHistoricalSites(person).then(
        sites => ({ sites }),
        () => ({ error: "Historische Arbeitsstandorte konnten nicht geladen werden." }),
      )
      : Promise.resolve({});
    const apply = async events => {
      const current = () => this._exportRequest === request && this._exportKey === key &&
        this._hass.connection === connection &&
        (this._pendingExportPerson ?? this._calendarEntityId) === entityId;
      if (!current()) return;
      const switchingPerson = this._pendingExportPerson === entityId;
      if (switchingPerson) {
        const { sites, error } = await historical;
        if (!current() || !this._calendarEntities().some(item => item.entity_id === entityId)) return;
        // Keep the visible report attached to its selected tab until the new report is ready.
        this._setCalendarSelection(entityId);
        this._exportRequest = request;
        this._exportKey = key;
        this._historicalSites = sites ?? null;
        this._historicalStatus = error ?? "";
      }
      this._refreshingExport = false;
      this._exportEvents = events;
      if (this._tab === "export") {
        this._render();
        if (switchingPerson) this._bertaNavigate("person");
      }
    };
    const stop = this._exportUnsubscribe;
    this._exportUnsubscribe = undefined;
    try {
      await stop?.();
      if (this._exportRequest !== request) return;
      const unsubscribe = await connection.subscribeMessage((message) => apply(
        Array.isArray(message?.events) ? message.events :
          Array.isArray(message?.event?.events) ? message.event.events : [],
      ), { type: "calendar/event/subscribe", entity_id: entityId, start: queryStart.toISOString(), end: end.toISOString() });
      if (this._exportRequest === request) this._exportUnsubscribe = unsubscribe;
      else await unsubscribe();
    } catch {
      await apply([]);
    }
  }

  _setBackupNotice(kind, title, text) {
    this._backupNotice = { kind, title, text };
    this._render();
  }

  async _downloadBackup() {
    const feedback = this._bertaFeedbackForView();
    const request = this._backupPreparation = Symbol();
    this._preparedBackup = null;
    this._backupNotice = null;
    try {
      const backup = await this._hass.connection.sendMessagePromise({ type: "steuertage/export_history" });
      if (this._backupPreparation !== request) return;
      const { people, coverage, created_at: createdAt } = backup;
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const recordCount = people.reduce((total, person) => total + Object.keys(person.records || {}).length, 0);
      const createdLabel = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(createdAt));
      const coverageLabel = coverage.from && coverage.to
        ? this._formatDate(coverage.from) + " bis " + this._formatDate(coverage.to)
        : "noch keine Tage gespeichert";
      this._preparedBackup = {
        blob,
        filename: "steuertage-sicherung-alle-personen.json",
        peopleCount: people.length,
        recordCount,
      };
      this._setBackupNotice(
        "ready",
        "Sicherung erstellt",
        recordCount + " Tage für " + people.length + " Personen. Zeitraum: " + coverageLabel +
        ". Erstellt am " + createdLabel + ". Wähle „Datei speichern“, um den Speicherort festzulegen."
      );
      feedback("backup");
    } catch (error) {
      if (this._backupPreparation !== request) return;
      this._setBackupNotice("error", "Sicherung fehlgeschlagen", "Die Sicherung konnte nicht erstellt werden. Bitte melde dich mit einem Home-Assistant-Administrator an.");
      feedback("error", "error");
    }
  }

  async _savePreparedBackup() {
    const prepared = this._preparedBackup;
    if (!prepared) return;
    try {
      if (typeof window.showSaveFilePicker === "function") {
        const handle = await window.showSaveFilePicker({
          suggestedName: prepared.filename,
          types: [{ description: "Steuertage-Sicherung", accept: { "application/json": [".json"] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(prepared.blob);
        await writable.close();
        this._preparedBackup = null;
        this._setBackupNotice("success", "Sicherung gespeichert", prepared.filename + " wurde am ausgewählten Speicherort gespeichert.");
        return;
      }
      const url = URL.createObjectURL(prepared.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = prepared.filename;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      this._preparedBackup = null;
      this._setBackupNotice("success", "Download gestartet", prepared.filename + " wurde an den Browser übergeben. Der Browser verwaltet den Speicherort.");
    } catch (error) {
      if (error?.name === "AbortError") return;
      this._setBackupNotice("error", "Datei konnte nicht gespeichert werden", error?.message || "Bitte versuche es erneut.");
    }
  }

  async _prepareRestore(file, automaticFilename) {
    if ((!file && !automaticFilename) || this._preparingRestore) return;
    this._preparingRestore = true;
    this._backupNotice = null;
    try {
      const backup = automaticFilename
        ? await this._hass.connection.sendMessagePromise({ type: "steuertage/automatic_backups", filename: automaticFilename })
        : JSON.parse(await file.text());
      if (backup?.format !== "steuertage_backup") throw new Error("Das ist keine gültige Steuertage-Sicherung.");
      let people;
      if (backup.version === 1 && backup.person_entity && backup.records && typeof backup.records === "object") {
        people = [backup];
      } else if (backup.version === 2 && Array.isArray(backup.people)) {
        people = backup.people;
      } else {
        throw new Error("Das Sicherungsformat wird nicht unterstützt.");
      }
      if (people.length > 100) throw new Error("Die Sicherung enthält zu viele Personen.");
      const available = new Map(this._calendarEntities().map((item) =>
        [item.attributes.worklog_person_entity, item]));
      const matched = people.filter((person) => available.has(person.person_entity));
      const skipped = people.length - matched.length;
      if (!matched.length) throw new Error("Keine Person aus dieser Sicherung ist aktuell in Steuertage eingerichtet.");
      let recordCount = 0;
      for (const person of matched) {
        if (!person.records || typeof person.records !== "object" || Array.isArray(person.records)) {
          throw new Error("Die Sicherung für " + (person.person_name || person.person_entity) + " ist ungültig.");
        }
        recordCount += Object.keys(person.records).length;
      }
      if (recordCount > 100000) throw new Error("Die Sicherung enthält zu viele Datensätze.");
      this._pendingRestore = {
        backup,
        matched,
        skipped,
        recordCount,
        filename: automaticFilename || file?.name || "Steuertage-Sicherung",
        automaticFilename,
      };
      this._render();
    } catch (error) {
      this._pendingRestore = null;
      this._setBackupNotice("error", "Sicherung konnte nicht gelesen werden", error?.message || "Die Datei ist ungültig.");
    } finally {
      this._preparingRestore = false;
    }
  }

  async _restoreBackup() {
    const pending = this._pendingRestore;
    if (!pending || this._backupRestoring) return;
    const feedback = this._bertaFeedbackForView();
    const strategy = this.shadowRoot.querySelector("input[name='restore-strategy']:checked")?.value || "merge_newer";
    this._backupRestoring = true;
    this._render();
    try {
      const source = pending.automaticFilename ? { filename: pending.automaticFilename } : { backup: pending.backup };
      const totals = await this._hass.connection.sendMessagePromise({ type: "steuertage/restore_backup", strategy, ...source });
      this._exportKey = "";
      this._exportEvents = null;
      this._historicalSites = null;
      this._pendingRestore = null;
      this._backupRestoring = false;
      await this._loadExportEvents();
      const skippedText = pending.skipped
        ? " " + pending.skipped + " nicht eingerichtete Personen wurden übersprungen."
        : "";
      this._setBackupNotice(
        "success",
        "Wiederherstellung abgeschlossen",
        totals.imported + " ergänzt, " + totals.replaced + " ersetzt, " + totals.preserved_newer +
        " neuere lokale Einträge behalten, " + totals.invalid + " ungültige verworfen. Datei: " +
        pending.filename + "." + skippedText
      );
      feedback("restore");
    } catch (error) {
      this._pendingRestore = null;
      this._backupRestoring = false;
      this._setBackupNotice("error", "Wiederherstellung fehlgeschlagen", error?.message || "Die Sicherung konnte nicht eingelesen werden.");
      feedback("error", "error");
    }
  }

  _cancelRestore() {
    if (this._backupRestoring) return;
    this._pendingRestore = null;
    this._render();
  }

  _exportReport() {
    const rows = this._exportRows();
    const counts = this._countsForRows(rows);
    const homeOffice = this._homeOfficeEnabled();
    const date = (value) => this._formatDate(value, { day: "2-digit", month: "2-digit", year: "numeric" });
    const measures = [
      ["Arbeitsstätte", "office"],
      ...(homeOffice ? [["Homeoffice", "home_office"]] : []),
      ["Dienstreisen", "business_trip"],
      ["Krankheit", "sick_leave"],
      ["Urlaub", "vacation"],
    ];
    const siteGroups = this._siteBreakdown(rows);
    const relevantSiteCount = this._relevantSiteCount(siteGroups);
    const siteNames = (ids) => this._siteNames(ids, { includeNumbers: relevantSiteCount > 1 });
    const sites = this._officeSites();
    const siteDates = new Map(sites.filter((site) => site.active).map((site) => [site.id, new Set()]));
    const unassignedDates = new Set();
    for (const row of rows) {
      if (row.type !== "office" && !(row.type === "home_office" && row.mixed)) continue;
      if (row.type === "office" && !row.officeSiteIds.length) unassignedDates.add(row.date);
      for (const id of row.officeSiteIds) {
        if (!siteDates.has(id)) siteDates.set(id, new Set());
        siteDates.get(id).add(row.date);
      }
    }
    const siteTable = {
      headers: ["Nr.", "Arbeitsstätte", "Tage"],
      values: this._orderedSites(siteDates.keys()).map(({ id, number, name }) =>
        [number ?? "–", name, siteDates.get(id).size]),
    };
    if (unassignedDates.size) siteTable.values.push(["–", "Nicht zugeordnet (Arbeitsstätte)", unassignedDates.size]);
    const statuses = [["Bitte prüfen", counts.needs_review], ["Erkennung läuft", counts.tracking]];
    const notes = homeOffice ? [["Mischtage (im Haupttyp enthalten)", counts.mixed]] : [];
    const days = {
      headers: ["Datum", "Tagestyp", "Erfassung", "Hinweis", "Arbeitsstandorte"],
      values: rows.map((row) => [
        date(row.date), row.label, row.manual ? "Manuell" : "Automatisch",
        [
          row.mixed ? "Mischtag" : "",
          row.review || row.type === "needs_review" ? "Bitte im Kalender prüfen" : "",
          row.type === "tracking" ? "Erkennung noch nicht abgeschlossen" : "",
        ].filter(Boolean).join(" · "),
        row.type === "office" || (row.type === "home_office" && row.mixed)
          ? siteNames(row.officeSiteIds).join(", ") || (row.type === "office" ? "Nicht zugeordnet" : "") : "",
      ]),
    };
    const hasDayNotes = days.values.some((row) => row[3].trim().length > 0);
    if (!hasDayNotes) {
      days.headers.splice(3, 1);
      days.values.forEach((row) => row.splice(3, 1));
    }
    return {
      person: this._calendarLabel(this._calendarEntity() || { attributes: {}, entity_id: "" }),
      period: date(this._exportFrom) + " bis " + date(this._exportTo),
      generated: new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(new Date()),
      credit: "Steuertage · Version " + (this._panel?.config?.version || "–") + " · Entwickelt von mongrelX15",
      total: counts.workdays,
      measures: measures.map(([label, key]) => [label, counts[key]]),
      notes,
      statuses,
      siteGroups,
      hasDayNotes,
      siteTable,
      showSiteTable: sites.filter((site) => site.active).length > 1,
      months: {
        headers: ["Monat", ...measures.map(([label]) => label), ...(homeOffice ? ["Mischtage"] : []), "Arbeitstage"],
        values: this._monthlySummary(rows).map((month) => [
          month.month, ...measures.map(([, key]) => month[key]), ...(homeOffice ? [month.mixed] : []), month.workdays,
        ]),
      },
      days,
      notice: "Nur durch Steuertage erfasste Tage können in der Auswertung berücksichtigt werden. Steuertage unterstützt die automatische Erfassung auf Grundlage der in Home Assistant vorhandenen Erkennung. Für Richtigkeit und Vollständigkeit deiner Steuererklärung trägst du die Verantwortung. Alle Angaben ohne Gewähr.",
    };
  }

  async _exportLogo() {
    try {
      const image = this.shadowRoot.querySelector(".app-mark img");
      if (!image) return null;
      await image.decode();
      const size = 96;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, size, size);
      const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
      return { url: canvas.toDataURL("image/jpeg", .88), size };
    } catch {
      return null;
    }
  }

  _exportSummarySections(report) {
    return [
      ...(report.showSiteTable ? [{ title: "Arbeitsstättenübersicht", table: report.siteTable }] : []),
      {
        title: "Erkennungsstatus",
        table: { headers: ["Status", "Tage"], values: report.statuses.filter(([, count]) => count > 0) },
      },
      {
        title: "Weitere Kennzahlen",
        table: { headers: ["Kennzahl", "Tage"], values: report.notes },
      },
    ].filter(({ table }) => table.values.length);
  }

  _exportHtml(report, logo) {
    const esc = (value) => this._escape(value);
    const table = ({ headers, values }) => values.length
      ? "<div class='table-wrap'><table><thead><tr>" +
        headers.map((value) => "<th scope='col'>" + esc(value) + "</th>").join("") +
        "</tr></thead><tbody>" + values.map((row) => "<tr>" +
          row.map((value) => "<td>" + esc(value) + "</td>").join("") + "</tr>").join("") +
        "</tbody></table></div>"
      : "<p>Keine gespeicherten Tage in diesem Zeitraum.</p>";
    const summarySections = this._exportSummarySections(report).map(({ title, table: data }) =>
      "<section><h2>" + esc(title) + "</h2>" + table(data) + "</section>").join("");
    const stats = report.measures.map(([label, value]) =>
      "<div><dt>" + esc(label) + "</dt><dd>" + value + "</dd></div>").join("");
    return "<!doctype html><html lang='de'><head><meta charset='utf-8'>" +
      "<meta name='viewport' content='width=device-width, initial-scale=1'><title>Steuertage · Auswertung</title><style>" +
      ":root{color-scheme:light;--bg:#f5f4f0;--fg:#242220;--muted:#5b544b;--panel:#fff;--line:#e4dfd5;--rule:#c8c0b4;--head:#efece5;--stripe:#faf9f6;--accent:#fff0ce;--accent-line:#eac77b}" +
      "@media screen and (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#201e1b;--fg:#f4efe5;--muted:#c7beb0;--panel:#2b2722;--line:#4f483e;--rule:#62584b;--head:#383027;--stripe:#2a2520;--accent:#49371e;--accent-line:#977347}}" +
      "*{box-sizing:border-box}body{font:15px/1.5 system-ui,sans-serif;margin:0;background:var(--bg);color:var(--fg)}" +
      "main{max-width:960px;margin:auto;padding:clamp(16px,5vw,48px)}header{display:flex;align-items:center;gap:14px}" +
      "header img{width:48px;height:48px;border-radius:10px}h1,h2,p{margin:0}h1{font-size:28px}h2{font-size:18px}" +
      ".meta,footer,.details{color:var(--muted)}.meta{margin:12px 0 24px}.total{background:var(--accent);border:1px solid var(--accent-line);border-radius:12px;padding:12px 16px}" +
      ".total strong{display:block;font-size:32px;line-height:1.15}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px;margin:8px 0}" +
      ".stats div{background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:8px 10px}.stats dd{margin:0;font-size:22px;font-weight:700}" +
      "section+section,footer{margin-top:24px}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;margin-top:6px}" +
      "th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}thead{background:var(--head)}tbody tr:nth-child(even){background:var(--stripe)}" +
      "footer{padding-top:10px;border-top:1px solid var(--rule);font-size:12px}footer p+p{margin-top:4px}" +
      "@media print{@page{margin:14mm}body{background:#fff}main{padding:0}.table-wrap{overflow:visible}thead{display:table-header-group}" +
      "h2{break-after:avoid}tr,footer,.stats div,.total{break-inside:avoid}}</style></head><body><main><header>" +
      (logo ? "<img src='" + logo.url + "' alt='' width='48' height='48'>" : "") +
      "<h1>Steuertage · Auswertung</h1></header><p class='meta'>" + esc(report.person) + "<br>" + esc(report.period) +
      " · Erstellt am " + esc(report.generated) + "</p><section aria-label='Gesamtübersicht'><div class='total'>Arbeitstage gesamt<strong>" +
      report.total + "</strong></div><dl class='stats'>" + stats + "</dl></section>" + summarySections +
      "<section><h2>Monatsübersicht</h2>" + table(report.months) + "</section><section><h2>Tagesprotokoll</h2>" +
      table(report.days) + "</section><footer><p>" + esc(report.credit) + "</p><p>" + esc(report.notice) +
      "</p></footer></main></body></html>";
  }

  _exportPdf(report, logo) {
    const ascii = (value) => String(value).normalize("NFC").replace(/[^\x20-\xff]/gu, (char) =>
      ({ "–": "-", "—": "-", "’": "'", "€": "EUR", "…": "..." })[char] ||
      char.normalize("NFKD").replace(/[^\x20-\xff]/g, "") || "?");
    const literal = (value) => "(" + ascii(value).replace(/[\\()]/g, (char) => "\\" + char)
      .replace(/[\x7f-\xff]/g, (char) => "\\" + char.charCodeAt(0).toString(8).padStart(3, "0")) + ")";
    const context = document.createElement("canvas").getContext("2d");
    const wrap = (value, width, size, bold = false) => {
      context.font = (bold ? "bold " : "") + size + "px Arial";
      const lines = [];
      let line = "";
      for (const char of ascii(value).replace(/\s+/g, " ")) {
        if (line && context.measureText(line + char).width > width) {
          const split = line.lastIndexOf(" ");
          lines.push(split < 0 ? line : line.slice(0, split));
          line = split < 0 ? "" : line.slice(split + 1);
        }
        line += char;
      }
      return [...lines, line.trim()];
    };

    const width = 595, height = 842, margin = 42;
    const bodyWidth = width - 2 * margin;
    const pages = [];
    let commands, y;
    const text = (value, x, at, size = 10, bold = false) => {
      commands.push("0.13 0.11 0.08 rg BT /" + (bold ? "F2" : "F1") + " " + size +
        " Tf 1 0 0 1 " + x + " " + at + " Tm " + literal(value) + " Tj ET");
    };
    const rect = (x, top, w, h, color) => commands.push(color + " rg " + x + " " + (top - h) + " " + w + " " + h + " re f");
    const startPage = () => {
      commands = [];
      pages.push(commands);
      y = height - margin;
      if (pages.length > 1) {
        text("Steuertage · Auswertung", margin, y, 12, true);
        y -= 24;
      }
    };
    const footerLines = wrap(report.notice, bodyWidth, 8);
    const footerTop = 53 + 10 * footerLines.length;
    startPage();
    if (logo) commands.push("q 38 0 0 38 " + margin + " " + (y - 32) + " cm /Logo Do Q");
    text("Steuertage · Auswertung", margin + (logo ? 50 : 0), y - 13, 23, true);
    y -= 50;
    for (const line of wrap(report.person, bodyWidth, 12, true)) {
      if (y < footerTop + 16) startPage();
      text(line, margin, y, 12, true);
      y -= 15;
    }
    text(report.period + " · Erstellt am " + report.generated, margin, y);
    y -= 17;
    if (y < footerTop + 145) startPage();
    rect(margin, y, bodyWidth, 55, "1 .92 .68");
    text("Arbeitstage gesamt", margin + 12, y - 18, 11, true);
    text(report.total, margin + 12, y - 43, 24, true);
    y -= 63;
    const gap = 6;
    const tileWidth = (bodyWidth - gap * (report.measures.length - 1)) / report.measures.length;
    report.measures.forEach(([label, count], i) => {
      const x = margin + i * (tileWidth + gap);
      rect(x, y, tileWidth, 40, ".98 .96 .89");
      text(label, x + 7, y - 14, 9);
      text(count, x + 7, y - 32, 16, true);
    });
    y -= 55;

    const table = (title, { headers, values }, widths) => {
      const rowLines = (cells, bold) => cells.map((value, i) => wrap(value, widths[i] - 12, 9, bold));
      const rowHeight = (lines) => Math.max(...lines.map((column) => column.length)) * 11 + 8;
      const drawRow = (lines, h, color, bold = false) => {
        if (color) rect(margin, y, bodyWidth, h, color);
        let x = margin;
        lines.forEach((column, i) => {
          column.forEach((line, j) => text(line, x + 6, y - 12 - j * 11, 9, bold));
          x += widths[i];
        });
        y -= h;
      };
      const heading = rowLines(headers, true);
      const headingHeight = rowHeight(heading);
      const section = (continued = false) => {
        text(title + (continued ? " (Fortsetzung)" : ""), margin, y, 14, true);
        y -= 9;
        if (values.length) drawRow(heading, headingHeight, ".97 .93 .81", true);
      };
      if (y < footerTop + headingHeight + 52) startPage();
      section();
      if (!values.length) {
        text("Keine gespeicherten Tage in diesem Zeitraum.", margin, y - 13);
        y -= 22;
      }
      values.forEach((cells, i) => {
        const lines = rowLines(cells, false);
        const h = rowHeight(lines);
        if (y - h < footerTop) {
          startPage();
          section(true);
        }
        drawRow(lines, h, i % 2 === 0 ? ".98 .97 .94" : null);
      });
      y -= 24;
    };
    for (const { title, table: data } of this._exportSummarySections(report)) {
      table(title, data, data.headers.length === 3 ? [50, bodyWidth - 114, 64] : [bodyWidth - 64, 64]);
    }
    context.font = "bold 9px Arial";
    const minimumMonthWidths = report.months.headers.map((header) => context.measureText(ascii(header)).width + 18);
    const monthWidthExtra = Math.max(0, bodyWidth - minimumMonthWidths.reduce((sum, width) => sum + width, 0)) /
      minimumMonthWidths.length;
    table("Monatsübersicht", report.months, minimumMonthWidths.map((width) => width + monthWidthExtra));
    const dayWidths = report.hasDayNotes ? [70, 105, 80, bodyWidth - 350, 95] : [70, 105, 80, bodyWidth - 255];
    table("Tagesprotokoll", report.days, dayWidths);

    pages.forEach((page, i) => {
      commands = page;
      rect(margin, footerTop - 5, bodyWidth, 1, ".9 .81 .57");
      text(report.credit, margin, footerTop - 17, 8, true);
      text((i + 1) + " / " + pages.length, width - margin - 42, footerTop - 17, 8);
      footerLines.forEach((line, j) => text(line, margin, footerTop - 29 - j * 10, 8));
    });

    // All PDF strings are ASCII, including the image's ASCIIHex stream and WinAnsi text escapes.
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ];
    const stream = (data, dictionary = "") => "<< /Length " + data.length + " " + dictionary + " >>\nstream\n" + data + "\nendstream";
    let logoResource = "";
    if (logo) {
      const jpeg = atob(logo.url.split(",")[1]);
      const hex = Array.from(jpeg, (char) => char.charCodeAt(0).toString(16).padStart(2, "0")).join("") + ">";
      const id = objects.push(stream(hex, "/Type /XObject /Subtype /Image /Width " + logo.size +
        " /Height " + logo.size + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode]"));
      logoResource = " /XObject << /Logo " + id + " 0 R >>";
    }
    const kids = pages.map((page) => {
      const dataId = objects.push(stream(page.join("\n")));
      return objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height +
        "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>" + logoResource + " >> /Contents " + dataId + " 0 R >>") + " 0 R";
    });
    objects[1] = "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + kids.length + " >>";
    let pdf = "%PDF-1.4\n";
    const offsets = objects.map((object, i) => {
      const offset = pdf.length;
      pdf += (i + 1) + " 0 obj\n" + object + "\nendobj\n";
      return offset;
    });
    const xref = pdf.length;
    pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
    pdf += offsets.map((offset) => String(offset).padStart(10, "0") + " 00000 n \n").join("");
    return pdf + "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  }

  _exportCsv(report) {
    const cell = (value) => {
      const text = String(value);
      const safe = typeof value === "string" && /^[ \t\r\n]*[=+\-@\t\r\n]/.test(text) ? "'" + text : text;
      return '"' + safe.replaceAll('"', '""') + '"';
    };
    return "\ufeff" + [
      ["Steuertage", report.period, report.person, "Erstellt am " + report.generated],
      [], ["Gesamtübersicht", "Tage"], ["Arbeitstage gesamt", report.total], ...report.measures, ...report.notes,
      [], ["Arbeitsstättenübersicht"], report.siteTable.headers, ...report.siteTable.values,
      [], ["Erkennungsstatus", "Tage"], ...report.statuses,
      [], ["Tagesprotokoll"], report.days.headers, ...report.days.values,
      [], [report.credit], ...report.notice.split(/(?<=\.)\s+/).map((line) => ["Hinweis", line]),
    ].map((row) => row.map(cell).join(";")).join("\r\n");
  }

  async _downloadExport(format) {
    if (this._exportEvents === null || this._pendingExportPerson || this._deletingSite || this._refreshingExport) return;
    const request = this._exportRequest;
    const feedback = this._bertaFeedbackForView();
    try {
      if (await this._exportFile(format, request) && request === this._exportRequest) feedback(format);
    } catch (error) {
      if (request !== this._exportRequest || this._tab !== "export") return;
      this._showMessage(this._settingsText("Die Auswertung konnte nicht exportiert werden.", "Could not export the report."));
      feedback("error", "error");
    }
  }

  async _exportFile(format, request) {
    const report = this._exportReport();
    const person = report.person.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
      .slice(0, 60).replace(/^-+|-+$/g, "");
    const filename = ["steuertage", person, this._exportFrom, this._exportTo].filter(Boolean).join("-") + "." + format;
    let content;
    let mime = "text/plain;charset=utf-8";
    if (format === "csv") {
      content = this._exportCsv(report);
      mime = "text/csv;charset=utf-8";
    } else if (format === "txt") {
      const summary = [["Arbeitstage gesamt", report.total], ...report.measures, ...report.notes, ...report.statuses];
      const siteSection = [];
      if (this._relevantSiteCount(report.siteGroups) > 1) {
        const groups = [...report.siteGroups].sort((a, b) => (a.ids.length || Infinity) - (b.ids.length || Infinity));
        const officeDays = groups.reduce((total, group) => total + group.days, 0);
        siteSection.push("", "Arbeitsstätte (" + officeDays + ") sortiert nach Orten:");
        for (const { ids, days } of groups) {
          const label = this._siteNames(ids).map((name) => "Standort " + name).join(" + ");
          siteSection.push((label || "Nicht zugeordnet (Arbeitsstätte)") + ": " + days);
        }
      }
      const table = ({ headers, values }) => [headers, ...values].map((row) => row.join(" | ")).join("\n");
      content = [
        "Steuertage · Auswertung", report.person, report.period, "Erstellt am " + report.generated,
        "", "GESAMTÜBERSICHT", ...summary.map(([label, value]) => label + ": " + value), ...siteSection,
        "", "MONATSÜBERSICHT", table(report.months),
        "", "TAGESPROTOKOLL", table(report.days),
        "", "────────────────────────────────────────", report.credit, report.notice,
      ].join("\n");
    } else {
      const logo = await this._exportLogo();
      if (format === "pdf") {
        content = this._exportPdf(report, logo);
        mime = "application/pdf";
      } else {
        content = this._exportHtml(report, logo);
        mime = "text/html;charset=utf-8";
      }
    }
    if (request !== this._exportRequest || this._exportEvents === null) return;
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }

  _scrollPositions() {
    const scrollers = new Set();
    for (let element = this; element; element = element.parentElement || element.getRootNode().host) {
      if (element.scrollTop > 0) scrollers.add(element);
    }
    if (document.scrollingElement?.scrollTop > 0) scrollers.add(document.scrollingElement);
    return Array.from(scrollers, (element) => ({ element, top: element.scrollTop }));
  }

  _calendarEditorTop() {
    const editor = this.shadowRoot.querySelector(".selection-card");
    if (!editor) return null;
    const { top, bottom } = editor.getBoundingClientRect();
    return bottom > 0 && top < window.innerHeight ? top : null;
  }

  _updateView(markup) {
    this._viewListeners?.abort();
    this._viewListeners = new AbortController();
    // Keep the shared header and the active controls connected on every tab.
    const template = document.createElement("template");
    template.innerHTML = markup;
    const previousTabs = this._personNavigation?.querySelector(".person-tabs")?.innerHTML;
    this._updateViewChildren(this._view, template.content);
    const navigation = this._view.querySelector(".person-navigation");
    const replaced = navigation !== this._personNavigation;
    if (replaced) {
      this._personTabsObserver.disconnect();
      this._personNavigation = navigation;
      if (navigation) this._personTabsObserver.observe(navigation);
    }
    if (navigation) {
      const tabs = navigation.querySelector(".person-tabs");
      const options = { signal: this._viewListeners.signal };
      tabs.addEventListener("scroll", () => this._syncPersonTabs(), { ...options, passive: true });
      for (const arrow of navigation.querySelectorAll("[data-person-scroll]")) {
        arrow.addEventListener("click", () => {
          const direction = arrow.dataset.personScroll === "left" ? -1 : 1;
          tabs.scrollBy({ left: direction * tabs.clientWidth, behavior: "instant" });
          this._syncPersonTabs();
        }, options);
      }
      this._syncPersonTabs(replaced || previousTabs !== tabs.innerHTML);
    }
    this._syncTimelineAxes();
  }

  _updateViewChildren(current, incoming) {
    const key = (node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return node.nodeType;
      const identity = node.dataset?.action ?? node.dataset?.type ?? node.dataset?.officeSite ?? node.dataset?.date ??
        node.dataset?.calendar ?? node.dataset?.reviewDate ?? node.dataset?.rangeWeekday ??
        node.dataset?.rangePreset ?? node.dataset?.disclosureId ?? node.dataset?.tab ??
        node.dataset?.year ?? node.dataset?.period ?? node.dataset?.download ?? node.dataset?.contrast ?? node.dataset?.computerRow ?? node.dataset?.computerMethod ?? node.dataset?.validationCode ?? node.dataset?.profileId ??
        node.dataset?.timelineCalendar ?? node.dataset?.timelineMode ?? node.dataset?.timelineTrack ?? node.dataset?.timelineSpan ??
        (node.localName === "option" ? node.value : node.classList[0]) ?? "";
      return node.tagName + ":" + identity;
    };
    const available = new Map();
    for (const child of current.childNodes) {
      const id = key(child);
      if (!available.has(id)) available.set(id, []);
      available.get(id).push(child);
    }
    const children = Array.from(incoming.childNodes, (next) => ({
      next, previous: available.get(key(next))?.shift(),
    }));
    for (const unmatched of available.values()) {
      for (const child of unmatched) child.remove();
    }
    let position = current.firstChild;
    for (const { next, previous } of children) {
      const child = previous ?? next;
      if (child !== position) current.insertBefore(child, position);
      position = child.nextSibling;
      if (!previous || child.isEqualNode(next)) continue;
      if (child.nodeType !== Node.ELEMENT_NODE) {
        child.nodeValue = next.nodeValue;
        continue;
      }
      for (const name of child.getAttributeNames()) {
        if (!next.hasAttribute(name) && !(child.localName === "details" && name === "open")) {
          child.removeAttribute(name);
        }
      }
      for (const { name, value } of next.attributes) {
        if (child.getAttribute(name) !== value) {
          child.setAttribute(name, value);
          if (name === "value" && child.localName === "input") child.value = value;
        }
      }
      const selectedValue = child.localName === "select" ? next.value : null;
      if (!child.hasAttribute("data-timeline-axis") && !child.hasAttribute("data-berta-face") && !child.hasAttribute("data-berta-speech") && !child.hasAttribute("data-berta-preview-face")) this._updateViewChildren(child, next);
      if (selectedValue !== null && child.value !== selectedValue) child.value = selectedValue;
    }
  }

  _render({ preserveEditorPosition = false } = {}) {
    if (!this._hass || this._appearance?.pending) return;
    if (this.hasAttribute("data-enhanced-ink-ready")) this._clearEnhancedInk();
    const scrollPositions = this._scrollPositions();
    const exportPeriod = this._tab === "export" && scrollPositions.length
      ? this.shadowRoot.querySelector(".export-period")
      : null;
    const exportPeriodRect = exportPeriod?.getBoundingClientRect();
    const editorTop = this._tab === "calendar" && (preserveEditorPosition || this._busy)
      ? this._calendarEditorTop()
      : null;
    const locale = this._hass.locale?.language || "de-DE";
    const title = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(this._month);
    const selectedEvent = this._eventForDay(this._selected);
    const monthStats = this._monthStats();
    const calendarYear = this._month.getFullYear();
    const annual = this._calendarYearTotals;
    const yearStats = annual?.year === calendarYear && annual.entityId === this._calendarEntity()?.entity_id ? annual.totals : null;
    const officeSites = this._officeSites();
    const monthSiteIds = new Set(this._events.flatMap((event) => this._type(event) === "office" ? this._siteIds(event) : []));
    const legendSites = officeSites.filter((site) => site.active || monthSiteIds.has(site.id));
    const showSiteNumbers = legendSites.length > 1 || legendSites.some((site) => !site.active);
    const homeOfficeEnabled = this._homeOfficeEnabled();
    const showHomeOfficeLegend = homeOfficeEnabled ||
      (this._calendarEntity()?.attributes?.worklog_homeoffice_years || []).includes(this._month.getFullYear());
    const monthStatItems = [
      { label: "Arbeitstage", value: monthStats.workdays, yearValue: yearStats?.workdays },
      { label: "Arbeitsstätte", color: "office", value: monthStats.office, yearValue: yearStats?.office },
      ...(homeOfficeEnabled ? [{ label: "Homeoffice", color: "home", value: monthStats.homeOffice, yearValue: yearStats?.homeOffice }] : []),
      ...(homeOfficeEnabled && monthStats.mixed ? [{ label: "Davon Mischtage", value: monthStats.mixed, yearValue: yearStats?.mixed }] : []),
      ...(monthStats.businessTrips > 0 ? [{ label: "Dienstreisen", color: "business-trip", value: monthStats.businessTrips, yearValue: yearStats?.businessTrips }] : []),
      { label: "Urlaub", color: "vacation", value: monthStats.vacation, yearValue: yearStats?.vacation },
      { label: "Krankheit", color: "sick", value: monthStats.sick, yearValue: yearStats?.sick },
    ];
    const liveProgress = this._workProgressContent("calendar");
    const liveProgressMarkup = this._workProgressMarkup("calendar", undefined, liveProgress);
    const liveProgressDate = liveProgress ? this._calendarEntity()?.attributes?.worklog_detection_progress?.date : null;
    const openReviewItems = this._events
      .filter((event) => {
        const date = (event.start || "").slice(0, 10);
        const type = this._type(event);
        return date.startsWith(this._isoDate(this._month).slice(0, 7)) &&
          (type === "needs_review" || (type === "tracking" && date !== liveProgressDate) || this._requiresReachabilityReview(event));
      })
      .sort((a, b) => (a.start || "").localeCompare(b.start || ""));
    const openReviewTypes = new Set(openReviewItems.map((event) => this._requiresReachabilityReview(event) ? "needs_review" : this._type(event)));
    const openReviewTitle = openReviewTypes.size > 1
      ? "Erkennung und Prüftage"
      : openReviewTypes.has("tracking") ? "Laufende Erkennung" : "Offene Prüftage";
    const openReviewMarkup = openReviewItems.length
      ? "<section class='open-review-card'><div class='open-review-heading'><div><span class='eyebrow'>DIESER MONAT</span><strong>" + openReviewTitle + "</strong></div><span class='open-review-count'>" + openReviewItems.length + "</span></div><div class='open-review-days'>" +
        openReviewItems.slice(0, 8).map((event) => {
          const date = (event.start || "").slice(0, 10);
          const type = this._requiresReachabilityReview(event) ? "needs_review" : this._type(event);
          return "<button class='review-day-chip " + (type === "needs_review" ? "needs-review" : "tracking") + "' data-review-date='" + date + "'><span>" +
            this._formatDate(date) + "</span><small>" + (type === "needs_review" ? "Bitte prüfen" : this._settingsText("Erkennung läuft", "Detection in progress")) + "</small></button>";
        }).join("") +
        (openReviewItems.length > 8 ? "<span class='review-more'>+" + (openReviewItems.length - 8) + " weitere</span>" : "") +
        "</div></section>"
      : "";
    const detectedType = this._type(selectedEvent);
    const automaticSelection = !selectedEvent ||
      !(selectedEvent.description || "").includes("Manuell geändert zu:");
    const selectedType = automaticSelection ? "automatic" : detectedType;
    const selectedDates = this._selectedDates || new Set(this._selected ? [this._selected] : []);
    const selectedDateCount = selectedDates.size;
    const holidayRegion = this._holidayRegion();
    const holidayDates = holidayRegion?.key === this._holidayRegionKey ? this._holidayDates : {};
    const selectedHoliday = selectedDateCount === 1 && holidayDates[this._selected]
      ? "<p class='selection-status'>Feiertag · " + this._escape(holidayDates[this._selected]) + "</p>"
      : "";
    const rangeWeekdays = this._rangeWeekdays();
    const regularWorkdays = this._regularWorkdays();
    const editHistory = this._editHistoryForCurrentPerson();
    const historyButtonsMarkup = "<div class='calendar-history-controls' aria-label='Kalenderänderungen'>" +
      "<button type='button' class='history-button' data-action='undo' aria-label='Rückgängig' title='Rückgängig' " +
      (!editHistory.undo.length || this._busy ? "aria-disabled='true'" : "") + "><span class='history-symbol' aria-hidden='true'>↶</span></button>" +
      "<button type='button' class='history-button' data-action='redo' aria-label='Wiederholen' title='Wiederholen' " +
      (!editHistory.redo.length || this._busy ? "aria-disabled='true'" : "") + "><span class='history-symbol' aria-hidden='true'>↷</span></button></div>";
    const monthStatsRows = Math.ceil(monthStatItems.length / 2);
    const workdaysLabel = monthStats.workdays === 1
      ? this._settingsText("Arbeitstag", "workday") : this._settingsText("Arbeitstage", "workdays");
    const vacationLabel = monthStats.vacation === 1
      ? this._settingsText("Urlaubstag", "vacation day") : this._settingsText("Urlaubstage", "vacation days");
    const monthStatsMarkup = "<button type='button' class='mobile-month-summary' data-action='toggle-month-stats' " +
      "aria-controls='calendar-month-stats' aria-expanded='" + Boolean(this._mobileMonthStatsExpanded) + "'>" +
      "<span>" + monthStats.workdays + " " + workdaysLabel + " · " + monthStats.vacation + " " + vacationLabel +
      "</span><svg class='mobile-month-chevron' viewBox='0 0 16 16' aria-hidden='true'><path d='M3 5.5l5 5 5-5'/></svg></button>" +
      "<div id='calendar-month-stats' class='stats calendar-month-stats' style='--month-stat-rows:" + monthStatsRows + "'>" +
      monthStatItems.map((item) => "<div class='stat'" + (item.color ? " data-stat-color='" + item.color + "'" : "") +
        "><span>" + item.label + "</span><strong>" + item.value + "</strong>" +
        "<div class='calendar-year-stat'" + (item.yearValue == null ? " aria-hidden='true'" : "") + "><small>" +
        this._settingsText("Im Jahr ", "In ") + calendarYear + "</small><b>" + (item.yearValue ?? "") + "</b></div></div>").join("") +
      "</div>";
    const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
    const selectionCountLabel = selectedDateCount + (selectedDateCount === 1 ? " Tag ausgewählt" : " Tage ausgewählt");
    const selectionControlsMarkup = "<div class='selection-mode-controls'>" +
      "<button type='button' class='multi-select-toggle' data-action='multi-select' aria-pressed='" + this._multiSelectMode + "' title='Mehrfachauswahl ein- oder ausschalten'>" + this._desktopMultiSelectLabel() + "</button>" +
      "<button type='button' class='clear-selection' data-action='clear-selection'" + (selectedDateCount < 2 ? " hidden" : "") + " title='Auswahl aufheben'>Auswahl aufheben</button></div>";
    const mobileSelectionCount = "<span class='mobile-range-count'" + (selectedDateCount ? "" : " hidden") +
      "> (" + selectedDateCount + ")</span>";
    const mobileSelectionButton = "<button type='button' class='mobile-multi-toggle multi-select-toggle' data-action='mobile-multi-select' aria-pressed='" + this._multiSelectMode + "'>" +
      "<span class='mobile-multi-label'>" + this._mobileMultiSelectLabel(selectedDateCount) + "</span>" +
      mobileSelectionCount + "</button>";
    const rangeFilterMarkup = "<section class='range-filter' aria-label='Wochentage für Bereichsauswahl'><div class='range-filter-heading'><strong>Bereichsauswahl</strong><span class='range-filter-count'>" + selectionCountLabel + "</span></div><div class='range-filter-actions'>" + selectionControlsMarkup + "<div class='range-filter-end'>" + historyButtonsMarkup + "<div class='range-filter-presets'><button type='button' data-range-preset='weekdays' title='Samstag und Sonntag für Zeiträume ausschließen'>Wochenende auslassen</button><button type='button' data-range-preset='all' title='Alle Wochentage für Zeiträume berücksichtigen'>Alle Tage</button></div></div></div>" + mobileSelectionButton + "</section>";
    const monthStart = new Date(this._month.getFullYear(), this._month.getMonth(), 1);
    const offset = (monthStart.getDay() + 6) % 7;
    const gridStart = new Date(monthStart.getFullYear(), monthStart.getMonth(), 1 - offset);
    const todayIso = this._isoDate(new Date());
    const dayNames = new Intl.DateTimeFormat(locale, { weekday: "short" });
    const fullDayNames = new Intl.DateTimeFormat(locale, { weekday: "long" });
    let headers = "";
    let mobileWeekdayHeaders = "";
    for (let i = 0; i < 7; i++) {
      const weekday = new Date(2024, 0, 1 + i);
      const day = weekdayOrder[i];
      const active = rangeWeekdays.has(day);
      const weekendLabel = i >= 5 ? " weekend-label" : "";
      const fullName = this._escape(fullDayNames.format(weekday)).replaceAll("'", "&#39;");
      headers += "<button type='button' class='weekday range-weekday" + weekendLabel + (active ? " active" : "") +
        "' data-range-weekday='" + day + "' aria-pressed='" + active + "' aria-label='" +
        fullName + this._settingsText(" für Mehrfachauswahl", " for multiple selection") +
        "'><span class='range-weekday-name'>" + this._escape(fullDayNames.format(weekday)) + "</span></button>";
      mobileWeekdayHeaders += "<div class='weekday mobile-weekday" + weekendLabel + "'>" + this._escape(dayNames.format(weekday)) + "</div>";
    }
    let cells = "";
    let showNonWorkdayLegend = false;
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const iso = this._isoDate(d);
      const holidayTitle = holidayDates[iso] ? "Feiertag: " + this._escape(holidayDates[iso]).replaceAll("'", "&#39;") : "";
      const event = this._eventForDay(iso);
      const type = this._type(event);
      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
      const manuallyChanged = (event?.description || "").includes("Manuell geändert");
      const mixedDay = this._isMixedEvent(event);
      const siteIds = type === "office" && showSiteNumbers ? this._siteIds(event) : [];
      const siteMarks = this._orderedSites(siteIds).map((site) => this._siteNumber(site)).join("");
      const outsideSchedule = !regularWorkdays.has(d.getDay());
      const manualWorkday = outsideSchedule && this._isManualWorkday(event, type);
      const markNonWorkday = outsideSchedule && !manualWorkday;
      showNonWorkdayLegend ||= markNonWorkday;
      const cls = ["day", markNonWorkday ? "non-workday" : "", manualWorkday ? "manual-non-workday" : "",
        !rangeWeekdays.has(d.getDay()) ? "weekday-filtered" : "", holidayTitle ? "holiday" : "", isWeekend ? "weekend" : "", type ? "type-" + type : "", manuallyChanged ? "manual" : "", mixedDay ? "mixed" : "", d.getMonth() !== this._month.getMonth() ? "outside" : "", iso === todayIso ? "today" : "", iso === this._selected ? "selected" : "", selectedDates.has(iso) ? "range-selected" : ""].filter(Boolean).join(" ");
      cells += "<button class='" + cls + "' data-date='" + iso + "' data-weekday='" + d.getDay() + "'" +
        (holidayTitle ? " title='" + holidayTitle + "'" : "") +
        " aria-label='" + this._formatDate(iso) + (event ? ": " + this._label(type) : "") +
        (mixedDay ? ", Mischtag" : "") + (siteIds.length ? ", " + this._escape(this._siteNames(siteIds).join(", ")).replaceAll("'", "&#39;") : "") + (manuallyChanged ? ", manuell geändert" : "") +
        (holidayTitle ? ", " + holidayTitle : "") + "'>" +
        (siteMarks ? "<span class='office-site-mark' title='" + this._escape(this._siteNames(siteIds).join(", ")).replaceAll("'", "&#39;") + "' aria-hidden='true'>" + siteMarks + "</span>" : "") +
        (markNonWorkday ? "<span class='non-workday-mark' aria-hidden='true'></span>" : "") +
        "<span class='day-number'>" + d.getDate() + "</span>" +
        (holidayTitle ? "<span class='holiday-symbol holiday-mark' aria-hidden='true'>F</span>" : "") + (mixedDay ? "<span class='mixed-mark' aria-hidden='true'>M</span>" : "") + (manuallyChanged ? "<span class='manual-mark' title='Manuell geändert' aria-hidden='true'>✦</span>" : "") + "</button>";
    }
    const states = Object.values(this._hass.states || {});
    const sensorLines = states.filter((item) => item.entity_id.startsWith("sensor.") &&
      /tagestyp|erkennungszeit/i.test((item.attributes.friendly_name || "") + " " + item.entity_id))
      .map((item) => "<li>" + this._escape(item.attributes.friendly_name || item.entity_id) + ": " + this._escape(item.state) + "</li>").join("");
    const calendars = this._calendarEntities();
    const personTabs = this._personTabsMarkup(calendars);
    const calendarTitle = this._settingsText("Kalender", "Calendar");
    const selectedCalendar = this._calendarEntity();
    const calendarAvatar = selectedCalendar
      ? "<div class='calendar-header-avatar'>" + this._profileAvatar(selectedCalendar) + "</div>" : "";
    const calendarView = "<ha-card class='calendar-view'>" +
      this._viewHeader(this._settingsText("ARBEITSTAGE & ERFASSUNG", "WORKDAYS & TRACKING"), calendarTitle,
        this._settingsText("Arbeitstage automatisch erfassen, manuell bearbeiten und im Kalender nachvollziehen.",
          "Track workdays automatically, edit them manually, and review them in the calendar."), calendarAvatar) + personTabs;
    const selectedHistory = this._changeHistory(selectedEvent);
    const selectedHistoryMarkup = selectedHistory.length
      ? "<details class='change-history'><summary>Änderungsverlauf (" + selectedHistory.length + ")</summary><ul>" + selectedHistory.map((change) => {
          const displayTime = change.timestamp ? new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(new Date(change.timestamp)) : "";
          const who = this._escape(change.changed_by_name || change.changed_by || "Home Assistant");
          const from = this._escape(this._label(change.old_value));
          const to = this._escape(this._label(change.new_value));
          const siteChange = this._siteChangeMarkup(change);
          return "<li><time>" + this._escape(displayTime) + "</time> · " + who + ": " + from + " → " + to + siteChange + "</li>";
        }).join("") + "</ul></details>"
      : "";
    const typeDots = { office: "office-dot", home_office: "home-dot", business_trip: "business-trip-dot",
      vacation: "vacation-dot", sick_leave: "sick-dot", no_work: "no-work-dot" };
    const typeButton = (type, label, icon) =>
      "<button type='button' class='type-option " + (selectedType === type ? "selected-type" : "") +
      "' data-type='" + type + "'" + (this._busy ? " aria-disabled='true'" : "") + " aria-pressed='" + (selectedType === type ? "true" : "false") + "'>" +
      "<span class='type-symbol' aria-hidden='true'>" + icon + "</span><span class='type-label'>" + label +
      "</span>" + (selectedType === type ? "<span class='type-check' aria-hidden='true'>✓</span>" : "") +
      "<i class='legend-dot type-legend-dot " + typeDots[type] + "' aria-hidden='true'></i></button>";
    const typeButtons = [
      typeButton("office", "Arbeitsstätte", "<svg viewBox='0 0 24 24' focusable='false' aria-hidden='true'><path d='M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z'/></svg>"),
      ...(homeOfficeEnabled ? [typeButton("home_office", "Homeoffice", "⌂")] : []),
      typeButton("business_trip", "Dienstreise", "<ha-icon icon='mdi:briefcase-outline' aria-hidden='true'></ha-icon>"),
      typeButton("vacation", "Urlaub", "☀"),
      typeButton("sick_leave", "Krankheit", "<ha-icon icon='mdi:thermometer' aria-hidden='true'></ha-icon>"),
      typeButton("no_work", "Kein Arbeitstag", "—"),
    ].join("");
    const rangeMarkup = this._selectionMode === "range" && selectedDateCount > 1
      ? "<div class='date-range'><label>Von<input data-correction-from type='date' value='" + (this._correctionFrom || this._selected) + "'></label><label>Bis<input data-correction-to type='date' value='" + (this._correctionTo || this._selected) + "'></label></div>"
      : "";
    const officeSelectionDates = [...selectedDates].filter((date) => this._type(this._eventForDay(date)) === "office");
    const selectionSites = officeSelectionDates.map((date) => this._siteIds(this._eventForDay(date)));
    const pickerSites = officeSites.filter((site) => site.active || selectionSites.some((ids) => ids.includes(site.id)));
    const soleSite = officeSites.length === 1 && officeSites[0].active ? officeSites[0] : null;
    const showSitePicker = !soleSite && (pickerSites.length > 1 || pickerSites.some((site) => !site.active) ||
      (detectedType === "office" && !this._siteIds(selectedEvent).length));
    const sitePickerMarkup = showSitePicker && officeSelectionDates.length > 0
      ? "<fieldset class='office-site-picker'><legend>Arbeitsstandorte</legend><div class='type-options'>" +
        pickerSites.map((site) => {
          const assigned = selectionSites.filter((ids) => ids.includes(site.id)).length;
          const pressed = assigned === officeSelectionDates.length ? "true" : assigned ? "mixed" : "false";
          return "<button type='button' class='type-option " + (pressed === "true" ? "selected-type" : "") +
            "' data-office-site='" + this._escape(site.id).replaceAll("'", "&#39;") + "' aria-pressed='" + pressed + "'>" +
            this._siteNumber(site) + "<span class='type-label'>" + this._escape(site.name) +
            "</span><span class='type-check' aria-hidden='true'>" +
            (pressed === "true" ? "✓" : pressed === "mixed" ? "−" : "") + "</span></button>";
        }).join("") + "</div>" +
        (officeSelectionDates.length === 1 && !selectionSites[0].length ? "<small>Nicht zugeordnet</small>" : "") +
        "</fieldset>" : "";
    const selectedPanelMarkup = this._selected
      ? "<section class='selection-card' aria-label='Tagestyp ändern'>" +
        "<header class='selection-card-header'><h3>" + this._escape(this._selectionTitle(selectedDates)) + "</h3>" +
        "<span class='selection-status'" + (selectedDateCount === 1 ? ">" +
          this._selectionStatusMarkup(selectedDates, selectedEvent) : " hidden>") + "</span></header>" +
        "<div class='selection-tools'><button type='button' class='automatic-button" +
        (selectedType === "automatic" ? " selected-type" : "") + "' data-type='automatic'" +
        (this._busy ? " aria-disabled='true'" : "") + " aria-pressed='" + (selectedType === "automatic") +
        "' title='Automatische Erkennung verwenden'><span aria-hidden='true'>↻</span>" +
        "<span class='automatic-title'><span class='automatic-title-current'>Automatik</span>" +
        "<span class='automatic-title-reset'>Zurück zur Automatik</span></span>" +
        "<span class='automatic-standard'>Standard</span></button>" + rangeMarkup + "</div>" +
        "<div class='type-options' role='group' aria-label='Tagestyp manuell festlegen'>" + typeButtons + "</div>" + sitePickerMarkup +
        (selectedDateCount === 1 && this._requiresReachabilityReview(selectedEvent)
          ? "<p>" + this._settingsText("Der Arbeitsrechner war ungewöhnlich lange erreichbar. Prüfe den Tag und wähle den passenden Tagestyp.", "The work computer was reachable for an unusually long time. Review the day and select the correct day type.") + "</p>" : "") +
        selectedHoliday + this._workProgressMarkup("detail") +
        (selectedHistoryMarkup ? "<div class='selection-history'>" + selectedHistoryMarkup + "</div>" : "") +
        "<p class='message' role='status'" + (this._message ? "" : " hidden") + ">" + this._escape(this._message) + "</p></section>"
      : "";
    const tab = this._tab;
    const panelConfig = this._panel?.config;
    const buildLabel = /(?:^|[-.])beta(?:[.\d-]|$)/i.test(panelConfig?.version || "")
      ? "BETA"
      : "";
    const buildBadge = buildLabel ? "<span class='header-badge'>" + buildLabel + "</span>" : "";
    const calendarHeaderMarkup = "<div class='calendar-overview'><div class='calendar-head'><h2>" + title + "</h2><div class='calendar-navigation'>" +
      "<div class='month-nav-group' role='group' aria-label='Monat wechseln'>" +
      "<button class='month-nav' data-action='prev' aria-label='Vorheriger Monat'>‹</button>" +
      "<button class='today-nav' data-action='today' aria-label='Zum heutigen Datum springen'>Heute</button>" +
      "<button class='month-nav' data-action='next' aria-label='Nächster Monat'>›</button></div></div></div>" +
      monthStatsMarkup + "</div>";
    const nonWorkdayLegend = showNonWorkdayLegend
      ? "<span title='" + this._settingsText("Dieser Wochentag gehört nicht zu deinen regulären Arbeitstagen.",
        "This weekday is outside your regular work schedule.") +
        "'><i class='non-workday-legend-mark' aria-hidden='true'>15<i class='non-workday-mark'></i></i>" +
        this._settingsText("Kein regulärer Arbeitstag", "Non-regular workday") + "</span>" : "";
    const siteLegendMarkup = showSiteNumbers
      ? "<div class='office-site-legend'><strong>" + this._settingsText("Arbeitsstandorte", "Workplaces") + "</strong><div>" +
        this._siteNames(legendSites.map((site) => site.id), { markup: true }).join("") + "</div>" +
        "</div>" : "";
    const legendText = (de, en) => this._settingsText(de, en);
    const legendDot = (color, de, en) => "<span><i class='legend-dot " + color +
      "-dot' aria-hidden='true'></i>" + legendText(de, en) + "</span>";
    const calendarLegend = "<section class='calendar-legend'><h3>" + legendText("Legende", "Legend") +
      "</h3><div class='legend-status'>" +
      legendDot("office", "Arbeitsstätte", "Workplace") +
      (showHomeOfficeLegend ? legendDot("home", "Homeoffice", "Home office") : "") +
      legendDot("business-trip", "Dienstreise", "Business trip") +
      legendDot("vacation", "Urlaub", "Vacation") + legendDot("sick", "Krankheit", "Sick leave") +
      legendDot("no-work", "Kein Arbeitstag", "Non-working day") +
      "</div><div class='legend-status legend-markers'>" + nonWorkdayLegend +
      "<span><i class='mixed-legend-mark'>M</i>" +
      legendText("Mischtag", "Mixed day") + "</span>" +
      (holidayRegion ? "<span><i class='holiday-symbol' aria-hidden='true'>F</i>" + legendText("Feiertag", "Public holiday") + "</span>" : "") +
      "<span><i class='manual-legend-mark' aria-hidden='true'>✦</i>" +
      legendText("Manuell geändert", "Manually edited") + "</span>" +
      "<span class='legend-pulse'><i class='legend-dot tracking-dot' aria-hidden='true'></i>" +
      legendText("Erkennung läuft", "Detection in progress") + "</span></div>" + siteLegendMarkup + "</section>";
    const content = tab === "calendar"
      ? (this._calendarEntity() ? calendarView + calendarHeaderMarkup +
        liveProgressMarkup + openReviewMarkup + rangeFilterMarkup + "<p class='weekday-filter-hint'><ha-icon icon='mdi:filter-outline' aria-hidden='true'></ha-icon>" +
        this._settingsText("Wochentage für die Mehrfachauswahl ein- oder ausschließen", "Include or exclude weekdays for multiple selection") +
        "</p><div class='grid'>" + headers + mobileWeekdayHeaders + cells + "</div>" +
        selectedPanelMarkup + (selectedPanelMarkup ? "" : calendarLegend) + "<p class='muted calendar-help calendar-help-desktop'>Für einzelne Tage nutze ⌘ (Mac) oder Strg (Windows/Linux) mit Klick oder schalte „Mehrfachauswahl“ ein. Einen Zeitraum markierst du durch Ziehen oder mit Umschalt-Klick. Die Wochentage im Kalenderkopf filtern nur Zeiträume; „Wochenende auslassen“ und „Alle Tage“ setzen diese Filter. Feiertage bleiben enthalten. Änderungen kannst du mit ↶ zurücknehmen und mit ↷ wiederholen.</p><p class='muted calendar-help calendar-help-mobile'>Tippe auf „Mehrfachauswahl“ und wähle Tage einzeln aus. Mit „Auswahl aufheben“ beendest du den Modus und entfernst die Markierungen. Feiertage bleiben auswählbar. ↶ und ↷ nehmen Änderungen zurück oder wiederholen sie.</p></ha-card>" : calendarView + "<p>" +
        (calendars.length ? this._settingsText("Bitte wähle eine Person aus, um den Kalender zu öffnen.", "Select a person to open the calendar.")
          : this._settingsText("Es ist noch keine Person für Steuertage eingerichtet.", "No person has been set up for Steuertage.")) + "</p></ha-card>")
      : tab === "config" ? this._configMarkup(calendars, personTabs) : this._exportMarkup(personTabs);
    const buttonHoverStyles = `
      .config-feedback { display: grid; gap: 8px; margin-block: 10px 0; }
      .config-view .config-card > .config-title {
        display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 7px;
        min-width: 0;
      }
      .profile-avatar { width: 22px; height: 22px; flex: 0 0 22px; color: var(--secondary-text-color); }
      img.profile-avatar { border-radius: 50%; object-fit: cover; }
      .calendar-header-avatar {
        --calendar-avatar-size: 52px;
        flex: 0 0 var(--calendar-avatar-size); height: var(--calendar-avatar-size);
      }
      .calendar-header-avatar .profile-avatar {
        display: block; width: var(--calendar-avatar-size); height: var(--calendar-avatar-size);
        --mdc-icon-size: var(--calendar-avatar-size);
      }
      @media (max-width: 650px) {
        .calendar-header-avatar { --calendar-avatar-size: 42px; }
      }
      @media (max-width: 600px) {
        .calendar-header-avatar { --calendar-avatar-size: 40px; }
      }
      .profile-identity { display: flex; flex: 1 1 160px; min-width: 0; align-items: center; flex-wrap: wrap; gap: 5px 8px; }
      .profile-identity h3 { overflow-wrap: anywhere; min-width: 0; }
      .config-feedback-item {
        --config-status-accent: var(--secondary-text-color, #666);
        min-width: 0; padding: 12px 14px; border-radius: 12px; line-height: 1.4;
        background: color-mix(in srgb, var(--config-status-accent) 10%, transparent);
      }
      .config-feedback-item.ok { --config-status-accent: var(--success-color, #43a047); }
      .config-feedback-item.warning { --config-status-accent: var(--warning-color, #9e6500); }
      .config-feedback-item.error { --config-status-accent: var(--error-color, #d32f2f); }
      .config-feedback-item .config-status-badge.header-badge {
        padding: 0; border: 0; background: transparent; gap: 8px; font-size: 16px;
      }
      .config-feedback-item .config-status-badge ha-icon { --mdc-icon-size: 22px; flex-basis: 22px; }
      .config-feedback-item small { display: block; margin-block-start: 3px; font-size: 12px;
        color: var(--steuertage-muted, var(--secondary-text-color)); }
      .config-status-badge.header-badge {
        display: inline-flex; align-items: center; gap: 5px; max-width: 100%; box-sizing: border-box;
        padding: 3px 8px; white-space: normal; color: var(--primary-text-color);
        border-color: color-mix(in srgb, var(--config-status-accent) 35%, transparent);
        background: color-mix(in srgb, var(--config-status-accent) 13%, transparent);
        --config-status-accent: var(--secondary-text-color, #666);
        cursor: inherit;
      }
      .config-status-badge strong { font-weight: 650; }
      .config-status-badge ha-icon { --mdc-icon-size: 15px; flex: 0 0 15px; color: var(--config-status-accent); }
      .config-status-badge.ok { --config-status-accent: var(--success-color, #43a047); }
      .config-status-badge.warning { --config-status-accent: var(--warning-color, #9e6500); }
      .config-status-badge.error { --config-status-accent: var(--error-color, #d32f2f); }
      @media (max-width: 430px) {
        .config-view .config-card > .config-title { display: grid; grid-template-columns: 22px minmax(0, 1fr); }
        .profile-identity { align-items: flex-start; flex-direction: column; }
        .config-card > .config-title [data-edit-person] { grid-column: 2 / -1; justify-self: start; }
      }
      @media (hover: hover) {
        button:enabled:not([aria-disabled="true"], .berta-trigger):hover,
        .config-info-links a:hover {
          outline: 2px solid var(--primary-color);
          outline-color: color-mix(in srgb, var(--primary-color) 75%, currentColor);
          outline-offset: -2px;
        }
      }
      .person-navigation {
        display: grid; grid-template-columns: 0 minmax(0, 1fr) 0;
        align-items: start; min-width: 0; margin-bottom: 16px;
      }
      .person-navigation > .person-tabs { grid-column: 2; grid-row: 1; margin: 0; }
      .person-tabs-arrow {
        display: none; grid-row: 1; align-self: center; width: 28px; height: 32px;
        padding: 0; border: 0; border-radius: 6px; background: transparent;
        color: var(--secondary-text-color); font: inherit; font-size: 20px; cursor: pointer;
      }
      .person-tabs-arrow[data-person-scroll="left"] { grid-column: 1; }
      .person-tabs-arrow[data-person-scroll="right"] { grid-column: 3; }
      @media (hover: hover) and (pointer: fine) {
        .person-navigation[data-overflow] { grid-template-columns: 28px minmax(0, 1fr) 28px; }
        .person-navigation[data-scroll-left] > [data-person-scroll="left"],
        .person-navigation[data-scroll-right] > [data-person-scroll="right"] { display: block; }
      }
      .top .app-mark { position: relative; display: block; padding: 0; border: 0; background: transparent; cursor: pointer; }
      .app-mark [data-berta-face] { position: absolute; inset: 0; pointer-events: none; }
      .app-mark [data-berta-face] svg { width: 100%; height: 100%; display: block; }
      .berta-trigger {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        padding: 0;
        border: 0;
        background: transparent;
        cursor: pointer;
      }
      .berta-trigger:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: -2px;
        border-radius: inherit;
      }
      @media (min-width: 651px) {
        .page .top > span.app-mark { width: 64px; height: 64px; }
      }
      .berta-speech-slot {
        flex: 0 1 clamp(96px, 15vw, 150px);
        min-inline-size: 88px;
        position: relative;
      }
      .berta-speech-slot > span {
        position: absolute;
        inset-inline: 0;
        top: 50%;
        transform: translateY(-50%);
        box-sizing: border-box;
        border: 1px solid var(--steuertage-divider, var(--divider-color));
        border-radius: 9px;
        padding: 5px 7px;
        background: var(--steuertage-dialog-base, var(--card-background-color, Canvas));
        color: var(--steuertage-text, var(--primary-text-color));
        font-size: 11px;
        line-height: 1.3;
        pointer-events: none;
      }
      .berta-speech-slot > span:empty { display: none; }
      :host([data-high-contrast]) .berta-speech-slot > span {
        background: var(--steuertage-high-card-background);
        color: var(--steuertage-high-card-text);
      }
      @media (min-width: 651px) and (hover: none) and (pointer: coarse) {
        .page .top > span.app-mark { width: 60px; height: 60px; }
      }
      @media (max-width: 650px), (hover: none) and (pointer: coarse) {
        .page .top ha-menu-button { order: -2; }
        .page .top .app-mark { order: -1; cursor: default; }
        .berta-trigger { -webkit-tap-highlight-color: transparent; }
        .berta-speech-slot { display: none; }
      }
      .app-mark img { display: block; }
      @media (max-width: 650px) {
        .view-header p { display: none; }
      }
      .eyebrow,
      .tabs button.active,
      .person-tab[aria-pressed="true"],
      .text-button,
      .restore-progress {
        color: var(--steuertage-accent-text, var(--primary-color));
      }
      :host([data-dark-enhanced][data-enhanced-ink-ready]) [data-enhanced-ink] {
        color: var(--steuertage-enhanced-ink) !important;
      }
      :host([data-high-contrast]) .page {
        --surface-text: var(--steuertage-high-page-text);
        --surface-muted: var(--steuertage-high-page-muted);
        --surface-accent: var(--steuertage-high-page-accent);
        --surface-divider: var(--steuertage-high-page-divider);
      }
      :host([data-high-contrast]) .top {
        --surface-text: var(--steuertage-high-card-text);
        --surface-muted: var(--steuertage-high-card-muted);
        --surface-accent: var(--steuertage-high-card-accent);
        --surface-divider: var(--steuertage-high-header-divider);
        background-color: var(--steuertage-high-card-background);
      }
      :host([data-high-contrast]) .tabs {
        --surface-text: var(--steuertage-high-card-text);
        --surface-muted: var(--steuertage-high-card-muted);
        --surface-accent: var(--steuertage-high-card-accent);
        --surface-divider: var(--steuertage-high-navigation-divider);
        background-color: var(--steuertage-high-card-background);
      }
      :host([data-high-contrast]) :is(ha-card, .export-period, .export-stats .stat, .tabs button.active) {
        --surface-text: var(--steuertage-high-card-text);
        --surface-muted: var(--steuertage-high-card-muted);
        --surface-accent: var(--steuertage-high-card-accent);
        --surface-divider: var(--steuertage-high-card-divider);
        background-color: var(--steuertage-high-card-background);
      }
      :host([data-high-contrast]) :is(.config-card, .person-configuration dl > div, .settings-link, .calendar-legend, .open-review-card, .range-filter, .range-filter-count, .calendar-view .stat, .data-disclosure, .backup-card, .restore-review-card, .restore-summary, .backup-feedback, .validation, .disclaimer, .manual-tag) {
        --surface-text: var(--steuertage-high-nested-text);
        --surface-muted: var(--steuertage-high-nested-muted);
        --surface-accent: var(--steuertage-high-nested-accent);
        --surface-divider: var(--steuertage-high-nested-divider);
        background-color: var(--steuertage-high-nested-background);
      }
      :host([data-high-contrast]) .calendar-view .selection-card,
      :host([data-high-contrast]) .calendar-view .range-filter,
      :host([data-high-contrast]) .calendar-view .range-filter-count {
        background-color: transparent;
      }
      :host([data-high-contrast]) :is(.export-button:not(.primary):not([aria-pressed='true']), .dialog-close-button, .month-nav, .today-nav, .clear-selection, .actions button:not(.selected-type), .multi-select-toggle:not([aria-pressed='true']), .person-picker-trigger) {
        --surface-text: var(--steuertage-high-control-text);
        --surface-muted: var(--steuertage-high-control-muted);
        --surface-accent: var(--steuertage-high-control-accent);
        --surface-divider: var(--steuertage-high-control-divider);
        background-color: var(--steuertage-high-control-background);
      }
      :host([data-high-contrast]) :is(.export-controls input, .export-controls select, .person-settings-form input:not([type='checkbox']), [data-settings-options] input) {
        --surface-text: var(--steuertage-high-field-text);
        --surface-muted: var(--steuertage-high-field-muted);
        --surface-accent: var(--steuertage-high-field-accent);
        --surface-divider: var(--steuertage-high-field-divider);
        background-color: var(--steuertage-high-field-background);
      }
      :host([data-high-contrast]) .day:not([class*='type-']) {
        --surface-text: var(--steuertage-high-day-text);
        --surface-muted: var(--steuertage-high-day-muted);
        --surface-accent: var(--steuertage-high-day-accent);
        --surface-divider: var(--steuertage-high-day-divider);
        background-color: var(--steuertage-high-day-background);
      }
      :host([data-high-contrast]) :is(dialog, .restore-dialog, [data-settings-options], .person-discard) {
        --surface-text: var(--steuertage-high-dialog-text);
        --surface-muted: var(--steuertage-high-dialog-muted);
        --surface-accent: var(--steuertage-high-dialog-accent);
        --surface-divider: var(--steuertage-high-dialog-divider);
        background-color: var(--steuertage-high-dialog-background);
      }
      :host([data-high-contrast]) .page,
      :host([data-high-contrast]) .top,
      :host([data-high-contrast]) .tabs,
      :host([data-high-contrast]) :is(ha-card, .export-period, .export-stats .stat, .tabs button.active),
      :host([data-high-contrast]) :is(.config-card, .person-configuration dl > div, .settings-link, .calendar-legend, .open-review-card, .range-filter, .range-filter-count, .calendar-view .stat, .data-disclosure, .backup-card, .restore-review-card, .restore-summary, .backup-feedback, .validation, .disclaimer, .manual-tag),
      :host([data-high-contrast]) :is(.export-button:not(.primary):not([aria-pressed='true']), .dialog-close-button, .month-nav, .today-nav, .clear-selection, .actions button:not(.selected-type), .multi-select-toggle:not([aria-pressed='true']), .person-picker-trigger),
      :host([data-high-contrast]) :is(.export-controls input, .export-controls select, .person-settings-form input:not([type='checkbox']), [data-settings-options] input),
      :host([data-high-contrast]) .day:not([class*='type-']),
      :host([data-high-contrast]) :is(dialog, .restore-dialog, [data-settings-options], .person-discard) {
        --steuertage-text: var(--surface-text);
        --primary-text-color: var(--surface-text);
        --steuertage-muted: var(--surface-muted);
        --secondary-text-color: var(--surface-muted);
        --steuertage-accent-text: var(--surface-accent);
        --steuertage-divider: var(--surface-divider);
        --divider-color: var(--surface-divider);
        color: var(--surface-text);
      }
      :host([data-high-contrast]) :is(.tabs button.active, .settings-link) { color: var(--steuertage-accent-text); }
      :host([data-high-contrast]) :is(dialog, [data-settings-options], .person-discard) { background-image: none; }
      :host([data-high-contrast]) :is(.export-button.primary, .multi-select-toggle[aria-pressed="true"], .actions button.selected-type) {
        color: var(--steuertage-contrast-button-text, var(--text-primary-color));
      }
      :host([data-high-contrast]) :is(.config-info-links a, .config-info-links a:hover, .config-view .muted a) {
        color: var(--steuertage-accent-text);
      }
      :host([data-high-contrast]) :is(.day.type-office, .day.type-office_and_home_office) { color: var(--steuertage-high-day-office); }
      :host([data-high-contrast]) .day.type-home_office { color: var(--steuertage-high-day-home); }
      :host([data-high-contrast]) .day.type-vacation { color: var(--steuertage-high-day-vacation); }
      :host([data-high-contrast]) :is(.day.type-sick_leave, .day.type-needs_review) { color: var(--steuertage-high-day-error); }
      :host([data-high-contrast]) .day.type-business_trip { color: var(--steuertage-high-day-business); }
      :host([data-high-contrast]) .day.type-tracking { color: var(--steuertage-high-day-tracking); }
      :host([data-high-contrast]) .validation.ok { color: var(--steuertage-high-status-ok); }
      :host([data-high-contrast]) .validation.warning { color: var(--steuertage-high-status-warning); }
      :host([data-high-contrast]) :is(.brand-meta a, .developer-credit a, .app-disclaimer a) {
        color: var(--steuertage-accent-text);
      }
      .personalization { margin-block-start: 24px; }
      .personalization > .section-heading { margin-block-end: 10px; }
      .personalization > .section-heading h3 { font-weight: 650; }
      .personalization > section + section { margin-block-start: 12px; }
      .berta-settings > .section-heading > div { width: 100%; min-width: 0; }
      .berta-intro { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; }
      .berta-preview { position: relative; display: block; width: 72px; aspect-ratio: 1; }
      .berta-preview :is(img, svg) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
      @media (max-width: 650px), (hover: none) and (pointer: coarse) {
        .personalization { margin-block-start: 16px; }
        .personalization > .section-heading { margin-block-end: 6px; }
        .personalization > .section-heading h3 { font-size: 16px; }
        .personalization > .appearance-settings { margin-block-start: 0; }
        .berta-settings { display: none; }
      }
      .berta-trigger:disabled { cursor: default; }
      :is(.appearance-settings, .berta-settings) .section-heading p { margin: 4px 0 0; }
      .appearance-options {
        --contrast-position: 0; --appearance-segments: 3;
        position: relative; display: inline-grid; grid-template-columns: repeat(var(--appearance-segments), minmax(0, 1fr));
        width: min(100%, 350px); box-sizing: border-box; padding: 2px;
        border: 1px solid var(--steuertage-divider, var(--divider-color));
        border-radius: 9px; isolation: isolate; touch-action: pan-y; user-select: none;
      }
      .berta-settings .appearance-options { --appearance-segments: 4; width: min(100%, 440px); }
      .appearance-options + p { margin-bottom: 0; }
      .appearance-settings .appearance-help { margin: 8px 0 0; font-size: 12px; }
      .appearance-options:has([data-contrast="enhanced"][aria-pressed="true"]) { --contrast-position: 1; }
      .appearance-options:has([data-contrast="high"][aria-pressed="true"]) { --contrast-position: 2; }
      .appearance-options:has([data-berta-personality="factual"][aria-pressed="true"]) { --contrast-position: 1; }
      .appearance-options:has([data-berta-personality="cheeky"][aria-pressed="true"]) { --contrast-position: 2; }
      .appearance-options:has([data-berta-personality="wry"][aria-pressed="true"]) { --contrast-position: 3; }
      .appearance-options::before {
        content: ""; pointer-events: none; position: absolute; inset: 2px auto 2px 2px;
        width: calc((100% - 4px) / var(--appearance-segments)); box-sizing: border-box;
        border: 1px solid var(--primary-color); border-radius: 7px;
        background: color-mix(in srgb, var(--primary-color) 12%, transparent);
        transform: translateX(calc(var(--contrast-position) * 100%));
        transition: transform 265ms ease;
      }
      .appearance-options[data-dragging]::before { transition: none; }
      .appearance-options .contrast-segment {
        position: relative; min-width: 0; min-height: 38px; padding: 6px 3px;
        border: 0; border-radius: 7px; background: transparent;
        color: var(--steuertage-text, var(--primary-text-color)); font: inherit; font-weight: 600; cursor: pointer;
      }
      .appearance-options [data-berta-personality="off"] {
        border: 1px solid transparent; padding: 5px 2px;
        background: color-mix(in srgb, var(--steuertage-text, var(--primary-text-color)) 12%, transparent) padding-box;
      }
      @media (prefers-reduced-motion: reduce) {
        .appearance-options::before { transition: none; }
      }
      .dialog-close-header [autofocus]:focus { outline: none; }
      [data-person-settings-dialog] .dialog-close-header > h3,
      .data-management-header > div { min-inline-size: 0; overflow-wrap: anywhere; }
      /* Match the person editor's close-button inset without moving dialog content. */
      .data-management-header > .dialog-close-button { margin-block-start: -2px; margin-inline-end: -2px; }
      @media (max-width: 650px) {
        [data-config-info-dialog] .dialog-close-button { margin-inline-end: -6px; }
        .data-management-header > .dialog-close-button { margin-inline-end: -8px; }
      }
      @media (max-width: 600px) {
        [data-config-info-dialog] .dialog-close-button,
        .data-management-header > .dialog-close-button { margin-block-start: 0; margin-inline-end: -2px; }
      }
      dialog.config-info-dialog, dialog.data-management-dialog {
        background-color: var(--steuertage-dialog-base, light-dark(#fff, #1d2027));
        background-image: linear-gradient(var(--steuertage-card-background), var(--steuertage-card-background));
      }
      .bug-report-card { margin-top: 16px; }
      .bug-report-content .backup-card + .backup-card { margin-top: 14px; }
      .bug-report-content .backup-card { min-width: 0; }
      .bug-report-content h3 { margin: 0; }
      .bug-report-content textarea, .bug-report-content pre {
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        margin: 0;
        padding: 10px 12px;
        border: 1px solid var(--steuertage-divider, var(--divider-color));
        border-radius: 8px;
        background: var(--steuertage-card-background, var(--card-background-color));
        color: var(--steuertage-text, var(--primary-text-color));
        font: inherit;
      }
      .bug-report-content textarea { resize: vertical; }
      .bug-report-content pre { max-height: 45dvh; overflow: auto; font-family: monospace; }
      .bug-report-content [role="status"]:empty { margin: 0; }
      .data-management-dialog [data-automatic-backup] + small { align-self: center; color: var(--secondary-text-color); }
      .config-info-support { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--steuertage-divider, var(--divider-color)); }
      .config-info-support h4 { margin: 0 0 4px; font-size: 14px; }
      .config-info-support p { margin: 0; color: var(--steuertage-muted, var(--secondary-text-color)); font-size: 13px; }
      .config-info-support .config-info-links { margin-top: 8px; padding-top: 0; border-top: 0; }
      .config-info-dialog .config-info-links a { gap: 8px; color: color-mix(in srgb, var(--primary-color) 50%, var(--steuertage-text, var(--primary-text-color))); }
      .config-info-dialog .config-info-links a:hover { color: color-mix(in srgb, var(--primary-color) 65%, var(--steuertage-text, var(--primary-text-color))); }
      .config-info-link-icon { display: inline-flex; align-items: center; justify-content: center; min-width: 1.2em; font-size: 1.1em; line-height: 1; }
      button:enabled:not([aria-disabled="true"], .berta-trigger):focus-visible,
      .config-info-links a:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      @media (hover: hover) {
        .tabs button:enabled:hover:not(:focus-visible),
        .person-tab:enabled:hover:not(:focus-visible) {
          outline: none;
        }
        .tabs button:enabled:hover { font-weight: 650; }
        .person-tab:enabled:hover { font-weight: 600; }
      }
        .person-settings-form, .person-settings-group:not([hidden]) {
          display: grid; gap: 12px;
        }
        .person-settings-form label {
          display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
        }
        .person-settings-form input:not([type="checkbox"]), .person-picker-trigger,
        .person-settings-options :is(input, button) {
          box-sizing: border-box; max-width: 100%; padding: 8px 10px; border-radius: 8px;
          color: var(--steuertage-text, var(--primary-text-color));
          background: var(--card-background-color, Canvas);
          border: 1px solid var(--steuertage-divider, var(--divider-color)); font: inherit;
        }
        [data-person-settings-dialog] {
          box-sizing: border-box; overflow-x: hidden; overscroll-behavior: contain; overflow-anchor: none;
          --person-picker-surface: var(--steuertage-card-background, Canvas);
        }
        [data-person-settings-dialog]::backdrop { backdrop-filter: none; }
        .person-picker-field, [data-computer-rows] { display: grid; gap: 6px; min-width: 0; }
        .person-picker-trigger {
          display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%;
          min-width: 0; min-height: 40px; text-align: start; overflow-wrap: anywhere; cursor: pointer;
        }
        .person-picker-trigger::after {
          content: ""; flex: 0 0 7px; height: 7px; margin-inline: 3px 2px;
          border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: translateY(-2px) rotate(45deg);
        }
        .person-picker-trigger[aria-expanded="true"]::after { transform: translateY(2px) rotate(225deg); }
        .person-computers-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
        .person-computers-heading span, .person-check-label {
          color: var(--steuertage-muted, var(--secondary-text-color)); font-size: 13px;
        }
        .person-computers-heading span::before { content: "·"; padding-inline-end: 8px; }
        .person-computer-row {
          display: grid; gap: 6px; padding: 10px; min-width: 0; border-radius: 10px;
          border: 1px solid var(--steuertage-divider, var(--divider-color));
        }
        .person-computer-entity { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; }
        .person-settings-options:not([hidden]) {
          position: fixed; z-index: 1; display: flex; flex-direction: column; box-sizing: border-box;
          overflow: hidden; padding: 5px; gap: 4px; border-radius: 10px;
          color: var(--steuertage-text, var(--primary-text-color));
          background: linear-gradient(var(--person-picker-surface), var(--person-picker-surface)), Canvas;
          border: 1px solid var(--steuertage-divider, var(--divider-color));
          box-shadow: 0 8px 24px rgba(0, 0, 0, .22);
        }
        [data-settings-items] { overflow: auto; overscroll-behavior: contain; }
        .person-settings-options button:not([hidden]) {
          display: block; width: 100%; min-height: 36px; border-color: transparent; background: transparent;
          text-align: start; cursor: pointer; overflow-wrap: anywhere;
        }
        .person-settings-options button:hover, .person-settings-options button[aria-pressed="true"] {
          background: color-mix(in srgb, var(--primary-color, currentColor) 14%, transparent);
        }
        .person-settings-options button:focus-visible { outline-offset: -2px; }
        [data-settings-empty] { margin: 0; padding: 8px; }
        .person-discard:not([hidden]) {
          position: fixed; z-index: 2; inset: 0; display: grid; place-items: center; padding: 24px;
          background: rgba(0, 0, 0, .45);
        }
        .person-discard .actions {
          display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap;
          width: min(100%, 400px); box-sizing: border-box; padding: 16px; border-radius: 12px;
          background: linear-gradient(var(--person-picker-surface), var(--person-picker-surface)), Canvas;
          border: 1px solid var(--steuertage-divider, var(--divider-color));
        }
        .person-discard strong { flex-basis: 100%; }
        [data-person-save-status]:empty { display: none; }
        .person-settings-section { min-inline-size: 0; margin: 0; padding: 12px; border: 1px solid var(--divider-color); border-radius: 8px; }
        .person-settings-section legend { padding-inline: 5px; font-weight: 650; }
        .person-settings-help { margin: 0; color: var(--secondary-text-color); font-size: 13px; line-height: 1.5; }
        .config-view .config-card .config-title h3 { margin: 0; font-size: 17px; font-weight: 650; }
        .config-view .config-card .config-title { align-items: flex-start; }
        .config-view .config-card section > h4 { margin: 0 0 8px; font-size: 14px; }
        .config-view .person-configuration, .config-view .person-detection { margin-block-start: 16px; }
        .config-view .config-card section > dl { margin: 0; }
        .config-view .config-card .person-configuration dl > div {
          background: transparent;
          grid-template-columns: minmax(0, .9fr) minmax(0, 1.5fr);
        }
        .config-view .config-card .person-configuration dl > .regular-workdays-card { grid-template-columns: minmax(0, 1fr); }
        .config-view .person-detection:not(:has(.config-progress:not([hidden]), details)) { display: none; }
        .config-view .config-card .person-detection dl > [hidden] { display: none; }
        .config-view .person-detection {
          padding-block-start: 14px;
          border-block-start: 1px solid var(--steuertage-divider, var(--divider-color));
        }
        .config-view .config-card .person-detection dl > div {
          border: 0; border-radius: 0; background: transparent; padding: 0;
        }
        .config-view .person-detection > details { margin-block-start: 8px; }
        .config-view .detection-details .timeline-content { display: grid; gap: 8px; }
        .config-view .detection-details .timeline-content > dl { margin: 0; }
        .homeoffice-details { display: grid; gap: 8px; }
        .config-view .person-detection .reachability-status { display: inline-grid; grid-template-columns: 6px minmax(0, 1fr); overflow-wrap: normal; word-break: normal; }
        .config-view .person-detection .reachability-status.reachable { min-inline-size: max-content; }
        .homeoffice-conditions { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
        .homeoffice-conditions li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
        .homeoffice-signal { display: grid; gap: 3px; padding-block-start: 8px;
          border-block-start: 1px solid var(--steuertage-divider, var(--divider-color)); }
        .homeoffice-signal small { color: var(--steuertage-muted, var(--secondary-text-color)); }
        .config-view .person-detection .work-progress-sites small { overflow-wrap: normal; }
        @media (max-width: 430px) {
          .config-view .config-card .person-configuration dl > div { grid-template-columns: minmax(0, 1fr); }
          .config-view .person-detection .work-progress-heading .reachability-status { margin-inline-start: 0; }
        }
        .config-card dl > .computer-reachability {
          grid-column: 1 / -1;
          grid-template-columns: minmax(0, 1fr);
        }
        .computer-reachability dd { display: grid; gap: 8px; }
        .computer-reachability small { color: var(--steuertage-muted, var(--secondary-text-color)); }
        .reachability-header { display: flex; flex-wrap: wrap; align-items: start; gap: 6px 10px; }
        .reachability-monitor { --mdc-icon-size: 22px; color: var(--secondary-text-color); flex: none; }
        .reachability-device { display: grid; flex: 1 1 8rem; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
        .reachability-status {
          display: inline-flex; flex: 0 0 auto; align-items: center; gap: 6px; margin-inline-start: auto;
          white-space: nowrap; color: var(--secondary-text-color); font-size: 12px; font-weight: 650;
        }
        .reachability-status::before {
          content: ""; flex: 0 0 6px; height: 6px; border-radius: 50%; background: currentColor;
        }
        .reachability-status.reachable { color: var(--success-color, #43a047); }
        @media (prefers-reduced-motion: no-preference) {
          .reachability-status.reachable::before { animation: reachability-pulse 3s ease-in-out infinite; }
        }
        @keyframes reachability-pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: .7; transform: scale(1.25); }
        }
        .reachability-status.unavailable { color: var(--warning-color, #9e6500); }

        .work-progress[hidden] { display: none; }
        .config-card dl > .config-progress {
          grid-column: 1 / -1; grid-template-columns: minmax(0, 1fr);
        }
        .config-progress dd, .detail-progress, .calendar-progress {
          display: grid; min-width: 0; gap: 8px; overflow-wrap: anywhere;
        }
        .calendar-view { --calendar-progress-inline-padding: 12px; }
        .calendar-progress, .detail-progress {
          margin-block: 10px; padding: 10px 12px; border: 1px solid var(--steuertage-divider, var(--divider-color));
          border-radius: 10px; background: var(--secondary-background-color, var(--steuertage-card-background));
          font-size: 13px;
        }
        .calendar-progress { padding-inline: var(--calendar-progress-inline-padding); }
        .work-progress-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 8px; }
        .work-progress-area { display: grid; gap: 4px; min-width: 0; }
        .work-progress small { color: var(--steuertage-muted, var(--secondary-text-color)); font-weight: 400; }
        .work-progress .reachability-status { white-space: normal; max-width: 100%; }
        .work-progress .work-progress-running, .selection-card-header .work-progress-running {
          margin-inline-start: 0; white-space: nowrap; overflow-wrap: normal;
        }
        .work-progress-running::before { inline-size: 6px; }
        .calendar-progress .work-progress-running::before { animation: none; }
        .work-progress-time, .work-progress-site-time { font-variant-numeric: tabular-nums; }
        .work-progress-time { color: var(--steuertage-muted, var(--secondary-text-color)); }
        .work-progress-bar {
          display: block; height: 5px; width: 100%; border-radius: 999px;
          background: var(--steuertage-divider, var(--divider-color));
        }
        .work-progress-bar > span { display: block; height: 100%; border-radius: inherit; background: var(--info-color, #039be5); }
        .work-progress-bar.home > span { background: var(--success-color, #43a047); }
        .calendar-progress .work-progress-heading {
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 3px 8px;
        }
        .calendar-progress .work-progress-time-row {
          display: grid; grid-template-columns: minmax(0, 1fr) max-content; align-items: center; gap: 3px 8px;
        }
        .calendar-progress .work-progress-heading strong { flex: 1 1 min-content; min-width: 0; }
        .calendar-progress :is(.work-progress-running, .work-progress-wait) {
          margin-inline-start: auto; white-space: nowrap; overflow-wrap: normal;
        }
        .calendar-progress .work-progress-wait {
          color: var(--steuertage-muted, var(--secondary-text-color)); font-size: 12px; text-align: end;
        }
        .calendar-progress .work-progress-wait-mobile { display: none; }
        @media (max-width: 650px), (hover: none) and (pointer: coarse) {
          .calendar-progress .work-progress-wait-desktop { display: none; }
          .calendar-progress .work-progress-wait-mobile { display: inline; }
        }
        .calendar-progress .work-progress-bar { height: 3px; }
        .work-progress-calendar-title {
          justify-self: stretch; min-width: 0; padding: 0; border: 0;
          border-radius: 6px; background: transparent; color: inherit; font: inherit; text-align: start; cursor: pointer;
        }
        .work-progress-sites {
          display: grid; gap: 5px; margin: 0; margin-inline-start: 4px; padding: 2px 0 2px 10px;
          list-style: none; border-inline-start: 2px solid var(--steuertage-divider, var(--divider-color));
        }
        .work-progress-sites li {
          display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) auto; gap: 2px 8px; align-items: center;
        }
        .work-progress-sites li .office-site-label { display: flex; align-items: baseline; gap: 5px; min-width: 0; }
        .work-progress-sites li .office-site-number { flex-shrink: 0; }
        .work-progress-sites .work-progress-present small { color: var(--success-color, #43a047); }
        .work-progress-site-time { grid-column: -2 / -1; justify-self: end; }
        @media (max-width: 600px) {
          .work-progress-sites li { grid-template-columns: minmax(0, 1fr) minmax(0, .6fr); }
          .work-progress-sites li small { grid-row: 2; grid-column: 1 / -1; }
          .work-progress-site-time { grid-column: 2; grid-row: 1; text-align: end; }
          .calendar-progress { padding-block: 8px; }
          .detail-progress { padding: 8px 10px; }
        }
        .reachability-sources {
          display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px;
          border-inline-start: 2px solid var(--divider-color);
          margin-inline-start: 6px; padding-inline-start: 12px;
        }
        .reachability-sources > strong { font-size: 13px; }
        .reachability-sources > div { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
        .reachability-sources > div + div { border-block-start: 1px solid var(--divider-color); padding-block-start: 8px; }
        .reachability-sources .reachability-timer { padding-block: 4px; }
        .reachability-sources .reachability-timer strong { font-size: 19.5px; }
        .reachability-explanation { color: var(--secondary-text-color); }
        .reachability-timeline {
          min-inline-size: 0; border-top: 1px solid var(--divider-color); padding-block-start: 4px;
          --timeline-green: var(--success-color, #43a047);
          --timeline-ended: color-mix(in srgb, var(--timeline-green) 48%, transparent);
          --timeline-off: color-mix(in srgb, var(--secondary-text-color) 20%, transparent);
          --timeline-unknown: repeating-linear-gradient(135deg, transparent 0 3px, var(--timeline-off) 3px 4px);
        }
        .reachability-timeline summary { cursor: pointer; min-block-size: 44px; align-content: center; }
        .reachability-timeline ha-icon { --mdc-icon-size: 16px; margin-inline: 5px; vertical-align: middle; }
        .timeline-content { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
        .timeline-lane > span { display: block; font-size: 12px; overflow-wrap: anywhere; }
        .timeline-combined > span { font-weight: 700; }
        .timeline-track {
          position: relative; display: block; box-sizing: border-box; inline-size: 100%; block-size: 44px;
          padding: 0; border: 0; border-radius: 4px; background: transparent; cursor: pointer;
        }
        .timeline-track::before {
          position: absolute; inset: 14px 0; border: 1px solid var(--divider-color);
          border-radius: 4px; content: "";
        }
        .timeline-segment { position: absolute; inset-block: 0; min-inline-size: 1px; }
        .timeline-segment::before { position: absolute; content: ""; inset: 14px 0; }
        .timeline-combined .timeline-segment::before { inset-block: 12px; }
        .timeline-axis { position: relative; min-block-size: 1.4em; font-size: 11px; color: var(--secondary-text-color); }
        .timeline-axis > span { position: absolute; translate: -50% 0; white-space: nowrap; }
        .timeline-axis > span:first-child { translate: 0; }
        .timeline-axis > span:last-child { translate: -100% 0; }
        .timeline-legend { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; }
        .timeline-modes { display: flex; flex-wrap: wrap; gap: 4px; }
        .timeline-modes button {
          min-height: 36px; border: 1px solid var(--divider-color); border-radius: 6px;
          color: inherit; background: transparent; padding: 3px 8px; font: inherit; font-size: 12px; cursor: pointer;
        }
        .timeline-modes button[aria-pressed="true"] { border-color: var(--primary-color); font-weight: 650; }
        .timeline-legend > span { display: inline-flex; gap: 5px; align-items: center; }
        .timeline-swatch { display: inline-block; inline-size: 12px; block-size: 10px; border: 1px solid var(--divider-color); }
        .timeline-segment.running::before, .timeline-swatch.running { background: var(--timeline-green); }
        .timeline-segment.reachable::before, .timeline-swatch.reachable { background: var(--timeline-ended); }
        .timeline-segment.unreachable::before, .timeline-swatch.unreachable { background: var(--timeline-off); }
        .timeline-segment.unknown::before, .timeline-swatch.unknown { background: var(--timeline-unknown); }
        .timeline-segment.future::before, .timeline-swatch.future {
          background: color-mix(in srgb, var(--secondary-text-color) 7%, transparent);
        }
        .timeline-now {
          position: absolute; inset-block: 9px; inline-size: 1px; pointer-events: none;
          background: var(--secondary-text-color);
        }
        .timeline-total { font-size: 13px; padding-block: 4px; }
        .timeline-content output { min-block-size: 3em; font-size: 12px; overflow-wrap: anywhere; color: var(--secondary-text-color); }
        @media (max-width: 650px) {
          .reachability-sources { margin-inline-start: 0; padding-inline-start: 8px; gap: 6px; }
          .timeline-modes button { min-height: 44px; }
        }
        .reachability-status:not(.reachable) { white-space: normal; }
        .reachability-timer small { overflow-wrap: anywhere; }
        .reachability-timer {
          display: grid; gap: 2px; padding: 8px 10px; border-radius: 8px;
          background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
        }
        .reachability-timer > span { color: var(--secondary-text-color); font-size: 12px; }
        .reachability-timer strong { font-size: 26px; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .reachability-last-check { display: flex; align-items: baseline; gap: 6px; }
        .reachability-last-check ha-icon { --mdc-icon-size: 14px; align-self: center; flex: none; color: var(--secondary-text-color); }
        @media (max-width: 460px) {
          .reachability-header { display: grid; grid-template-columns: auto minmax(0, 1fr); }
          .reachability-status { grid-column: 1 / -1; justify-self: end; }
        }
        .person-office-select { display: none; }
        .person-office-checkboxes { display: grid; gap: 6px; max-height: 132px; overflow: auto;
          min-inline-size: 0; margin: 0; border: 1px solid var(--divider-color); border-radius: 8px; }
        .person-office-checkboxes label { cursor: pointer; }
        .person-office-checkboxes input { accent-color: var(--primary-color); }
        @media (max-width: 650px) {
          .person-office-checkboxes { display: none; }
          .person-office-select { display: block; }
          .person-settings-form, .person-settings-group:not([hidden]) { gap: 16px; }
          .person-settings-form label { line-height: 1.5; row-gap: 8px; }
          [data-person-settings-dialog] { box-sizing: border-box; }
          [data-person-settings-dialog] .config-info-dialog-content { padding-inline: 16px; }
          .person-settings-form, .person-settings-group:not([hidden]) {
            grid-template-columns: minmax(0, 1fr);
            min-inline-size: 0;
            overflow-wrap: anywhere;
          }
          .person-settings-section { padding: 14px 12px; }
          .person-settings-form :is(label, legend, input),
          .person-settings-group > * {
            box-sizing: border-box;
            min-inline-size: 0;
            max-inline-size: 100%;
          }
        }
        .person-settings-form button[data-workday] { min-height: 36px; }
    `;
    const headerStyles = `
      .page > :is(.top, .tabs) {
        -webkit-backdrop-filter: blur(12px);
        backdrop-filter: blur(12px);
      }
      :host(:not([data-high-contrast])) .page > :is(.top, .tabs, .calendar-view) {
        background: var(--steuertage-card-background, var(--ha-card-background, var(--card-background-color, #fff)));
      }
      .page .top { display: flex; align-items: center; gap: clamp(6px, 2vw, 14px); margin-block-end: 14px; }
      .page .top .app-mark { width: clamp(44px, 10vw, 60px); height: clamp(44px, 10vw, 60px); flex: none; margin: 0; }
      .page .top .brand { display: grid; flex: 1 1 auto; min-width: 0; gap: 3px; text-align: start; justify-items: start; }
      .page .top .brand h1 { font-size: clamp(18px, 4vw, 24px); white-space: normal; }
      .page .top .brand p { display: block; overflow: visible; text-align: start; }
      .page .top .top-actions { display: flex; flex: none; align-items: center; gap: 5px; }
      .title-group { display: contents; }
      @media (width > 650px) and (not ((hover: none) and (pointer: coarse))) {
        .page .top .title-group {
          display: grid;
          grid-template-columns: max-content max-content minmax(0, 1fr);
          align-items: center;
          row-gap: 3px;
          min-width: 0;
        }
        .page .top .brand { display: contents; }
        .page .top .brand h1 { grid-area: 1 / 1; }
        .page .top .brand p { grid-area: 2 / 1 / 3 / -1; }
        .page .top .brand-meta { grid-area: 3 / 1 / 4 / -1; }
        .page .top .top-actions { grid-area: 1 / 2; block-size: 0; margin-inline-start: 8px; }
        .page .top .header-badge { order: 1; }
        .berta-speech-slot { margin-inline-start: auto; }
      }
      @media (max-width: 650px) {
        .page .top { gap: 10px; padding-inline: 8px; }
        .page .top ha-menu-button {
          display: grid;
          place-items: center;
          align-self: center;
          flex: 0 0 44px;
          width: 44px;
          height: 44px;
          --ha-icon-button-size: 40px;
        }
        .page .top .app-mark { width: clamp(44px, 9vw, 48px); height: clamp(44px, 9vw, 48px); }
        .page .top .top-actions { gap: 3px; }
        .page .top .header-badge { padding: 3px 4px; }
        .page .top .brand-meta { display: none; }
      }
      .config-info-dialog .explanation-card li b { display: block; }
      .top-actions .top-action {
        box-sizing: border-box;
        display: grid;
        place-items: center;
        inline-size: 36px;
        block-size: 36px;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 10px;
        background: transparent;
        color: var(--steuertage-text, var(--primary-text-color));
        cursor: pointer;
      }
      .top-action ha-icon {
        --mdc-icon-size: 21px;
        pointer-events: none;
      }
      .top-actions .top-action:active {
        background: var(--secondary-background-color, var(--steuertage-card-background, var(--card-background-color)));
      }
      .top-actions .top-action:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
    `;
    const calendarStyles = `
      .mobile-month-summary { display: none; }
      .office-site-number {
        display: inline-flex; align-items: center; justify-content: center;
        min-width: 1.1em; padding: .2em .3em; border-radius: .38em;
        background: color-mix(in srgb, currentColor 15%, transparent);
        color: inherit; font-size: .81em; line-height: 1; font-weight: 700;
        font-variant-numeric: tabular-nums; flex: none;
      }
      .office-site-mark {
        justify-self: stretch; min-width: 0;
        display: flex; flex-wrap: wrap; gap: 2px; align-content: start;
        font-size: clamp(9px, 2.25vw, 13px); pointer-events: none;
      }
      .calendar-view .calendar-legend {
        gap: 7px; margin: 10px 0 12px; padding: 9px 11px; border: 0; border-radius: 8px;
        background: color-mix(in srgb, var(--primary-text-color) 5%, transparent);
      }
      .calendar-legend h3 { margin: 0; font-size: 13px; font-weight: 650; }
      .calendar-legend .legend-status { gap: 5px 12px; }
      .calendar-legend .legend-markers { padding-block-start: 5px; border-block-start: 1px solid var(--divider-color); }
      .office-site-legend { display: grid; gap: 4px; font-size: 12px; color: var(--secondary-text-color); }
      .office-site-legend .office-site-label { min-width: 0; max-width: 100%; }
      .office-site-legend .office-site-label > span:last-child { overflow-wrap: anywhere; }
      .office-site-legend > div { display: flex; flex-wrap: wrap; gap: 4px 12px; }
      .office-site-label { display: inline-flex; gap: 4px; align-items: baseline; }
      .change-log-list li .office-site-label { display: inline-flex; gap: 4px; }
      .change-log-list li .office-site-number { display: inline-flex; }
      .office-site-picker { min-width: 0; margin: 2px 0; padding: 7px 8px; border: 1px solid var(--divider-color); border-radius: 8px; }
      .office-site-picker legend { font-size: 12px; font-weight: 600; }
      .office-site-picker small { display: block; margin-top: 4px; color: var(--secondary-text-color); }
      .office-site-picker [aria-pressed='mixed'] { border-color: var(--primary-color); }
      .office-site-picker .type-label { overflow-wrap: anywhere; }
      .site-delete ha-icon { --mdc-icon-size: 18px; }
      .selection-card {
        --selection-card-inline-padding: var(--calendar-progress-inline-padding);
        display: grid;
        gap: 8px;
        margin-top: 10px;
        padding: 10px var(--selection-card-inline-padding);
        border: 1px solid var(--divider-color, transparent);
        border-radius: 12px;
        background: var(--secondary-background-color, var(--card-background-color, Canvas));
      }
      .selection-card-header {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }
      .selection-card-header h3 { margin: 0; font-size: 15px; font-weight: 600; }
      .selection-status { color: var(--secondary-text-color); font-size: 12px; }
      .selection-card-header .selection-status { margin-inline-start: auto; text-align: end; }
      .selection-card-header .work-progress-running {
        margin-inline-end: calc(var(--calendar-progress-inline-padding) - var(--selection-card-inline-padding));
      }
      .selection-status, .selection-card .message { margin: 0; }
      .selection-history .change-history { margin: 0; }
      .type-options {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr));
        gap: 6px;
      }
      .type-option, .automatic-button {
        display: flex;
        align-items: center;
        gap: 6px;
        min-height: 38px;
        padding: 4px 8px;
        border: 1px solid var(--divider-color);
        border-radius: 8px;
        background: var(--card-background-color);
        color: var(--primary-text-color);
        font: inherit;
        font-size: 13px;
        text-align: left;
        cursor: pointer;
      }
      .type-option.selected-type, .automatic-button.selected-type { border-color: var(--primary-color); }
      .type-option.selected-type {
        background: var(--primary-color);
        color: var(--text-primary-color, #fff);
      }
      .type-symbol {
        display: grid;
        flex: none;
        place-items: center;
        width: 18px;
        color: inherit;
        font-size: 16px;
        --mdc-icon-size: 16px;
      }
      .type-option .type-check { margin-left: auto; font-weight: 700; }
      .selection-tools { display: flex; flex-wrap: wrap; align-items: end; gap: 8px 12px; }
      .automatic-button {
        border-color: color-mix(in srgb, var(--primary-color) 60%, var(--divider-color));
        background: color-mix(in srgb, var(--primary-color) 12%, var(--card-background-color, Canvas));
        font-weight: 600;
      }
      .automatic-button.selected-type {
        background: var(--primary-color);
        color: var(--text-primary-color, #fff);
      }
      .automatic-standard {
        margin-inline-start: 2px;
        padding: 2px 6px;
        border: 1px solid currentColor;
        border-radius: 999px;
        font-size: 11px;
        line-height: 1.2;
      }
      .automatic-title { display: grid; }
      .automatic-title > span { grid-area: 1 / 1; }
      .automatic-title-current, .automatic-button.selected-type .automatic-title-reset { visibility: hidden; }
      .automatic-button.selected-type .automatic-title-current { visibility: visible; }
      .selection-tools .date-range { margin: 0; gap: 8px; }
      .selection-tools .date-range label { font-size: 12px; }
      .selection-tools .date-range input { box-sizing: border-box; max-width: 100%; font-size: 13px; }
      @media (max-width: 650px) {
        .selection-card { --selection-card-inline-padding: 8px; padding: 8px var(--selection-card-inline-padding); }
        .type-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .type-label { min-width: 0; overflow-wrap: anywhere; }
        .type-option, .automatic-button { min-height: 44px; }
      }
      .holiday-symbol {
        display: inline-grid;
        place-items: center;
        inline-size: 14px;
        block-size: 14px;
        box-sizing: border-box;
        border: 1px solid #765500;
        border-radius: 4px;
        background: #f9cc52;
        color: #352600;
        font-size: 9px;
        font-weight: 700;
        font-style: normal;
        line-height: 1;
      }
      .day.holiday {
        display: grid;
        align-content: center;
        justify-items: center;
        row-gap: 2px;
        padding: 2px 0;
      }
      .day:has(.office-site-mark) {
        display: grid; grid-template-rows: auto 1fr; justify-items: center;
        align-items: center; gap: 1px; padding: 7px 8px 3px;
      }
      .day.holiday .day-number { line-height: 1.2; }
      .holiday-mark {
        inline-size: 11px;
        block-size: 11px;
        font-size: 8px;
        pointer-events: none;
      }
      .calendar-head > h2, .calendar-head > .calendar-navigation { grid-row: 1; }
      .range-filter-actions .selection-mode-controls { display: flex; flex: none; gap: 6px; }
      .range-filter-actions .calendar-history-controls { display: flex; flex: none; gap: 4px; margin-inline-start: 0; }
      .range-filter-actions .selection-mode-controls button { box-sizing: border-box; min-height: 32px; padding: 5px 9px; font-size: 12px; }
      .range-filter-actions .history-button { box-sizing: border-box; width: 32px; height: 32px; padding: 0; }
      .range-filter-actions .clear-selection[hidden] { display: block; visibility: hidden; pointer-events: none; }
      :is(.export-controls, .selection-tools .date-range) input[type='date'] {
        border: 1px solid var(--steuertage-divider, var(--divider-color));
        box-shadow: none;
      }
      @media (hover: hover) {
        :is(.export-controls, .selection-tools .date-range) input[type='date']:hover:not(:focus) {
          border-color: var(--primary-color);
          outline: 2px solid var(--primary-color);
          outline-color: color-mix(in srgb, var(--primary-color) 75%, currentColor);
          outline-offset: -2px;
        }
      }
      :is(.export-controls, .selection-tools .date-range) input[type='date']:focus {
        border-color: var(--primary-color);
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .history-button {
        display: grid;
        place-items: center;
        box-sizing: border-box;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 6px;
        background: transparent;
        color: var(--secondary-text-color);
        cursor: pointer;
      }
      .history-button[aria-disabled="true"], .selection-card [data-type][aria-disabled="true"] {
        opacity: .45;
        cursor: not-allowed;
      }
      .history-symbol { font-size: 16px; line-height: 1; }
      .calendar-help-mobile { display: none; }
      .day { touch-action: manipulation; }
      .day:is(.selected, .range-selected) {
        font-weight: 750;
        opacity: 1;
      }
      .day:is(.selected, .range-selected)::before {
        content: "";
        position: absolute;
        inset: 0;
        border: 3px solid color-mix(in srgb, var(--primary-color, #ec9b2d) 75%, white);
        border-radius: inherit;
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .7);
        pointer-events: none;
      }
      .day:is(.selected, .range-selected):focus-visible {
        outline: 2px solid var(--primary-text-color, CanvasText);
        outline-offset: 2px;
      }
      .day.today.type-tracking:is(.selected, .range-selected)::after {
        inset: 5px;
      }
      .day.today.type-tracking::after {
        content: "";
        position: absolute;
        inset: 2px;
        border: 2px solid rgba(255, 255, 255, .9);
        border-radius: 5px;
        pointer-events: none;
        animation: steuertage-today-tracking 1.8s ease-in-out infinite;
      }
      @keyframes steuertage-today-tracking {
        0%, 100% { opacity: .22; }
        50% { opacity: 1; }
      }
      @media (prefers-reduced-motion: reduce) {
        .day.today.type-tracking::after { animation: none; opacity: .7; }
      }
      @media (max-width: 650px) {
        .calendar-head {
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 8px 6px;
          margin-bottom: 12px;
        }
        .calendar-head > h2 {
          grid-column: 1;
          justify-self: start;
          text-align: start;
          min-width: 0;
          font-size: 17px;
          font-weight: 600;
          line-height: 1.2;
        }
        .calendar-head > .calendar-navigation { grid-column: 2; gap: 4px; }
        .calendar-navigation .month-nav-group { gap: 4px; }
        .calendar-navigation .today-nav, .calendar-navigation .month-nav {
          box-sizing: border-box;
          min-width: 32px;
          min-height: 36px;
          padding: 4px 7px;
          font-size: 13px;
        }
        .calendar-navigation .month-nav { font-size: 20px; line-height: 1; }
        .range-filter-actions .selection-mode-controls { flex: 1 1 auto; }
        .range-filter-actions .selection-mode-controls button { min-height: 44px; font-size: 13px; }
        .history-button {
          width: 36px;
          height: 36px;
          border-color: var(--divider-color);
          background: var(--secondary-background-color, var(--card-background-color));
        }
        .history-symbol { font-size: 18px; }
        .legend-status > .legend-divider {
          flex: 0 0 100%;
          width: auto;
          height: 1px;
        }
        .person-navigation { margin-bottom: 20px; }
        .calendar-view .open-review-card { margin-block: 18px 22px; }
        .calendar-view .grid { gap: 5px; grid-template-rows: auto repeat(6, 1fr); }
        .calendar-view .grid .day {
          min-height: clamp(56px, 14vw, 64px); padding-block: 5px;
          display: grid; grid-template-rows: 1fr auto 1fr; align-content: stretch;
          align-items: center; justify-items: center; gap: 1px;
        }
        .calendar-view .day:has(.office-site-mark) { padding-inline: 5px; }
        .calendar-view .office-site-mark { grid-row: 1; align-self: start; }
        .calendar-view .day.manual .office-site-mark { margin-inline-end: 8px; }
        .calendar-view .day-number { grid-row: 2; }
        .calendar-view .holiday-mark { grid-row: 3; }
        .calendar-help-desktop { display: none; }
        .calendar-help-mobile { display: block; margin: 16px 0 0; }
      }
      @media (min-width: 651px) {
        .calendar-view .legend-status > .legend-divider {
          flex: 0 0 100%;
          width: auto;
          height: 1px;
          margin-block: 2px;
        }
      }
      .calendar-view .range-filter {
        gap: 8px;
        margin: 12px 0 8px;
        padding: 12px 0 6px;
        border: 0;
        border-top: 1px solid var(--steuertage-divider, var(--divider-color));
        border-radius: 0;
        background: transparent;
      }
      .range-filter-heading { justify-content: flex-start; flex-wrap: wrap; gap: 4px 10px; }
      .range-filter-heading strong { font-size: 13px; }
      .range-filter-heading .range-filter-count {
        display: inline;
        inline-size: 22ch;
        white-space: nowrap;
        color: var(--secondary-text-color);
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      .range-filter-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
      .range-filter-actions .range-filter-end { display: flex; flex-wrap: nowrap; align-items: center; gap: 6px; margin-left: auto; }
      .range-filter-actions .range-filter-presets { margin-left: 0; }
      .range-filter-actions .calendar-history-controls { margin-left: 0; }
      .range-filter-actions .history-button { min-height: 32px; }
      .range-filter-presets { gap: 4px; margin-left: auto; }
      .range-filter button { min-height: 28px; padding: 4px 9px; border-radius: 6px; font-size: 12px; }
      .calendar-view .weekday.range-weekday {
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: 0;
        min-height: 36px;
        padding: 5px 2px;
        border: 2px solid var(--steuertage-divider, var(--divider-color));
        border-radius: 8px;
        background: var(--steuertage-card-background, var(--card-background-color));
        color: var(--steuertage-muted, var(--secondary-text-color));
        font: inherit;
        font-size: 15px;
        font-weight: 650;
        cursor: pointer;
      }
      .range-weekday-name {
        min-inline-size: 0;
        overflow-wrap: anywhere;
        text-align: center;
        font-size: 13px;
        line-height: 1.2;
      }
      .calendar-view .weekday.range-weekday.active {
        --weekday-active-border: var(--accent-color, var(--primary-color));
        box-shadow: inset 0 0 0 1px var(--weekday-active-border);
        background: color-mix(in srgb, var(--primary-color) 11%, var(--steuertage-card-background, var(--card-background-color)));
        color: color-mix(in srgb, var(--primary-color) 70%, var(--primary-text-color));
      }
      .calendar-view .grid { position: relative; }
      .weekday-filter-hint { display: flex; align-items: center; justify-content: flex-end; gap: 5px;
        margin: 0 0 6px; text-align: end; color: var(--secondary-text-color); font-size: 12px; }
      .weekday-filter-hint ha-icon { --mdc-icon-size: 15px; flex: none; }
      .settings-link.text-button[data-edit-person] {
        box-sizing: border-box; justify-content: center; min-height: 36px;
        padding: 8px 12px; line-height: 1.25;
      }
      .config-card dl > .regular-workdays-card {
        grid-column: 1 / -1;
        grid-template-columns: minmax(0, 1fr);
        container-type: inline-size;
      }
      .regular-workdays { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
      .regular-workday { min-inline-size: 0; text-align: center; white-space: nowrap; padding: 2px 3px; border-radius: 6px;
        border: 1px solid var(--divider-color); color: var(--secondary-text-color); }
      .regular-workday.active { border-color: var(--primary-color);
        background: color-mix(in srgb, var(--primary-color) 11%, transparent);
        color: color-mix(in srgb, var(--primary-color) 70%, var(--primary-text-color)); }
      .regular-workday-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      @container (max-width: 280px) {
        .regular-workdays { grid-template-columns: repeat(8, minmax(0, 1fr)); }
        .regular-workday { grid-column: span 2; }
        .regular-workday:nth-child(5) { grid-column: 2 / span 2; }
      }
      .type-option[data-type] { position: relative; }
      .type-option .type-legend-dot { position: absolute; inset-inline-end: 8px; top: 50%; translate: 0 -50%; pointer-events: none; }
      .type-option[data-type] .type-check { margin-inline-end: 15px; }
      :host { --steuertage-business-trip-color: #943875; }
      .calendar-month-stats .calendar-year-stat { display: none; }
      @media (min-width: 651px) {
        .calendar-month-stats .stat {
          display: grid;
          grid-template-rows: 1fr auto auto;
          gap: 0;
          padding: 0;
          overflow: hidden;
        }
        .calendar-month-stats .stat > :is(span, strong) { padding-inline: 12px; }
        .calendar-month-stats .stat > span { padding-top: 10px; }
        .calendar-month-stats .stat > strong { padding-block: 4px 8px; }
        .calendar-month-stats [data-stat-color='office'] { --calendar-stat-color: var(--info-color, #039be5); }
        .calendar-month-stats [data-stat-color='home'] { --calendar-stat-color: var(--success-color, #43a047); }
        .calendar-month-stats [data-stat-color='business-trip'] { --calendar-stat-color: var(--steuertage-business-trip-color); }
        .calendar-month-stats [data-stat-color='vacation'] { --calendar-stat-color: var(--warning-color, #fbc02d); }
        .calendar-month-stats [data-stat-color='sick'] { --calendar-stat-color: var(--error-color, #db4437); }
        .calendar-month-stats .calendar-year-stat {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 4px;
          min-height: 14px;
          padding: 3px 12px;
          background: color-mix(in srgb, var(--calendar-stat-color, var(--secondary-text-color)) 17%, transparent);
          color: var(--secondary-text-color);
          font-size: 11px;
          line-height: 14px;
        }
        .calendar-year-stat small { font-size: 10px; }
        .calendar-year-stat[aria-hidden='true'] { visibility: hidden; }
        .day.mixed .mixed-mark { right: 9px; bottom: 9px; }
        .day.manual .manual-mark { top: 8px; right: 9px; }
        .day.manual .office-site-mark { margin-inline-end: 14px; }
      }
      @media (max-width: 650px) {
        .day.mixed .mixed-mark { right: 5px; bottom: 5px; }
      }
      @media (max-width: 430px) {
        .calendar-view .day.manual .office-site-mark:has(.office-site-number:nth-child(2)) .office-site-number {
          min-width: .9em; padding-inline: .12em;
        }
      }
      @media (max-width: 360px) {
        .day.mixed.holiday .holiday-mark { translate: -4px 0; }
      }
      .frontend-update {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
        gap: 8px 16px; margin: 0 0 16px; padding: 10px 12px;
        border: 1px solid var(--steuertage-divider, var(--divider-color)); border-radius: 12px;
        background: var(--steuertage-card-background, var(--card-background-color)); font-size: 13px;
      }
      .frontend-update[hidden] { display: none; }
      .frontend-update p { margin: 3px 0 0; color: var(--secondary-text-color); }
      .non-workday-legend-mark {
        display: inline-grid; place-items: center; position: relative; flex: none;
        width: 14px; height: 14px; border: 1px solid currentColor;
        border-radius: 4px; font-size: 9px; font-style: normal; font-weight: 600;
        color: var(--secondary-text-color, #757575); opacity: .9;
      }
      :is(.day, .non-workday-legend-mark) .non-workday-mark {
        position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
        background: linear-gradient(to bottom right, transparent calc(50% - .6px),
          color-mix(in srgb, currentColor 28%, transparent) 50%, transparent calc(50% + .6px));
      }
      .non-workday-legend-mark .non-workday-mark {
        background: linear-gradient(to bottom right, transparent calc(50% - .9px),
          color-mix(in srgb, currentColor 70%, transparent) 50%, transparent calc(50% + .9px));
      }
      @media (min-width: 651px) {
        .day[data-weekday] { transition: opacity .2s ease; }
        .day.weekday-filtered:not(.manual-non-workday) { opacity: var(--steuertage-muted-day-opacity); }
      }
      .weekday-column-flash {
        position: absolute; inset: 0; pointer-events: none; z-index: 4;
        background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--primary-color) 15%, transparent) 24%,
          color-mix(in srgb, var(--primary-color) 15%, transparent) 76%, transparent);
      }
      @media (max-width: 650px) { .weekday-filter-hint, .weekday-column-flash { display: none; } }
      .mobile-multi-toggle, .calendar-view .mobile-weekday { display: none; }
      @media (max-width: 650px) {
        .calendar-view .range-filter { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; margin: 10px 0 12px; }
        .calendar-view .range-filter-heading, .calendar-view .range-filter-actions .selection-mode-controls,
        .calendar-view .range-filter-presets, .calendar-view .weekday.range-weekday { display: none; }
        .mobile-range-count { color: var(--steuertage-muted, var(--secondary-text-color)); font-size: 11px; font-weight: 500; white-space: nowrap; }
        .calendar-view .range-filter-actions, .calendar-view .range-filter-end { display: contents; }
        .calendar-view .calendar-history-controls { grid-column: 2; grid-row: 1; display: flex; gap: 0; margin: 0; border: 1px solid var(--steuertage-divider, var(--divider-color)); border-radius: 8px; overflow: hidden; }
        .calendar-view .calendar-history-controls .history-button { box-sizing: border-box; width: 38px; height: 40px; min-height: 40px; padding: 0; border: 0; border-radius: 0; background: var(--steuertage-card-background, var(--card-background-color)); }
        .calendar-view .calendar-history-controls .history-button + .history-button { border-left: 1px solid var(--steuertage-divider, var(--divider-color)); }
        .calendar-view .calendar-history-controls .history-symbol { font-size: 16px; }
        .calendar-view .mobile-multi-toggle { display: block; grid-column: 1 / -1; grid-row: 2; box-sizing: border-box; width: 100%; min-height: 44px; margin: 0; text-align: center; font-size: 13px; }
        .calendar-view .mobile-multi-toggle[aria-pressed='true'] { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: var(--primary-color); }
        .calendar-view .mobile-weekday { display: block; }
      }
      @media (max-width: 650px) and (pointer: coarse) {
        .calendar-overview {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 12px 8px;
          margin-bottom: 18px;
        }
        .calendar-overview > .calendar-head { display: contents; }
        .calendar-overview > .calendar-month-stats {
          grid-column: 1 / -1;
          grid-row: 2;
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          grid-template-rows: repeat(var(--month-stat-rows), auto);
          grid-auto-flow: column;
          gap: 7px 20px;
          margin: 0;
        }
        .calendar-month-stats .stat {
          flex-direction: row;
          align-items: baseline;
          justify-content: space-between;
          gap: 6px;
          padding: 0;
          border: 0;
          background: transparent;
        }
        .calendar-month-stats .stat span, .calendar-month-stats .stat strong { font-size: 12px; }
        .calendar-month-stats .stat strong { font-weight: 650; }
      }
      @media (max-width: 650px) {
        .calendar-view .view-header { margin-block-end: 6px; }
        .calendar-view .person-navigation { margin-block-end: 8px; }
        .calendar-view .calendar-head { margin-block-end: 6px; }
        .calendar-view .calendar-overview { gap: 5px 8px; margin-block-end: 6px; }
        .calendar-view .mobile-month-summary {
          grid-column: 1 / -1;
          grid-row: 2;
          box-sizing: border-box;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 6px;
          width: 100%;
          min-height: 36px;
          padding: 4px 8px;
          color: var(--steuertage-text, var(--primary-text-color));
          background: transparent;
          border: 1px solid var(--steuertage-divider, var(--divider-color));
          border-radius: 8px;
          font: inherit;
          font-size: 13px;
          text-align: start;
          cursor: pointer;
        }
        .mobile-month-chevron {
          display: block; flex: 0 0 16px; width: 16px; height: 16px;
          fill: none; stroke: currentColor; stroke-width: 1.5;
          stroke-linecap: round; stroke-linejoin: round;
          transform-origin: center; transition: transform 160ms ease;
        }
        @media (prefers-reduced-motion: reduce) {
          .mobile-month-chevron { transition: none; }
        }
        .mobile-month-summary[aria-expanded='true'] .mobile-month-chevron { transform: rotate(180deg); }
        .calendar-overview > .calendar-month-stats { grid-row: 3; margin-block-end: 0; }
        .calendar-view .mobile-month-summary[aria-expanded='false'] + .calendar-month-stats { display: none; }
        .calendar-view .range-filter { margin-block: 4px 6px; padding-block: 4px 0; }
        .calendar-view .mobile-multi-toggle { grid-column: 1; grid-row: 1; min-width: 0; overflow-wrap: anywhere; }
        .calendar-view .calendar-history-controls .history-button { width: 44px; height: 44px; }
      }
    `;
    // Keep the stylesheet mounted so replacing the view cannot reset its scroll container.
    if (!this._styles.textContent) {
      this._styles.textContent = ":host{display:block;height:100vh;height:100dvh;overflow-y:auto;overscroll-behavior:contain;overflow-anchor:none;color:var(--steuertage-text,var(--primary-text-color,#202124));background:var(--steuertage-page-background,var(--lovelace-background,var(--primary-background-color,#f5f6f8)));background-attachment:fixed;min-height:100vh;font-family:var(--paper-font-body1_-_font-family,Roboto,Noto,sans-serif)}.page{max-width:1050px;margin:auto;padding:24px}.top{display:flex;align-items:center;gap:14px;margin-bottom:18px;padding:12px 16px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:16px;background:var(--steuertage-card-background,var(--card-background-color));box-shadow:var(--ha-card-box-shadow,0 1px 3px rgba(0,0,0,.06))}.top .top-info-button{margin-left:auto;flex:0 0 36px}.app-mark{width:46px;height:46px;flex:0 0 46px;overflow:hidden;border-radius:12px}.app-mark img{width:100%;height:100%;object-fit:contain}.developer-credit a{color:inherit;text-decoration:none}.developer-credit a:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}.brand-meta{display:flex;gap:6px;margin-top:5px;color:var(--steuertage-muted,var(--secondary-text-color));font-size:11px}.brand{display:grid;gap:2px}.top h1{font-size:24px;font-weight:500;margin:0}.brand p{margin:0;color:var(--secondary-text-color);font-size:14px}.tabs{display:flex;gap:8px;flex-wrap:wrap;padding:5px;margin:0 0 20px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:14px;background:var(--secondary-background-color,var(--steuertage-card-background));box-shadow:var(--ha-card-box-shadow,0 1px 2px rgba(0,0,0,.05))}.tabs button,.actions button,.month-nav,.today-nav,.multi-select-toggle,.clear-selection{font:inherit;color:var(--primary-text-color);background:var(--ha-card-background,var(--card-background-color,Canvas));border:1px solid var(--divider-color);border-radius:8px;padding:9px 14px;cursor:pointer}.tabs button{border:0;background:transparent}.tabs button.active{color:var(--primary-color);border-color:var(--primary-color);background:var(--steuertage-card-background,var(--card-background-color));box-shadow:0 1px 4px rgba(0,0,0,.12);font-weight:650}.multi-select-toggle[aria-pressed='true']{background:var(--primary-color);color:var(--text-primary-color,#fff);border-color:var(--primary-color);font-weight:600}.selection-mode-controls{display:flex;align-items:center;gap:8px;flex:none}.clear-selection{color:var(--secondary-text-color);background:transparent}.clear-selection[hidden]{display:none}.actions button.selected-type{background:var(--primary-color);color:var(--text-primary-color,#fff);border-color:var(--primary-color);font-weight:600;box-shadow:0 0 0 2px var(--primary-color)}.export-check{padding:8px 12px;margin:0 0 14px}.export-check h3{font-size:15px;margin:0 0 4px}.export-check .validation.ok{color:var(--success-color,#2e7d32);font-size:13px;margin:0}.export-check.has-issues{border:1px solid var(--error-color);background:var(--ha-card-background,var(--card-background-color))}.export-check.has-issues h3{color:var(--error-color)}.preset-row{display:flex;flex-wrap:wrap;gap:8px;grid-column:1/-1}.actions button.selected-type{background:var(--primary-color);color:var(--text-primary-color,#fff);border-color:var(--primary-color);font-weight:600;box-shadow:0 0 0 2px var(--primary-color)}.export-check{padding:8px 12px;margin:0 0 14px}.export-check h3{font-size:15px;margin:0 0 4px}.export-check .validation.ok{color:var(--success-color,#2e7d32);font-size:13px;margin:0}.preset-row{display:flex;flex-wrap:wrap;gap:8px;grid-column:1/-1}.view-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin:0 0 20px}.view-header h2{font-size:26px;line-height:1.2;font-weight:650;margin:2px 0 7px;letter-spacing:-.02em}.view-header p{margin:0;color:var(--steuertage-muted,var(--secondary-text-color));font-size:14px;line-height:1.5}.eyebrow{display:block;color:var(--primary-color);font-size:11px;font-weight:700;letter-spacing:.09em;margin-bottom:4px}.header-badge{border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:999px;padding:7px 11px;color:var(--steuertage-muted,var(--secondary-text-color));font-size:12px;white-space:nowrap}.header-actions{display:flex;align-items:center;gap:8px}.info-icon-button,.dialog-close-button{display:grid;place-items:center;width:36px;height:36px;padding:0;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:50%;background:var(--steuertage-card-background,var(--card-background-color));color:var(--steuertage-text,var(--primary-text-color));font:inherit;font-size:20px;line-height:1;cursor:pointer}.info-icon-button:focus-visible,.dialog-close-button:focus-visible{border-color:var(--primary-color);outline:2px solid var(--primary-color);outline-offset:2px}.config-info-dialog{width:min(620px,calc(100vw - 32px));max-width:calc(100vw - 32px);max-height:86vh;margin:auto;padding:0;overflow:auto;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:18px;color:var(--steuertage-text,var(--primary-text-color));box-shadow:0 18px 60px rgba(0,0,0,.3)}.config-info-dialog::backdrop{background:rgba(0,0,0,.46);backdrop-filter:blur(2px)}.config-info-dialog-content{padding:22px}.config-info-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:14px}.config-info-header h3{margin:2px 0;font-size:20px}.config-info-dialog .explanation-card{margin:0;padding:0;border:0;background:transparent;box-shadow:none}.config-info-links{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px;padding-top:16px;border-top:1px solid var(--steuertage-divider,var(--divider-color))}.config-info-links a{display:inline-flex;align-items:center;padding:9px 12px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:10px;color:var(--primary-color);text-decoration:none;font-weight:600}@media(max-width:600px){.config-info-dialog-content{padding:18px}.config-info-links a{width:100%;justify-content:center}}.config-card{padding:26px;border-radius:18px;background:var(--steuertage-card-background,var(--card-background-color,#fff));box-shadow:var(--ha-card-box-shadow,0 1px 3px rgba(0,0,0,.08))}.config-title{align-items:flex-start}.config-title h3{font-size:18px;font-weight:650}.settings-link{display:inline-flex;align-items:center;gap:6px;border-radius:9px;padding:8px 12px;background:var(--secondary-background-color,var(--primary-background-color));text-decoration:none;font-weight:600}.config-card dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:26px}.config-card dt,.config-card dd,.config-card h3{-webkit-user-select:text;user-select:text}.config-card dl>div{display:flex;flex-direction:column;justify-content:center;gap:11px;min-height:88px;padding:18px 20px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:11px;background:var(--secondary-background-color,var(--steuertage-card-background))}.config-card dt{font-size:12px;line-height:1.4;margin:0;color:var(--steuertage-muted,var(--secondary-text-color))}.config-card dd{font-size:14px;line-height:1.5;font-weight:550;margin:0;overflow-wrap:anywhere}.validation.ok{border-inline-start:3px solid var(--success-color,#43a047)}.validation.warning{border-inline-start:3px solid var(--error-color,#db4437)}.explanation-card{margin-top:20px;padding:20px;border-radius:16px}.export-period,.config-view .config-card{padding:18px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:16px;background:var(--steuertage-card-background,var(--card-background-color,#fff))}.section-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}.section-heading h3,.personalization .section-heading h4{margin:0;font-size:17px}.backup-card{margin-top:18px}.backup-card [data-backup]{font-weight:700}.export-controls{margin:12px 0 0}.preset-row{width:100%;padding:4px 0 6px}.preset-row .export-button{border-radius:999px;background:var(--secondary-background-color,var(--steuertage-card-background));font-weight:600}.export-button{transition:transform .14s ease,box-shadow .14s ease,border-color .14s ease}.export-stats .stat{border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:14px;padding:16px;background:var(--steuertage-card-background,var(--card-background-color,#fff))}.export-stats .stat strong{font-size:24px}.export-check{border-radius:12px}.disclaimer{border-radius:0 10px 10px 0}.app-disclaimer{margin:24px 2px 8px;padding:12px 2px 0;border-top:1px solid var(--steuertage-divider,var(--divider-color));color:var(--steuertage-text,var(--primary-text-color));font-size:11px;line-height:1.55;text-align:center}@media(max-width:700px){.page{padding:14px}.view-header{gap:8px}.view-header h2{font-size:22px}.header-badge{font-size:11px}.config-card dl{grid-template-columns:1fr}.config-title{flex-direction:column}.export-period,.config-view .config-card{padding:14px}ha-card{padding:16px}}ha-card{display:block;background:var(--steuertage-card-background,var(--ha-card-background,var(--card-background-color,#fff)));color:var(--steuertage-text,var(--primary-text-color,#202124));border:1px solid var(--steuertage-divider,var(--divider-color,#dadce0));border-radius:var(--ha-card-border-radius,16px);padding:24px;box-shadow:var(--ha-card-box-shadow,0 2px 8px rgba(0,0,0,.12))}.calendar-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:16px}.calendar-head h2{flex:1;text-align:center;font-size:20px;font-weight:500;margin:0;text-transform:capitalize}.month-nav-group{display:flex;gap:6px;flex:0 0 auto}.grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}.weekday{text-align:center;color:var(--secondary-text-color);font-size:13px;padding:8px 0}.legend{display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:14px;color:var(--secondary-text-color);font-size:13px}.legend span{display:inline-flex;align-items:center;gap:6px}.legend-dot{width:11px;height:11px;border-radius:50%;display:inline-block}.office-dot{background:var(--info-color,#039be5)}.home-dot{background:var(--success-color,#43a047)}.vacation-dot{background:var(--warning-color,#fbc02d)}.sick-dot{background:var(--error-color,#db4437)}.tracking-dot,.automatic-dot{background:#8b5cf6}.no-work-dot{background:var(--divider-color,#9e9e9e)}.weekday.weekend-label{color:var(--secondary-text-color);font-weight:600}.day{--steuertage-muted-day-opacity:.45;position:relative;min-height:44px;border:1px solid var(--divider-color);border-radius:8px;background:var(--card-background-color);color:var(--primary-text-color);font:inherit;cursor:pointer;-webkit-user-select:none;user-select:none}.day.weekend{background:color-mix(in srgb,var(--card-background-color,Canvas) 95%,var(--primary-text-color,#202124) 5%);border-bottom:2px solid var(--divider-color)}.day.outside{opacity:var(--steuertage-muted-day-opacity)}.day.today{box-shadow:inset 0 0 0 2px var(--secondary-text-color,#6b7280)}.day.mixed .mixed-mark{position:absolute;right:4px;bottom:3px;font-size:8px;line-height:1;font-weight:700;color:var(--secondary-text-color);opacity:.8}.mixed-legend-mark{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:4px;border:1px solid var(--divider-color);font-size:9px;font-style:normal;font-weight:700;color:var(--secondary-text-color)}.mixed-tag{display:inline-block;margin-left:5px;padding:2px 6px;border:1px solid var(--divider-color);border-radius:999px;font-size:10px;font-weight:600;color:var(--secondary-text-color);white-space:nowrap}.day.manual .manual-mark{position:absolute;top:3px;right:4px;font-size:9px;line-height:1;color:var(--secondary-text-color);opacity:.78;pointer-events:none}.manual-legend-mark{display:inline-flex;align-items:center;justify-content:center;font-size:11px;line-height:1;color:var(--secondary-text-color);opacity:.8;font-style:normal}.person-tabs{display:flex;gap:8px;overflow-x:auto;margin:0 0 16px;border-bottom:1px solid var(--divider-color)}.person-tab{flex:0 0 auto;max-inline-size:100%;overflow-wrap:anywhere;font:inherit;color:var(--secondary-text-color);background:transparent;border:0;border-bottom:2px solid transparent;padding:10px 14px;cursor:pointer}.person-tab[aria-pressed='true']{color:var(--primary-color);border-bottom-color:var(--primary-color);font-weight:600}.config-card,.info-card{border:1px solid var(--divider-color);border-radius:10px;padding:16px;margin:14px 0}.config-title{display:flex;justify-content:space-between;align-items:center;gap:12px}.config-title h3,.info-card h3{margin:0 0 8px;font-size:17px;font-weight:500}.config-title a{color:var(--primary-color)}dl{margin:10px 0 0}.config-card dl>div{display:grid;grid-template-columns:minmax(130px,1fr) 2fr;gap:10px;padding:7px 0;border-top:1px solid var(--divider-color)}dt{color:var(--secondary-text-color)}dd{margin:0;overflow-wrap:anywhere}.info-card li{margin:8px 0}.export-controls{display:flex;align-items:end;flex-wrap:wrap;gap:10px;margin:16px 0}.export-controls label{display:grid;gap:5px;color:var(--secondary-text-color)}.export-controls input,.export-controls select,.export-button{font:inherit;color:var(--primary-text-color);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:7px;padding:9px 12px}.export-button{cursor:pointer}.export-button:disabled{opacity:.5;cursor:wait}.export-stats{grid-template-columns:repeat(4,minmax(0,1fr));margin-top:16px}.muted{color:var(--secondary-text-color);font-size:13px}.disclaimer{margin-top:16px;padding:12px 14px;border-inline-start:3px solid var(--warning-color,var(--primary-color));background:var(--secondary-background-color,var(--card-background-color,Canvas));color:var(--secondary-text-color);font-size:13px;line-height:1.5}.date-range{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}.date-range label{display:grid;gap:5px;color:var(--secondary-text-color)}.date-range input{font:inherit;color:var(--primary-text-color);background:var(--ha-card-background,var(--card-background-color,Canvas));border:1px solid var(--divider-color);border-radius:7px;padding:8px 10px}.calendar-help{margin:8px 0 16px;text-align:center;font-size:12px}.selection-instructions{margin:8px 0 12px}.validation{padding:10px 12px;border-radius:8px;margin-top:12px}.validation.ok{color:var(--success-color,var(--primary-text-color));background:var(--secondary-background-color,var(--card-background-color,Canvas))}.validation.warning{color:var(--error-color,var(--primary-text-color));background:var(--secondary-background-color,var(--card-background-color,Canvas))}.validation ul{margin-bottom:0}.checklist{padding-left:20px}.checklist li{margin:6px 0}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{text-align:left;padding:10px;border-bottom:1px solid var(--divider-color)}th{color:var(--secondary-text-color);font-weight:500}.needs-review{background:var(--secondary-background-color)}.tracking-row{background:var(--secondary-background-color)}.manual-tag{display:inline-block;border-radius:10px;background:var(--secondary-background-color);padding:2px 7px;font-size:12px;color:var(--secondary-text-color)}.text-button{border:0;background:transparent;color:var(--primary-color);font:inherit;cursor:pointer;padding:0}.change-history{margin-top:12px;color:var(--secondary-text-color)}.change-history ul{padding-left:20px}.change-history time{font-variant-numeric:tabular-nums}.day.type-office,.day.type-office_and_home_office{background:var(--info-color,#039be5);color:var(--text-primary-color,#fff)}.day.type-home_office{background:var(--success-color,#43a047);color:var(--text-primary-color,#fff)}.day.type-business_trip{background:#943875;color:#fff}.business-trip-dot{background:var(--steuertage-business-trip-color)}.day.type-vacation{background:var(--warning-color,#fbc02d);color:var(--primary-text-color)}.day.type-sick_leave,.day.type-needs_review{background:var(--error-color,#db4437);color:var(--text-primary-color,#fff)}.stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:0 0 16px}.stat{display:flex;flex-direction:column;gap:4px;background:var(--secondary-background-color,var(--card-background-color));border-radius:8px;padding:10px 12px}.stat span{color:var(--secondary-text-color);font-size:12px}.stat strong{font-size:20px;font-weight:500}.selection{border-top:1px solid var(--divider-color);margin-top:20px;padding-top:12px}.selection h3{font-size:17px;margin:0 0 6px}.selection p{color:var(--secondary-text-color)}.actions{display:flex;flex-wrap:wrap;gap:8px}.actions button{padding:8px 10px}.message:empty{display:none}.message{min-height:1em}ha-card>h2{font-weight:500}.page li{margin:8px 0}@media(max-width:600px){.calendar-head{gap:8px}.calendar-head h2{flex-basis:100%;order:-1}.selection-mode-controls{width:100%}.selection-mode-controls .multi-select-toggle{flex:1}.today-nav{flex:0 0 auto}.page{padding:12px}.day{min-height:38px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.export-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.config-title{align-items:flex-start;flex-direction:column}.grid{gap:3px}.tabs{overflow-x:auto}.tabs button{white-space:nowrap;padding:8px 10px}}.day.type-tracking{background:#8b5cf6;color:#fff}@keyframes steuertage-tracking-pulse{0%{box-shadow:0 0 0 0 rgba(139,92,246,.55)}70%{box-shadow:0 0 0 7px rgba(139,92,246,0)}100%{box-shadow:0 0 0 0 rgba(139,92,246,0)}}@media(max-width:650px){.page{padding:14px}.top{min-width:0}.brand{min-width:0}.brand-meta{flex-wrap:wrap}.config-card{padding:18px}.config-card dl{grid-template-columns:1fr;gap:10px}.config-card dl>div{min-height:0;padding:14px 16px}.legend-shortcuts small{width:100%;margin-left:0}}.calendar-legend{display:grid;gap:14px;margin:18px 8px 20px;padding:16px 18px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:14px;background:var(--secondary-background-color,var(--steuertage-card-background))}.legend-status{display:flex;align-items:center;flex-wrap:wrap;gap:10px 14px}.legend-status>span{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--steuertage-muted,var(--secondary-text-color))}.legend-status>strong{font-size:12px;color:var(--steuertage-text,var(--primary-text-color))}.legend-status small{margin-left:auto;color:var(--steuertage-muted,var(--secondary-text-color));font-size:11px}.legend-status kbd{min-width:19px;padding:2px 6px;text-align:center;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:5px;background:var(--steuertage-card-background,var(--card-background-color));font:inherit;font-size:11px;font-weight:600}.legend-pulse{font-weight:600}.legend-pulse .tracking-dot{animation:steuertage-tracking-pulse 1.8s ease-out infinite}.legend-status>.legend-divider{display:block;flex:0 0 1px;width:1px;height:16px;background:var(--steuertage-divider,var(--divider-color));opacity:.8}/* Compact, consistent configuration rows */.config-card dl{align-items:start;grid-auto-rows:minmax(0,auto);gap:12px;margin-top:20px}.config-card dl>div{display:grid;grid-template-columns:minmax(125px,.9fr) minmax(0,1.5fr);align-items:start;justify-content:initial;gap:8px 14px;min-height:0;padding:14px 16px}.config-card dt{line-height:1.35}.config-card dd{line-height:1.4}@media(max-width:700px){.config-card dl{grid-template-columns:1fr;gap:9px}.config-card dl>div{grid-template-columns:minmax(115px,.8fr) minmax(0,1.2fr);padding:12px 14px}}@media(prefers-reduced-motion:reduce){.legend-pulse .tracking-dot{animation:none}}@media(max-width:650px){.export-period .section-heading{flex-direction:column;align-items:stretch}}.backup-feedback{display:flex;align-items:flex-start;gap:12px;margin-top:16px;padding:16px;border:1px solid var(--divider-color);border-radius:14px;background:var(--secondary-background-color,var(--card-background-color))}.backup-feedback-icon{display:grid;place-items:center;width:28px;height:28px;flex:0 0 28px;border-radius:50%;font-weight:700;background:var(--info-color,#1976d2);color:var(--text-primary-color,#fff)}.backup-feedback.success{border-color:var(--success-color,#2e7d32)}.backup-feedback.success .backup-feedback-icon{background:var(--success-color,#2e7d32)}.backup-feedback.error{border-color:var(--error-color,#c62828)}.backup-feedback.error .backup-feedback-icon{background:var(--error-color,#c62828)}.backup-feedback strong{display:block;margin:2px 0 4px}.backup-feedback p{margin:0 0 10px;color:var(--secondary-text-color);line-height:1.5}.backup-actions{display:flex;flex-wrap:wrap;gap:10px}.restore-dialog-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:20px}.export-button.primary{background:var(--primary-color);color:var(--text-primary-color,#fff);border-color:var(--primary-color);font-weight:600}.dialog-backdrop{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.48)}.restore-dialog{width:min(560px,100%);max-height:min(90vh,760px);overflow:auto;padding:24px;border:1px solid var(--divider-color);border-radius:18px;background:var(--card-background-color,var(--primary-background-color,Canvas));color:var(--primary-text-color);box-shadow:0 18px 60px rgba(0,0,0,.28)}.restore-dialog h3{font-size:22px;margin:4px 0 12px}.restore-summary{padding:12px 14px;border-radius:12px;background:var(--secondary-background-color,var(--primary-background-color));line-height:1.55}.restore-options{display:grid;gap:10px;margin:18px 0 0;padding:14px;border:1px solid var(--divider-color);border-radius:14px}.restore-options legend{padding:0 6px;font-weight:600}.restore-option{display:flex;align-items:flex-start;gap:12px;padding:12px;border:1px solid var(--divider-color);border-radius:12px;cursor:pointer}.restore-option:has(input:checked){border-color:var(--primary-color);box-shadow:0 0 0 1px var(--primary-color)}.restore-option input{margin:3px 0 0;accent-color:var(--primary-color)}.restore-option span{display:grid;gap:4px}.restore-option small{color:var(--secondary-text-color);line-height:1.45}.restore-progress{color:var(--primary-color);font-weight:600}.open-review-card{display:grid;gap:10px;margin:16px 0;padding:14px 16px;border:1px solid var(--divider-color);border-radius:14px;background:var(--secondary-background-color,var(--card-background-color))}.open-review-heading{display:flex;align-items:center;justify-content:space-between}.open-review-heading>div{display:grid;gap:3px}.open-review-heading strong{font-size:15px}.open-review-count{display:grid;place-items:center;min-width:30px;height:30px;padding:0 8px;border-radius:16px;background:var(--warning-color,#ed9b00);color:var(--text-primary-color,#fff);font-weight:700}.open-review-days{display:flex;flex-wrap:wrap;gap:8px}.review-day-chip{display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--divider-color);border-radius:10px;color:var(--primary-text-color);background:var(--card-background-color);font:inherit;text-align:left;cursor:pointer}.review-day-chip small{color:var(--secondary-text-color)}.review-day-chip.needs-review{border-color:var(--error-color,#c62828)}.review-day-chip.tracking{border-color:var(--primary-color)}.review-more{align-self:center;color:var(--secondary-text-color);font-size:13px}.open-review-card.all-clear{display:flex;align-items:center;gap:10px;color:var(--success-color,#2e7d32)}.open-review-card.all-clear strong,.open-review-card.all-clear small{display:block}.open-review-card.all-clear small{margin-top:3px;color:var(--secondary-text-color)}.open-review-check{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--success-color,#2e7d32);color:var(--text-primary-color,#fff);font-weight:700}@media(max-width:600px){.restore-dialog{padding:18px}.restore-dialog-actions{flex-direction:column-reverse}.restore-dialog-actions button{width:100%}}.app-disclaimer{display:grid;justify-items:center;gap:5px;max-width:820px;margin:30px auto 12px;padding:16px 14px 4px;border-top:1px solid var(--steuertage-divider,var(--divider-color));color:var(--steuertage-text,var(--primary-text-color));font-size:11px;line-height:1.55;text-align:center}.app-disclaimer p{margin:0}.disclaimer-label{color:var(--steuertage-text,var(--primary-text-color));font-size:11px;font-weight:700;letter-spacing:.1em}.disclaimer-caveat{font-weight:600}.calendar-head{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;justify-content:initial;flex-wrap:initial}.selection-mode-controls{grid-column:1;justify-self:start;min-width:0}.calendar-head h2{grid-column:2;min-width:max-content;flex:none}.calendar-navigation{grid-column:3;justify-self:end;display:flex;align-items:center;gap:6px}.data-disclosure{margin:12px 0;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:14px;background:var(--secondary-background-color,var(--steuertage-card-background,var(--card-background-color)))}.data-disclosure>summary{display:grid;grid-template-columns:minmax(0,1fr) clamp(100px,30vw,140px) 16px;align-items:center;gap:12px;padding:15px 18px;cursor:pointer;font-weight:600;list-style:none}.data-disclosure>summary::-webkit-details-marker{display:none}.data-disclosure>summary:after{content:'⌄';justify-self:end;color:var(--secondary-text-color);font-size:18px;transition:transform .16s ease}.data-disclosure[open]>summary:after{transform:rotate(180deg)}.data-disclosure>summary small{margin:0;color:var(--secondary-text-color);font-size:12px;font-weight:500;text-align:center}.data-disclosure[open]>summary{border-bottom:1px solid var(--steuertage-divider,var(--divider-color))}.disclosure-content{padding:4px 16px 16px}.disclosure-content>p:first-child{margin-top:12px}.change-log-list{display:grid;gap:8px;margin:12px 0 0;padding:0;list-style:none}.change-log-list li{display:flex;align-items:center;padding:11px 12px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:10px}.change-log-list li span{display:grid;gap:4px}.change-log-list small{color:var(--secondary-text-color)}@media(max-width:600px){.calendar-head{grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:6px}.selection-mode-controls{width:auto}.calendar-head h2{grid-column:2;flex-basis:auto;font-size:16px}.calendar-navigation{gap:4px}.app-disclaimer{margin-top:24px;padding-inline:6px}.data-disclosure>summary{padding:13px 14px;grid-template-columns:minmax(0,1fr) clamp(94px,30vw,120px) 16px}.disclosure-content{padding:4px 10px 12px}}.range-filter{display:grid;gap:10px;margin:14px 0;padding:14px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:14px;background:var(--secondary-background-color,var(--steuertage-card-background,var(--card-background-color)))}.range-filter-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}.range-filter-heading>div:first-child{display:grid;gap:3px}.range-filter-heading small,.range-filter>small{color:var(--secondary-text-color);font-size:12px}.range-filter-presets{display:flex;flex-wrap:wrap;gap:6px}.range-filter button{font:inherit;color:var(--primary-text-color);border:1px solid var(--divider-color);border-radius:999px;background:var(--card-background-color);padding:6px 10px;cursor:pointer}@media(max-width:600px){.range-filter-heading{align-items:flex-start;flex-direction:column}.range-filter-presets{width:100%}.range-filter-presets button{flex:1}}.top .data-management-button{margin-left:auto;flex:0 0 36px}.top .top-info-button{margin-left:0;flex:0 0 36px}.data-management-dialog{width:min(680px,calc(100vw - 32px));max-width:none;max-height:min(90dvh,900px);margin:auto;padding:0;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:20px;color:var(--steuertage-text,var(--primary-text-color));box-shadow:var(--ha-card-box-shadow,0 16px 48px rgba(0,0,0,.28));overflow:auto}.data-management-dialog::backdrop{background:rgba(0,0,0,.48);backdrop-filter:blur(2px)}.data-management-content{padding:24px}.data-management-header{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-bottom:18px}.data-management-header h2{margin:4px 0;font-size:22px}.data-management-header p{margin:4px 0;color:var(--secondary-text-color);line-height:1.45}.data-management-dialog .backup-card,.restore-review-card{display:grid;gap:12px;padding:18px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:14px;background:var(--secondary-background-color,var(--card-background-color))}.data-management-dialog .backup-card p,.restore-review-card p{margin:0;line-height:1.55}.data-management-dialog .backup-actions{margin-top:4px}.backup-launch{display:flex;justify-content:flex-end;margin:20px 0}.data-management-dialog .restore-options{margin:8px 0}.data-management-dialog .restore-dialog-actions{margin-top:16px}@media(max-width:600px){.data-management-content{padding:18px}.data-management-header h2{font-size:19px}.data-management-dialog .backup-actions{display:grid}.data-management-dialog .backup-actions button{width:100%}.data-management-dialog .restore-dialog-actions{flex-direction:column-reverse}.data-management-dialog .restore-dialog-actions button{width:100%}}.type-symbol svg{display:block;width:17px;height:17px;fill:currentColor}@media(max-width:650px){.top{display:grid;grid-template-columns:36px 40px minmax(0,1fr);grid-template-rows:auto auto;align-items:center;gap:8px 10px;padding:12px}.top ha-menu-button{grid-column:1;grid-row:1}.top .app-mark{grid-column:2;grid-row:1;width:40px;height:40px;flex:0 0 40px}.top .brand{grid-column:3;grid-row:1;min-width:0;gap:3px}.top .brand h1{font-size:20px;line-height:1.15}.top .brand p{font-size:12px;line-height:1.35}.top .brand-meta{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:10px}.top .data-management-button{grid-column:2;grid-row:2;justify-self:end;margin:0;flex:0 0 36px}.top .top-info-button{grid-column:3;grid-row:2;justify-self:end;margin:0;flex:0 0 36px}}.config-card{box-shadow:none;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:14px;background:var(--secondary-background-color,var(--steuertage-card-background,var(--card-background-color)))}.config-card dl>div{box-shadow:none}.top-actions{display:flex;align-items:center;gap:8px;margin-left:auto;flex:0 0 auto}.top .data-management-button,.top .top-info-button{margin:0;flex:0 0 36px}.dialog-close-header>.dialog-close-button,.config-info-dialog [data-remove-computer]{box-sizing:border-box;flex:0 0 36px;min-width:36px;min-height:36px;aspect-ratio:1;border-radius:50%}@media(max-width:650px){.top .top-actions{grid-column:3;grid-row:2;justify-self:end;margin:0}.top .data-management-button,.top .top-info-button{margin:0;flex:0 0 36px}}@media(max-width:650px){:host{height:auto;min-height:100dvh;overflow-y:visible;overscroll-behavior:auto}.page{box-sizing:border-box;min-height:100dvh;padding-bottom:max(10px,env(safe-area-inset-bottom,0px))}.range-filter{display:none}.app-disclaimer{margin-bottom:0}}@media(max-width:650px){.top{grid-template-columns:36px minmax(0,1fr);grid-template-rows:auto auto auto auto;align-items:start}.top ha-menu-button{grid-column:1;grid-row:1;align-self:start}.top .app-mark{grid-column:1/-1;grid-row:2;justify-self:center;width:40px;height:40px;flex:0 0 40px;margin-top:4px}.top .brand{grid-column:1/-1;grid-row:3;min-width:0;gap:3px;text-align:center;justify-items:center}.top .brand h1{font-size:20px;line-height:1.15}.top .brand p{font-size:12px;line-height:1.35}.top .brand-meta{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 10px;font-size:10px}.top .top-actions{grid-column:1/-1;grid-row:4;justify-self:end;margin:10px 0 0}}.app-version-meta{display:none}@media(max-width:650px){.top{grid-template-columns:36px 34px minmax(0,1fr) 72px;grid-template-rows:32px auto;align-items:center;gap:6px;padding:8px 10px;margin-bottom:12px}.top ha-menu-button{grid-column:1;grid-row:1;align-self:center;justify-self:center;width:32px;height:32px;--mdc-icon-size:20px}.top .top-actions{grid-column:3/-1;grid-row:1;justify-self:end;margin:0;gap:4px}.top .app-mark{grid-column:1;grid-row:2;justify-self:start;width:34px;height:34px;flex:0 0 34px;margin:0}.top .brand{grid-column:2/-1;grid-row:2;align-self:center;min-width:0;gap:2px;text-align:left;justify-items:start}.top .brand h1{font-size:17px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.top .brand p{display:-webkit-box;min-width:0;max-width:100%;overflow:hidden;font-size:11px;line-height:1.2;-webkit-line-clamp:2;-webkit-box-orient:vertical}.top .brand-meta{display:none}.top .info-icon-button{width:32px;height:32px;min-width:32px;min-height:32px;flex:0 0 32px;font-size:17px}.app-version-meta{display:grid;gap:2px;margin:8px 0 0;text-align:center;font-size:10px;line-height:1.4}.range-filter-count{display:none}}@media(max-width:650px){.top{display:grid;box-sizing:border-box;grid-template-columns:38px minmax(0,1fr);grid-template-rows:38px auto;align-items:center;column-gap:12px;row-gap:10px;padding:12px 14px;margin:0 0 14px;min-width:0}.top ha-menu-button{grid-column:1;grid-row:1;justify-self:start;align-self:center;width:36px;height:36px;--mdc-icon-size:22px}.top .top-actions{grid-column:2;grid-row:1;justify-self:end;align-self:center;display:flex;gap:8px;margin:0;min-width:0}.top .data-management-button,.top .top-info-button,.top .info-icon-button{box-sizing:border-box;width:36px;height:36px;min-width:36px;min-height:36px;flex:0 0 36px;margin:0}.top .app-mark{grid-column:1;grid-row:2;justify-self:start;align-self:center;width:38px;height:38px;flex:0 0 38px;margin:0}.top .brand{grid-column:2;grid-row:2;align-self:center;justify-self:stretch;display:grid;min-width:0;max-width:100%;gap:4px;text-align:left;justify-items:start}.top .brand h1{margin:0;font-size:18px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.top .brand p{display:-webkit-box;min-width:0;max-width:100%;margin:0;overflow:hidden;font-size:11px;line-height:1.3;-webkit-line-clamp:2;-webkit-box-orient:vertical}.top .brand-meta{display:none}.range-filter{display:grid;gap:0;margin:10px 0;padding:0;border:0;background:transparent}.range-filter-count{display:block;padding:8px 12px;border:1px solid var(--steuertage-divider,var(--divider-color));border-radius:10px;background:var(--secondary-background-color,var(--steuertage-card-background,var(--card-background-color)));color:var(--primary-text-color);font-size:13px;font-weight:600;text-align:center}.range-filter-heading,.range-filter>small{display:none}.app-version-meta{margin:8px 0 0}}" + headerStyles + calendarStyles + buttonHoverStyles;
    }
    const logo = this._brandLogoMarkup();
    const headerBerta = "<span class='berta-speech-slot'><span data-berta-speech></span></span>" +
      "<span class='app-mark'>" + logo + "<button type='button' class='berta-trigger' data-action='berta' aria-label='" +
      this._settingsText("Berta begrüßen", "Say hello to Berta") +
      (this._appearance?.berta === "off" ? "' disabled aria-hidden='true" : "") +
      "'><span data-berta-face aria-hidden='true'></span></button></span>";
    this._updateView("<div class='page'><div class='top'><ha-menu-button></ha-menu-button><div class='title-group'><div class='brand'><h1>Steuertage</h1><p>" + this._settingsText("Deine Arbeitstage für die Steuererklärung", "Your workdays for your tax return") + "</p><div class='brand-meta'><span>Version " + this._escape(this._panel?.config?.version || "–") + "</span><span class='developer-credit'><span aria-hidden='true'>•</span> Entwickelt von <a href='https://github.com/mongrelX15' target='_blank' rel='noopener noreferrer'>mongrelX15</a></span></div></div><div class='top-actions'>" + buildBadge + "<button type='button' class='top-action' data-action='config-info' aria-label='Funktionsweise anzeigen' title='Funktionsweise anzeigen'><ha-icon icon='mdi:information-outline' aria-hidden='true'></ha-icon></button></div></div>" + headerBerta + "</div><div class='tabs'><button data-tab='calendar' class='" + (tab === "calendar" ? "active" : "") + "'>" + calendarTitle + "</button><button data-tab='config' class='" + (tab === "config" ? "active" : "") + "'>" + this._settingsText("Konfiguration", "Configuration") + "</button><button data-tab='export' class='" + (tab === "export" ? "active" : "") + "'>" + this._settingsText("Daten &amp; Export", "Data &amp; Export") + "</button></div>" + this._frontendNoticeMarkup() + content + "<footer class='app-disclaimer'><span class='disclaimer-label'>HINWEIS!</span><p>" + this._escape("Steuertage unterstützt die automatische Erfassung relevanter Daten auf Grundlage der in Home Assistant vorhandenen Erkennung.") + "</p><p>" + this._escape("Für Richtigkeit und Vollständigkeit Ihrer Steuererklärung tragen Sie die volle Verantwortung.") + "</p><span class='disclaimer-caveat'>Alle Angaben ohne Gewähr.</span><div class='app-version-meta'><span>Version " + this._escape(this._panel?.config?.version || "–") + "</span><span class='developer-credit'><span aria-hidden='true'>•</span> Entwickelt von <a href='https://github.com/mongrelX15' target='_blank' rel='noopener noreferrer'>mongrelX15</a></span></div></footer></div>");
    for (const { element, top } of scrollPositions) {
      if (element.scrollTop !== top) element.scrollTop = top;
    }
    if (editorTop !== null && scrollPositions.length) {
      const editor = this.shadowRoot.querySelector(".selection-card");
      const scroller = scrollPositions[0].element;
      if (editor) scroller.scrollTop += editor.getBoundingClientRect().top - editorTop;
    }
    if (exportPeriod?.isConnected && exportPeriodRect &&
        exportPeriodRect.bottom > 0 && exportPeriodRect.top < window.innerHeight) {
      scrollPositions[0].element.scrollTop += exportPeriod.getBoundingClientRect().top - exportPeriodRect.top;
    }
    this.shadowRoot.querySelector("[data-action='reload-frontend']")?.addEventListener("click",
      () => window.location.reload(), { signal: this._viewListeners.signal });
    this._syncBerta();
    this._syncBertaPreview();
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) menu.hass = this._hass;
    this.shadowRoot.querySelectorAll("details[data-disclosure-id]").forEach((details) => details.addEventListener("toggle", () => {
      if (details.open) this._openDisclosures.add(details.dataset.disclosureId);
      else this._openDisclosures.delete(details.dataset.disclosureId);
    }, { signal: this._viewListeners.signal }));
    this.shadowRoot.querySelector("[data-action='toggle-month-stats']")?.addEventListener("click", event => {
      this._mobileMonthStatsExpanded = !this._mobileMonthStatsExpanded;
      event.currentTarget.setAttribute("aria-expanded", String(this._mobileMonthStatsExpanded));
    }, { signal: this._viewListeners.signal });
    this.shadowRoot.querySelectorAll("[data-range-preset]").forEach((button) => button.addEventListener("click", () => {
      this._setRangeWeekdays(button.dataset.rangePreset === "weekdays" ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]);
    }, { signal: this._viewListeners.signal }));
    this.shadowRoot.querySelectorAll("[data-range-weekday]").forEach((button) => button.addEventListener("click", () => {
      const days = new Set(this._rangeWeekdays());
      const day = Number(button.dataset.rangeWeekday);
      if (days.has(day)) days.delete(day); else days.add(day);
      this._setRangeWeekdays(days);
      this._flashWeekdayColumn(day);
    }, { signal: this._viewListeners.signal }));
    this.shadowRoot.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => {
      const previousTab = this._tab;
      this._tab = button.dataset.tab;
      if (this._tab !== previousTab) this._bertaViewScope = Symbol();
      if (previousTab === "export" && this._tab !== "export" && this._pendingExportPerson) {
        this._setCalendarSelection(this._pendingExportPerson);
      }
      if (this._tab === "export" && previousTab !== "export") {
        this._historicalSites = null;
        this._historicalStatus = "";
      }
      this._render();
      if (this._tab === "calendar") this._loadEvents();
      if (this._tab === "export") this._loadExportEvents();
      if (this._tab !== previousTab) this._bertaNavigate(this._tab);
    }, { signal: this._viewListeners.signal }));
    this._bindAppearanceSlider(".appearance-settings .appearance-options", "data-contrast", CONTRAST_LEVELS,
      mode => this._setAppearance(mode));
    this._bindAppearanceSlider(".berta-settings .appearance-options", "data-berta-personality", BERTA_PERSONALITIES,
      mode => this._setBertaPersonality(mode));
    this.shadowRoot.querySelectorAll("[data-edit-person]").forEach((button) => {
      button.addEventListener("click", () => this._editPersonSettings(button.dataset.editPerson), { signal: this._viewListeners.signal });
    });
    this._renderDialog("[data-action='config-info']", this._configInfoMarkup());
    this._renderDialog("[data-open-data-management]", this._dataManagementMarkup(calendars),
      (dialog) => this._bindBackupActions(dialog), () => this._loadAutomaticBackups());
    if (this._tab === "export") {
      this._renderDialog("[data-open-bug-report]", this._bugReportMarkup(),
        (dialog) => this._bindBugReportActions(dialog), () => this._resetBugReport());
    }
    this._syncEnhancedInk();
    this._cancelCalendarDrag?.();
    let dragMoved = false;
    const mobileCalendar = window.matchMedia("(max-width: 650px)");
    const dayButtons = [...this.shadowRoot.querySelectorAll("[data-date]")];
    dayButtons.forEach((button) => {
      button.addEventListener("pointerdown", (event) => {
        if (mobileCalendar.matches || event.pointerType !== "mouse" || event.button !== 0 ||
            event.metaKey || event.ctrlKey || event.shiftKey) return;
        this._cancelCalendarDrag?.();
        dragMoved = false;
        const startDate = button.dataset.date;
        let lastDate = startDate;
        const baseDates = this._multiSelectMode ? new Set(this._selectedDates) : null;
        const filteredDates = new Set(this._filteredMultiDates);
        const remove = baseDates?.has(startDate) ?? false;

        const moveDrag = (moveEvent) => {
          if (moveEvent.pointerId !== event.pointerId) return;
          const date = dayButtons.find((cell) => {
            const rect = cell.getBoundingClientRect();
            return moveEvent.clientX >= rect.left && moveEvent.clientX <= rect.right &&
              moveEvent.clientY >= rect.top && moveEvent.clientY <= rect.bottom;
          })?.dataset.date;
          if (!date || date === lastDate) return;
          lastDate = date;
          dragMoved = true;
          this._applyFilteredRange(startDate, date, { baseDates, filteredDates, remove });
          this._updateVisibleDateSelection(this._selectedDates);
        };
        const stopDrag = () => {
          window.removeEventListener("pointermove", moveDrag);
          window.removeEventListener("pointerup", finishDrag);
          window.removeEventListener("pointercancel", finishDrag);
          this._cancelCalendarDrag = null;
        };
        const finishDrag = (finishEvent) => {
          if (finishEvent.pointerId !== event.pointerId) return;
          stopDrag();
          if (dragMoved) setTimeout(() => this._render(), 0);
        };
        this._cancelCalendarDrag = stopDrag;
        window.addEventListener("pointermove", moveDrag, { passive: true });
        window.addEventListener("pointerup", finishDrag);
        window.addEventListener("pointercancel", finishDrag);
      }, { signal: this._viewListeners.signal });
      button.addEventListener("click", (event) => {
        const date = button.dataset.date;
        if (dragMoved) return;
        if (event.shiftKey) {
          const anchor = this._rangeAnchorDate || date;
          const baseDates = this._multiSelectMode ? this._selectedDates : null;
          this._applyFilteredRange(anchor, date, { baseDates });
        } else {
          const clickedSelectedDay = this._selectedDates.size === 1 && this._selectedDates.has(date);
          this._selectDate(date, this._multiSelectMode || event.metaKey || event.ctrlKey || clickedSelectedDay);
        }
        this._render();
        if (this._selectedDates.size === 1) this._bertaNavigate("detail");
      }, { signal: this._viewListeners.signal });
    });
    this.shadowRoot.querySelector("[data-action='prev']")?.addEventListener("click", () => {
      this._month = new Date(this._month.getFullYear(), this._month.getMonth() - 1, 1);
      this._clearDateSelection();
      this._render();
      this._loadEvents();
      this._bertaNavigate("period");
    }, { signal: this._viewListeners.signal });
    this.shadowRoot.querySelector("[data-action='multi-select']")?.addEventListener("click", () => {
      this._multiSelectMode = !this._multiSelectMode;
      if (!this._multiSelectMode) this._clearDateSelection();
      this._render();
    }, { signal: this._viewListeners.signal });
    this.shadowRoot.querySelector("[data-action='mobile-multi-select']")?.addEventListener("click", () => {
      if (!window.matchMedia("(max-width: 650px)").matches) return;
      this._multiSelectMode = !this._multiSelectMode;
      if (!this._multiSelectMode) this._clearDateSelection();
      this._render();
    }, { signal: this._viewListeners.signal });
    this.shadowRoot.querySelector("[data-action='clear-selection']")?.addEventListener("click", () => {
      this._clearDateSelection();
      this._render();
    }, { signal: this._viewListeners.signal });
    this.shadowRoot.querySelector("[data-action='undo']")?.addEventListener("click", () => this._applyEditHistory("undo"), { signal: this._viewListeners.signal });
    this.shadowRoot.querySelector("[data-action='redo']")?.addEventListener("click", () => this._applyEditHistory("redo"), { signal: this._viewListeners.signal });
    this.shadowRoot.querySelector("[data-action='today']")?.addEventListener("click", () => {
      const today = new Date();
      const currentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      if (this._isoDate(currentMonth) !== this._isoDate(this._month)) {
        this._clearDateSelection();
      }
      this._month = currentMonth;
      this._selectDate(this._isoDate(today));
      this._render();
      this._loadEvents();
      this._bertaNavigate("detail");
    }, { signal: this._viewListeners.signal });
    this.shadowRoot.querySelector("[data-action='next']")?.addEventListener("click", () => {
      this._month = new Date(this._month.getFullYear(), this._month.getMonth() + 1, 1);
      this._clearDateSelection();
      this._render();
      this._loadEvents();
      this._bertaNavigate("period");
    }, { signal: this._viewListeners.signal });
    this.shadowRoot.querySelectorAll("[data-calendar]").forEach(button => button.addEventListener("click", () => {
      const nextCalendar = button.dataset.calendar;
      if (this._tab === "export") {
        if (this._pendingExportPerson === nextCalendar ||
            (!this._pendingExportPerson && nextCalendar === this._calendarEntityId)) return;
        this._pendingExportPerson = nextCalendar === this._calendarEntityId ? null : nextCalendar;
        if (!this._pendingExportPerson) this._refreshingExport = true;
        this._render();
        this._loadExportEvents({ keepEvents: !this._pendingExportPerson });
        return;
      }
      if (nextCalendar === this._calendarEntityId) return;
      this._setCalendarSelection(nextCalendar);
      this._render();
      if (this._tab === "calendar") this._loadEvents();
      this._bertaNavigate("person");
    }, { signal: this._viewListeners.signal }));
    this.shadowRoot.querySelectorAll("[data-period]").forEach((button) => button.addEventListener("click", () => {
      const today = new Date();
      let start, end;
      if (button.dataset.period === "year") {
        const year = Number(button.dataset.year);
        this._exportYear = year; start = new Date(year, 0, 1); end = new Date(year, 11, 31);
      } else if (button.dataset.period === "month") {
        start = new Date(today.getFullYear(), today.getMonth(), 1);
        end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      } else {
        const offset = (today.getDay() + 6) % 7;
        start = new Date(today); start.setDate(today.getDate() - offset);
        end = new Date(start); end.setDate(start.getDate() + 6);
      }
      this._exportFrom = this._isoDate(start); this._exportTo = this._isoDate(end);
      this._exportYear = Number(this._exportFrom.slice(0, 4));
      this._exportKey = ""; this._exportEvents = null;
      const fromInput = this.shadowRoot.querySelector("[data-export-from]");
      const toInput = this.shadowRoot.querySelector("[data-export-to]");
      if (fromInput) fromInput.value = this._exportFrom;
      if (toInput) toInput.value = this._exportTo;
      this._loadExportEvents();
      this._bertaNavigate("period");
    }, { signal: this._viewListeners.signal }));
    ["[data-export-from]", "[data-export-to]"].forEach((selector) => {
      this.shadowRoot.querySelector(selector)?.addEventListener("change", () => {
        const from = this.shadowRoot.querySelector("[data-export-from]")?.value;
        const to = this.shadowRoot.querySelector("[data-export-to]")?.value;
        if (!from || !to || to < from) { this._showMessage("Bitte prüfe den ausgewählten Exportzeitraum."); return; }
        this._exportFrom = from; this._exportTo = to;
        this._exportYear = Number(from.slice(0, 4));
        this._exportKey = ""; this._exportEvents = null; this._loadExportEvents();
        this._bertaNavigate("period");
      }, { signal: this._viewListeners.signal });
    });
    this.shadowRoot.querySelectorAll("[data-download]").forEach((button) => button.addEventListener("click", () => this._downloadExport(button.dataset.download), { signal: this._viewListeners.signal }));
    const openReviewDate = (date) => {
      const [year, month] = date.split("-").map(Number);
      const reviewMonth = new Date(year, month - 1, 1);
      if (this._isoDate(reviewMonth) !== this._isoDate(this._month)) this._clearDateSelection();
      this._month = reviewMonth;
      this._selectDate(date);
      if (this._tab !== "calendar") this._bertaViewScope = Symbol();
      this._tab = "calendar"; this._render(); this._loadEvents();
      this._bertaNavigate("detail");
    };
    this.shadowRoot.querySelectorAll("[data-review-date]").forEach((button) => button.addEventListener("click",
      () => openReviewDate(button.dataset.reviewDate), { signal: this._viewListeners.signal }));
    this.shadowRoot.querySelector(".calendar-progress")?.addEventListener("click", (event) => {
      const date = event.target.closest("[data-progress-date]")?.dataset.progressDate;
      if (date) openReviewDate(date);
    }, { signal: this._viewListeners.signal });
    this.shadowRoot.querySelectorAll("[data-delete-site]").forEach((button) => button.addEventListener("click",
      () => this._deleteHistoricalSite(button.dataset.deleteSite), { signal: this._viewListeners.signal }));
    this.shadowRoot.querySelectorAll("[data-type], [data-office-site]").forEach((button) => button.addEventListener("click", async () => {
      const siteId = button.dataset.officeSite;
      if (this._busy || (this._pendingSiteEdits && !siteId)) return;
      const selectedCalendar = this._calendarEntity();
      const personEntity = selectedCalendar?.attributes.worklog_person_entity;
      const fromValue = this.shadowRoot.querySelector("[data-correction-from]")?.value || this._selected;
      const toValue = this.shadowRoot.querySelector("[data-correction-to]")?.value || fromValue;
      const start = new Date(fromValue + "T12:00:00");
      const end = new Date(toValue + "T12:00:00");
      let days = [];
      if (!fromValue || !toValue || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
        this._showMessage("Bitte prüfe den ausgewählten Zeitraum.");
        return;
      }
      if (this._selectionMode === "multiple" || this._rangeSelectionBounds) {
        days = [...(this._selectedDates || [])].sort();
      } else {
        for (let cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
          days.push(this._isoDate(cursor));
          if (days.length > 366) {
            this._showMessage("Ein Zeitraum darf höchstens 366 Tage umfassen.");
            return;
          }
        }
      }
      if (!days.length || days.length > 366) {
        this._showMessage("Wähle mindestens einen und höchstens 366 Tage aus.");
        return;
      }
      if (siteId) {
        const activeSite = this._officeSites().some((site) => site.id === siteId && site.active);
        const pressed = activeSite && button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(pressed));
        button.classList.toggle("selected-type", pressed);
        button.querySelector(".type-check").textContent = pressed ? "✓" : "";
        this._queueSiteEdit({ siteId, days: days.filter((date) => this._type(this._eventForDay(date)) === "office"), personEntity });
        return;
      }
      const targetType = button.dataset.type;
      const firstActiveSite = targetType === "office" ? this._officeSites().find((site) => site.active)?.id : null;
      const operation = {
        days: days.map((date) => {
          const beforeSites = this._siteIds(this._eventForDay(date));
          return {
            date,
            before: this._manualOverrideForDate(date),
            beforeSites,
            after: targetType,
            afterSites: targetType === "office" ? (beforeSites.length ? beforeSites : firstActiveSite ? [firstActiveSite] : []) : [],
          };
        }).filter((item) => item.before !== item.after ||
          (targetType === "office" && item.beforeSites.length !== item.afterSites.length)),
      };
      if (!operation.days.length) {
        this._showMessage("Für die ausgewählten Tage ist keine Änderung nötig.");
        return;
      }
      const appliedDays = [];
      const feedback = this._bertaFeedbackForView();
      const editHistory = this._editHistoryForCurrentPerson();
      this._beginCalendarEdit("Speichere " + operation.days.length + (operation.days.length === 1 ? " Tag …" : " Tage …"));
      let message;
      try {
        for (const day of operation.days) {
          await this._hass.callService("steuertage", "set_day_override", {
            person_entity: personEntity,
            date: day.date,
            day_type: day.after,
            office_site_ids: day.after === "office" ? day.afterSites : undefined,
          });
          appliedDays.push(day);
        }
        editHistory.undo.push(operation);
        if (editHistory.undo.length > 50) editHistory.undo.shift();
        editHistory.redo = [];
        this._correctionFrom = fromValue;
        this._correctionTo = toValue;
        message = operation.days.length === 1 ? "Änderung gespeichert." : operation.days.length + " Tage wurden aktualisiert.";
        feedback(operation.days.length > 1 ? "days" : targetType);
      } catch (error) {
        if (appliedDays.length) {
          editHistory.undo.push({ days: appliedDays });
          if (editHistory.undo.length > 50) editHistory.undo.shift();
          editHistory.redo = [];
        }
        message = "Änderung konnte nicht vollständig gespeichert werden. Bereits gespeicherte Tage kannst du rückgängig machen.";
        feedback("error", "error");
      } finally {
        if (appliedDays.length) {
          this._historicalSites = null;
          await this._loadEvents({ refresh: true });
        }
        this._finishCalendarEdit(message);
      }
    }, { signal: this._viewListeners.signal }));
  }
}

const panelTag = PANEL_COMPONENT ? "steuertage-panel-" + PANEL_COMPONENT : "steuertage-panel";
if (!customElements.get(panelTag)) customElements.define(panelTag, SteuertagePanel);
