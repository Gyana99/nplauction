/** Fixed option lists used by the registration form and the player directory filters. */

export const PLAYER_TYPES = ['Batsman', 'Bowler', 'All-Rounder', 'Wicket Keeper'] as const;

export const BATTING_STYLES = ['Right Handed', 'Left Handed'] as const;

export const BOWLING_STYLES = [
  'Right Arm Fast',
  'Left Arm Fast',
  'Right Arm Medium',
  'Left Arm Medium',
  'Right Arm Spin',
  'Left Arm Spin',
  'Not Applicable',
] as const;

export const GENDERS = ['Male', 'Female', 'Other'] as const;

/** Defaults agreed with the user; easy to change. */
export const PLAYER_CATEGORIES = ['Senior', 'U-19', 'Icon'] as const;
export const AVAILABILITY = ['Full Season', 'Weekends Only', 'Partial'] as const;

export const PLAYING_POSITIONS = [
  'Opening Batter',
  'Top Order',
  'Middle Order',
  'Finisher',
  'Opening Bowler',
  'Death Bowler',
  'Spin Bowler',
  'Wicket Keeper',
] as const;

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

/** CSS modifier for a player type badge, e.g. 'All-Rounder' -> 'all-rounder'. */
export function roleClass(type: string | null | undefined): string {
  return (type ?? '').toLowerCase().replace(/\s+/g, '-');
}
