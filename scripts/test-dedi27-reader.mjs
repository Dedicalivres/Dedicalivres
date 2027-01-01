// Loaded only by the offline test subprocess. No network fallback.
import assert from 'node:assert/strict';
import {FIELDS} from './publication-source-reader.mjs';
const row=JSON.parse(process.env.FIXTURE_EVENT);
globalThis.fetch=async (url,options)=>{
  const u=new URL(url);
  assert.equal(u.origin+u.pathname,'https://fixture.invalid/rest/v1/events');
  assert.equal(options.headers.apikey,'mock');
  assert.deepEqual(Object.fromEntries(u.searchParams),{
    id:'eq.'+row.id,validated:'eq.true',rejected:'eq.false',
    select:FIELDS+',lat,lng,registration_enabled,registration_open_date,registration_deadline'});
  return {ok:true,json:async()=>[row]};
};
