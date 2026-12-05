/*
FILE DESCRIPTION
----------------
Scrapes each institution's public "insurance we accept" page and writes
data/institution_insurance.json:

    { "<institution name>": { source: "<url>", insurance: ["Aetna", ...] } }

A carrier counts as accepted when its name appears in a list item, table cell
or paragraph of the page that does not say the plan is excluded.

If a page cannot be fetched, the institution's existing entry in the JSON file
is kept, so the file can be corrected by hand and the edits survive a re-run.

Run: npm run scrape:insurance
*/

import * as cheerio from "cheerio";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { CARRIERS, INSTITUTIONS } from "./institutions.mjs";

const OUTPUT = new URL("../data/institution_insurance.json", import.meta.url);

// Phrases that mean the sentence is about a plan that is NOT accepted.
const EXCLUDED = /no longer|out-of-network|not (in|participat|accept)|does not|ended|terminat/i;

// Purpose: list the canonical carriers an insurance page says are accepted.
// Parameters: html, the page source.
// Returns: an array of carrier names from CARRIERS.
export function carriersInPage(html) {
  const $ = cheerio.load(html);
  $("script, style, nav, header, footer").remove();
  const lines = $("li, td, p")
    .map((_, element) => $(element).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((line) => line && !EXCLUDED.test(line));
  return CARRIERS.filter(({ pattern }) => lines.some((line) => pattern.test(line))).map(({ name }) => name);
}

async function main() {
  const result = JSON.parse(await readFile(OUTPUT, "utf8").catch(() => "{}"));

  for (const { name, insuranceUrl } of INSTITUTIONS) {
    try {
      const response = await fetch(insuranceUrl, { headers: { "User-Agent": "healthcare-hack data pipeline" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const insurance = carriersInPage(await response.text());
      if (insurance.length < 3) throw new Error(`only found ${insurance.length} carriers`);
      result[name] = { source: insuranceUrl, insurance };
      console.log(`${name}: ${insurance.length} carriers`);
    } catch (error) {
      console.warn(`${name}: skipped (${error.message}); keeping any existing entry`);
    }
  }

  await mkdir(new URL("../data/", import.meta.url), { recursive: true });
  await writeFile(OUTPUT, JSON.stringify(result, null, 2) + "\n");
}

await main();
