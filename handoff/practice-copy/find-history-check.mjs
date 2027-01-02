// Only against a fresh practice copy. Searches must not leak into new entries or into other Find boxes.
import { APP, goodsKit } from './goods-kit.mjs';
if (APP !== 'http://localhost:3100' || process.env.DB) throw new Error('Use the local practice copy');
const k = await goodsKit(9462, 'recent-find');
const { page, check, sleep, until, type, typeOver, tab, enter, down, mouse, picture, alt, press } = k;
const history = 'ul[aria-label="Recent and frequent searches"]';
const choices = () => page.run(`[...document.querySelectorAll('${history} [role=option]')].map(row => row.textContent)`);
const field = () => page.run('document.activeElement?.value');
const visit = async (path, selector) => {
  await page.go(APP + path, 'document.querySelector(' + JSON.stringify(selector) + ')');
  await sleep(320);
};
const find = async (path) => {
  await visit(path, '.cbtns [data-alt=f]');
  await alt('f');
  if (!await until("document.activeElement?.matches('input.cinvno-in')")) throw new Error('Find did not focus on ' + path);
};
await k.walk(async () => {
  await visit('/stud-master', '#i-code');
  const box = 'input[aria-label="Find an item"]';
  for (const term of ['Stud', 'M12', 'STUD', 'Bush']) {
    await mouse(box);
    await typeOver(term);
    await tab();
  }
  await alt('f');
  check((await choices()).join(',') === 'BushRecent,STUDFrequent,M12Recent', 'recent, then frequent, with no case duplicates');
  await picture('find-recent-items');
  await type('st');
  check((await choices()).join(',') === 'STUDFrequent', 'narrow by text');
  await down();
  await enter();
  check(await field() === 'STUD' && !(await choices()).length, 'choose a suggestion without submitting or creating an item');
  await press('Escape','Escape',27);
  await alt('n');
  check(await page.run("document.activeElement?.id === 'i-code'") && !await field() && !(await choices()).length, 'new Item Code is empty without history');
  await mouse('#i-code');
  await type('ST');
  check(!(await choices()).length, 'typing an item code never opens search history');
  for (const [path, term] of [['/customers','M002'], ['/billing','1'], ['/orders','2'], ['/dispatch','3'], ['/money','4']]) {
    await find(path);
    check(!(await choices()).length, path + ' starts with its own empty list');
    await type(term);
    await enter();
    await sleep(230);
    await find(path);
    check((await choices()).join(',') === term + 'Recent', path + ' remembers just its last Find');
    await mouse(history + ' li');
    check(await field() === term && !(await choices()).length, path + ' click fills this Find field only');
  }
  for (const [path, selector, term] of [['/item-groups','[data-find]','Steel'], ['/reports/item-master','#master-search','Bush'], ['/reports/party-master','#master-search','M002']]) {
    await visit(path, selector);
    await mouse(selector);
    check(!(await choices()).length, path + ' has separate suggestions');
    await type(term);
    await tab();
    await mouse(selector);
    check((await choices()).join(',') === term + 'Recent', path + ' remembers an applied filter');
    if (path === '/item-groups') check(await page.run(`!!document.querySelector('dialog[open] ${history}')`), 'group suggestions inside dialog');
  }
  await visit('/billing', '.cparties input[aria-label="Find a party"]');
  await mouse('.cparties input[aria-label="Find a party"]');
  check((await choices()).join(',') === 'M002Recent', 'party sidebar only offers party choices');
  await visit('/rate-master', '.crate');
  await alt('f');
  await type('P0004');
  await enter();
  check(await until("document.querySelector('.crate-code').textContent === 'P0004'"), 'Rate Find opens a current item');
  await visit('/rate-master', '.crate');
  await alt('f');
  check(await until("document.querySelector('.crate-top [role=option]')?.textContent.includes('Recent')"), 'Rate Find refreshes a previous result');
  await down();
  await enter();
  check(await until("document.querySelector('.crate-code').textContent === 'P0004'"), 'Rate Find uses only the selected result');
  for (const path of ['/invoices', '/job-work']) {
    const query = 'form[role=search] input[name=q]';
    await visit(path, query);
    await mouse(query);
    check(!(await choices()).length, path + ' has separate history');
    await type('part');
    await mouse('form[role=search] button[type=submit]');
    await until("location.search.includes('q=part')");
    await sleep(480);
    await mouse(query);
    check((await choices()).join(',') === 'partRecent', path + ' records the Find button too');
  }
  await visit('/find', 'input[name=q]');
  await mouse('input[name=q]');
  await type('washer');
  await enter();
  check(await until("location.search.includes('q=washer') && !!document.querySelector('input[name=q]')"), 'plain search still submits');
  await sleep(480);
  await mouse('input[name=q]');
  check((await choices()).join(',') === 'washerRecent', 'Find remembers a submitted search across navigation');
  await mouse('.cs-out');
  check(await until("location.pathname === '/login' && !sessionStorage.getItem('studflow-find')"), 'sign out clears search history');
});
