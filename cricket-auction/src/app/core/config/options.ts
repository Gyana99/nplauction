/** Fixed option lists used by the registration form and the player directory filters. */

export const PLAYER_TYPES = ['Batsman', 'Bowler', 'All-Rounder', 'Wicketkeeper-Batsman'] as const;
export type PlayerType = (typeof PLAYER_TYPES)[number];

export const BATTING_STYLES = ['Right-Hand Bat', 'Left-Hand Bat'] as const;

export const BOWLING_STYLES = [
  'Right-Arm Fast',
  'Right-Arm Fast Medium',
  'Right-Arm Medium Fast',
  'Right-Arm Medium',
  'Left-Arm Fast',
  'Left-Arm Fast Medium',
  'Left-Arm Medium Fast',
  'Left-Arm Medium',
  'Right-Arm Off Spin',
  'Right-Arm Leg Spin',
  'Left-Arm Orthodox Spin',
  'Left-Arm Wrist Spin',
] as const;

/** Which player types bat / bowl. The server applies the same rules. */
export const BATTING_TYPES: readonly string[] = ['Batsman', 'All-Rounder', 'Wicketkeeper-Batsman'];
export const BOWLING_TYPES: readonly string[] = ['Bowler', 'All-Rounder'];
export const showsBatting = (type: string | null | undefined): boolean => BATTING_TYPES.includes(type ?? '');
export const showsBowling = (type: string | null | undefined): boolean => BOWLING_TYPES.includes(type ?? '');

export const GENDERS = ['Male', 'Female', 'Other'] as const;

export const AGE_FILTERS = [
  { label: 'All ages', min: 0, max: 200 },
  { label: 'Under 19', min: 0, max: 18 },
  { label: '19 – 25', min: 19, max: 25 },
  { label: '26 – 35', min: 26, max: 35 },
  { label: '36+', min: 36, max: 200 },
] as const;

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
] as const;

/** CSS modifier for a player type badge, e.g. 'All-Rounder' -> 'all-rounder'. Older 'Wicket Keeper' rows share the wicketkeeper style. */
export function roleClass(type: string | null | undefined): string {
  const t = (type ?? '').toLowerCase();
  return t.startsWith('wicket') ? 'wicket-keeper' : t.replace(/\s+/g, '-');
}
