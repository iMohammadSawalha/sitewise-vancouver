"""Fetch 2021 Census Profile measures for every dissemination area in data/raw/census.geojson.

Uses the Statistics Canada SDMX API (dataflow STC_CP DF_DA) and writes one wide CSV,
data/raw/extra/census-profile-2021-da.csv, keyed by DAUID so it joins to census.geojson.
Statistics Canada Open Licence: https://www.statcan.gc.ca/en/reference/licence
"""
import csv
import io
import json
import time
import urllib.request
from pathlib import Path

API = 'https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/data/STC_CP,DF_DA/'
OUT = Path('data/raw/extra/census-profile-2021-da.csv')

# Census Profile characteristic code -> column name
MEASURES = {
    1: 'population', 6: 'density_km2', 4: 'dwellings', 5: 'dwellings_occupied',
    8: 'age_total', 9: 'age_0_14', 13: 'age_15_64', 14: 'age_15_19', 15: 'age_20_24',
    16: 'age_25_29', 17: 'age_30_34', 24: 'age_65_plus', 39: 'average_age', 40: 'median_age',
    41: 'dwelling_type_total', 42: 'single_detached', 43: 'semi_detached', 44: 'row_house',
    45: 'duplex_apartment', 46: 'apartment_under_5_storeys', 47: 'apartment_5_plus_storeys',
    50: 'households', 51: 'households_1_person', 56: 'average_household_size',
    113: 'median_income_recipients', 229: 'median_household_income',
    331: 'low_income_lim_at_pct',
    1400: 'tenure_total', 1401: 'owners', 1402: 'renters',
    1670: 'visible_minority', 1683: 'not_visible_minority',
    2014: 'education_25_64_total', 2024: 'bachelor_or_higher_25_64',
    2223: 'labour_total', 2224: 'labour_force', 2225: 'employed',
    2228: 'participation_rate', 2229: 'employment_rate', 2230: 'unemployment_rate',
    2603: 'commute_total', 2604: 'commute_car', 2607: 'commute_transit',
    2608: 'commute_walk', 2609: 'commute_bicycle', 2610: 'commute_other',
    2611: 'commute_duration_total', 2612: 'commute_under_15_min',
}


def get(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0',
                                                   'Accept': 'application/vnd.sdmx.data+csv;version=1.0.0'})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                return response.read().decode('utf-8-sig')
        except Exception as error:  # noqa: BLE001 - retry transient API errors
            if attempt == 4:
                raise
            print('retry', error)
            time.sleep(5 * (attempt + 1))


def main():
    features = json.loads(Path('data/raw/census.geojson').read_text())['features']
    dauids = sorted({str(f['properties']['DAUID']) for f in features})
    rows = {d: {'dauid': d} for d in dauids}
    chars = '+'.join(str(c) for c in MEASURES)
    for start in range(0, len(dauids), 60):
        batch = dauids[start:start + 60]
        areas = '+'.join('2021S0512' + d for d in batch)
        text = get(f'{API}A5.{areas}.1.{chars}.1')
        for record in csv.DictReader(io.StringIO(text)):
            dauid = record['ALT_GEO_CODE']
            column = MEASURES.get(int(record['CHARACTERISTIC']))
            if dauid in rows and column and record['OBS_VALUE'] != '':
                rows[dauid][column] = record['OBS_VALUE']
        print(f'{min(start + 60, len(dauids))}/{len(dauids)}')
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open('w', newline='') as handle:
        writer = csv.DictWriter(handle, ['dauid', *MEASURES.values()])
        writer.writeheader()
        writer.writerows(rows.values())
    print('wrote', OUT, len(rows))


if __name__ == '__main__':
    main()
