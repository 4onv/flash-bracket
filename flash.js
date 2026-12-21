'use strict';

const FlashBracket = (() => {
  const scale = 10n**24n, grid = 10n**12n;
  const header = 'component,feed_mol,K_low,K,K_high';
  const decimal = (s,digits,label) => {
    const parts = String(s).split('.');
    if (!/^(?:\d{1,13}(?:\.\d+)?|\.\d+)$/.test(s) || (parts[1]||'').length > digits)
      throw Error(label+' needs a nonnegative decimal with up to '+digits+' places.');
    return BigInt((parts[0]||'0')+(parts[1]||'').padEnd(digits,'0'));
  };
  const fmt = (n,digits=12) => {
    const s=n.toString().padStart(digits+1,'0');
    return (s.slice(0,-digits)+'.'+s.slice(-digits)).replace(/0+$/,'').replace(/\.$/,'');
  };
  const roundedHeader = 'component,feed_mol,K_rounded';
  function parse(text){
    if(typeof text!=='string'||text.length>50000)throw Error('Use a table up to 50 kB.');
    const lines=text.replace(/^\uFEFF/,'').replace(/\r?\n$/,'').split(/\r?\n/);
    const sep=lines[0].includes('\t')?'\t':',';
    const fields=line=>line.split(sep).map(s=>s.trim());
    const h=fields(lines[0]);
    const rounded=h.length===3&&h.join(',')===roundedHeader;
    if(!rounded&&(h.length!==5||h.join(',')!==header))
      throw Error('Expected header '+header+' or '+roundedHeader);
    if(lines.length<2||lines.length>65)throw Error('Use 1 to 64 component rows.');
    const seen=new Set();
    const rows=lines.slice(1).map((line,i)=>{
      const f=fields(line),where='Row '+(i+2)+' ',name=f[0];
      if(f.length!==h.length)throw Error(where+'needs '+h.length+' fields.');
      if(!/^[A-Za-z][A-Za-z0-9_. ()-]{0,47}$/.test(name)||seen.has(name))
        throw Error(where+'needs a unique plain component name starting with a letter.');
      seen.add(name);
      const feed=decimal(f[1],24,where+h[1]);
      let low,k,high;
      if(rounded){
        // Each last written place represents a full step. Keep both tie endpoints.
        k=decimal(f[2],23,where+h[2])*10n;
        const places=(f[2].split('.')[1]||'').length;
        const half=5n*10n**BigInt(23-places);
        low=k-half;
        high=k+half;
      }else{
        [low,k,high]=f.slice(2).map((s,j)=>decimal(s,24,where+h[j+2]));
      }
      if(feed>grid*scale||high>grid*scale||low<=0n||low>k||k>high)
        throw Error(where+'requires 0 < K_low ≤ K ≤ K_high and inputs ≤ 10^12.');
      return {name,feed,low,k,high,printed:rounded?f[2]:undefined};
    });
    if(!rows.some(r=>r.feed))throw Error('Supply at least one positive feed.');
    return rows;
  }

  // When beta=b/grid, each RR term has denominator grid*scale+b*(K-scale).
  // Denominators are positive throughout the physical interval. No floating
  // point arithmetic participates in a phase, bracket or compatibility test.
  function residual(rows,key,b){
    let n=0n,d=1n,feed=0n;
    for(const r of rows){
      feed+=r.feed;
      const delta=r[key]-scale;
      if(!delta||!r.feed)continue;
      const denom=grid*scale+b*delta;
      n=n*denom+d*r.feed*delta*grid;
      d*=denom;
    }
    return {n,d:d*feed};
  }
  function solve(rows,key){
    const f=b=>residual(rows,key,b).n;
    const point=(phase,b)=>({phase,lower:fmt(b),upper:fmt(b)});
    if(rows.every(r=>!r.feed||r[key]===scale))
      return {phase:'indeterminate',lower:'0',upper:'1'};
    const a=f(0n);
    if(a<=0n)return point(a===0n?'bubble limit':'liquid',0n);
    const b=f(grid);
    if(b>=0n)return point(b===0n?'dew limit':'vapor',grid);
    let lo=0n,hi=grid;
    while(hi-lo>1n){
      const mid=(lo+hi)/2n,v=f(mid);
      if(!v)return point('two phase',mid);
      if(v>0n)lo=mid;else hi=mid;
    }
    return {phase:'two phase',lower:fmt(lo),upper:fmt(hi)};
  }
  // Rounded for display only. Even a very small residual can carry a sign.
  function scientific({n,d}){
    if(!n)return '0';
    const a=(n<0n?-n:n).toString(),b=d.toString();
    const lead=s=>Number(s.slice(0,15).padEnd(15,'0'));
    const [m,e]=(lead(a)/lead(b)).toExponential(8).split('e');
    return (n<0n?'-':'')+m+'e'+(Number(e)+a.length-b.length);
  }
  function audit(text,reported='0.5',tolerance='0.000001'){
    const rows=parse(text),b=decimal(reported,12,'Reported fraction'),t=decimal(tolerance,12,'Tolerance');
    if(b>grid||t>grid)throw Error('Reported fraction and tolerance must be in [0, 1].');
    const l=b>t?b-t:0n,u=b+t<grid?b+t:grid;
    // F grows as any K increases. Test whether the allowed beta interval
    // intersects the physical split set, including single-phase endpoints.
    const relation=(low,high)=>{
      if(u<grid&&residual(rows,low,u).n>0n)return 'below';
      if(l>0n&&residual(rows,high,l).n<0n)return 'above';
      return 'inside';
    };
    const low=solve(rows,'low'),nominal=solve(rows,'k'),high=solve(rows,'high');
    const nominalMatch=relation('k','k')==='inside',position=relation('low','high');
    return {schemaVersion:1,
      ...(rows[0].printed!==undefined ? {rounding:{method:'nearest-inclusive',K_rounded:rows.map(r=>r.printed)}} : {}),
      reported:fmt(b),tolerance:fmt(t),
      verdict:nominalMatch?'nominal':position==='inside'?'bounds-only':'outside',
      position, nominalResidual:scientific(residual(rows,'k',b)),
      envelope:{lower:low.lower,upper:high.upper},low,nominal,high,
      inputs:rows.map(r=>({component:r.name,feed_mol:fmt(r.feed,24),K_low:fmt(r.low,24),K:fmt(r.k,24),K_high:fmt(r.high,24)}))};
  }
  return {audit,header};
})();

if(typeof module!=='undefined'&&module.exports){
  module.exports=FlashBracket;
  if(require.main===module){
    try{
      const fs=require('node:fs'),[file,beta,tol,...extra]=process.argv.slice(2);
      if(!file||beta===undefined||extra.length)throw Error('Usage: node flash.js INPUT REPORTED_BETA [ABS_TOLERANCE]');
      const info=fs.statSync(file);
      if(!info.isFile()||info.size>50000)throw Error('Expected a regular file up to 50 kB.');
      const report=FlashBracket.audit(fs.readFileSync(file,'utf8'),beta,tol);
      console.log(JSON.stringify(report,null,2));
      if(report.verdict==='outside')process.exitCode=1;
    }catch(e){console.error(e.message);process.exitCode=2}
  }
}
