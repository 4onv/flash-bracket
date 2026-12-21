import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import flash from './flash.js';
const {audit,header}=flash;
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8').trim().replaceAll('\r','');
const demo=read('synthetic.csv'),ref=read('reference.csv');
const fixed=(name,n,k)=>[name,n,k,k,k].join(',');
const data=(...rows)=>[header,...rows].join('\n');

test('near-unity residual misses a quarter of the feed',()=>{
  const r=audit(demo);
  assert.equal(r.nominalResidual,'-2.50000000e-13');
  assert.deepEqual(r.nominal,{phase:'two phase',lower:'0.25',upper:'0.25'});
  assert.equal(r.verdict,'outside');assert.equal(r.position,'above');
  assert.deepEqual(r.envelope,{lower:'0.15',upper:'0.350000000001'});
});
test('both worked examples are embedded in the offline worksheet source',()=>{
  for(const s of [demo,ref])assert.ok(read('index.html').includes(s));
});
test('published chemicals flash_inner_loop ternary value lies inside the enclosure',()=>{
  const r=audit(ref,'0.690730262774');
  assert.equal(r.verdict,'nominal');
  const known=0.6907302627738544;
  assert.ok(+r.nominal.lower<=known && known<=+r.nominal.upper);
  assert.equal(+r.nominal.upper-+r.nominal.lower<1.001e-12,true);
  assert.equal(audit(ref,'0.690730262774','0').verdict,'outside');
});
test('distinguish nominal match, possible under bounds and impossible below',()=>{
  assert.equal(audit(demo,'.25','0').verdict,'nominal');
  assert.equal(audit(demo,'.3','0').verdict,'bounds-only');
  assert.equal(audit(demo,'.1','0').position,'below');
  assert.equal(audit(demo,'.5','.25').verdict,'nominal');
  assert.equal(audit(demo,'.5','.249999999999').verdict,'bounds-only');
});
test('101 lever-rule feeds reconstruct exact splits for three components',()=>{
  // x=(.25,.25,.5), y=(.5,.375,.125). Feed is 800*((1-b)*x + b*y).
  for(let i=0;i<=100;i++){
    const s=data(fixed('A',200+2*i,2),fixed('B',200+i,1.5),fixed('C',400-3*i,.25));
    const b=String(i/100),r=audit(s,b,'0');
    assert.equal(r.nominal.lower,b);assert.equal(r.nominal.upper,b);
    assert.equal(r.nominalResidual,'0');
    assert.equal(r.nominal.phase,i===0?'bubble limit':i===100?'dew limit':'two phase');
  }
});
test('feed units, inert zero amount and row order preserve the split',()=>{
  const x=audit(data(fixed('A',3,2),fixed('B',4,.5)));
  const y=audit(data(fixed('B',40,.5),fixed('C',0,500),fixed('A',30,2)));
  assert.deepEqual(x.nominal,y.nominal);
  assert.equal(x.nominalResidual,y.nominalResidual);
});
test('a single phase does not need a vanishing residual',()=>{
  for(const [k,b,phase] of [['0.000000000000000000000001','0','liquid'],['1000000000000','1','vapor']]){
    const r=audit(data(fixed('A',1,k)),b,'0');
    assert.equal(r.nominal.phase,phase);
    assert.equal(r.verdict,'nominal');assert.notEqual(r.nominalResidual,'0');
  }
});
test('all active K equal one leave beta unidentified',()=>{
  const r=audit(data(fixed('A',1,1),fixed('B',0,2)),'.37','0');
  assert.deepEqual(r.nominal,{phase:'indeterminate',lower:'0',upper:'1'});
  assert.equal(r.verdict,'nominal');
});
test('intervals that reach the degenerate case admit the full range',()=>{
  for(const s of ['A,1,1,1.3,1.4','A,1,0.1,0.9,1']){
    const r=audit(data(s),'.8','0');
    assert.deepEqual(r.envelope,{lower:'0',upper:'1'});
    assert.equal(r.verdict,'bounds-only');
  }
});
test('24-place K values on either side of one remain distinct',()=>{
  const k1='1.000000000000000000000001',k2='0.999999999999999999999999';
  const r=audit(data(fixed('A',1,k1),fixed('B',1,k2)),'.5','0');
  assert.equal(r.nominal.phase,'bubble limit');
  assert.equal(r.position,'above');
  assert.equal(r.inputs[0].K,k1);
});
test('UTF-8 BOM, tabs and CRLF parse consistently',()=>{
  assert.deepEqual(audit('\uFEFF'+demo.replaceAll(',','\t').replaceAll('\n','\r\n')+'\r\n'),audit(demo));
});
test('reject invalid rows, bounds, oversize and empty feeds',()=>{
  for(const s of ['A,1,0,1,2','A,1,2,1,2','A,1,1,2,1','A,1,1,,2','A,-1,1,1,1',
    'A,0,1,1,1','A,1,NaN,1,1','=A,1,1,1,1','A,1,1e-2,1,1','A,1,1,1,1000000000001'])
    assert.throws(()=>audit(data(s)),undefined,s);
  assert.throws(()=>audit(data(fixed('A',1,2),fixed('A',2,3))),/unique/);
  assert.throws(()=>audit(data(...Array(65).fill('bad'))),/64/);
  assert.throws(()=>audit('a'.repeat(50001)),/50 kB/);
  assert.throws(()=>audit(demo,'1.1'));
  assert.throws(()=>audit(demo,'0.0000000000001'));
  assert.throws(()=>audit(demo,'1','-1'));
});
test('CLI exit codes and JSON agree with the library',()=>{
  const run=(...args)=>spawnSync(process.execPath,['flash.js',...args],{cwd:new URL('.',import.meta.url),encoding:'utf8'});
  const r=run('synthetic.csv','0.5');
  assert.equal(r.status,1);
  assert.deepEqual(JSON.parse(r.stdout),audit(demo));
  assert.equal(run('synthetic.csv','0.3').status,0);
  assert.equal(run('reference.csv','0.690730262774').status,0);
  const bad=run('synthetic.csv');assert.equal(bad.status,2);
  assert.match(bad.stderr,/Usage/);assert.equal(bad.stdout,'');
});

const rounded=read('rounded.csv');
test('rounded export reproduces explicitly bounded inputs and retains printed precision',()=>{
  const r=audit(rounded,'0.505','0');
  assert.ok(read('index.html').includes(rounded));
  assert.equal(r.verdict,'bounds-only');
  assert.deepEqual(r.rounding.K_rounded,['2.00','0.50']);
  const explicit=data('Light,0.5,1.995,2,2.005','Heavy,0.5,0.495,0.5,0.505');
  const {rounding,...expanded}=r;
  assert.deepEqual(expanded,audit(explicit,'0.505','0'));
  assert.deepEqual(audit(rounded.replaceAll(',','\t'),'0.505','0'),r);
});
test('retaining extra printed zeroes narrows the allowed split',()=>{
  const precise=rounded.replace('2.00','2.000').replace('0.50','0.500');
  assert.equal(audit(precise,'0.505','0').verdict,'outside');
  assert.equal(audit(rounded.replace('2.00','2')).inputs[0].K_low,'1.5');
  assert.equal(audit(rounded.replace('2.00','1.'+'0'.repeat(23))).inputs[0].K_high,'1.'+'0'.repeat(23)+'5');
});
test('invalid precision and impossible bounds fail closed',()=>{
  for(const value of ['0.0','1.'+'0'.repeat(24),'1000000000000','1e0','1,2',''])
    assert.throws(()=>audit(rounded.replace('2.00',value)));
});
