/** Reads and checks an official polling station list. Pure functions. */

export interface ListedStation {
  code: string;
  name: string;
  ward: string;
  constituency: string;
  county: string;
  registeredVoters: number;
}

const LIST_COLUMNS = ['code', 'name', 'ward', 'constituency', 'county', 'registered_voters'];
const TOTAL_COLUMNS = ['area', 'stations', 'voters'];

/** Comma-separated text with optional double quotes, as spreadsheets save it. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
    cell = '';
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') cell += input[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (quoted) throw new Error('The file ends inside a quoted value');
  endRow();
  return rows;
}

function records(text: string, columns: string[], file: string): { line: string; get: (column: string) => string }[] {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((h) => h.trim().toLowerCase());
  const missing = columns.filter((c) => !names.includes(c));
  if (missing.length) throw new Error(`The ${file} has no column named ${missing.join(', ')}`);
  return rows.map((cells, i) => {
    // Shifted cells are the usual damage when a PDF is converted.
    if (cells.length !== names.length) throw new Error(`The ${file}, row ${i + 2}: ${cells.length} values under ${names.length} headings`);
    return { line: `row ${i + 2}`, get: (c) => cells[names.indexOf(c)].replace(/\s+/g, ' ').trim() };
  });
}

/** "all" for the country; 3, 6 or 10 digits for a county, constituency or ward. */
const inArea = (code: string, area: string) => area === 'all' || code.startsWith(area);

/**
 * Compares a station list with separately published totals. Returns the
 * stations, or every problem found: a list with any problem must not be used.
 */
export function checkList(listCsv: string, totalsCsv: string): { stations: ListedStation[]; problems: string[] } {
  const problems: string[] = [];
  const stations: ListedStation[] = [];
  const seen = new Set<string>();
  const places = new Map<string, string>();

  for (const { line, get } of records(listCsv, LIST_COLUMNS, 'station list')) {
    const code = get('code');
    if (!/^\d{15}$/.test(code)) {
      problems.push(`${line}: "${code}" is not a 15-digit code (spreadsheets drop leading zeros: keep the column as text)`);
      continue;
    }
    if (seen.has(code)) problems.push(`${line}: ${code} is listed twice`);
    seen.add(code);

    const voters = get('registered_voters').replace(/,/g, '');
    if (!/^\d{1,6}$/.test(voters)) problems.push(`${line}: "${voters}" is not a number of voters`);
    for (const column of ['name', 'ward', 'constituency', 'county']) {
      if (!get(column)) problems.push(`${line}: the ${column} is empty`);
    }
    for (const [column, digits] of [['county', 3], ['constituency', 6], ['ward', 10]] as const) {
      const area = code.slice(0, digits);
      const known = places.get(area);
      if (known === undefined) places.set(area, get(column));
      else if (known.toLowerCase() !== get(column).toLowerCase()) {
        problems.push(`${line}: ${column} ${area} is "${get(column)}" here but "${known}" earlier`);
      }
    }
    stations.push({
      code,
      name: get('name'),
      ward: get('ward'),
      constituency: get('constituency'),
      county: get('county'),
      registeredVoters: Number(voters),
    });
  }

  const checked = new Set<string>();
  for (const { line, get } of records(totalsCsv, TOTAL_COLUMNS, 'totals file')) {
    const area = get('area').toLowerCase();
    if (!/^(all|\d{3}|\d{6}|\d{10})$/.test(area)) {
      problems.push(`totals ${line}: "${area}" is not "all" or a county, constituency or ward code`);
      continue;
    }
    if (checked.has(area)) problems.push(`totals ${line}: ${area} is listed twice`);
    checked.add(area);
    const inside = stations.filter((s) => inArea(s.code, area));
    const found = { stations: inside.length, voters: inside.reduce((sum, s) => sum + s.registeredVoters, 0) };
    for (const column of ['stations', 'voters'] as const) {
      const official = get(column).replace(/,/g, '');
      // An area's station count may be left blank. The country needs both.
      if (!official && column === 'stations' && area !== 'all') continue;
      if (!/^\d+$/.test(official)) problems.push(`totals ${line}: "${official}" is not a number of ${column}`);
      else if (Number(official) !== found[column]) {
        problems.push(`${area === 'all' ? 'Whole list' : `Area ${area}`}: ${found[column]} ${column} in the list, ${official} in the official totals`);
      }
    }
  }
  if (!stations.length) problems.push('The station list is empty');
  if (!checked.has('all')) problems.push('The totals file has no "all" row');
  for (const county of new Set(stations.map((s) => s.code.slice(0, 3)))) {
    if (!checked.has(county)) problems.push(`The totals file has no row for county ${county}`);
  }
  return { stations: withStreams(stations), problems };
}

/** Streams at one centre share a name, so the name shown says which is which. */
function withStreams(stations: ListedStation[]): ListedStation[] {
  const streams = new Map<string, number>();
  for (const s of stations) streams.set(s.code.slice(0, 13), (streams.get(s.code.slice(0, 13)) ?? 0) + 1);
  return stations.map((s) => (streams.get(s.code.slice(0, 13))! > 1 ? { ...s, name: `${s.name}, stream ${Number(s.code.slice(13))}` } : s));
}
