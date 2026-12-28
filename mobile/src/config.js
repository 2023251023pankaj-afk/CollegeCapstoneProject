import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the API lives.
 *
 * The default differs per platform because "localhost" means different things:
 *   - Android emulator: the host machine is 10.0.2.2
 *   - iOS simulator:    localhost works
 *   - a real phone:     neither works - it must be your computer's LAN IP,
 *                       which is why the app lets you change this at runtime
 *                       from the sign-in screen (Server settings).
 */
const platformDefault = Platform.select({
  android: 'http://10.0.2.2:4000/api',
  ios: 'http://localhost:4000/api',
  default: 'http://localhost:4000/api',
});

export const DEFAULT_API_BASE_URL =
  Constants.expoConfig?.extra?.apiBaseUrl || platformDefault;

export const STORAGE_KEYS = {
  token: 'fyc.token',
  user: 'fyc.user',
  apiBaseUrl: 'fyc.apiBaseUrl',
  lastResults: 'fyc.lastResults',
};

export const FACTORS = [
  { key: 'cutoffSafety', label: 'Admission safety', hint: 'How comfortably your rank clears the cutoff' },
  { key: 'distance', label: 'Close to home', hint: 'Shorter travel from your home city' },
  { key: 'fees', label: 'Affordable fees', hint: 'Lower fees and better value for money' },
  { key: 'placement', label: 'Placements', hint: 'Placement rate and salary packages' },
  { key: 'environment', label: 'Campus environment', hint: 'Infrastructure, hostel, safety, activities' },
  { key: 'reputation', label: 'Ranking', hint: 'NIRF rank, NAAC grade, reputation' },
];

export const CATEGORIES = [
  { value: 'GENERAL', label: 'General' },
  { value: 'EWS', label: 'EWS' },
  { value: 'OBC', label: 'OBC-NCL' },
  { value: 'SC', label: 'SC' },
  { value: 'ST', label: 'ST' },
];

/** A category code from the data as the app writes it; OBC, SC and ST stay as they are. */
const CATEGORY_NAMES = { GENERAL: 'General', PWD: 'PwD' };
export const categoryName = (code) => CATEGORY_NAMES[code] || code;

export const GENDERS = [
  { value: 'F', label: 'Female' },
  { value: 'M', label: 'Male' },
  { value: 'O', label: 'Other' },
];

/**
 * `field: 'rank'` exams are decided by a closing rank, `field: 'score'` by a
 * merit score. CUET is the reason the distinction exists: the central
 * universities publish an allocation score out of the paper total, not a rank,
 * so asking for a rank would be asking for a number that does not exist.
 */
export const EXAMS = [
  { key: 'JEE_MAIN', label: 'JEE Main', field: 'rank', hint: 'Common Rank List (CRL), e.g. 12000' },
  { key: 'JEE_ADVANCED', label: 'JEE Advanced', field: 'rank', hint: 'For IITs only' },
  { key: 'NEET_UG', label: 'NEET UG', field: 'rank', hint: 'All India Rank, e.g. 9500' },
  { key: 'STATE_CET', label: 'State CET', field: 'rank', hint: 'Your own state’s exam, e.g. MHT CET or KCET' },
  {
    key: 'CUET_UG',
    label: 'CUET UG',
    field: 'score',
    unit: 'marks',
    max: 1000, // the total the cutoffs are published out of
    hint: 'Your best four papers, out of 1000, e.g. 720',
  },
];

/**
 * Which entrance exams are worth asking about, given the stream.
 *
 * Asking a medical aspirant for a JEE rank is noise, and noise in a form is
 * what makes people abandon it. The stream is therefore collected before the
 * ranks, and only the relevant fields are rendered.
 */
export const STREAM_EXAMS = {
  Engineering: ['JEE_MAIN', 'JEE_ADVANCED', 'STATE_CET'],
  Medical: ['NEET_UG'],
  // The remaining streams admit on a class 12 merit list or directly, so there
  // is no rank to ask for. Asking anyway is the fastest way to convince a
  // student who never sat an entrance exam that the app is not for them.
  // CUET-UG is how every central university admits - DU, BHU, JNU, AMU, Jamia,
  // TISS. It is optional: a student without it still sees the state and
  // private colleges that admit on class 12 marks.
  Commerce: ['CUET_UG'],
  Science: ['CUET_UG'],
  'Computer Applications': ['CUET_UG'],
  'Arts & Humanities': ['CUET_UG'],
  'Teacher Education': ['CUET_UG'],
};

export const COLLEGE_TYPES = ['Government', 'Private', 'Deemed'];

/**
 * The streams offered at onboarding.
 *
 * `value` is the stream name as it appears in the dataset and is what the API
 * filters on; `label` is only what the chip says. Splitting the two keeps the
 * chip row short without renaming anything downstream.
 *
 * The dataset also carries Science, Computer Applications and Teacher
 * Education colleges. They are deliberately not offered here - they stay
 * reachable through Explore - so this list is the shortlist shown at
 * onboarding, not the full set of streams the system understands.
 */
export const STREAMS = [
  { value: 'Engineering', label: 'Engineering' },
  { value: 'Medical', label: 'Medical' },
  { value: 'Commerce', label: 'Commerce' },
  { value: 'Arts & Humanities', label: 'Arts' },
];

/**
 * What a stream admits on, in the student's own words.
 *
 * Shown under the stream chips so the next step is never a surprise: a student
 * who picks Commerce should know immediately that no rank will be asked for.
 */
export const STREAM_ADMISSION_NOTE = {
  Engineering: 'Seats are allotted on your JEE or state CET rank.',
  Medical: 'Seats are allotted on your NEET UG rank.',
  Commerce: 'Class 12 marks, or a CUET score for the central universities.',
  Science: 'Class 12 marks, or a CUET score for the central universities.',
  'Computer Applications': 'Class 12 marks, a CUET score, or direct admission at many private universities.',
  'Arts & Humanities': 'Class 12 marks, or a CUET score for the central universities.',
  'Teacher Education': 'Four-year B.El.Ed and integrated ITEP courses, open straight after class 12.',
};
