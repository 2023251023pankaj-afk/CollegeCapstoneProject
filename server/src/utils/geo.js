'use strict';

const EARTH_RADIUS_KM = 6371.0088;

const toRadians = (degrees) => (degrees * Math.PI) / 180;

/**
 * Great-circle distance in kilometres. Mirrors the Python implementation in
 * ml-service/app/features.py so the API and the recommender always agree on
 * how far a campus is from home.
 */
function haversineKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((value) => typeof value !== 'number' || Number.isNaN(value))) {
    return null;
  }
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const deltaPhi = phi2 - phi1;
  const deltaLambda = toRadians(lon2 - lon1);

  const a =
    Math.sin(deltaPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

function distanceFromHome(home, location) {
  if (!home || !location) return null;
  return haversineKm(home.lat, home.lon, location.lat, location.lon);
}

module.exports = { haversineKm, distanceFromHome, EARTH_RADIUS_KM };
