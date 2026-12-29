/**
 * LessonCloud Pioneers: the early-access programme for teachers. Shared by the browser and the API.
 *
 * - The teaching profile ("Pioneer Passport") lives in `teacher_profiles`. Its basics are required
 *   to apply; finishing the rest earns PASSPORT_REWARD credits once.
 * - Anyone with the basics answered and at least one lesson public on Discover may apply. The
 *   platform team approves in the admin app; approval gives PIONEER_WELCOME credits and, on the
 *   Free plan, Plus for PIONEER_PLUS_DAYS days.
 * - An approved Pioneer with no activity for PIONEER_FLAG_DAYS is flagged and reminded; still
 *   inactive PIONEER_REMOVE_DAYS later, their status is removed.
 */
import { z } from 'zod';

export { WORKSHOP_REWARD } from '../../../packages/types/src/academy';
export const PIONEER_WELCOME = 30_000;
export const PIONEER_PLUS_DAYS = 60;
export const PASSPORT_REWARD = 5_000;
export const PIONEER_FLAG_DAYS = 30;
export const PIONEER_REMOVE_DAYS = 21;

type Option<T extends string = string> = { value: T; label: string };
const options = <T extends string>(list: readonly (readonly [T, string])[]): Option<T>[] =>
  list.map(([value, label]) => ({ value, label }));

export const ROLES = options([
  ['teacher', 'Teacher'],
  ['lecturer', 'Lecturer or professor'],
  ['head_of_department', 'Head of department'],
  ['principal', 'Principal, dean or institution leader'],
  ['tutor', 'Tutor or coaching teacher'],
  ['student', 'Student teacher or teaching assistant'],
  ['other', 'Something else'],
] as const);

/** Where someone teaches. */
export const INSTITUTIONS = options([
  ['school', 'School'],
  ['college', 'College or polytechnic'],
  ['university', 'University'],
  ['coaching', 'Coaching or tuition centre'],
  ['other', 'Somewhere else'],
] as const);

/** True when the place is a college or university, for wording and the levels shown first. */
export const isHigherEd = (institution: string | null | undefined) => institution === 'college' || institution === 'university';

export const COUNTRIES = options([
  // Where most LessonCloud teachers are, first; then English-medium and international-curriculum countries, A–Z.
  ['IN', 'India'],
  ['MY', 'Malaysia'],
  ['ID', 'Indonesia'],
  ['AF', 'Afghanistan'],
  ['AU', 'Australia'],
  ['BS', 'Bahamas'],
  ['BH', 'Bahrain'],
  ['BD', 'Bangladesh'],
  ['BB', 'Barbados'],
  ['BZ', 'Belize'],
  ['BT', 'Bhutan'],
  ['BW', 'Botswana'],
  ['BN', 'Brunei'],
  ['KH', 'Cambodia'],
  ['CM', 'Cameroon'],
  ['CA', 'Canada'],
  ['KY', 'Cayman Islands'],
  ['CN', 'China'],
  ['CY', 'Cyprus'],
  ['EG', 'Egypt'],
  ['SZ', 'Eswatini'],
  ['ET', 'Ethiopia'],
  ['FJ', 'Fiji'],
  ['FR', 'France'],
  ['GM', 'Gambia'],
  ['DE', 'Germany'],
  ['GH', 'Ghana'],
  ['GY', 'Guyana'],
  ['HK', 'Hong Kong'],
  ['IQ', 'Iraq'],
  ['IE', 'Ireland'],
  ['JM', 'Jamaica'],
  ['JP', 'Japan'],
  ['JO', 'Jordan'],
  ['KE', 'Kenya'],
  ['KW', 'Kuwait'],
  ['LB', 'Lebanon'],
  ['LS', 'Lesotho'],
  ['LR', 'Liberia'],
  ['MO', 'Macau'],
  ['MW', 'Malawi'],
  ['MV', 'Maldives'],
  ['MT', 'Malta'],
  ['MU', 'Mauritius'],
  ['MM', 'Myanmar'],
  ['NA', 'Namibia'],
  ['NP', 'Nepal'],
  ['NL', 'Netherlands'],
  ['NZ', 'New Zealand'],
  ['NG', 'Nigeria'],
  ['OM', 'Oman'],
  ['PK', 'Pakistan'],
  ['PG', 'Papua New Guinea'],
  ['PH', 'Philippines'],
  ['QA', 'Qatar'],
  ['RW', 'Rwanda'],
  ['WS', 'Samoa'],
  ['SA', 'Saudi Arabia'],
  ['SC', 'Seychelles'],
  ['SL', 'Sierra Leone'],
  ['SG', 'Singapore'],
  ['SB', 'Solomon Islands'],
  ['ZA', 'South Africa'],
  ['KR', 'South Korea'],
  ['LK', 'Sri Lanka'],
  ['TW', 'Taiwan'],
  ['TZ', 'Tanzania'],
  ['TH', 'Thailand'],
  ['TL', 'Timor-Leste'],
  ['TO', 'Tonga'],
  ['TT', 'Trinidad and Tobago'],
  ['UG', 'Uganda'],
  ['AE', 'United Arab Emirates'],
  ['GB', 'United Kingdom'],
  ['US', 'United States'],
  ['VU', 'Vanuatu'],
  ['VN', 'Vietnam'],
  ['ZM', 'Zambia'],
  ['ZW', 'Zimbabwe'],
  ['ZZ', 'Another country'],
] as const);

export const BOARDS = options([
  ['cbse', 'CBSE'],
  ['icse', 'CISCE (ICSE / ISC)'],
  ['state', 'State board'],
  ['ib', 'IB'],
  ['cambridge', 'Cambridge (IGCSE / A level)'],
  ['nios', 'NIOS'],
  ['kssm', 'KSSR / KSSM (Malaysia)'],
  ['merdeka', 'Kurikulum Merdeka (Indonesia)'],
  ['national', 'Another national curriculum'],
  ['university', 'University or college syllabus'],
  ['technical', 'Polytechnic or technical board (e.g. AICTE, state board of technical education)'],
  ['other', 'Other'],
] as const);

export const GRADES = options([
  ['pre', 'Pre-primary'],
  ...Array.from({ length: 12 }, (_, i) => [String(i + 1), `Class ${i + 1}`] as const),
  // "college" is kept for profiles saved before the levels below existed.
  ['college', 'College (any year)'],
  ['diploma', 'Diploma or polytechnic'],
  ['ug1', 'Undergraduate year 1'],
  ['ug2', 'Undergraduate year 2'],
  ['ug3', 'Undergraduate year 3'],
  ['ug4', 'Undergraduate year 4 or later'],
  ['pg', 'Postgraduate (master’s)'],
  ['phd', 'Doctoral (PhD)'],
] as const);

/** School levels and college/university levels, to show the right set first. */
export const SCHOOL_GRADES = GRADES.filter((g) => g.value === 'pre' || /^\d+$/.test(g.value));
export const HIGHER_GRADES = GRADES.filter((g) => !SCHOOL_GRADES.includes(g));

export const SUBJECTS = options([
  ['science', 'Science'],
  ['physics', 'Physics'],
  ['chemistry', 'Chemistry'],
  ['biology', 'Biology'],
  ['maths', 'Mathematics'],
  ['geography', 'Geography'],
  ['history', 'History'],
  ['civics', 'Civics / Social studies'],
  ['english', 'English'],
  ['languages', 'Other languages'],
  ['computers', 'Computer science'],
  ['evs', 'EVS'],
  ['arts', 'Art and design'],
  ['engineering', 'Engineering'],
  ['medicine', 'Medicine, nursing and health sciences'],
  ['commerce', 'Commerce, business and economics'],
  ['architecture', 'Architecture'],
  ['agriculture', 'Agriculture'],
  ['psychology', 'Psychology'],
  ['other', 'Other'],
] as const);

export const CLASS_SIZES = options([
  ['under_20', 'Under 20'],
  ['20_40', '20–40'],
  ['40_60', '40–60'],
  ['over_60', '60–100'],
  ['over_100', 'Over 100 (lecture hall)'],
] as const);

export const YEARS = options([
  ['under_2', 'Under 2 years'],
  ['2_5', '2–5 years'],
  ['5_10', '5–10 years'],
  ['10_20', '10–20 years'],
  ['over_20', 'Over 20 years'],
] as const);

export const LANGUAGES = options([
  ['en', 'English'],
  ['hi', 'Hindi'],
  ['bn', 'Bengali'],
  ['ta', 'Tamil'],
  ['te', 'Telugu'],
  ['mr', 'Marathi'],
  ['gu', 'Gujarati'],
  ['kn', 'Kannada'],
  ['ml', 'Malayalam'],
  ['ur', 'Urdu'],
  ['ms', 'Malay'],
  ['id', 'Indonesian'],
  ['other', 'Other'],
] as const);

export const DEVICES = options([
  ['projector', 'Projector or smart board'],
  ['teacher_laptop', 'My own laptop'],
  ['phones', 'Students’ phones'],
  ['tablets', 'Tablets'],
  ['lab', 'Computer lab'],
  ['none', 'None in class'],
] as const);

export const INTERNET = options([
  ['good', 'Reliable'],
  ['unreliable', 'Patchy'],
  ['none', 'None in class'],
] as const);

export const HEARD_FROM = options([
  ['colleague', 'A colleague'],
  ['school', 'My school'],
  ['social', 'Social media'],
  ['search', 'Search'],
  ['event', 'A workshop or event'],
  ['other', 'Somewhere else'],
] as const);

const pick = <T extends string>(list: Option<T>[]) => z.enum(list.map((o) => o.value) as [T, ...T[]]);
const many = <T extends string>(list: Option<T>[], max = 20) => z.array(pick(list)).max(max);
const text = (max: number) => z.string().trim().max(max);

/** The whole profile as saved. Every field is optional so it can be filled in over time. */
export const teachingProfileSchema = z
  .object({
    role: pick(ROLES).nullable().optional(),
    institution: pick(INSTITUTIONS).nullable().optional(),
    country: pick(COUNTRIES).nullable().optional(),
    region: text(120).nullable().optional(),
    city: text(120).nullable().optional(),
    school: text(200).nullable().optional(),
    board: pick(BOARDS).nullable().optional(),
    boardOther: text(120).nullable().optional(),
    grades: many(GRADES).optional(),
    subjects: many(SUBJECTS).optional(),
    classSize: pick(CLASS_SIZES).nullable().optional(),
    sections: z.number().int().min(0).max(60).nullable().optional(),
    languages: many(LANGUAGES).optional(),
    yearsTeaching: pick(YEARS).nullable().optional(),
    devices: many(DEVICES).optional(),
    internet: pick(INTERNET).nullable().optional(),
    heardFrom: pick(HEARD_FROM).nullable().optional(),
    researchOptIn: z.boolean().optional(),
  })
  .strict();
export type TeachingProfile = z.infer<typeof teachingProfileSchema>;

/** The basics needed to apply: who and where they teach, and what. */
export function basicsDone(p: TeachingProfile) {
  return !!(
    p.role &&
    p.country &&
    p.city?.trim() &&
    p.school?.trim() &&
    p.board &&
    p.grades?.length &&
    p.subjects?.length &&
    p.classSize
  );
}

/** The full Passport: the basics plus the classroom details that earn PASSPORT_REWARD. */
export function passportDone(p: TeachingProfile) {
  return (
    basicsDone(p) &&
    !!(p.region?.trim() && p.languages?.length && p.yearsTeaching && p.devices?.length && p.internet && p.heardFrom)
  );
}

export type PioneerStatus = 'none' | 'applied' | 'approved' | 'declined' | 'removed';

/** What the signed-in person sees about the programme (`GET /pioneers/me`). */
export type PioneerMe = {
  status: PioneerStatus;
  number: number | null;
  appliedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  plusUntil: string | null;
  flagged: boolean;
  profile: TeachingProfile;
  basicsDone: boolean;
  passportDone: boolean;
  passportRewarded: boolean;
  publicLessons: number;
  canApply: boolean;
};

export const applySchema = z
  .object({
    motivation: z.string().trim().min(20, 'Tell us a little more (at least 20 characters).').max(1000),
    agreedFeedback: z.literal(true, { message: 'Pioneers agree to share feedback.' }),
  })
  .strict();

export const labelOf = (list: Option[], value: string | null | undefined) =>
  list.find((o) => o.value === value)?.label ?? value ?? '';
