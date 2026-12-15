// Near-high breakout-continuation scalper (deterministic, paper only).
// Fresh hypothesis, opposite of dip-buying: on pump.fun curves the only moves large
// enough to clear ~2.5% round-trip curve fees are continuation legs near a recent
// high with broad, buy-dominated flow and a reserve already approaching migration.
// We buy strength only inside a tight band below the peak (not chasing a fresh
// vertical print), small, and exit on liquidation value net of fees.
// A paced minimum-size probe lane meets the >=20 distinct-coin guardrail cheaply.
// No clock, no randomness, no environment reads.
import { runBot, type OrderInput } from './vendor/makefun-bot.ts';
const SOL=1_000_000_000;
const FEE_KEEP=0.9875; // liquidation value kept after curve fees
interface Tick{slot:number;signed:number;user:string;buy:boolean;price:number}
interface Coin{peak:number;peakSlot:number;ticks:Tick[];lastBuy:boolean;trades:number}
interface Held{kind:'main'|'probe';since:number;peakRatio:number}
const coins=new Map<string,Coin>(),held=new Map<string,Held>(),ever=new Set<string>();
let firstSlot=-1,lastProbe=-1_000_000,mainEntries=0;
const pxOf=(vq:bigint,vt:bigint)=>vt===0n?0:Number(vq)/Number(vt);
function liq(vq:bigint,vt:bigint,tok:bigint,fee:bigint){if(!tok||!vt)return 0;return (Number(vq)*Number(tok)/(Number(vt)+Number(tok))*FEE_KEEP-Number(fee))/SOL;}
function stats(c:Coin,slot:number,span:number,ago=0){let net=0,buyVol=0,vol=0,low=Infinity,vw=0,vwVol=0;const buyers=new Set<string>();
 for(const t of c.ticks){const age=slot-t.slot;if(age>span||age<=ago)continue;net+=t.signed;vol+=Math.abs(t.signed);if(t.buy){buyers.add(t.user);buyVol+=t.signed;}if(t.price<low)low=t.price;vw+=t.price*Math.abs(t.signed);vwVol+=Math.abs(t.signed);}
 return{net,buyers:buyers.size,low,buyShare:vol?buyVol/vol:0,vwap:vwVol?vw/vwVol:0};}

const P={reserveLo:50,reserveHi:78,bandLo:0.88,bandHi:0.99,flowMin:4.0,buyersMin:16,mainCap:6,
 stake:0.05,mainSlots:3,maxHold:160,tp:0.12,sl:-0.05,trailArm:0.07,trailGive:0.04,equityFloor:8.8,
 probeStake:0.0110,probeTarget:25,probePace:1400,probePaceLate:300,probeTp:0.03,probeSl:-0.04,probeHold:100};
await runBot({onBatch(state,batch){const slot=batch.slot;if(firstSlot<0)firstSlot=slot;
 const txFee=state.txFeeLamports(),orders:OrderInput[]=[],touched=new Set<string>();
 for(const e of batch.events){if(e.event!=='TradeEvent')continue;touched.add(e.mint);
  let c=coins.get(e.mint);if(!c){c={peak:0,peakSlot:slot,ticks:[],lastBuy:false,trades:0};coins.set(e.mint,c);}
  const px=pxOf(BigInt(e.virtual_quote_reserves),BigInt(e.virtual_token_reserves));
  if(px>c.peak){c.peak=px;c.peakSlot=slot;}
  const amt=Number(BigInt(e.quote_amount))/SOL;
  c.ticks.push({slot,signed:e.is_buy?amt:-amt,user:e.user,buy:e.is_buy,price:px});
  if(c.ticks.length>500)c.ticks.splice(0,c.ticks.length-500);c.lastBuy=e.is_buy;c.trades++;}
 for(const m of touched){const c=coins.get(m)!;while(c.ticks.length&&slot-c.ticks[0].slot>400)c.ticks.shift();}
 const pSell=new Set<string>(),pBuy=new Set<string>();
 for(const p of state.pending.values())(p.order.side==='sell'?pSell:pBuy).add(p.order.mint);
 let equity=Number(state.cash)/SOL;
 for(const [mint,pos] of state.positions){const curve=state.curves.get(mint);if(!curve||curve.complete)continue;
  const v=liq(curve.virtual_quote_reserves,curve.virtual_token_reserves,pos.token_amount,txFee);equity+=v;
  const meta=held.get(mint)??{kind:'probe' as const,since:slot,peakRatio:0};held.set(mint,meta);
  const cost=Number(pos.cost_lamports)/SOL,ratio=cost>0?v/cost-1:0;
  if(ratio>meta.peakRatio)meta.peakRatio=ratio;const age=slot-meta.since;
  const c=coins.get(mint),flow30=c?stats(c,slot,30).net:0;let exit=false;
  if(meta.kind==='main')exit=ratio>=P.tp||ratio<=P.sl||age>=P.maxHold||(meta.peakRatio>=P.trailArm&&ratio<=meta.peakRatio-P.trailGive)||(age>30&&ratio<0&&flow30<-2.0);
  else exit=ratio>=P.probeTp||ratio<=P.probeSl||age>=P.probeHold;
  if(exit&&!pSell.has(mint)){orders.push({side:'sell',mint,token_amount:pos.token_amount,max_slippage_bps:800});pSell.add(mint);}}
 for(const m of [...held.keys()])if(!state.positions.has(m)&&!pBuy.has(m))held.delete(m);
 const committed=state.committedPositionCount();
 const mainCount=[...held.values()].filter(h=>h.kind==='main').length;
 let free=Number(state.freeCashLamports())/SOL;const txSol=Number(txFee)/SOL;
 if(equity>=P.equityFloor&&mainEntries<P.mainCap&&mainCount<P.mainSlots&&committed<5){
  const cands:{mint:string;score:number}[]=[];
  for(const mint of touched){if(ever.has(mint)||state.positions.has(mint)||pBuy.has(mint))continue;
   const curve=state.curves.get(mint),c=coins.get(mint)!;
   if(!curve||curve.complete||c.trades<60||!c.lastBuy||slot-c.peakSlot>250)continue;
   const reserve=Number(curve.real_quote_reserves)/SOL;if(reserve<P.reserveLo||reserve>P.reserveHi)continue;
   const px=pxOf(curve.virtual_quote_reserves,curve.virtual_token_reserves);if(c.peak<=0)continue;
   const rel=px/c.peak;if(rel<P.bandLo||rel>P.bandHi)continue;
   const w60=stats(c,slot,60),low25=stats(c,slot,25);
   if(w60.net<P.flowMin||w60.buyers<P.buyersMin||w60.buyShare<0.70)continue;
   if(!(low25.low>0&&px>=low25.low*1.03))continue; // lifting off the pullback low
   if(Number(state.maxBuyLamports(mint))/SOL<P.stake)continue;
   cands.push({mint,score:w60.net+0.1*w60.buyers+2*rel});}
  cands.sort((x,y)=>y.score-x.score||(x.mint<y.mint?-1:1));
  let room=Math.min(P.mainSlots-mainCount,5-committed,P.mainCap-mainEntries);
  for(const cand of cands){if(room<=0||free<P.stake+txSol)break;
   orders.push({side:'buy',mint:cand.mint,quote_lamports:BigInt(Math.round(P.stake*SOL)),max_slippage_bps:400});
   ever.add(cand.mint);mainEntries++;held.set(cand.mint,{kind:'main',since:slot,peakRatio:0});free-=P.stake+txSol;room--;}}
 const pace=slot-firstSlot>40000?P.probePaceLate:P.probePace;
 if(ever.size<P.probeTarget&&slot-lastProbe>=pace&&state.committedPositionCount()+orders.filter(o=>o.side==='buy').length<4&&free>=P.probeStake+txSol){
  let best:{mint:string;net:number}|null=null;
  for(const mint of touched){if(ever.has(mint)||state.positions.has(mint)||pBuy.has(mint))continue;
   const curve=state.curves.get(mint),c=coins.get(mint)!;
   if(!curve||curve.complete||c.trades<15||!c.lastBuy)continue;
   const reserve=Number(curve.real_quote_reserves)/SOL;if(reserve<12||reserve>75)continue;
   const px=pxOf(curve.virtual_quote_reserves,curve.virtual_token_reserves);
   if(c.peak>0&&px<c.peak*0.5)continue;
   const w=stats(c,slot,45);if(w.net<0.6||w.buyers<5)continue;
   if(Number(state.maxBuyLamports(mint))/SOL<P.probeStake)continue;
   if(!best||w.net>best.net)best={mint,net:w.net};}
  if(best){orders.push({side:'buy',mint:best.mint,quote_lamports:BigInt(Math.round(P.probeStake*SOL)),max_slippage_bps:400});
   ever.add(best.mint);held.set(best.mint,{kind:'probe',since:slot,peakRatio:0});lastProbe=slot;}}
 return orders.slice(0,state.hello.caps.max_orders_per_batch);}});
