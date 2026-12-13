(function (root) {
  'use strict';
  const weekdays = [
    ['Montag', 'Monday'], ['Dienstag', 'Tuesday'], ['Mittwoch', 'Wednesday'],
    ['Donnerstag', 'Thursday'], ['Freitag', 'Friday'], ['Samstag', 'Saturday'], ['Sonntag', 'Sunday'],
  ];
  const regions = {
    BW: 'Baden-Württemberg', BY: 'Bayern', BE: 'Berlin', BB: 'Brandenburg', HB: 'Bremen',
    HH: 'Hamburg', HE: 'Hessen', MV: 'Mecklenburg-Vorpommern', NI: 'Niedersachsen',
    NW: 'Nordrhein-Westfalen', RP: 'Rheinland-Pfalz', SL: 'Saarland', SN: 'Sachsen',
    ST: 'Sachsen-Anhalt', SH: 'Schleswig-Holstein', TH: 'Thüringen',
  };
  const yesNo = [['yes', 'Ja', 'Yes'], ['no', 'Nein', 'No']];
  const uncertain = [...yesNo, ['unknown', 'Weiß ich nicht', 'I’m not sure']];
  const questions = [
    { id: 'mode', title: ['Wo arbeitest du normalerweise?', 'Where do you usually work?'],
      options: [['office', 'Ausschließlich an meiner Arbeitsstätte', 'Only at my workplace'], ['hybrid', 'An meiner Arbeitsstätte und im Homeoffice', 'At my workplace and from home'], ['home', 'Ausschließlich im Homeoffice', 'Only from home']] },
    { id: 'sites', title: ['Arbeitest du an einer oder mehreren Arbeitsstätten?', 'Do you work at one workplace or several?'],
      options: [['one', 'Eine Arbeitsstätte', 'One workplace'], ['many', 'Mehrere Arbeitsstätten', 'Multiple workplaces']] },
    { id: 'zones', title: ['Hast du deine Arbeitsstätten bereits als Zonen in Home Assistant eingerichtet?', 'Have you set up your workplaces as Home Assistant zones?'],
      options: [...yesNo, ['unknown', 'Ich weiß nicht, was eine Zone ist', 'I don’t know what a zone is']],
      help: ['Eine Zone ist ein Bereich auf der Karte. Lege sie unter Einstellungen → Bereiche, Labels & Zonen → Zonen an. Auch ohne Zone für deine Arbeitsstätte kannst du Arbeitstage manuell erfassen. Ein optionaler Arbeitskalender schränkt die automatische Erfassung an der Arbeitsstätte auf laufende Termine ein.', 'A zone is an area on the map. Add one under Settings → Areas, labels & zones → Zones. You can still log workdays manually without a zone for your workplace. An optional work calendar limits automatic tracking at your workplace to periods with an active event.'] },
    { id: 'location', title: ['Wird dein Standort in Home Assistant auch erkannt, wenn du nicht zu Hause bist?', 'Does Home Assistant detect your location when you are away from home?'],
      options: uncertain, help: ['Damit Steuertage die Anwesenheit an deiner Arbeitsstätte erkennt, braucht Home Assistant verlässliche Standortdaten. Prüfe unterwegs den Zustand deiner Personenentität.', 'Detecting time at your workplace requires reliable location updates. Check your person entity while you are away.'] },
    { id: 'duration', title: ['Welche Mindestarbeitsdauer soll für die automatische Erfassung gelten?', 'What minimum duration should count towards an automatic workday?'],
      help: ['Kurze Aufenthalte oder Verbindungen sollen nicht bereits als Arbeitstag zählen. Steuertage summiert gültige Zeiten pro Kalendertag getrennt für Arbeitsstätte und Homeoffice. Erfüllen beide die jeweiligen Kriterien und erreichen beide die Mindestdauer, zählt der Tag als Mischtag.', 'The minimum filters out brief visits or connections. Steuertage adds up qualifying time per calendar day separately for the workplace and home office. The day counts as mixed if both meet their detection criteria and each reaches the minimum duration.'] },
    { id: 'devices', title: ['Wie viele Arbeitsgeräte verwendest du im Homeoffice?', 'How many devices do you use to work from home?'],
      options: [['one', 'Ein Arbeitsgerät', 'One device'], ['many', 'Mehrere Arbeitsgeräte', 'Multiple devices'], ['none', 'Kein Arbeitsgerät', 'No device']] },
    { id: 'visible', title: ['Sind deine Arbeitsgeräte bereits in Home Assistant erkennbar?', 'Can Home Assistant already see your work devices?'],
      options: uncertain, help: ['Prüfe unter Einstellungen → Geräte & Dienste, ob eine Integration wie FRITZ!Box oder UniFi passende Geräte-Tracker bereitstellt. Auch geeignete Binärsensoren können verwendet werden.', 'Check Settings → Devices & services for device trackers from an integration such as FRITZ!Box or UniFi. Suitable binary sensors can also be used.'] },
    { id: 'network', title: ['Wie verbindest du deine Arbeitsgeräte mit deinem Heimnetzwerk?', 'How do your work devices connect to your home network?'],
      options: [['wifi', 'Nur WLAN', 'Wi-Fi only'], ['lan', 'Nur LAN', 'Ethernet only'], ['both', 'WLAN und LAN', 'Wi-Fi and Ethernet']],
      help: ['Bei WLAN und LAN kann ein Gerät zwei Adressen oder Entitäten haben. Wähle bei Bedarf beide passenden Entitäten später in Steuertage aus.', 'Wi-Fi and Ethernet can give one device two addresses or entities. Select both applicable entities later in Steuertage if needed.'] },
    { id: 'detection', title: ['Wie möchtest du deine Homeoffice-Zeit erkennen lassen?', 'How should Steuertage detect time spent working from home?'],
      options: [
        ['network', 'Automatische Netzwerkprüfung · empfohlen', 'Automatic network detection · recommended', 'Steuertage nutzt die Erreichbarkeit deiner Arbeitsgeräte. Du brauchst keine eigene Erkennungslogik.', 'Steuertage uses work-device reachability. No custom detection logic is required.'],
        ['custom', 'Eigene Homeoffice-Erkennung', 'Custom home office detection', 'Verwende einen bestehenden Arbeitsstatus in Home Assistant.', 'Use an existing work-status entity in Home Assistant.'],
      ] },
    { id: 'custom', title: ['Wie möchtest du deine bestehende Homeoffice-Erkennung nutzen?', 'How do you want to use your existing home office detection?'],
      options: [['signal', 'Nur meine eigene Erkennung verwenden', 'Use my own detection only'], ['combined', 'Mit der Netzwerkprüfung kombinieren', 'Combine with network detection']] },
    { id: 'days', title: ['An welchen Wochentagen arbeitest du normalerweise?', 'Which days do you normally work?'],
      help: ['Automatische Erfassung läuft nur an ausgewählten Tagen. Du kannst an allen Tagen manuell Einträge vornehmen.', 'Automatic detection runs only on selected days. You can enter workdays manually on any day.'] },
    { id: 'holidays', title: ['Möchtest du deutsche Feiertage in deinem Kalender anzeigen lassen?', 'Would you like German public holidays on your calendar?'],
      options: yesNo, help: ['Die Feiertage dienen der Anzeige im Kalender.', 'Public holidays are displayed on the calendar.'] },
    { id: 'region', title: ['Für welches Bundesland möchtest du Feiertage anzeigen?', 'Which federal state should be used for public holidays?'],
      options: Object.entries(regions).map(([code, name]) => [code, name, name]) },
  ];

  const office = a => a.mode === 'office' || a.mode === 'hybrid';
  const home = a => a.mode === 'home' || a.mode === 'hybrid';
  const devices = a => ['one', 'many'].includes(a.devices);
  const conditions = {
    sites: office, zones: office, location: office, devices: home,
    visible: a => home(a) && devices(a), network: a => home(a) && devices(a),
    detection: home, custom: a => home(a) && a.detection === 'custom',
    region: a => a.holidays === 'yes',
  };
  const flow = a => questions.filter(q => !conditions[q.id] || conditions[q.id](a));
  const options = (q, a) => (q.options || []).map(([value, de, en, infoDe, infoEn]) => ({
    value, name: [de, en], description: [infoDe, infoEn],
    disabled: !devices(a) && ((q.id === 'detection' && value === 'network') || (q.id === 'custom' && value === 'combined')),
  }));
  const durationLimits = { min: 30, max: 360, step: 30, default: 120 };

  function normalize(raw) {
    const answers = { duration: durationLimits.default, days: [0, 1, 2, 3, 4] };
    for (const q of questions) {
      const value = raw?.[q.id];
      if (q.id === 'duration' && Number.isInteger(value) && value >= durationLimits.min && value <= 1440 && value % durationLimits.step === 0) {
        answers.duration = Math.min(value, durationLimits.max);
      }
      if (q.id === 'days' && Array.isArray(value)) answers.days = [...new Set(value.filter(d => Number.isInteger(d) && d >= 0 && d < 7))].sort();
      if (options(q, { devices: raw?.devices }).some(o => !o.disabled && o.value === value)) answers[q.id] = value;
    }
    return answers;
  }
  function revise(answers, id, value) {
    const next = normalize({ ...answers, [id]: value });
    if (answers[id] !== value && Object.hasOwn(answers, id)) {
      const dependent = { sites: ['zones', 'location'], devices: ['visible', 'network'] };
      for (const key of dependent[id] || []) delete next[key];
    }
    const applicable = new Set(flow(next).map(question => question.id));
    for (const question of flow(answers)) {
      if (!applicable.has(question.id)) delete next[question.id];
    }
    return next;
  }
  const method = a => !home(a) ? null : a.detection === 'network' && devices(a) ? 'reachability'
    : a.detection === 'custom' && a.custom === 'combined' && devices(a) ? 'combined'
    : a.detection === 'custom' && a.custom === 'signal' ? 'signal' : null;
  const complete = a => flow(a).every(q => Object.hasOwn(a, q.id));
  const durationLabel = (minutes, lang) => new Intl.NumberFormat(lang, {
    style: 'unit', unit: 'hour', unitDisplay: 'long',
  }).format(minutes / 60);

  function recommendation(a, lang = 'de') {
    if (!complete(a)) return [];
    const tr = (de, en) => lang === 'en' ? en : de;
    const steps = [];
    const add = (id, de, en, hintDe, hintEn) => steps.push({ id, title: tr(de, en), hint: tr(hintDe, hintEn) });
    add('person', 'Home-Assistant-Person auswählen', 'Select a Home Assistant person',
      'Öffne Einstellungen → Geräte & Dienste → Steuertage und wähle die Person für dieses Arbeitsprofil.', 'Open Settings → Devices & services → Steuertage and select the person for this work profile.');
    if (office(a)) add('zones', a.sites === 'many' ? 'Zonen für deine Arbeitsstätten auswählen' : 'Zone für deine Arbeitsstätte auswählen', a.sites === 'many' ? 'Select zones for your workplaces' : 'Select a zone for your workplace',
      (a.zones === 'yes' ? 'Wähle die vorhandenen Zonen aus.' : 'Lege deine Arbeitsstätten zuerst als Zonen in Home Assistant an.') +
      (a.location === 'yes' ? '' : ' Prüfe unterwegs, ob Home Assistant den Standort deiner Person aktualisiert.') + ' Ohne Zone kannst du Tage an der Arbeitsstätte manuell eintragen.',
      (a.zones === 'yes' ? 'Select the existing zones.' : 'First create your workplaces as zones in Home Assistant.') +
      (a.location === 'yes' ? '' : ' Check whether Home Assistant updates your person’s location when away.') + ' Without a zone, you can log days at your workplace manually.');
    add('duration', 'Mindestdauer einstellen', 'Set the minimum duration', durationLabel(a.duration, lang), durationLabel(a.duration, lang));
    add('days', 'Regelmäßige Arbeitstage auswählen', 'Select regular workdays',
      a.days.length ? a.days.map(d => weekdays[d][0]).join(', ') : 'Keine. Arbeitstage lassen sich weiterhin manuell eintragen.',
      a.days.length ? a.days.map(d => weekdays[d][1]).join(', ') : 'None. Workdays can still be entered manually.');
    const detection = method(a);
    if (detection) {
      const modes = {
        reachability: ['Automatische Netzwerkprüfung', 'Automatic network detection'],
        combined: ['Netzwerkprüfung und eigener Arbeitsstatus', 'Network detection and custom work status'],
        signal: ['Ausschließlich eigener Arbeitsstatus', 'Custom work status only'],
      };
      add('home', 'Homeoffice aktivieren und Zuhause-Zone wählen', 'Enable home office and select the home zone',
        modes[detection][0] + '. Die Person muss sich für die Erkennung in der Zuhause-Zone befinden.',
        modes[detection][1] + '. The person must be in the home zone for detection.');
      if (detection !== 'signal') add('devices', 'Arbeitsgeräte auswählen', 'Select work devices',
        (a.visible === 'yes' ? 'Wähle passende Tracker oder Binärsensoren. ' : 'Richte zuerst passende Tracker oder Binärsensoren ein. ') +
        (a.network === 'both' ? 'Berücksichtige bei Bedarf die WLAN- und LAN-Entitäten. ' : '') +
        'Mindestens eine passende Geräteentität muss erreichbar sein.',
        (a.visible === 'yes' ? 'Select matching trackers or binary sensors. ' : 'Set up matching trackers or binary sensors first. ') +
        (a.network === 'both' ? 'Include both Wi-Fi and Ethernet entities if needed. ' : '') + 'At least one matching device entity must be reachable.');
      if (detection !== 'reachability') add('signal', 'Arbeitsstatus auswählen', 'Select work status',
        'Wähle die Entität, die während deiner Arbeit „on“ meldet.' + (detection === 'combined' ? ' Sowohl Arbeitsstatus als auch Geräteerreichbarkeit müssen zutreffen.' : ''),
        'Select an entity that reports “on” while you work.' + (detection === 'combined' ? ' Both the work status and device reachability must be active.' : ''));
    }
    add('holidays', 'Feiertagsanzeige einstellen', 'Set the public holiday display',
      a.holidays === 'yes' ? 'Deutschland (DE) · ' + regions[a.region] + ' (' + a.region + '). Das betrifft die Kalenderanzeige.' : 'Feiertagsanzeige deaktiviert lassen.',
      a.holidays === 'yes' ? 'Germany (DE) · ' + regions[a.region] + ' (' + a.region + '). This affects the calendar display.' : 'Keep the holiday display off.');
    if (detection === 'reachability' || detection === 'combined') add('standby', 'Standby-Verhalten prüfen', 'Check standby behavior',
      'Manche Geräte, besonders MacBooks, bleiben im Standby erreichbar. Versetze dein Gerät nach Feierabend in den Standby und prüfe in Steuertage, ob es weiterhin als erreichbar angezeigt wird. Bleibt es erreichbar, kann die Netzwerkprüfung Arbeitszeit erfassen. Verwende dann bei Bedarf einen eigenen Arbeitsstatus, allein oder kombiniert.',
      'Some devices, especially MacBooks, remain reachable in standby. Put your device to sleep after work and check whether Steuertage still shows it as reachable. If so, network detection may still record time. Use a custom work status alone or in combination if needed.');
    return steps;
  }
  const formatChecklist = steps => steps.map(({ title, hint }, index) => (index + 1) + '. ' + title + '\n   ' + hint).join('\n\n');

  const api = { durationLimits, formatChecklist, weekdays, questions, flow, options, normalize, revise, method, complete, durationLabel, recommendation };
  if (typeof module !== 'undefined') module.exports = api;
  else root.SteuertageAdvisorRules = api;
})(globalThis);
