// One fresh practice database. Never point this walk at production.
import { APP, goodsKit } from './goods-kit.mjs';
if (APP !== 'http://localhost:3100' || process.env.DB) throw new Error('Use the local practice copy');
const k = await goodsKit(19611, 'manual-item');
const { page, check, until, mouse, setBox, picture, api, yes, asked, put, enter, type, cursorOn, sql } = k;
const fill = async (root, values) => {
  for (const [name,value] of Object.entries(values)) await setBox(root + ' [data-box="' + name + '"]',value);
};
const save = async (root) => {
  await mouse(root+' [data-alt="s"]');
  if (!await asked('Are you Sure To Save this Entry')) throw new Error('Save confirmation missing');
  await yes();
};
await k.walk(async () => {
  const newGroup = async () => {
    await mouse('.group-popup [data-alt="n"]');
    check(await until(`document.activeElement?.id === 'group-code' && document.querySelector('#group-code').value === ''
      && document.querySelector('#group-name').value === '' && document.querySelector('.group-popup .ccap').textContent === 'New Group'
      && document.querySelector('.group-popup [data-alt="s"]:enabled') !== null`), 'New Group focuses a fresh unlocked entry with Save enabled');
  };
  await page.go(APP+'/item-groups', "document.querySelector('#group-code')");
  await newGroup();
  await mouse('.group-popup [data-alt="c"]');
  check(await until("!!document.querySelector('.group-popup [data-alt=\"n\"]') && !document.querySelector('dialog[aria-label=\"Question\"][open]')"), 'cancel a blank group without a discard question');
  check(await page.run(`['size', 'rate'].every(field => {
    const input = document.querySelector('#group-' + field);
    return !input.required && input.closest('label').textContent.includes('Optional');
  })`), 'size and rate both marked optional');
  await fill('.group-popup',{code:'METAL',name:'Metal parts',productCode:'2',hsn:'7318',size:'150',rate:'1.5'});
  await save('.group-popup');
  check(await until("document.querySelector('.group-popup .csay')?.textContent.includes('Created')"),'create an owner-named metal group');
  await newGroup();
  await fill('.group-popup',{code:'PLAST',name:'Plastic parts',productCode:'pl-001',hsn:'3926'});
  await save('.group-popup');
  check(await until("document.querySelector('.group-popup .csay')?.textContent.includes('Created')"),'create an owner-named plastic group');
  check((await api('/api/item-groups?q=PL-001')).data.rows.some(row => row.product_code === 'PL-001'), 'custom product code saved and searchable');
  const blankGroup=(await api('/api/item-groups?q=PL-001')).data.rows.find(row => row.product_code === 'PL-001');
  check(blankGroup.size_length === null && blankGroup.rate === null, 'group saved without size or rate');
  await picture('manual-groups');
  await page.size(1024,768);
  check(await page.run("document.querySelector('.group-popup').scrollWidth <= document.querySelector('.group-popup').clientWidth"),'Group Master fits 1024px');
  const fits = async (selector) => page.run("((b)=>b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight)(document.querySelector("+JSON.stringify(selector)+"))");
  check(await fits('.group-popup [data-saved-action]'),'View / Add Items fits the button');
  await picture('manual-groups-small');
  const groups=await api('/api/item-groups');
  const metal=groups.data.rows.find(row=>row.group_code==='METAL');
  const plastic=groups.data.rows.find(row=>row.group_code==='PLAST');
  await mouse('.group-popup [data-saved-action]');
  const selected = "document.querySelector('#item-group')?.value === " + JSON.stringify(plastic.id);
  check(await until(selected), 'open the saved group with Item Group already selected');
  check(await page.run("document.querySelector('#i-code').maxLength === 40"),'same 40-character limit');
  for (const [code,name] of [['PL-001','Nylon bush'],['PL-002','Plastic cap'],['PL-003','Plastic washer']]) {
    if (code !== 'PL-001') await mouse('.citem [data-alt="n"]');
    check(await page.run(selected+" && document.querySelector('#i-code').value === ''"),'fresh manual code in the same group for '+code);
    await fill('.citem',{code,name,hsn:'3926',gst:'18'});
    await save('.citem');
    check(await until("document.querySelector('.citem .csay')?.textContent.includes('Saved')"), 'saved '+code);
  }
  check(await until("Array.from(document.querySelectorAll('.citem-list tbody tr'),r=>r.cells[0].textContent).join(',')==='PL-001,PL-002,PL-003'"), 'group list shows all three codes and no unrelated items');
  check(await fits('.citem-groups'),'Back to Groups fits the button');
  await picture('plastic-group-items');
  const listed=await api('/api/stud-items?group='+plastic.id);
  check(listed.data.rows.length===3 && listed.data.rows.every(row=>row.group_id===plastic.id), 'all three assignments persisted');
  await mouse('.citem-groups');
  check(await until("document.querySelector('#group-code')?.value === 'PLAST'"),'back to the same saved group');
  await mouse('.group-popup [data-alt="x"]');
  await until("location.pathname === '/home'");
  await page.go(APP+'/stud-master',"document.querySelector('#i-code')");
  check(await page.run("!document.body.textContent.includes('Build code') && !!Array.from(document.querySelectorAll('.citem button')).find(b=>b.textContent==='Groups')"),'manual entry with visible Groups and no builder');
  check(await page.run("Array.from(document.querySelectorAll('.citem > .cbtns button'),b=>b.textContent).slice(0,4).join(',') === 'New,Groups,Find,Edit' && !document.querySelector('.citem-top button')"),'Groups is in the action column after New');
  await mouse('#i-name');
  await k.tab();
  await k.tab();
  const expanded = "document.activeElement?.id === 'item-group' && document.activeElement.size > 1";
  check(await page.run(expanded), 'Tab opens the groups under Item Group');
  await k.down();
  check(await page.run("document.querySelector('#item-group').value !== ''"), 'arrow selects a saved group');
  await k.press('Escape','Escape',27);
  check(await page.run("document.querySelector('#item-group').value === ''"), 'Escape restores the original group');
  await k.tab();
  await k.press('Tab','Tab',9,8);
  check(await page.run(expanded), 'Shift+Tab opens Item Group');
  await k.tab();
  check(await page.run("document.activeElement?.id === 'i-rp'"), 'one Tab leaves the open list for Rate / Piece');
  await mouse('.citem > .cbtns .citem-groups');
  await until("document.querySelector('#group-code')");
  await newGroup();
  await fill('.group-popup',{code:'ZINC',name:'Zinc parts',productCode:'ZN-01'});
  await save('.group-popup');
  check(await until("document.querySelector('.group-popup .csay')?.textContent.includes('Created')"),'first group saved from Item Master without size or rate');
  await newGroup();
  await picture('group-new-ready');
  await fill('.group-popup',{code:'SS',name:'Stainless steel',productCode:'2',hsn:'7318'});
  await save('.group-popup');
  check(await until("document.querySelector('.group-popup [data-saved-action]')"), 'create SS via the right-side Groups button');
  await mouse('.group-popup [data-saved-action]');
  const steel=(await api('/api/item-groups')).data.rows.find(row=>row.group_code==='SS');
  check(steel && (await api('/api/item-groups?q=ZINC')).data.rows.some(row => row.group_code === 'ZINC' && row.product_code === 'ZN-01' && row.id !== steel.id), 'the second save keeps both groups distinct');
  await until("document.querySelector('#item-group')?.value === "+JSON.stringify(steel.id));
  for (const [code,name] of [['SS-001','Stainless washer'],['SS-002','Stainless nut'],['SS-003','Stainless bolt']]) {
    if (code !== 'SS-001') await mouse('.citem [data-alt="n"]');
    await fill('.citem',{code,name,hsn:'7318',gst:'18',ratePiece:'8.50'});
    await save('.citem');
    check(await until("document.querySelector('.citem .csay')?.textContent.includes('Saved')"),'saved in SS via action column '+code);
  }
  check(await until("document.querySelectorAll('.citem-list tbody tr').length === 3"),'only the three SS items in Item Master');
  await picture('ss-items');
  await k.alt('g');
  check(await until("document.querySelector('#group-code')?.value === 'SS'"),'Alt+G returns to SS');
  await mouse('.group-popup [data-alt="x"]');
  await until("!document.querySelector('.group-popup')");
  await fill('.citem',{name:'Demo stud',hsn:'7318',gst:'18'});
  await mouse('.citem [data-alt="s"]');
  check(await until("document.querySelector('.citem .csay')?.textContent === 'Enter Item Code'"),'new items require a typed code');
  await fill('.citem',{code:'a|150x12|9'});
  await mouse('.citem [data-alt="s"]');
  check(await until("document.querySelector('.citem .csay')?.textContent.includes('A|150X12|001')"),'malformed pipe code refused with example');
  await fill('.citem',{code:'a|150x12|009'});
  check(await page.run(`!document.querySelector('#i-grade, #i-thread, #i-dia, #i-len, #i-kg, [data-box="stud"], [data-box="measured"], .citem-calc')`),'no size or weight controls');
  await fill('.citem',{ratePiece:'1.50'});
  await mouse('.citem-groups');
  await until("document.querySelectorAll('.group-popup tbody tr').length === 4");
  await mouse('.group-popup tbody tr',2);
  await mouse('.group-popup [data-saved-action]');
  check(await until("document.querySelector('#item-group')?.value === "+JSON.stringify(metal.id)+" && document.querySelector('#i-code').value === 'A|150X12|009'"), 'use the saved group without losing the typed code');
  await save('.citem');
  check(await until("document.querySelector('.citem .csay')?.textContent.includes('Saved')"),'save manually typed pipe code');
  const got=await api('/api/stud-items?q='+encodeURIComponent('A|150X12|009'));
  const item=got.data.rows.find(row=>row.sku_code==='A|150X12|009');
  check(item?.group_id===metal.id,'item stays in the chosen group');
  await picture('manual-item');
  await k.alt('n');
  await fill('.citem',{code:'a|150x12|009',name:'Different sample item',hsn:'7318',gst:'18',groupId:plastic.id});
  await save('.citem');
  check(await until("document.querySelector('.citem .csay')?.textContent === 'Item Code Already Found'"),'duplicate code is refused clearly');
  await picture('manual-duplicate');
  const deleted=await api('/api/stud-items/'+item.id,'DELETE');
  check(deleted.status===200,'unused practice item deleted');
  await save('.citem');
  check(await until("document.querySelector('.citem .csay')?.textContent === 'Item Code Already Found'"),'deleted item code remains reserved');
  // Recreate a different, explicitly named item through the same API.
  const next=await api('/api/stud-items','POST',{
    name:'Demo stud',sku_code:'A|150X12|010',hsn_sac:'7318',gst_rate_percent:'18',
    diameter_mm:'12',length_mm:'150',thread_type:'Both ends',material_grade:'MS',
    short_description:'Legacy',location:'BIN-5',conversion_factor:'1.5',opening_stock:'14',min_stock:'2',max_stock:'18',reorder_level:'7',reorder_qty:'12',
    manual_unit_weight_kg:'0.14',default_rate_per_piece:'1.50',default_rate_per_kg:null,group_id:metal.id,is_active:true
  });
  check(next.data?.sku_code==='A|150X12|010','a fresh manual code works');
  await page.go(APP+'/stud-master',"document.querySelector('#i-code')");
  await k.alt('f');
  await type('A|150X12|010');
  await enter();
  check(await until("document.querySelector('#i-code')?.value==='A|150X12|010'"), 'open a product with historical dimensions and measured weight');
  await k.alt('e');
  check(await page.run("document.querySelector('#openingStock').value==='14' && !document.querySelector('#minStock, #maxStock')"), 'saved stock shows without thresholds');
  await fill('.citem',{stockDate:'2026-09-22',openingStock:'12.125'});
  await mouse('.citem [data-alt="u"]');
  if (!await asked('Are you Sure To Save this Entry')) throw new Error('Update confirmation missing');
  await yes();
  check(await until("document.querySelector('.citem .csay')?.textContent.includes('Saved')"),'update only the visible stock fields');
  const updated=(await api('/api/stud-items/'+next.data.id)).data;
  check(Number(updated.opening_stock)===12.125 && updated.stock_date==='2026-09-22' &&
    ['group_id','short_description','location','conversion_factor','min_stock','max_stock','reorder_level','reorder_qty','diameter_mm','length_mm','material_grade','thread_type','unit_weight_kg','unit_weight_is_manual'].every(key=>next.data[key]===updated[key]),
    'hidden values, group, size and measured weight survive a stock edit');
  await sql("insert into public.stud_items (name,sku_code,hsn_sac,gst_rate_percent,group_id,is_active) select 'Practice cap ' || i, 'CAP-' || i, '3926',18,g.id,i>0 from public.item_groups g, generate_series(0,50) i where g.group_code='PLAST'");
  await page.go(APP+'/billing',"document.querySelector('.cord.csi')");
  await type('m002');await enter();await enter();await put('REF1');await enter();
  check(await cursorOn('item'),'invoice reaches Item Code');
  const codes = "Array.from(document.querySelectorAll('.cge-code [role=option]'),o=>o.firstElementChild.textContent)";
  await until("document.querySelectorAll('.csi-group option').length === 4");
  await setBox('.csi-group',plastic.id);
  await mouse(k.ITEM);
  check(await until(codes+'.length === 50'),'first page in the group dropdown contains 50 items');
  await page.run("document.querySelector('.cge-code ul').scrollTop = 100000");
  check(await until(codes+".length === 53 && "+codes+".includes('CAP-50') && !"+codes+".includes('CAP-0')"),'scroll brings all active group codes without the deactivated item');
  await setBox('.csi-group',steel.id);
  await mouse(k.ITEM);
  check(await until(codes+".join(',') === 'SS-001,SS-002,SS-003'"),'changing to SS replaces the previous list, only SS item codes appear');
  await picture('ss-bill-dropdown');
  await mouse('.cge-code [role=option]:nth-child(2)');
  check(await cursorOn('quantity') && await page.run("document.querySelector('.cge-code input').value==='SS-002' && document.querySelector('.cge-desc input').value==='Stainless nut' && Number(document.querySelector('[data-box=rate]').value)===8.5"), 'pick SS code to fill description and rate');
  await put('2');await enter();
  check(await cursorOn('item') && await page.run("document.querySelector('.csi-group').value === "+JSON.stringify(steel.id)), 'next line keeps selected group');
  await setBox('.csi-group','');
  await mouse(k.ITEM);
  await put('a|150x12|010');
  const full='Demo stud · M12 × 150 mm · MS · Both ends';
  check(await page.run("document.querySelector('.cge-desc input').value")===full,'manual code fills the full bill description');
  await put('1000');await enter();
  await picture('manual-bill');
  await k.ctrlEnter();
  if(await cursorOn('cgst')){await put('9');await enter();await k.ctrlEnter();}
  if(!await asked('Are you Sure To Save'))throw new Error('Invoice confirmation missing');
  await yes();
  check(await until("document.querySelector('dialog.cdialog[open] p')?.textContent.includes('Print')",20000),'practice bill saved');
  const [line]=await sql("select invoice_id,description from public.invoice_items where description like 'Demo stud%'");
  for(const paper of ['a4','a5']){
    await page.go(APP+'/invoices/'+line.invoice_id+'/print?paper='+paper,"document.querySelector('.sheet')");
    check((await page.run("Array.from(document.querySelectorAll('.sheet text')).map(t=>t.textContent).join(' ')")).replace(/\s+/g,' ').includes(full),paper+' keeps the complete description');
    await picture('manual-'+paper);
  }
});
