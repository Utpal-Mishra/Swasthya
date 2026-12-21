/* Swasthya connected briefing: groups official items into story threads.
   Pure functions with no DOM access, so the same code runs in the browser
   (window.SwasthyaBriefing) and in Node tests (require('./briefing.js')).

   A thread is every connected-feed item about one topic (Ebola, mpox,
   respiratory viruses...). Threads are ranked by how close they reach to
   the user: local, Ireland, Europe, then the rest of the world. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SwasthyaBriefing = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY_MS = 86400000;
  const HSE = 'https://www2.hse.ie/';
  const TRAVEL = 'https://www.ireland.ie/en/dfa/overseas-travel/advice/';

  // Order matters: the first match wins, so specific topics come before broad ones.
  // "here" is conservative context for Ireland; it never claims local spread.
  const TOPICS = [
    {
      id: 'mers',
      label: 'MERS coronavirus',
      re: /\bmers\b|middle east respiratory/i,
      here: 'MERS is acquired in or near affected regions. It is relevant to you mainly if you are travelling there.',
      link: TRAVEL,
      linkLabel: 'DFA travel advice',
    },
    {
      id: 'avian-flu',
      label: 'Avian influenza',
      re: /h5n\d|avian|bird flu|influenza a\(h5/i,
      here: 'Human cases of avian flu are rare. Avoid touching sick or dead wild birds and report them to the local authority.',
      link: HSE,
      linkLabel: 'HSE advice',
    },
    {
      id: 'ebola',
      label: 'Ebola and viral haemorrhagic fevers',
      re: /ebola|marburg|bundibugyo|haemorrhagic|hemorrhagic|lassa/i,
      here: 'Relevant to people travelling to, or arriving from, the affected countries. No HPSC item in the connected feeds links it to Ireland.',
      link: TRAVEL,
      linkLabel: 'DFA travel advice',
    },
    {
      id: 'mpox-sti',
      label: 'Mpox, HIV and STIs',
      re: /mpox|monkeypox|\bhiv\b|\bsti\b|sexually transmitted|syphilis|gonorr/i,
      here: 'Free, confidential testing and mpox vaccination are available through HSE sexual health services.',
      link: 'https://www.sexualwellbeing.ie/',
      linkLabel: 'HSE sexual wellbeing',
    },
    {
      id: 'vector-travel',
      label: 'Travel and mosquito-borne diseases',
      re: /chikungunya|dengue|zika|yellow fever|nipah|west nile|malaria|oropouche/i,
      here: 'These spread where the right mosquitoes or animal hosts live, not in Ireland. Check vaccines and bite prevention before travel.',
      link: TRAVEL,
      linkLabel: 'DFA travel advice',
    },
    {
      id: 'polio-measles',
      label: 'Vaccine-preventable diseases',
      re: /polio|measles|diphtheria|pertussis|whooping/i,
      here: 'Vaccination is the main protection. Check that you and your family are up to date before travel.',
      link: HSE,
      linkLabel: 'HSE vaccines',
    },
    {
      id: 'amr',
      label: 'Antibiotic resistance',
      re: /antimicrobial|antibiotic|carbapenem|\bcpe\b|aureus|mrsa|resistan/i,
      here: 'Resistance grows when antibiotics are overused. Take them only when prescribed and finish the course as directed.',
      link: HSE,
      linkLabel: 'HSE advice',
    },
    {
      id: 'environment',
      label: 'Environmental health',
      re: /environmental incident|legionell|drinking water|boil water|vtec|e\. ?coli|cryptospor/i,
      here: 'Local authorities and Uisce Éireann publish boil-water and water-quality notices for specific supplies.',
      link: 'https://www.water.ie/',
      linkLabel: 'Uisce Éireann',
    },
    {
      id: 'respiratory',
      label: 'Respiratory viruses (flu, COVID-19, RSV)',
      re: /respirat|\bsari\b|influenza|\bflu\b|\brsv\b|covid|sars-cov-2/i,
      here: 'Winter respiratory viruses circulate across Ireland. HSE advice covers vaccination and staying home when unwell.',
      link: HSE,
      linkLabel: 'HSE advice',
    },
  ];
  const OTHER = {
    id: 'other',
    label: 'Other public-health reports',
    re: /.^/,
    here: 'General surveillance reporting.',
    link: HSE,
    linkLabel: 'HSE',
  };

  const EUROPE = new Set(
    'AT BE BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE CH GB UK AL BA ME MK RS MD UA'.split(' '),
  );
  const SCOPES = ['local', 'ireland', 'europe', 'world'];
  const SCOPE_LABEL = { local: 'Near you', ireland: 'Ireland', europe: 'Europe', world: 'World' };
  const IMPORTANCE = { critical: 3, high: 2, moderate: 1, info: 0, low: 0 };

  function topicFor(item) {
    const text = `${item && item.title ? item.title : ''} ${item && item.summary ? item.summary : ''}`;
    const title = String((item && item.title) || '');
    // Prefer a match on the title; fall back to the summary.
    return TOPICS.find((t) => t.re.test(title)) || TOPICS.find((t) => t.re.test(text)) || OTHER;
  }

  /** How close an item reaches: local, ireland, europe or world. localMatch is supplied by the caller. */
  function scopeFor(item, localMatch = false) {
    if (localMatch) return 'local';
    const countries = (item && item.countries) || [];
    const regions = (item && item.regions) || [];
    if (countries.includes('IE')) return 'ireland';
    // An EU/EEA risk assessment about an outbreak elsewhere still describes that place, not Europe.
    if (countries.some((c) => EUROPE.has(c)) || (regions.includes('EU_EEA') && !countries.length)) return 'europe';
    return 'world';
  }

  function itemDate(item) {
    return (item && (item.sample_date || item.published_at)) || null;
  }

  function ageDays(value, now) {
    const d = value ? new Date(value) : null;
    if (!d || Number.isNaN(d.getTime())) return Infinity;
    return Math.max(0, (now.getTime() - d.getTime()) / DAY_MS);
  }

  /**
   * Group items into topic threads.
   * opts.isCurrent(item) -> boolean, opts.isLocal(item) -> boolean, opts.now -> Date
   * Returns threads sorted best first.
   */
  function buildThreads(items, opts = {}) {
    const now = opts.now || new Date();
    const isCurrent = opts.isCurrent || (() => true);
    const isLocal = opts.isLocal || (() => false);
    const groups = new Map();
    for (const item of items || []) {
      if (!item || !item.title) continue;
      const topic = topicFor(item);
      if (!groups.has(topic.id)) groups.set(topic.id, { topic, items: [] });
      groups.get(topic.id).items.push({
        item,
        scope: scopeFor(item, isLocal(item)),
        current: Boolean(isCurrent(item)),
        date: itemDate(item),
      });
    }
    const threads = [];
    for (const { topic, items: entries } of groups.values()) {
      entries.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const current = entries.filter((e) => e.current);
      const lead = current[0] || entries[0];
      const scope = SCOPES.find((s) => entries.some((e) => e.scope === s && e.current)) || lead.scope;
      const sources = [...new Set(entries.map((e) => e.item.source).filter(Boolean))];
      const countries = [...new Set(entries.flatMap((e) => e.item.countries || []))];
      const importance = Math.max(...entries.map((e) => IMPORTANCE[e.item.importance] ?? 0));
      const latestAge = ageDays(lead.date, now);
      const connections = [];
      const irish = entries.find((e) => e.scope === 'ireland' && e.item.source_kind !== 'wastewater_surveillance');
      const local = entries.find((e) => e.scope === 'local');
      const euro = entries.find((e) => (e.item.regions || []).includes('EU_EEA'));
      if (local && local.item !== lead.item) connections.push({ kind: 'local', entry: local });
      if (irish && irish.item !== lead.item) connections.push({ kind: 'ireland', entry: irish });
      if (euro && euro.item !== lead.item) connections.push({ kind: 'europe', entry: euro });
      threads.push({
        id: topic.id,
        topic,
        lead,
        entries,
        scope,
        sources,
        countries,
        importance,
        current: current.length > 0,
        updates: entries.length,
        latestAge,
        spanDays: entries.length > 1 ? Math.round(ageDays(entries[entries.length - 1].date, now) - latestAge) : 0,
        connections,
      });
    }
    return threads.sort((a, b) => threadScore(b) - threadScore(a));
  }

  /** Higher is more relevant: current first, then closeness, importance and recency. */
  function threadScore(t) {
    const closeness = { local: 4, ireland: 3, europe: 2, world: 1 }[t.scope] || 0;
    const recency = t.latestAge <= 3 ? 3 : t.latestAge <= 7 ? 2 : t.latestAge <= 21 ? 1 : 0;
    const other = t.topic.id === 'other' ? -3 : 0;
    return (t.current ? 100 : 0) + closeness * 2 + t.importance * 2 + recency + Math.min(t.updates, 4) * 0.5 + other;
  }

  return { TOPICS, SCOPES, SCOPE_LABEL, topicFor, scopeFor, buildThreads, threadScore };
});
