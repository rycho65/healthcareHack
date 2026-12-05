/*
FILE DESCRIPTION
----------------
Builds the real doctor dataset.

1. Searches the NPI Registry (the US government's public list of every licensed
   provider) for doctors of each specialty in the zip codes of each institution.
2. Keeps the doctors whose practice address is one of an institution's buildings.
3. Gives each doctor the insurance list scraped for that institution
   (data/institution_insurance.json, written by scrapeInsurance.mjs).
4. Writes:
     data/doctors.json     records shaped like the Doctor schema in db.mjs, plus
                           npi and institution for traceability (the Doctor
                           schema does not store those two; seed.mjs drops them)
     data/insurances.json  the canonical insurance names used across all doctors
     data/locations.json   coordinates of every doctor location, used by
                           findDoctors.mjs to rank doctors by distance

Run: npm run build:data
*/

import { readFile, writeFile } from "node:fs/promises";
import { geocode } from "../geo.mjs";
import { INSTITUTIONS, SPECIALTIES } from "./institutions.mjs";

const DATA = new URL("../data/", import.meta.url);
const NPI_API = "https://npiregistry.cms.hhs.gov/api/";
const MAX_PER_SPECIALTY = 40;

// "550 FIRST AVENUE" and "550 1ST AVE" are the same building; make them match.
const ABBREVIATIONS = [
  [/\bWEST\b/g, "W"], [/\bEAST\b/g, "E"], [/\bSTREET\b/g, "ST"], [/\bAVENUE\b/g, "AVE"],
  [/\bFIRST\b/g, "1ST"], [/\bFT\b/g, "FORT"], [/\bWASHINGTN\b/g, "WASHINGTON"], [/[.,]/g, ""],
];
const normalizeStreet = (street) =>
  ABBREVIATIONS.reduce((text, [from, to]) => text.replace(from, to), street.toUpperCase()).replace(/\s+/g, " ").trim();

// "622 W 168TH ST" -> "622 W 168th St"; "O'BRIEN-SMITH" -> "O'Brien-Smith"
const titleCase = (text) =>
  text.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_, before, letter) => before + letter.toUpperCase());

// Purpose: fetch one page of individual providers from the NPI Registry.
// Parameters: specialty search term and a 5-digit zip code.
// Returns: an array of raw NPI Registry records.
async function searchRegistry(search, zip) {
  const query = new URLSearchParams({
    version: "2.1", enumeration_type: "NPI-1", state: "NY", postal_code: zip, taxonomy_description: search, limit: "200",
  });
  const response = await fetch(`${NPI_API}?${query}`);
  if (!response.ok) throw new Error(`NPI Registry returned HTTP ${response.status}`);
  return (await response.json()).results ?? [];
}

// Purpose: turn a raw registry record into a doctor record, or null if the
//          provider is not a physician practicing at one of our institutions.
function toDoctor(record, specialty, insuranceByInstitution) {
  const { basic, addresses = [], practiceLocations = [], taxonomies = [], number } = record;
  const credential = (basic.credential ?? "").replace(/\./g, "").toUpperCase();
  const isPhysician = /\b(MD|DO|MBBS)\b/.test(credential);
  // The registry files psychiatrists and neurologists under one "Psychiatry &
  // Neurology" heading, so drop the heading before checking the specialty.
  const primary = (taxonomies.find((taxonomy) => taxonomy.primary) ?? taxonomies[0])?.desc ?? "";
  const hasSpecialty = primary.replace("Psychiatry & Neurology, ", "").includes(specialty.search);
  if (basic.status !== "A" || !isPhysician || !hasSpecialty) return null;

  const offices = [...addresses, ...practiceLocations].filter((address) => address.address_purpose === "LOCATION");
  for (const office of offices) {
    const street = normalizeStreet(office.address_1);
    const institution = INSTITUTIONS.find(({ addresses: buildings }) => buildings.some((building) => building.test(street)));
    const insurance = insuranceByInstitution[institution?.name]?.insurance;
    if (!insurance) continue;
    return {
      npi: number,
      name: `${titleCase(`${basic.first_name} ${basic.last_name}`)}, ${credential.match(/MD|DO|MBBS/)[0]}`,
      specialty: specialty.label,
      location: `${titleCase(street)}, New York, NY ${office.postal_code.slice(0, 5)}`,
      institution: institution.name,
      insurance,
    };
  }
  return null;
}

async function main() {
  const insuranceByInstitution = JSON.parse(await readFile(new URL("institution_insurance.json", DATA), "utf8"));
  const zips = [...new Set(INSTITUTIONS.flatMap((institution) => institution.zips))];
  const doctorsByNpi = new Map();

  for (const specialty of SPECIALTIES) {
    const pages = await Promise.all(zips.map((zip) => searchRegistry(specialty.search, zip)));
    // Take one doctor from each zip code in turn, so that no single
    // institution fills the whole specialty.
    const longest = Math.max(...pages.map((page) => page.length));
    const records = Array.from({ length: longest }, (_, index) => pages.map((page) => page[index])).flat().filter(Boolean);
    let kept = 0;
    for (const record of records) {
      if (kept >= MAX_PER_SPECIALTY) break;
      if (doctorsByNpi.has(record.number)) continue;
      const doctor = toDoctor(record, specialty, insuranceByInstitution);
      if (!doctor) continue;
      doctorsByNpi.set(doctor.npi, doctor);
      kept += 1;
    }
    console.log(`${specialty.label}: ${kept} doctors`);
  }

  const doctors = [...doctorsByNpi.values()];
  const insurances = [...new Set(doctors.flatMap((doctor) => doctor.insurance))].sort();
  await writeFile(new URL("doctors.json", DATA), JSON.stringify(doctors, null, 2) + "\n");
  await writeFile(new URL("insurances.json", DATA), JSON.stringify(insurances, null, 2) + "\n");

  // Look up the coordinates of each distinct address. Coordinates found by an
  // earlier run are reused, and the geocoder sometimes times out, so addresses
  // still missing are tried again, a few at a time, for up to three rounds.
  const locations = [...new Set(doctors.map((doctor) => doctor.location))];
  const saved = JSON.parse(await readFile(new URL("locations.json", DATA), "utf8").catch(() => "{}"));
  const coordinatesByLocation = Object.fromEntries(locations.filter((location) => saved[location]).map((location) => [location, saved[location]]));
  for (let round = 0; round < 3; round += 1) {
    const missing = locations.filter((location) => !coordinatesByLocation[location]);
    for (let start = 0; start < missing.length; start += 5) {
      const batch = missing.slice(start, start + 5);
      const found = await Promise.all(batch.map((location) => geocode(location).catch(() => null)));
      batch.forEach((location, index) => found[index] && (coordinatesByLocation[location] = found[index]));
    }
  }
  await writeFile(new URL("locations.json", DATA), JSON.stringify(coordinatesByLocation, null, 2) + "\n");
  console.log(`Geocoded ${Object.keys(coordinatesByLocation).length} of ${locations.length} locations`);
  console.log(`Wrote ${doctors.length} doctors and ${insurances.length} insurance names to data/`);
}

await main();
