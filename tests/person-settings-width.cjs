const assert=require("node:assert/strict"); const fs=require("node:fs");
const { chromium }=require("playwright");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const js=fs.readFileSync(process.env.PANEL_PATH || "custom_components/steuertage/www/steuertage_panel.js","utf8");
 try {
  const layouts = ["light","dark","transparent"].flatMap(theme => ["de","en"].flatMap(language =>
    [[320,theme,false,language], ...[320,375,390,430,1050].map(width => [width,theme,true,language])]));
  for (const [width,theme,native,language] of layouts) {
   const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500});
   await page.route("https://steuertage.test/**",r=>r.fulfill(r.request().isNavigationRequest()?{contentType:"text/html",body:"<style>body{margin:0}</style><main></main>"}:{contentType:"text/javascript",body:js}));
   await page.goto("https://steuertage.test/steuertage");
   const result=await page.evaluate(async ({theme,native,language,width})=>{
    if (native) {
      // Model the nested modal used by Home Assistant's desktop entity picker
      // and the mobile bottom sheet. It consumes the first outside click.
      class EntityPicker extends HTMLElement {
        connectedCallback() {
          if (this.shadowRoot) return;
          const root = this.attachShadow({ mode: "open" });
          root.innerHTML = "<button>Pick entity</button><dialog><input aria-label='Search'></dialog>";
          const overlay = root.querySelector("dialog");
          root.querySelector("button").onclick = () => overlay.showModal();
          overlay.onclick = event => {
            if (event.target === overlay) overlay.close();
          };
        }
      }
      customElements.define("ha-entity-picker", EntityPicker);
      customElements.define("ha-entities-picker", class extends EntityPicker {});
    }
    await import("/steuertage_static/steuertage_panel.js");
    const panel=document.createElement("steuertage-panel");document.querySelector("main").append(panel);
    panel.style.setProperty("--card-background-color",theme==="transparent"?"transparent":theme==="dark"?"#222":"#fff");
    panel.style.setProperty("--secondary-text-color",theme==="dark"?"#bbb":"#555");
    panel._tab="config";panel._loadEvents=()=>{};
    const wifi="device_tracker.wifi", lan="device_tracker.lan";
    const diag = {
      method: "group", status: "reachable", show_group_duration: true,
      since: "2026-11-27T23:00:00Z", duration_seconds: 18000,
      timeline: {
        start: "2026-11-28T00:00:00Z", end: "2026-11-29T00:00:00Z", now: "2026-11-28T04:00:00Z",
        duration_seconds: 7500, entities: [wifi, lan],
        combined: [["reachable", "2026-11-28T00:00:00Z", "2026-11-28T01:00:00Z", false],
          ["reachable", "2026-11-28T02:55:00Z", "2026-11-28T04:00:00Z", true]],
        sources: {
          [wifi]: [["reachable", "2026-11-28T00:00:00Z", "2026-11-28T01:00:00Z", false],
            ["unreachable", "2026-11-28T01:01:00Z", "2026-11-28T04:00:00Z", false]],
          [lan]: [["reachable", "2026-11-28T00:10:00Z", "2026-11-28T00:10:01Z", false],
            ["reachable", "2026-11-28T02:55:00Z", "2026-11-28T04:00:00Z", true]],
        },
      },
      sources: [
        { entity_id: wifi, method: "entity", status: "previously_reachable",
          since: "2026-11-27T23:00:00Z", until: "2026-11-28T00:15:00Z", duration_seconds: 4500 },
        { entity_id: lan, method: "icmp", address: "192.168.10.3", status: "reachable",
          since: "2026-11-28T02:55:00Z", duration_seconds: 3900 },
      ],
    };
    const cfg={homeoffice_enabled:true,homeoffice_method:"reachability",home_zone:"zone.home",homeoffice_device:[wifi,lan],force_entity_reachability:[wifi],threshold_hours:2};
    let backendCalls = 0;
    let savedSettings = null;
    panel.hass={locale:{language},config:{time_zone:"UTC"},user:{is_admin:true},states:{
      "calendar.test":{entity_id:"calendar.test",attributes:{worklog_person_entity:"person.test",worklog_device_tracker:wifi,worklog_device_trackers:[wifi,lan],worklog_computer_reachability:diag}},
      [wifi]:{entity_id:wifi,attributes:{friendly_name:"SehrLangerArbeitsrechnername".repeat(15)}},[lan]:{entity_id:lan,attributes:{friendly_name:"VeryLongComputerEntityName".repeat(12)}},
      "zone.home":{entity_id:"zone.home",attributes:{friendly_name:"VeryLongZoneName".repeat(12)}},
    },connection:{sendMessagePromise:async request=>{
      backendCalls++;
      if (request.settings) {
        savedSettings = structuredClone(request.settings);
        Object.assign(cfg, savedSettings);
      }
      return {settings:cfg,work_status_domains:["binary_sensor","input_boolean","switch","light"]};
    }}};
    const root=panel.shadowRoot;
    const initialDetails = root.querySelector(".detection-details");
    if (initialDetails.open) throw new Error("Details must start collapsed");
    initialDetails.open = true;
    const reachability = root.querySelector(".computer-reachability");
    const options = reachability.querySelectorAll(".source-status");
    const report = {
      noData: root.querySelector(".config-progress small").textContent,
      timers: [...reachability.querySelectorAll(".reachability-timer strong")].map(node => node.textContent),
      completed: reachability.querySelector(".reachability-sources .reachability-timer small").textContent,
      status: options[0].textContent,
      fits: reachability.scrollWidth <= reachability.clientWidth + 2,
      animations: [...options].map(node => getComputedStyle(node, "::before").animationName),
    };
    const disclosure = root.querySelector(".person-detection > [data-timeline-calendar]");
    const initiallyClosed = !disclosure.open;
    disclosure.querySelector("summary").click();
    const callsBeforeTimeline = backendCalls;
    const calendar = panel._hass.states["calendar.test"];
    const shownAxis = disclosure.querySelector(".timeline-axis");
    const autoWindow = [shownAxis.dataset.start, shownAxis.dataset.end].map(Number);
    const autoTotal = disclosure.querySelector(".timeline-total").textContent;
    const autoEnds = [...shownAxis.children].map(node => node.textContent);
    disclosure.querySelector('[data-timeline-mode="day"]').click();
    const staysOpenOnSwitch = disclosure.open && disclosure.isConnected;
    const dayTotal = disclosure.querySelector(".timeline-total").textContent;
    const wifiTrack = disclosure.querySelector('[data-timeline-track="' + wifi + '"]');
    const lanTrack = disclosure.querySelector('[data-timeline-track="' + lan + '"]');
    wifiTrack.querySelector(".timeline-segment.unknown").click();
    const tappedGap = disclosure.querySelector("output").textContent;
    lanTrack.click(); // Keyboard activation cycles through complete segments.
    const keyboardDetail = disclosure.querySelector("output").textContent;
    const overlap = Number.parseFloat(wifiTrack.querySelector(".timeline-segment.reachable").style.inlineSize);
    const tinyWidth = lanTrack.querySelector(".timeline-segment.reachable").getBoundingClientRect().width;
    const labelsFit = [...shownAxis.children].every((label, index, labels) =>
      index === 0 || labels[index - 1].getBoundingClientRect().right <= label.getBoundingClientRect().left);
    const shownCount = shownAxis.children.length;
    shownAxis.style.width = "80px";
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const adaptsToContainer = shownAxis.children.length < shownCount;
    shownAxis.style.removeProperty("width");
    const fitHours = disclosure.scrollWidth <= disclosure.clientWidth + 2;
    const nowMarker = disclosure.querySelector(".timeline-now").style.insetInlineStart;
    const total = disclosure.querySelector(".timeline-total").textContent;
    const future = disclosure.querySelector(".timeline-segment.future").title;
    diag.status = "unreachable";
    diag.show_group_duration = false;
    diag.timeline.now = "2026-11-28T05:00:00Z";
    diag.timeline.sources[lan][1][3] = false;
    diag.timeline.combined[1][3] = false;
    panel._updateReachabilityMarkup([panel._hass.states["calendar.test"]]);
    const axis = disclosure.querySelector(".timeline-axis").textContent;
    Object.assign(report, {
      initiallyClosed, tappedGap, keyboardDetail, overlap, tinyWidth, labelsFit, adaptsToContainer,
      fitHours, axis, total, future, autoWindow, autoEnds, staysOpenOnSwitch, autoTotal, dayTotal,
      daySelectionRetained: disclosure.querySelector('[data-timeline-mode="day"]').getAttribute("aria-pressed") === "true",
      markerMoves: nowMarker !== disclosure.querySelector(".timeline-now").style.insetInlineStart,
      stillOpen: disclosure.isConnected && disclosure.open,
      fitsDays: disclosure.scrollWidth <= disclosure.clientWidth + 2,
      sameSelection: disclosure.querySelector("output").textContent === keyboardDetail,
    });
    disclosure.querySelector("summary").click();
    report.closes = !disclosure.open;
    const single = panel._computerReachabilityMarkup({
      entity_id: "calendar.single", attributes: {
        worklog_device_tracker: wifi,
        worklog_computer_reachability: { method: "entity", status: "unreachable", duration_seconds: null,
          timeline: { ...diag.timeline, entities: [wifi], duration_seconds: 3600 } },
      },
    });
    report.singleCompact = single.includes("reachability-timeline") && !single.includes("reachability-sources") &&
      !single.includes("timeline-combined");
    disclosure.querySelector('[data-timeline-mode="auto"]').click();
    report.autoAfterUpdate = Number(shownAxis.dataset.end);
    report.timelineQueries = backendCalls - callsBeforeTimeline;
    const shortTimeline = (date, hours, nowHours, earliestMinutes) => {
      const start = Date.parse(date);
      const hour = 3600000;
      return {
        start, end: start + hours * hour, now: start + nowHours * hour,
        sources: { [wifi]: earliestMinutes.map(minute => ["reachable", start + minute * 60000]) },
      };
    };
    const limits = [
      shortTimeline("2026-03-28T23:00:00Z", 23, 22.5, [15]),
      shortTimeline("2026-10-24T22:00:00Z", 25, 4.1, [72, 180]),
      shortTimeline("2026-11-29T00:00:00Z", 24, 3, []),
    ];
    // Backend timestamps are ISO strings.
    report.limits = limits.map(entry => {
      const timeline = Object.fromEntries(["start", "end", "now"].map(key => [key, new Date(entry[key]).toISOString()]));
      timeline.sources = { [wifi]: entry.sources[wifi].map(([status, stamp]) => [status, new Date(stamp).toISOString()]) };
      return panel._timelineWindow(timeline, false).map(ms => (ms - entry.start) / 60000);
    });
    report.modeName = disclosure.querySelector('[data-timeline-mode="auto"]').textContent;
    panel._tab = "calendar";
    panel._month = new Date(2026, 10, 1);
    calendar.attributes.worklog_office_sites = [
      {id:"a", name:"A", number:1, active:true}, {id:"b", name:"B", number:2, active:true},
    ];
    panel._render();
    const normalHeight = root.querySelector('[data-date="2026-11-17"]').getBoundingClientRect().height;
    panel._events = [
      {start:"2026-11-16", summary:"Arbeitsstätte", description:'STEUERTAGE_SITES:["a"]'},
      {start:"2026-11-17", summary:"Arbeitsstätte",
        description:'Manuell geändert zu: Arbeitsstätte.\nSTEUERTAGE_MIXED:true\nSTEUERTAGE_SITES:["a","b"]'},
    ];
    panel._render();
    const cell = root.querySelector('[data-date="2026-11-17"]');
    const singleCell = root.querySelector('[data-date="2026-11-16"]');
    const cellBounds = cell.getBoundingClientRect();
    const numberBounds = cell.querySelector(".day-number").getBoundingClientRect();
    const marks = [...cell.querySelectorAll(".office-site-number")].map(node => node.getBoundingClientRect());
    const manualMark = cell.querySelector(".manual-mark").getBoundingClientRect();
    const mixedMark = cell.querySelector(".mixed-mark").getBoundingClientRect();
    const intersects = (a,b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    report.calendar = {
      heights: [...new Set([...root.querySelectorAll(".grid .day")].map(node => node.getBoundingClientRect().height))],
      count: marks.length, normalHeight,
      rects: [cellBounds, numberBounds, manualMark, mixedMark, ...marks].map(rect => [rect.left-cellBounds.left,rect.top-cellBounds.top,rect.width,rect.height]),
      single: singleCell.querySelectorAll(".office-site-number").length,
      inset: [marks[0].left - cellBounds.left, marks[0].top - cellBounds.top],
      aligned: Math.abs(marks[0].top - cellBounds.top -
        (singleCell.querySelector(".office-site-number").getBoundingClientRect().top - singleCell.getBoundingClientRect().top)) < 1,
      overlap: marks.some(mark => [numberBounds, manualMark, mixedMark].some(other => intersects(mark, other))),
      centered: Math.abs((numberBounds.top + numberBounds.height / 2) - (cellBounds.top + cellBounds.height / 2)) < 1,
    };
    singleCell.click();
    report.calendar.selects = panel._selected === "2026-11-16";
    panel._multiSelectMode = true;
    root.querySelector('[data-date="2026-11-17"]').click();
    report.calendar.multi = [...panel._selectedDates].sort().join(",");
    panel._multiSelectMode = false;
    panel._clearDateSelection();
    panel._tab = "config";
    const person = calendar.attributes;
    person.worklog_office_sites[0].name = "LangerArbeitsstättenname".repeat(12);
    const progress = {
      date: "2026-11-17", threshold: 3600, manual: false,
      office: { seconds: 4500, remaining: 0, active: false, valid: true, present: false, visited: 2,
        sites: {
          a: { seconds: 2700, present: false, valid: true, visited: true },
          b: { seconds: 2400, present: false, valid: false, visited: true },
        } },
      home: { seconds: 2100, remaining: 1500, active: true, valid: true },
    };
    person.worklog_detection_progress = progress;
    panel._render();
    const configProgress = root.querySelector(".config-progress");
    const personCard = configProgress.closest(".config-card");
    const reference = document.createElement("section");
    reference.className = "export-period";
    personCard.after(reference);
    const cardStyle = getComputedStyle(personCard);
    const referenceStyle = getComputedStyle(reference);
    const sameSurface = ["backgroundColor", "borderColor", "borderRadius", "padding"].every(
      property => cardStyle[property] === referenceStyle[property]);
    reference.remove();
    const order = [".regular-workdays-card", ".config-progress", ".detection-details"]
      .map(selector => personCard.querySelector(selector).getBoundingClientRect().top);
    report.personLayout = {
      sameSurface,
      ordered: order[0] < order[1] && order[1] < order[2],
      grouped: personCard.querySelector(".person-detection").contains(reachability) ||
        personCard.querySelector(".person-detection").contains(root.querySelector(".computer-reachability")),
      tab: root.querySelector("[data-tab='config']").textContent,
      title: root.querySelector(".config-view h2").textContent,
      status: personCard.querySelector(".person-detection h4").textContent,
      single: root.querySelectorAll(".config-card").length,
    };
    const second = { entity_id: "calendar.other", attributes: {
      worklog_person_entity: "person.other", worklog_entry_id: "other",
    } };
    const multiple = document.createElement("template");
    const layoutCalendars = [calendar, second];
    multiple.innerHTML = panel._configMarkup(layoutCalendars, panel._personTabsMarkup(layoutCalendars));
    report.personLayout.personTabs = multiple.content.querySelectorAll(".person-tab").length;
    report.personLayout.multiple = multiple.content.querySelectorAll(".config-card").length;
    report.personLayout.editActions = multiple.content.querySelectorAll("[data-edit-person]").length;
    person.worklog_homeoffice_diagnostics = {
      inputs: {
        home_zone: { entity: "zone.home", state: true, today_seconds: 900 },
        work_status: { entity: "binary_sensor.work", state: null },
        computer: { state: true },
      },
      timeline: { ...diag.timeline, duration_seconds: 420,
        sources: { credited: [["reachable", "2026-11-28T02:55:00Z", "2026-11-28T03:02:00Z", false]],
          home_zone: [], work_status: [] } },
    };
    panel.hass = panel._hass;
    const history = root.querySelector(".person-detection > [data-timeline-calendar]");
    const detectionDetails = root.querySelector(".detection-details");
    const startCollapsed = !history.open && !detectionDetails.open;
    history.querySelector("summary").click();
    detectionDetails.querySelector("summary").click();
    history.querySelector("[data-timeline-mode='day']").click();
    person.worklog_homeoffice_diagnostics.timeline.duration_seconds = 480;
    panel.hass = panel._hass;
    const preserved = history.isConnected && detectionDetails.isConnected && history.open && detectionDetails.open &&
      history.querySelector("[data-timeline-mode='day']").getAttribute("aria-pressed") === "true";
    const tracks = node => [...node.querySelectorAll("[data-timeline-track]")].map(track => track.dataset.timelineTrack);
    report.detection = {
      startCollapsed, preserved, combined: tracks(history),
      heading: history.querySelector("summary").textContent,
      requirements: root.querySelectorAll(".homeoffice-conditions li").length,
      unknownSignal: [...root.querySelectorAll(".homeoffice-conditions .reachability-status")]
        .filter(node => !node.classList.contains("reachable")).map(node => [node.textContent, node.classList.contains("unavailable")]),
      fits: history.scrollWidth <= history.clientWidth + 2,
    };
    delete person.worklog_homeoffice_diagnostics.inputs.computer;
    person.worklog_computer_reachability = null;
    panel.hass = panel._hass;
    const signalHistory = root.querySelector(".person-detection > [data-timeline-calendar]");
    report.detection.signal = tracks(signalHistory);
    report.detection.noComputer = !root.querySelector(".computer-reachability");
    delete person.worklog_homeoffice_diagnostics;
    person.worklog_computer_reachability = diag;
    panel.hass = panel._hass;
    const bars = node => [...node.querySelectorAll("[role='progressbar']")].map(bar => Number(bar.ariaValueNow));
    report.progress = {
      config: bars(configProgress),
      configFits: configProgress.scrollWidth <= configProgress.clientWidth + 2,
      sites: [...personCard.querySelectorAll(".detection-details .work-progress-site-time")].map(node => node.textContent),
      unknown: personCard.querySelectorAll(".detection-details .work-progress-sites small")[1].textContent,
      oneSiteCompact: !panel._workProgressContent("config", {
        attributes: { ...person, worklog_office_sites: [person.worklog_office_sites[0]],
          worklog_detection_progress: { ...progress, office: { ...progress.office, sites: { a: progress.office.sites.a } } } },
      }).includes("work-progress-sites"),
    };
    panel._tab = "calendar";
    panel._events = [{ start: progress.date, summary: "Arbeitsstätte",
      description: 'STEUERTAGE_MIXED:true\nSTEUERTAGE_SITES:["a","b"]' }];
    panel._render();
    const legend = root.querySelector(".calendar-legend");
    report.legend = { heading: legend.querySelector("h3").textContent,
      groups: legend.querySelectorAll(".legend-status").length,
      sites: legend.querySelectorAll(".office-site-number").length,
      fits: legend.scrollWidth <= legend.clientWidth + 2 };
    const calendarProgress = root.querySelector(".calendar-progress");
    report.progress.secondary = calendarProgress.querySelector(".reachability-status").textContent;
    report.progress.calendar = bars(calendarProgress);
    report.progress.calendarFits = calendarProgress.scrollWidth <= calendarProgress.clientWidth + 2;
    const selectedCell = root.querySelector('[data-date="2026-11-17"]');
    const progressHeight = selectedCell.getBoundingClientRect().height;
    calendarProgress.hidden = true;
    report.progress.sameHeight = Math.abs(selectedCell.getBoundingClientRect().height - progressHeight) < 0.1;
    calendarProgress.hidden = false;
    calendarProgress.querySelector("button").click();
    const detail = root.querySelector(".detail-progress");
    const selectedHeader = root.querySelector(".selection-card-header");
    report.progress.detailStatus = selectedHeader.querySelector(".work-progress-running")?.textContent;
    report.progress.detail = bars(detail);
    report.progress.detailSites = detail.querySelectorAll(".work-progress-sites li").length;
    report.progress.detailFits = detail.scrollWidth <= detail.clientWidth + 2;
    progress.home.active = false;
    panel.hass = panel._hass;
    report.progress.paused = calendarProgress.hidden && !detail.hidden && detail.isConnected &&
      !selectedHeader.querySelector(".work-progress-running") && bars(detail).includes(2100);
    progress.manual = true;
    panel.hass = panel._hass;
    report.progress.manual = detail.hidden && calendarProgress.hidden;
    progress.manual = false;
    progress.home.active = true;
    progress.home.remaining = 0;
    progress.home.seconds = 3600;
    panel.hass = panel._hass;
    report.progress.complete = calendarProgress.hidden && bars(detail).length === 2;
    report.progress.noRequests = backendCalls === callsBeforeTimeline;
    panel._tab = "config";
    panel._render();
    const originalHass = panel._hass;
    const entity = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
    const checkCalendar = {
      ...calendar,
      attributes: { ...calendar.attributes, worklog_homeoffice_method: "combined", worklog_home_zone_entity: "zone.home",
        worklog_office_zone_entities: ["zone.office", "zone.branch"], worklog_homeoffice_signal: "input_boolean.work",
        worklog_work_calendar_entity: "calendar.shift", worklog_computer_reachability: null },
    };
    const states = {
      ...originalHass.states,
      [checkCalendar.entity_id]: checkCalendar,
      "person.test": entity("person.test", "not_home", { device_trackers: ["device_tracker.phone"] }),
      "zone.office": entity("zone.office", "0"),
      "zone.branch": entity("zone.branch", "0"),
      [wifi]: entity(wifi, "not_home"), [lan]: entity(lan, "not_home"),
      "zone.home": entity("zone.home", "0"),
      "input_boolean.work": entity("input_boolean.work", "off"),
      "calendar.shift": entity("calendar.shift", "off"),
    };
    const sample = () => {
      panel.hass = { ...originalHass, states };
      return {
        codes: panel._configIssues(checkCalendar, [checkCalendar]).map(issue => [issue.code, issue.severity]),
        visible: [...root.querySelectorAll("[data-validation-calendar='calendar.test'] [data-validation-code]")].map(node =>
          [node.dataset.validationCode, node.querySelector("strong").textContent, node.querySelector("ha-icon").getAttribute("icon")]),
      };
    };
    const initial = sample();
    const otherProfile = { ...checkCalendar, entity_id: "calendar.other" };
    report.sharedComputer = panel._configIssues(checkCalendar, [checkCalendar, otherProfile]);
    const validationRow = root.querySelector(".config-feedback");
    const keptDetails = root.querySelector(".detection-details");
    keptDetails.open = true;
    states["person.test"] = entity("person.test", "unknown", { device_trackers: [] });
    states["zone.office"].state = "unavailable";
    states["zone.branch"].state = "unknown";
    states["zone.home"].state = "unavailable";
    const tracker = sample();
    const stable = validationRow.isConnected && keptDetails.isConnected && keptDetails.open;
    states["person.test"].attributes.device_trackers.push("device_tracker.phone");
    states[wifi].state = "unknown";
    states[lan].state = "unavailable";
    states["input_boolean.work"].state = "unavailable";
    states["calendar.shift"].state = "unavailable";
    const temporary = sample();
    const feedbackFits = validationRow.scrollWidth <= validationRow.clientWidth + 2;
    const message = validationRow.querySelector(".config-status-badge");
    const headerBadge = root.querySelector("[data-profile-status] .config-status-badge");
    report.feedbackProminence = parseFloat(getComputedStyle(message).fontSize) > parseFloat(getComputedStyle(headerBadge).fontSize);
    states["person.test"].state = "away";
    for (const id of ["zone.office", "zone.branch", "zone.home"]) states[id].state = "0";
    states[wifi].state = states[lan].state = "not_home";
    states["input_boolean.work"].state = states["calendar.shift"].state = "off";
    const restored = sample();
    delete states["person.test"];
    delete states["zone.office"];
    delete states["zone.branch"];
    delete states["zone.home"];
    delete states["input_boolean.work"];
    delete states[wifi];
    delete states[lan];
    states["calendar.shift"].attributes.worklog_person_entity = "person.other";
    const broken = sample();
    states["person.test"] = entity("person.test", "home", { device_trackers: ["device_tracker.phone"] });
    const a = checkCalendar.attributes;
    a.worklog_device_trackers = [];
    a.worklog_device_tracker = null;
    a.worklog_homeoffice_signal = null;
    a.worklog_office_zone_entities = [];
    a.worklog_work_calendar_entity = null;
    states["zone.home"] = entity("zone.home", "1");
    const unset = sample();
    a.worklog_homeoffice_method = "signal";
    a.worklog_homeoffice_signal = "input_boolean.work";
    states["input_boolean.work"] = entity("input_boolean.work", "off");
    const signalOnly = sample();
    a.worklog_homeoffice_method = "reachability";
    a.worklog_device_tracker = wifi;
    states[wifi] = entity(wifi, "not_home");
    delete states["input_boolean.work"];
    const computerOnly = sample();
    a.worklog_homeoffice_method = "legacy";
    a.worklog_legacy_signal = "binary_sensor.legacy";
    states["binary_sensor.legacy"] = entity("binary_sensor.legacy", "off");
    states["person.test"].attributes.device_trackers = [];
    delete states["zone.home"];
    const legacy = sample();
    a.worklog_homeoffice_enabled = false;
    delete states["binary_sensor.legacy"];
    const disabled = sample();
    const profile = () => root.querySelector("[data-profile-id='calendar.test']");
    const badge = () => profile().querySelector("[data-profile-status] .config-status-badge");
    const is = (severity, label) => badge().classList.contains(severity) && badge().textContent === label;
    const profileVisible = card => Boolean(card?.querySelector(".profile-body")?.getClientRects().length);
    const singleOpen = profileVisible(profile());
    const profileHeader = profile().querySelector(".config-title");
    profileHeader.click();
    const staysOpen = profileVisible(profile()) && profile().tagName === "ARTICLE" &&
      profileHeader.tagName === "HEADER" && !profileHeader.querySelector(".profile-chevron");
    a.worklog_homeoffice_enabled = true;
    a.worklog_homeoffice_method = "combined";
    a.worklog_device_tracker = wifi;
    a.worklog_homeoffice_signal = "input_boolean.work";
    states["input_boolean.work"] = entity("input_boolean.work", "unknown");
    states["zone.home"] = entity("zone.home", "0");
    sample();
    const warning = profileVisible(profile()) && is("warning", language === "de" ? "Handlungsbedarf" : "Action needed");
    delete states[wifi];
    sample();
    const errorFirst = profileVisible(profile()) && is("error", language === "de" ? "Konfigurationsfehler" : "Configuration error");
    states[wifi] = entity(wifi, "not_home");
    states["person.test"].attributes.device_trackers.push("device_tracker.phone");
    sample();
    const info = profileVisible(profile()) && is("info", language === "de" ? "Signal nicht verfügbar" : "Signal unavailable");
    states["input_boolean.work"].state = "off";
    sample();
    const recovered = profileVisible(profile()) && is("ok", "Konfiguration OK".replace("Konfiguration", language === "de" ? "Konfiguration" : "Configuration"));
    const extra = "calendar.extra";
    states[extra] = entity(extra, "off", { worklog_person_entity: "person.extra", worklog_person_name: "AAA",
      worklog_homeoffice_enabled: false });
    states["person.extra"] = entity("person.extra", "home");
    sample();
    const otherProfileCard = () => root.querySelector("[data-profile-id='calendar.extra']");
    const chooseProfile = id => root.querySelector(`[data-calendar="${id}"]`).click();
    const defaultIndependent = !otherProfileCard() && profileVisible(profile());
    chooseProfile(extra);
    const chosenProfile = profileVisible(otherProfileCard()) && !profile();
    chooseProfile("calendar.test");
    const both = chosenProfile && profileVisible(profile()) && !otherProfileCard();
    chooseProfile(extra);
    root.querySelector("[data-tab='calendar']").click();
    root.querySelector("[data-tab='config']").click();
    states[extra].attributes.worklog_person_name = "ZZZ";
    sample();
    const retained = profileVisible(otherProfileCard()) && !profile() &&
      root.querySelector(`[data-calendar="${extra}"]`).textContent === "ZZZ";
    chooseProfile("calendar.test");
    const header = profile().querySelector(".config-title");
    const fitsHeader = header.scrollWidth <= header.clientWidth + 2;
    const edit = panel._editPersonSettings;
    let editInvoked = false;
    panel._editPersonSettings = () => { editInvoked = true; };
    header.querySelector("[data-edit-person]").click();
    panel._editPersonSettings = edit;
    const independentEdit = editInvoked && profileVisible(profile());
    report.profiles = { singleOpen, staysOpen, warning, errorFirst, info, recovered,
      defaultIndependent, both, retained, fitsHeader, independentEdit };
    panel.hass = originalHass;
    report.validation = { initial, tracker, temporary, restored, broken, unset, signalOnly, computerOnly, legacy, disabled, stable, feedbackFits };
    await panel._editPersonSettings("test");
    const dialog = root.querySelector("[data-person-settings-dialog]");
    const closeAppearance = element => {
      const button = element.querySelector(".dialog-close-header > .dialog-close-button");
      const style = getComputedStyle(button);
      const rect = button.getBoundingClientRect();
      const padding = getComputedStyle(button.parentElement.parentElement);
      return [
        button.textContent, rect.width, rect.height,
        parseFloat(padding.paddingInlineEnd) + parseFloat(style.marginInlineEnd),
        parseFloat(padding.paddingBlockStart) + parseFloat(style.marginBlockStart),
        style.display, style.placeItems, style.backgroundColor, style.borderWidth, style.borderStyle,
        style.borderRadius, style.fontSize, style.lineHeight, style.transition,
      ];
    };
    report.closeButtons = [closeAppearance(dialog)];
    for (const markup of [panel._configInfoMarkup(), panel._dataManagementMarkup([])]) {
      const template = document.createElement("template");
      template.innerHTML = markup;
      const preview = template.content.firstElementChild;
      root.append(preview);
      const assertInitialFocus = () => {
        const heading = preview.querySelector("[autofocus]");
        const close = preview.querySelector(".dialog-close-button");
        return root.activeElement === heading && getComputedStyle(close).outlineStyle === "none";
      };
      preview.showModal();
      const initialFocus = assertInitialFocus();
      report.closeButtons.push(closeAppearance(preview));
      preview.close();
      preview.showModal();
      report.closeFocus ??= [];
      report.closeFocus.push(initialFocus && assertInitialFocus());
      preview.close();
      preview.remove();
    }
    const visible = [...dialog.querySelectorAll("form, fieldset, label, .person-computer-row, .person-picker-trigger")].filter(element => element.getClientRects().length);
    const bounds = dialog.getBoundingClientRect();
    const overflow = [dialog, ...visible].filter(element => {
      const rect = element.getBoundingClientRect();
      return (element.tagName !== "SELECT" && element.scrollWidth > element.clientWidth + 2) ||
        rect.left < bounds.left - 1 || rect.right > bounds.right + 1;
    }).map(element => [element.name || element.dataset.entityField || element.className || element.tagName,
      element.clientWidth, element.scrollWidth]);
    const choose = (editor, trigger, value) => {
      trigger.scrollIntoView({block: "center"});
      trigger.click();
      const choice = [...editor.querySelectorAll("[data-settings-choice]")]
        .find(button => button.dataset.settingsChoice === value);
      if (!choice) throw new Error("Missing dialog option " + value);
      choice.click();
    };
    const row = (editor, id) => editor.querySelector('[data-computer-row="' + id + '"]');
    const mode = (editor, id) => row(editor, id)?.querySelector("[data-computer-method]");
    const modeValue = (editor, id) => mode(editor, id).textContent.includes(language === "de" ? "Entitätszustand" : "entity state") ? "entity" : "auto";
    const computerCount = editor => editor.querySelector("[data-computer-count]").textContent;
    const initialModes = [modeValue(dialog, wifi), modeValue(dialog, lan)];
    const initialCount = computerCount(dialog);
    row(dialog, wifi).querySelector("[data-remove-computer]").click();
    const afterRemoval = [computerCount(dialog), !mode(dialog, wifi), modeValue(dialog, lan)];
    choose(dialog, dialog.querySelector("[data-add-computer]"), wifi);
    const added = modeValue(dialog, wifi);
    choose(dialog, mode(dialog, lan), "entity");
    const detection = dialog.querySelector("[data-setting-picker='homeoffice_method']");
    choose(dialog, detection, "signal");
    const hiddenWhenUnused = dialog.querySelector("[data-reachability-field]").hidden;
    choose(dialog, detection, "combined");
    const visibleWhenUsed = !dialog.querySelector("[data-reachability-field]").hidden;
    dialog.querySelector(".dialog-close-button").click();
    dialog.querySelector("[data-person-discard-confirm]").click();
    await new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
    await panel._editPersonSettings("test");
    const afterCancel = root.querySelector("[data-person-settings-dialog]");
    const preservedAfterCancel = savedSettings === null && modeValue(afterCancel, wifi) === "entity" &&
      modeValue(afterCancel, lan) === "auto";
    choose(afterCancel, mode(afterCancel, lan), "entity");
    afterCancel.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise(resolve => afterCancel.addEventListener("close", resolve, { once: true }));
    await panel._editPersonSettings("test");
    const reopened = root.querySelector("[data-person-settings-dialog]");
    report.computers = {
      initialModes, initialCount, afterRemoval, added, hiddenWhenUnused, visibleWhenUsed, preservedAfterCancel,
      savedDevices: savedSettings.homeoffice_device, savedMethods: savedSettings.force_entity_reachability,
      reopenedModes: [modeValue(reopened, wifi), modeValue(reopened, lan)],
    };
    row(reopened, wifi).querySelector("[data-remove-computer]").click();
    reopened.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise(resolve => reopened.addEventListener("close", resolve, { once: true }));
    report.computers.afterSaveRemoval = [savedSettings.homeoffice_device, savedSettings.force_entity_reachability];
    if (native && language === "en" && (width === 390 || width === 1050)) {
      // The settings fixture restored the original single-person state above.
      panel._hass.states = { ...panel._hass.states, [extra]: states[extra],
        "person.extra": entity("person.extra", "home", { entity_picture: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a66kAAAAASUVORK5CYII=" }) };
      panel._hass.connection.sendMessagePromise = async () => ({ sites: [], deletions: [] });
      panel._hass.connection.subscribeMessage = async (receive, request) => {
        if (request.entity_id) {
          const events = request.entity_id === "calendar.extra"
            ? [{ start: panel._exportFrom, summary: "Urlaub" }] : [];
          receive({ events });
        }
        return () => {};
      };
      panel._calendarEntityId = "calendar.test";
      panel._tab = "export";
      panel._render();
      await panel._loadExportEvents();
      const tabs = root.querySelector(".person-tabs");
      const buttons = [...tabs.querySelectorAll(".person-tab")];
      window.personNavigation = {
        exportState: () => ({
          connected: root.querySelector(".person-tabs") === tabs &&
            buttons.every(button => button.isConnected && tabs.contains(button)),
          selected: panel._calendarEntityId,
          events: panel._exportEvents?.length,
          reportPerson: panel._exportReport().person,
        }),
        setCalendars: ids => {
          const hass = panel._hass;
          const states = Object.fromEntries(Object.entries(hass.states).filter(([id]) => !id.startsWith("calendar.")));
          for (const id of ids) {
            states["calendar." + id] = entity("calendar." + id, "off", {
              worklog_person_entity: "person." + id, worklog_person_name: "Profile " + id + " with a long name",
            });
          }
          panel.hass = { ...hass, states };
        },
      };
    }
    return { report, overflow };

   },{theme,native,language,width});
   const de = language === "de";
   assert.deepEqual(result.report.timers, de ? ["5 Std.", "1 Std. 15 Min.", "1 Std. 5 Min."] : ["5 h", "1 h 15 min", "1 h 5 min"]);
   assert.equal(result.report.status, de ? "Nicht mehr erreichbar" : "Previously reachable");
   assert.match(result.report.completed, /27/);
   assert.match(result.report.completed, /28/);
   assert.equal(result.report.noData, de ? "Noch keine Daten vorhanden" : "No data yet");
   assert.deepEqual(result.report.animations, ["none", "reachability-pulse"]);
   assert.ok(result.report.fits);
   assert.ok(result.report.initiallyClosed && result.report.stillOpen && result.report.closes);
   assert.ok(result.report.sameSelection && result.report.singleCompact);
   assert.ok(result.report.fitHours && result.report.fitsDays);
   assert.ok(result.report.labelsFit);
   assert.ok(result.report.adaptsToContainer, JSON.stringify({width, theme, language, report:result.report}));
   assert.deepEqual(result.report.autoWindow, [Date.parse("2026-11-28T00:00:00Z"), Date.parse("2026-11-28T05:00:00Z")]);
   assert.equal(result.report.autoEnds.at(-1), "05:00");
   assert.equal(result.report.autoAfterUpdate, Date.parse("2026-11-28T06:00:00Z"));
   assert.ok(result.report.staysOpenOnSwitch && result.report.daySelectionRetained);
   assert.equal(result.report.autoTotal, result.report.dayTotal);
   assert.equal(result.report.timelineQueries, 0);
   assert.deepEqual(result.report.limits, [[0, 1380], [42, 315], [0, 1440]]);
   assert.equal(result.report.modeName, de ? "Automatisch" : "Automatic");
   assert.equal(result.report.calendar.single, 1);
   assert.equal(result.report.calendar.count, 2);
   assert.ok(result.report.calendar.aligned && !result.report.calendar.overlap, JSON.stringify({width, ...result.report.calendar}));
   assert.ok(result.report.calendar.inset.every(inset => inset >= (width > 650 ? 7 : 5)));
   assert.ok(result.report.calendar.selects);
   assert.deepEqual(result.report.personLayout, {
     sameSurface: true, ordered: true, grouped: true,
     tab: de ? "Konfiguration" : "Configuration",
     title: de ? "Konfiguration" : "Configuration",
     status: de ? "Erkennungsstatus" : "Detection status",
     single: 1, multiple: 1, editActions: 1, personTabs: 2,
   });
   assert.deepEqual(result.report.legend, { heading: de ? "Legende" : "Legend", groups: 2, sites: 2, fits: true });
   assert.deepEqual(result.report.detection, {
     startCollapsed: true, preserved: true,
     combined: ["credited", "home_zone", "work_status", "device_tracker.wifi", "device_tracker.lan", "group"],
     heading: de ? "Erkennungsverlauf" : "Detection history",
     requirements: 3, unknownSignal: [[de ? "Arbeitsstatus nicht verfügbar" : "Work status unavailable", false]], fits: true, signal: ["credited", "home_zone", "work_status"], noComputer: true,
   });
   for (const [key, resultValue] of Object.entries(result.report.profiles)) assert.equal(resultValue, true, key);
   assert.deepEqual(result.report.closeFocus, [true, true], JSON.stringify({ width, theme, language }));
   for (const appearance of result.report.closeButtons.slice(1)) {
     assert.deepEqual(appearance, result.report.closeButtons[0], JSON.stringify({ width, theme, language }));
   }
   const v = result.report.validation;
   const checked = { codes: [], visible: [["checked", de ? "Konfiguration erfolgreich geprüft." : "Configuration checked successfully.", "mdi:check-circle-outline"]] };
   assert.deepEqual(result.report.sharedComputer, [{ code: "computer_shared", severity: "warning" }]);
   for (const key of ["initial", "restored", "signalOnly", "computerOnly", "legacy", "disabled"]) assert.deepEqual(v[key], checked, key);
   assert.deepEqual(v.tracker, {
     codes: [["tracker_missing", "warning"]],
     visible: [["tracker_missing", de ? "Standort-Tracker fehlt" : "Location tracker missing", "mdi:alert-outline"]],
   });
   assert.deepEqual(v.temporary.codes, ["location", "computer", "work_status", "work_calendar"].map(key => [key + "_unavailable", "info"]));
   assert.ok(v.temporary.visible.every(row => row[2] === "mdi:information-outline"));
   assert.deepEqual(v.broken.codes, [
     ...["person", "office", "home_zone", "computer", "work_status"].map(key => [key + "_missing", "error"]),
     ["work_calendar_invalid", "error"],
   ]);
   assert.ok(v.broken.visible.every(row => row[2] === "mdi:close-circle-outline"));
   assert.deepEqual(v.unset.codes, [["computer_unset", "warning"], ["work_status_unset", "warning"]]);
   assert.ok(v.stable && v.feedbackFits && result.report.feedbackProminence);
   const progress = result.report.progress;
   assert.deepEqual(progress.config, [3600, 2100]);
   assert.deepEqual(progress.calendar, [2100]);
   assert.deepEqual(progress.detail, [3600]);
   assert.equal(progress.secondary, de ? "Erkennung läuft" : "Detection in progress");
   assert.equal(progress.detailStatus, progress.secondary);
   assert.equal(progress.unknown, de ? "Standort nicht verfügbar" : "Location unavailable");
   assert.deepEqual(progress.sites, de ? ["45 Min.", "40 Min."] : ["45 min", "40 min"]);
   assert.equal(progress.detailSites, 2);
   for (const key of ["sameHeight", "configFits", "calendarFits", "detailFits", "oneSiteCompact",
     "paused", "manual", "complete", "noRequests"]) assert.ok(progress[key], JSON.stringify({ width, theme, language, key, progress }));
   assert.equal(result.report.calendar.multi, "2026-11-16,2026-11-17");
   assert.ok(Math.abs(result.report.calendar.normalHeight - (width <= 650 ? Math.max(56, width * .14) : 44)) < 0.1);
   if (width <= 650) {
     assert.ok(result.report.calendar.centered, JSON.stringify({width, ...result.report.calendar}));
     assert.equal(result.report.calendar.heights.length, 1);
     assert.ok(result.report.calendar.heights[0] >= 56);
   } else {
     assert.deepEqual(result.report.calendar.heights, [44]);
   }
   assert.match(result.report.tappedGap, de ? /Unbekannt/ : /Unknown/);
   assert.match(result.report.keyboardDetail, de ? /Unbekannt/ : /Unknown/);
   assert.ok(Math.abs(result.report.overlap - 100 / 24) < 0.0001);
   assert.ok(result.report.markerMoves);
   assert.match(result.report.total, de ? /2 Std\. 5 Min\./ : /2 h 5 min/);
   assert.match(result.report.future, de ? /Zukünftig/ : /Future/);
   assert.ok(result.report.tinyWidth >= 1);
   assert.match(result.report.axis, /^00:00/);
   assert.match(result.report.axis, /24:00$/);
   assert.deepEqual(result.report.computers, {
     initialModes: ["entity", "auto"], initialCount: de ? "2 Entitäten" : "2 entities",
     afterRemoval: [de ? "1 Entität" : "1 entity", true, "auto"], added: "auto",
     hiddenWhenUnused: true, visibleWhenUsed: true, preservedAfterCancel: true,
     savedDevices: ["device_tracker.wifi", "device_tracker.lan"], savedMethods: ["device_tracker.wifi", "device_tracker.lan"],
     reopenedModes: ["entity", "entity"], afterSaveRemoval: [["device_tracker.lan"], ["device_tracker.lan"]],
   });
   if (width <= 650) {
     assert.deepEqual(result.overflow,[],JSON.stringify({theme,native,language}));
   }
   console.log(width, theme, language, result.report.calendar.normalHeight, result.report.calendar.heights.join("/"));
   if (native && language === "en" && (width === 390 || width === 1050)) {
     const tabs = page.locator(".person-tabs");
     const pressed = page.locator(".person-tab[aria-pressed='true']");
     const person = id => tabs.locator(`[data-calendar="calendar.${id}"]`);
     const act = button => width < 500 ? button.tap() : button.click();
     const main = tab => page.locator(`[data-tab="${tab}"]`);
     const heading = page.locator(".view-header");
     const backup = page.locator("[data-open-data-management]");
     const labels = await tabs.locator(".person-tab").allTextContents();
     const checkView = async (label, eyebrow) => {
       assert.equal(await heading.locator("h2").textContent(), label);
       assert.equal(await heading.locator(".eyebrow").textContent(), eyebrow);
       assert.deepEqual(await tabs.locator(".person-tab").allTextContents(), labels);
     };
     await checkView("Data & Export", "REPORTS & BACKUPS");
     const textEffects = control => control.evaluate(node => {
       const style = getComputedStyle(node);
       return [style.webkitTextStrokeWidth, style.textShadow];
     });
     for (const control of [heading.locator(".eyebrow"), main("export"), pressed]) {
       assert.deepEqual(await textEffects(control), ["0px", "none"]);
     }
     for (const control of [heading.locator("h2"), person("extra")]) {
       assert.deepEqual(await textEffects(control), ["0px", "none"]);
     }
     assert.equal(await page.locator("[data-export-calendar]").count(), 0);
     for (const [id, events, reportPerson] of [["extra", 1, "ZZZ"], ["test", 0, await person("test").textContent()], ["extra", 1, "ZZZ"], ["extra", 1, "ZZZ"]]) {
       await act(person(id));
       const selected = "calendar." + id;
       await page.waitForFunction(({ selected, events }) => {
         const state = window.personNavigation.exportState();
         return state.selected === selected && state.events === events;
       }, { selected, events });
       assert.deepEqual(await page.evaluate(() => window.personNavigation.exportState()), { connected: true, selected, events, reportPerson });
       assert.equal(await pressed.getAttribute("data-calendar"), selected);
       assert.equal(await backup.isVisible(), true);
     }
     await act(main("calendar"));
     await checkView("Calendar", "WORKDAYS & TRACKING");
     const avatar = page.locator(".calendar-header-avatar .profile-avatar");
     const image = page.locator(".calendar-header-avatar img");
     assert.equal(await image.getAttribute("src"), "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a66kAAAAASUVORK5CYII=");
     const size = width <= 600 ? 40 : width <= 650 ? 42 : 52;
     const bounds = await avatar.boundingBox();
     assert.deepEqual([bounds.width, bounds.height], [size, size]);
     await act(person("test"));
     assert.equal(await avatar.getAttribute("icon"), "mdi:account-circle-outline");
     await act(person("extra"));
     assert.equal(await image.count(), 1);
     assert.equal(await pressed.getAttribute("data-calendar"), "calendar.extra");
     await act(main("config"));
     await checkView("Configuration", "PEOPLE & SETTINGS");
     assert.equal(await page.locator("[data-profile-id]").count(), 1);
     assert.equal(await page.locator("[data-profile-id]").getAttribute("data-profile-id"), "calendar.extra");
     await person("test").press("Enter");
     assert.equal(await page.locator("[data-profile-id]").getAttribute("data-profile-id"), "calendar.test");
     await act(main("export"));
     assert.equal(await pressed.getAttribute("data-calendar"), "calendar.test");
     await page.evaluate(() => window.personNavigation.setCalendars(["test", "extra", "one", "two", "three", "four"]));
     assert.equal(await tabs.locator(".person-tab").count(), 6);
     assert.equal(await tabs.evaluate(node => getComputedStyle(node).overflowX === "auto" && (node.clientWidth > 500 || node.scrollWidth > node.clientWidth)), true);
     await page.evaluate(() => window.personNavigation.setCalendars(["test", "extra", "one", "two", "three", "four", "five", "six", "seven", "zzlast"]));
     assert.equal(await tabs.locator(".person-tab").count(), 10);
     const fullyVisible = id => person(id).evaluate(button => {
       const clip = button.parentElement.getBoundingClientRect();
       const rect = button.getBoundingClientRect();
       return rect.left >= clip.left - 1 && rect.right <= clip.right + 1;
     });
     const rightArrow = page.locator("[data-person-scroll='right']");
     const leftArrow = page.locator("[data-person-scroll='left']");
     const arrowsAvailable = await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches);
     assert.equal(await rightArrow.isVisible(), arrowsAvailable);
     if (arrowsAvailable) {
       const before = await tabs.evaluate(node => node.scrollLeft);
       await rightArrow.click();
       assert.ok(await tabs.evaluate(node => node.scrollLeft) > before);
       assert.equal(await leftArrow.isVisible(), true);
     }
     await act(person("zzlast"));
     for (const tab of ["calendar", "config", "export"]) {
       await act(main(tab));
       assert.equal(await pressed.getAttribute("data-calendar"), "calendar.zzlast");
       // Content height may change the available width after switching views.
       // Give the resize observer a frame to reveal the selected tab.
       await page.waitForFunction(() => {
         const tabs = document.querySelector("steuertage-panel").shadowRoot.querySelector(".person-tabs");
         const active = tabs.querySelector("[aria-pressed='true']").getBoundingClientRect();
         const bounds = tabs.getBoundingClientRect();
         return active.left >= bounds.left - 1 && active.right <= bounds.right + 1;
       });
       assert.equal(await fullyVisible("zzlast"), true);
     }
     await page.setViewportSize({ width: 320, height: 900 });
     await page.waitForFunction(() => {
       const tabs = document.querySelector("steuertage-panel").shadowRoot.querySelector(".person-tabs");
       const active = tabs.querySelector("[aria-pressed='true']").getBoundingClientRect();
       const bounds = tabs.getBoundingClientRect();
       return active.left >= bounds.left - 1 && active.right <= bounds.right + 1;
     });
     await page.evaluate(() => window.personNavigation.setCalendars(["extra"]));
     assert.equal(await tabs.count(), 0);
     assert.equal(await backup.isVisible(), true);
     await page.waitForFunction(() => window.personNavigation.exportState().selected === "calendar.extra");
     await act(main("config"));
     assert.equal(await page.locator("[data-profile-id]").getAttribute("data-profile-id"), "calendar.extra");
     await act(main("calendar"));
     assert.equal(await image.count(), 1);
     assert.equal(await tabs.count(), 0);
     await page.evaluate(() => window.personNavigation.setCalendars([]));
     assert.equal(await avatar.count(), 0);
     await act(main("config"));
     assert.equal(await page.locator("[data-profile-id]").count(), 0);
     assert.equal(await tabs.count(), 0);
     await act(main("export"));
     assert.equal(await backup.isVisible(), true);
     assert.equal(await page.locator("[data-download]").count(), 0);
   }
   await page.close();
  }
 } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
