import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const adapter=require('../assets/pdf-smart-adapter.js');
test('Onyx sections map to editable sheet with opening balance, currency and page marker',()=>{
 const state=adapter.toLegacyState({ok:true,diagnostic:{document_type:'onyx_ledger',adapter:'onyx',validation:{status:'valid',total_pages:2,total_rows:2,valid_pages:2,review_pages:0,issues:[]},page_logs:[]},sections:[
  {adapter:'onyx',document_type:'onyx_ledger',currency_code:'SAR',account_no:'00123',start_page:1,opening_credit:'0.39',headers:['التاريخ','نوع المستند','رقم المستند','البيان','رقم المرجع','مدين','دائن','الرصيد'],rows:[{page_number:1,row_kind:'transaction',date_raw:'05/01/2026',doc_type:'قيد',doc_no:'00017',description:'حركة',ref_no:'0044',debit:'1.50',balance:'1.11'}]},
  {adapter:'onyx',document_type:'onyx_ledger',currency_code:'USD',start_page:2,headers:['التاريخ','نوع المستند','رقم المستند','البيان','رقم المرجع','مدين','دائن','الرصيد'],rows:[{page_number:2,row_kind:'transaction',date_raw:'06/01/2026',doc_type:'قيد',doc_no:'00018',description:'حركة 2',credit:'2.00',balance:'2.00'}]}
 ]},{mode:'one',mark:'all',fileName:'sample.pdf'});
 assert.equal(state.smartEngine,true);assert.equal(state.sheets.length,1);const rows=state.sheets[0].rows;
 assert.deepEqual(rows[0],['صفحة PDF','التاريخ','نوع المستند','رقم المستند','البيان','رقم المرجع','مدين','دائن','الرصيد','العملة']);
 assert.equal(rows[1][4],'الرصيد الافتتاحي');assert.equal(rows[2][3],'00017');assert.equal(rows[2][8],'1.11');assert.equal(rows[2][9],'SAR');assert.equal(rows[3][9],'USD');
});
test('page mode splits pages and first-row marker is not repeated',()=>{
 const section={adapter:'bank',currency_code:'YER',start_page:1,rows:[{page_number:1,date_raw:'01/01/2026',doc_no:'1',description:'A',debit:'1'},{page_number:1,date_raw:'02/01/2026',doc_no:'2',description:'B',debit:'2'},{page_number:2,date_raw:'03/01/2026',doc_no:'3',description:'C',debit:'3'}]};
 const state=adapter.toLegacyState({ok:true,diagnostic:{validation:{status:'valid',total_pages:2,total_rows:3,valid_pages:2,review_pages:0,issues:[]},page_logs:[]},sections:[section]},{mode:'page',mark:'first'});
 assert.equal(state.sheets.length,2);assert.equal(state.sheets[0].rows[1][0],1);assert.equal(state.sheets[0].rows[2][0],'');assert.equal(state.sheets[1].rows[1][0],2);
});
test('validation warnings appear in smart engine notes',()=>{
 const state=adapter.toLegacyState({ok:true,diagnostic:{validation:{status:'needs_review',total_pages:1,review_pages:1,issues:[{severity:'warning',page_number:1,message:'راجع المبلغ'}]},page_logs:[]},sections:[]},{});
 assert.ok(state.notes.some(note=>note.includes('راجع المبلغ')));assert.equal(state.review_count,1);
});
