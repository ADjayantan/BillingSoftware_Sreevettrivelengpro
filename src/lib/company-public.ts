const email = 'srevettrivelenggpro@gmail.com';
const contact = '<a href="mailto:' + email + '">' + email + '</a>';
const company = 'Sre Vettrivel Engineering Products';
const access = '<a href="https://myaccount.google.com/connections">Google Account connections</a>';
const pages = {
  about: {
    label: 'Overview', title: 'Billing and dispatch for the workshop.',
    intro: 'StudFlow Company Drive helps the team at Sre Vettrivel Engineering Products in Coimbatore prepare invoices, track dispatches and keep a copy of the books in Google Drive.',
    sections: [
      ['Billing', 'Staff record orders, prepare delivery challans and issue invoices. Receipts update the amount due. Only authorised staff can sign in.'],
      ['Google Drive backup', 'The owner connects a company Google account so StudFlow can save invoice and challan PDFs, monthly Excel workbooks and weekly database archives in Company_Billing_Vault. Staff can use those copies for accounts and recovery.'],
      ['Your control', 'Google sign-in identifies the connected email. Drive access is limited to files StudFlow creates or that you specifically open or share with the app. You can disconnect Drive from Company settings.']
    ]
  },
  privacy: {
    label: 'Privacy policy', title: 'How StudFlow handles data',
    intro: 'This policy covers StudFlow Company Drive, the internal billing service operated by Sre Vettrivel Engineering Products, Coimbatore, India. Effective 13 December 2026.',
    sections: [
      ['Data we use', 'We use the connected Google account email to show the owner where backups go. We use Google authorisation tokens, file and folder identifiers, links and metadata to find, create and update the company vault. The drive.file permission covers files created by StudFlow or explicitly made available to it. We do not request mailbox access or access to your entire Drive.'],
      ['What goes into Drive', 'Staff enter company, customer and supplier details, orders, invoices, deliveries, tax information, payments and expenses. Copies may include contact and bank details. StudFlow writes PDFs, monthly Excel books and weekly ZIP archives to the connected Drive for accounting and recovery.'],
      ['Storage and access', 'Authorised staff use StudFlow through authenticated accounts. Vercel hosts the app, Supabase stores business records and Google Drive stores backups. Connections use HTTPS. The app encrypts the stored Google refresh token. Drive sharing is controlled by the account owner. The configured Telegram alert chat may receive backup status, file name, file identifier, size and record counts.'],
      ['Limits on use', 'We use Google data only to provide and maintain this integration. We do not sell it, use it for advertising or train general AI models on it. We share data only with service providers as necessary for these functions or when required by law. Our use and transfer of Google API data follows the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including Limited Use requirements.'],
      ['Retention and deletion', 'We retain connection information while Drive is linked. The owner can disconnect in Company settings and revoke access in ' + access + '. Revocation stops access but does not erase existing Drive copies. The owner can delete those in Drive. Business records and backups are retained for accounting, recovery and applicable recordkeeping obligations. To request access, correction or deletion, email ' + contact + '. We verify authority and explain any records we must retain.']
    ]
  },
  terms: {
    label: 'Terms of service', title: 'Using StudFlow',
    intro: 'These terms apply to StudFlow Company Drive, operated by Sre Vettrivel Engineering Products in Coimbatore, India. Effective 13 December 2026.',
    sections: [
      ['Who may use it', 'StudFlow is for authorised company staff and the owner. Use it only for approved business operations. Keep sign-in details private and report unexpected access promptly.'],
      ['Business records', 'Enter only information you are authorised to process. Check quantities, rates, customer details, tax amounts and document numbers before issuing a bill or challan. The company is responsible for its records and filing decisions.'],
      ['Connecting Google Drive', 'Only the authorised owner should link a Google account. Connecting permits StudFlow to maintain billing files and backup archives in that account. Keep the vault private and review who can access it. Google’s own terms apply to Google services.'],
      ['Availability and recovery', 'Network outages, storage limits and revoked permissions can interrupt backups. Check backup alerts and retain independent copies of important records. Disconnecting Drive does not move or delete earlier copies.'],
      ['Ending access and changes', 'Stop using the service when your authorisation ends. The owner can disconnect Drive in Company settings. We will post revised terms here with an updated effective date. Questions or problems can be sent to ' + contact + '.']
    ]
  }
} as const;

export function publicPage(key: keyof typeof pages) {
  const page = pages[key];
  const links = Object.entries(pages).map(([slug, item]) =>
    `<a href="/${slug}" ${slug === key ? 'aria-current="page"' : ''}>${item.label}</a>`).join('');
  const sections = page.sections.map(([heading, copy], i) =>
    `<section><span>0${i + 1}</span><div><h2>${heading}</h2><p>${copy}</p></div></section>`).join('');
  return new Response(`<!doctype html><html lang="en-IN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${page.label} | StudFlow Company Drive</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#142e39;background:#faf9f4;font:17px/1.65 system-ui,sans-serif;border-top:5px solid #086856}
header,main,footer{width:min(92%,940px);margin:auto}header,footer,nav{display:flex;align-items:center;gap:18px;flex-wrap:wrap}header,footer{justify-content:space-between;padding:24px 0}header{border-bottom:1px solid #b8c8bf}a{color:#086451;text-underline-offset:4px;overflow-wrap:anywhere}nav a{font-size:14px;font-weight:600;text-decoration:none}nav a:hover,[aria-current]{text-decoration:underline}.brand{display:flex;gap:10px;align-items:center;color:inherit;font-weight:760;text-decoration:none}.brand b{background:#075e50;color:white;padding:3px 10px;border-radius:5px}
article{padding:clamp(36px,7vw,80px) 0 46px}small,span{font:700 13px monospace;color:#086451;letter-spacing:.1em}h1{font-size:clamp(36px,6vw,68px);line-height:1.07;letter-spacing:-.045em;max-width:760px;margin:16px 0 24px}p{margin:0;color:#394e54;max-width:720px}article p{font-size:clamp(18px,2vw,21px)}.action{display:inline-block;background:#075e50;color:white;text-decoration:none;font-weight:650;padding:11px 20px;border-radius:5px;margin-top:26px}
section{display:grid;grid-template-columns:10% 1fr;border-top:1px solid #b8c8bf;padding:28px 0}span{padding-top:8px}h2{font-size:22px;margin:0 0 8px}footer{border-top:2px solid #075e50;font-size:14px;padding-bottom:48px}footer nav{width:100%}@media(max-width:540px){nav{gap:12px}nav a{font-size:13px}body{font-size:16px}section{grid-template-columns:34px 1fr}}
</style></head><body><header><a href="/about" class="brand"><b>S</b>StudFlow Company Drive</a><nav>${links}</nav></header>
<main><article><small>${key==='about'?'COIMBATORE &nbsp; / &nbsp; COMPANY SOFTWARE':'STUDFLOW COMPANY DRIVE'}</small><h1>${page.title}</h1><p>${page.intro}</p>${key==='about'?'<a class="action" href="/login">Staff sign in &nbsp; →</a>':''}</article>${sections}</main>
<footer><strong>${company}</strong>${contact}<nav>${links}</nav></footer></body></html>`, {headers: {'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
}
