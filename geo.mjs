/*
FILE DESCRIPTION
----------------
Turns addresses into map coordinates and measures the distance between them.

FUNCTION DICTIONARY
-------------------
geocode(address)
    Purpose: look up the coordinates of a US street address.
    Parameters: address, e.g. "550 1st Ave, New York, NY 10016"
    Returns: a Promise of { lat, lng }, or null if the address is not found
    Side effects: one request to the US Census geocoder (free, no API key).

milesBetween(a, b)
    Purpose: straight-line distance between two { lat, lng } points.
    Returns: miles, as a number
*/

const GEOCODER = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";

export async function geocode(address) {
  const query = new URLSearchParams({ address, benchmark: "Public_AR_Current", format: "json" });
  // Give up after 15 seconds; the geocoder occasionally never answers.
  const response = await fetch(`${GEOCODER}?${query}`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Geocoder returned HTTP ${response.status}`);
  const match = (await response.json()).result.addressMatches[0];
  return match ? { lat: match.coordinates.y, lng: match.coordinates.x } : null;
}

// The haversine formula: distance along the Earth's surface between two points.
export function milesBetween(a, b) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const EARTH_RADIUS_MILES = 3958.8;
  const h =
    Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}
