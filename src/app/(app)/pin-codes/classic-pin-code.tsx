'use client';

import { useRouter } from 'next/navigation';
import { Directory } from '@/components/classic/directory';
import { GST_STATES } from '@/lib/india';
import { blankPinCode, isBlankPin, pinBody, pinFromRow, pinProblem, pinStateCode, unchangedPin, PIN_SAY, type PinCodeForm } from '@/lib/pin-code-form';
import type { PinCode } from '@/lib/schemas/masters';

export default function ClassicPinCode() {
  const router = useRouter();
  return <Directory<PinCode, PinCodeForm> title="Pin Code Master" path="/api/pin-codes" blank={blankPinCode} empty={isBlankPin}
    from={pinFromRow} same={unchangedPin} problem={pinProblem} body={pinBody} words={PIN_SAY}
    columns={['PIN Code', 'Post Office', 'Taluk', 'District', 'State']}
    cells={(p) => [p.pincode, p.post_office, p.taluk, p.district, GST_STATES[p.state_code] ?? p.state_code]}
    lookup={(form) => ({
      code: form.pincode,
      onlyCode: form.state === (pinStateCode(form.pincode) ?? '33') && isBlankPin({ ...form, pincode: '', state: '33' }),
    })}
    match={(row, query) => row.pincode === query.trim()}
    print={() => router.push('/reports/pin-code')} exit={() => router.push('/home')}
    fields={(form, change, locked) => <>
      <label className="clabel" htmlFor="pin">PIN Code</label>
      <input id="pin" className="cfield" autoFocus data-box="pincode" disabled={locked} inputMode="numeric" maxLength={6} value={form.pincode}
        onChange={(event) => {
          const pincode = event.target.value;
          change(/^\d{6}$/.test(pincode) ? { pincode, state: pinStateCode(pincode) } : { pincode });
        }} />
      {([['postOffice', 'Post Office'], ['taluk', 'Taluk'], ['district', 'District']] as const).map(([box, label]) =>
        <div className="contents" key={box}>
          <label className="clabel" htmlFor={box}>{label}</label>
          <input id={box} className="cfield uppercase" data-box={box} disabled={locked} maxLength={60} value={form[box]} onChange={(e) => change({ [box]: e.target.value })} />
        </div>)}
      <label className="clabel" htmlFor="pin-state">State</label>
      <select id="pin-state" data-box="state" data-last className="cfield" disabled={locked} value={form.state} onChange={(e) => change({ state: e.target.value })}>
        {Object.entries(GST_STATES).map(([state, name]) => <option key={state} value={state}>{state} · {name}</option>)}
      </select>
      <span className="col-span-2">Check the suggested state before saving.</span>
    </>} />;
}
