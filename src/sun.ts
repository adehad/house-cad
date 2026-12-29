export const LATITUDE = 16.05;
/** Bearing from Tarim to Mecca, clockwise from north. */
export const QIBLA = 303;

export type Sun = { elevation: number; azimuth: number };

const RAD = Math.PI / 180;

/** Sun position in degrees for a day of the year and solar time in hours. Azimuth is clockwise from north. */
export function sunAt(day: number, hour: number): Sun {
  const declination = 23.44 * RAD * Math.sin((2 * Math.PI * (284 + day)) / 365);
  const angle = (hour - 12) * 15 * RAD;
  const latitude = LATITUDE * RAD;
  const up =
    Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(angle);
  const east = -Math.cos(declination) * Math.sin(angle);
  const north =
    Math.cos(latitude) * Math.sin(declination) - Math.sin(latitude) * Math.cos(declination) * Math.cos(angle);
  return {
    elevation: Math.asin(up) / RAD,
    azimuth: (Math.atan2(east, north) / RAD + 360) % 360,
  };
}
