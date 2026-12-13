/**
 * Durga's Pin Code Master (specs/durga-masters-plan.md): pure state, checks and words (spelling
 * corrected). Feeds Party Master's address lookup. Imports only types from schemas/masters.
 */
import type { PinCode } from './schemas/masters';

export const PIN_SAY = {
  added: 'Post Office Details Added Successfully',
  modified: 'Post Office Details Modified Successfully',
  deleted: 'Post Office Details Deleted Successfully',
  notModified: 'Post Office Details Not Modified',
  exists: 'This Post Office Already Exists. Use Edit and Update Option',
  deleteAsk: 'Are you Sure Delete This Entry',
  saveAsk: 'Are you Sure To Save this Entry',
  updateAsk: 'Are you Sure To Update',
  enterPin: 'Enter 6-digit Pincode',
  enterOffice: 'Enter Post Office',
  enterTaluk: 'Enter Taluk',
  enterDistrict: 'Enter District',
  needsInternet: 'The Pin Code Master needs the internet',
  clearAsk: 'Clear this post office? It has not been saved.',
} as const;

export interface PinCodeForm {
  pincode: string;
  postOffice: string;
  taluk: string;
  district: string;
  state: string;
}

export type PinBox = keyof PinCodeForm;

export const blankPinCode = (): PinCodeForm => ({
  pincode: '',
  postOffice: '',
  taluk: '',
  district: '',
  state: '33',
});

export const pinFromRow = (row: PinCode): PinCodeForm => ({
  pincode: row.pincode,
  postOffice: row.post_office,
  taluk: row.taluk,
  district: row.district,
  state: row.state_code,
});

export const isBlankPin = (form: PinCodeForm): boolean =>
  form.pincode === '' && form.postOffice === '' && form.taluk === '' && form.district === '' && form.state === '33';

export const unchangedPin = (form: PinCodeForm, saved: PinCode): boolean =>
  form.pincode.trim() === saved.pincode &&
  cleanWords(form.postOffice) === saved.post_office &&
  cleanWords(form.taluk) === saved.taluk &&
  cleanWords(form.district) === saved.district &&
  form.state === saved.state_code;

const cleanWords = (text: string): string => text.trim().toUpperCase().replace(/\s+/g, ' ');

/** Best-effort GST state code from an Indian 6-digit PIN code prefix. */
export function pinStateCode(pincode: string): string {
  const pin = pincode.trim();
  if (pin.startsWith('605')) return '34';
  const two = Number(pin.slice(0, 2));
  if (two >= 60 && two <= 64) return '33';
  if (two >= 56 && two <= 59) return '29';
  if (two >= 67 && two <= 69) return '32';
  if (two === 50) return '36';
  if (two >= 51 && two <= 53) return '37';
  if (two >= 40 && two <= 44) return '27';
  if (two >= 36 && two <= 39) return '24';
  if (two === 11) return '07';
  if (two === 12 || two === 13) return '06';
  if (two >= 14 && two <= 16) return '03';
  if (two >= 20 && two <= 28) return '09';
  if (two >= 30 && two <= 34) return '08';
  if (two >= 45 && two <= 48) return '23';
  if (two === 49) return '22';
  if (two >= 70 && two <= 74) return '19';
  if (two >= 75 && two <= 77) return '21';
  if (two >= 80 && two <= 85) return '10';
  return '33';
}

export function pinProblem(form: PinCodeForm): { box: PinBox; say: string } | null {
  if (!/^[1-9]\d{5}$/.test(form.pincode.trim())) return { box: 'pincode', say: PIN_SAY.enterPin };
  const office = cleanWords(form.postOffice);
  if (office === '' || office.length > 60) return { box: 'postOffice', say: PIN_SAY.enterOffice };
  const taluk = cleanWords(form.taluk);
  if (taluk === '' || taluk.length > 60) return { box: 'taluk', say: PIN_SAY.enterTaluk };
  const district = cleanWords(form.district);
  if (district === '' || district.length > 60) return { box: 'district', say: PIN_SAY.enterDistrict };
  return null;
}

export const pinBody = (form: PinCodeForm) => ({
  pincode: form.pincode.trim(),
  post_office: cleanWords(form.postOffice),
  taluk: cleanWords(form.taluk),
  district: cleanWords(form.district),
  state_code: form.state,
});
