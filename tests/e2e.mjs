// Test przebiegu gry na kompilacji produkcyjnej (dist).
//   npm run build && npm run test:e2e                – wszystkie części po kolei
//   node tests/e2e.mjs galapagos|polska|ameryka|system – pojedyncza część (można uruchamiać równolegle)
// Wymaga zainstalowanego Chrome lub Edge (zmienna CHROME wskazuje inną ścieżkę).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const parts = process.argv.slice(2).length ? process.argv.slice(2) : ['galapagos', 'polska', 'ameryka', 'system'];

let pass = 0;
const fails = [];
const ok = (c, name, extra = '') => {
  if (c) pass++;
  else fails.push(name);
  console.log(`${c ? '  ok ' : ' BŁĄD'} ${name}${extra !== '' ? `  [${typeof extra === 'string' ? extra : JSON.stringify(extra)}]` : ''}`);
};

const server = http.createServer(async (req, res) => {
  const f = normalize(join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  try {
    if (!f.startsWith(normalize(DIST))) throw 0;
    const file = f.endsWith('\\') || f.endsWith('/') ? join(f, 'index.html') : f;
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--mute-audio', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])], defaultViewport: { width: 1366, height: 768 } });

async function open() {
  const page = await browser.newPage();
  page.errors = [];
  page.external = [];
  page.on('pageerror', (e) => page.errors.push(String(e.stack).slice(0, 300)));
  page.on('console', (m) => ['error', 'warn', 'warning'].includes(m.type()) && page.errors.push(m.text().slice(0, 300)));
  page.on('request', (r) => !r.url().startsWith(base) && !/^(data|blob):/.test(r.url()) && page.external.push(r.url()));
  await page.goto(`${base}?test`);
  await page.waitForFunction('window.__zolw && __zolw.app.menu');
  const g = {
    page,
    ev: (f, ...a) => page.evaluate(`(${f})(__zolw.app.session, __zolw.app, ${a.map((x) => JSON.stringify(x)).join(',')})`),
    frames: (n = 3) => page.evaluate((k) => new Promise((r) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n),
    /** Przesuwa symulację o t sekund w krokach 1/30 s. */
    adv: (t, d = 1 / 30) => page.evaluate((a, b) => { const app = __zolw.app; for (let x = 0; x < a - 1e-9; x += b) app.session.step(Math.min(b, a - x)); }, t, d),
    async press(k) {
      await page.keyboard.press(k);
      await g.frames(3);
    },
    text: (k) => page.evaluate((q) => { const e = document.querySelector(`[data-k="${q}"]`); return !e || e.hidden || e.closest('[hidden]') ? null : e.textContent; }, k),
    async start(id) {
      const i = ['galapagos', 'polska', 'ameryka'].indexOf(id);
      for (let n = 0; n < 3 && (await page.evaluate(() => __zolw.app.menu.active)) !== i; n++) await g.press('KeyD');
      await page.keyboard.press('Enter');
      await page.waitForFunction('__zolw.app.session && !__zolw.app.busy');
      await page.evaluate(() => { __zolw.app.manual = true; });
      await g.frames();
    },
    /** Stawia żółwia w (x,z) zwróconego w stronę (tx,tz). */
    put: (x, z, h) => g.ev('(s,a,x,z,h)=>{const p=s.player;p.shelter=null;p.pos.set(x,s.world.support(x,z,9,99),z);p.heading=h;p.speed=0;p.vy=0;p.still=0;p.busy=0;s.cam.snapTo(h);}', x, z, h),
    /** Ustawia żółwia tak, by porcja nr i leżała tuż przed pyskiem. */
    toFood: (test = 'true') => g.ev(`(s)=>{const f=s.food,p=s.player,w=s.world;
      for(const it of f.items){ if(!it.alive||it.k<1||!(${test})) continue;
        for(let a=0;a<6.28;a+=.4){ const d=s.S.mouth.z+.1; const x=it.x-Math.sin(a)*d,z=it.z-Math.cos(a)*d; const c={x,z};
          const floor=w.height(x,z); if(s.id==='galapagos'&&floor<.1) continue;
          let y=s.S.canSwim? Math.max(floor, Math.min(-.4, it.y-.35)) : floor;
          if(w.resolve(c,s.S.radius,y,.6)||w.slope(x,z)>.7) continue;
          p.shelter=null;p.busy=0;p.pos.set(x,y,z);p.heading=a;p.speed=0;p.vy=0;p.pitch=0;
          const t=f.find(p,p.mouth(s.mouthV)); if(t===it){ s.cam.snapTo(a); return it.def.id; } } } return null; }`),
    state: () => g.ev('(s)=>({score:s.score,food:s.food0,phase:s.clock.phase,t:s.clock.t,day:s.clock.day,sh:!!s.player.shelter,alarm:s.alarm&&s.alarm.kind,log:s.log.slice(-6),x:s.player.pos.x,y:s.player.pos.y,z:s.player.pos.z,def:s.player.defend,swim:s.player.swim,onLog:s.player.onLog})'),
  };
  return g;
}

// --------------------------------------------------------------- płochliwość zdobyczy
const SHY5 = ['ukleja', 'okon', 'sum', 'rak', 'zaba'];
async function shy(g, id, kinds) {
  // wariant: strona podejścia względem przodu zwierzęcia, odległość pyska, prędkość żółwia, muł, zakopanie
  const trial = (kind, o) => g.ev(`(s,a,kind,o)=>{const p=s.player,f=s.food,w=s.world;
    s.pred.list.forEach(q=>{q.state='retreat';q.cool=1e9});s.pred.active=null;s.alarm=null;s.clock.t=20;
    const pl0=[p.pos.x,p.pos.y,p.pos.z,p.heading];
    for(const it of f.items){ if(it.def.id!==kind) continue;
      const keep=[it.x,it.y,it.z,it.ry]; Object.assign(it,{x:it.hx,y:it.hy,z:it.hz,alive:true,k:1,fear:0,flee:null,stamina:1,wary:0,sp:0,w:0});
      const spot=[0,.8,1.6,2.4,3.2,4,4.8,5.6].find(q=>[1,2].every(r=>{const x=it.x+Math.sin(q)*r,z=it.z+Math.cos(q)*r;const h=w.height(x,z);return kind==='zaba'?h>-.3&&h<.5:h<-.7}));
      if(spot===undefined) continue;
      const T=f.threat; const mx=it.x-Math.sin(spot)*o.d, mz=it.z-Math.cos(spot)*o.d;
      if(o.behind) it.ry=it.a=spot; else it.ry=it.a=spot+Math.PI;
      p.mouth=(v)=>v.set(mx,it.hy,mz); p.speed=o.v*s.S.speed.water; p.silt=o.silt??0; p.defend=!!o.hide; T.pace=o.v;
      p.pos.set(mx,it.hy,mz); const x0=it.x,z0=it.z; let froze=null,fled=null,maxd=0,face=null;
      for(let i=0;i<(o.t??3)*30;i++){ if(o.stop&&it.fear>.3) p.speed=0; const bx=it.x,bz=it.z; f.update(1/30,p); const dd=Math.hypot(it.x-x0,it.z-z0);
        if(froze===null&&it.fear>0) froze=i/30; if(fled===null&&it.flee){fled=i/30;} if(it.flee){const c=(it.x-bx)*Math.sin(it.ry)+(it.z-bz)*Math.cos(it.ry);if(it.flee.t>.4&&face===null)face=Math.sign(c);} if(fled!==null) maxd=Math.max(maxd,Math.hypot(it.x-mx,it.z-mz)); if(fled!==null&&!it.flee) break; }
      delete p.mouth; p.speed=0;p.silt=0;p.defend=false; p.pos.set(pl0[0],pl0[1],pl0[2]); p.heading=pl0[3];
      const wood=w.height(it.x,it.z); [it.x,it.y,it.z,it.ry]=keep; it.fear=0;it.flee=null;it.stamina=1;it.wary=0;
      return {froze,fled,maxd:+maxd.toFixed(2),face,h:+wood.toFixed(2)}; } return null; }`, kind, o);
  for (const k of kinds) {
    const front = await trial(k, { d: 1.1, v: 1 });
    const back = await trial(k, { d: 1.1, v: 1, behind: true, t: 0.8 });
    ok(front?.fled >= 0.35 && front.fled <= 0.9 && front.maxd > 1.5, `${id}: ${k} – od przodu zamiera na chwilę i ucieka`, front);
    ok(back && back.fled === null, `${id}: ${k} – od tyłu nie zauważa żółwia`, back);
    if (k === 'rak') ok(front.face === -1, `${id}: rak ucieka tyłem`);
  }
  const k = kinds[0];
  const stop = await trial(k, { d: 1.6, v: 1, stop: true, t: 1.2 });
  ok(stop && stop.froze !== null && stop.fled === null, `${id}: ${k} – zatrzymanie w porę uspokaja zwierzę`, stop);
  const clean = await trial(k, { d: 1.75, v: 1, t: 1 });
  const silt = await trial(k, { d: 1.75, v: 1, silt: 1, t: 1 });
  ok(clean?.fled !== null && silt && silt.fled === null, `${id}: ${k} – muł na skorupie maskuje żółwia`, { clean, silt });
  const hid = await trial(k, { d: 0.9, v: 0, hide: true, t: 1 });
  ok(hid && hid.froze === null, `${id}: ${k} – zakopany żółw nie płoszy`, hid);
}

/** Żółw goni każdą rybkę przez 12 s: ruch ma być ciągły (bez skoków prędkości, kursu i położenia). */
async function smoothFish(g, id, kinds) {
  for (const k of kinds) {
    const m = await g.ev(`(s,a,kind)=>{const p=s.player,f=s.food,w=s.world,D=1/60; const old=[p.pos.x,p.pos.y,p.pos.z];
      const o={n:0,step:0,dv:0,turn:0,flips:0,fled:0,dry:0,caught:0};
      for(const it of f.items){ if(it.def.id!==kind||!it.alive) continue; o.n++;
        Object.assign(it,{x:it.hx,y:it.hy,z:it.hz,k:1,fear:0,flee:null,stamina:1,wary:0,sp:0,w:0});
        let mx=it.x-Math.sin(it.a+1)*3, mz=it.z-Math.cos(it.a+1)*3, v0=null, a0=it.a, w0=0, was=false, got=false;
        p.mouth=(v)=>v.set(mx,it.y,mz); p.speed=s.S.speed.water;
        for(let i=0;i<720;i++){ const d=Math.hypot(it.x-mx,it.z-mz)||1, q=Math.min(d,1.6*D); mx+=(it.x-mx)/d*q; mz+=(it.z-mz)/d*q; if(d<.6) got=true;
          p.pos.set(mx,it.y,mz); const x=it.x,y=it.y,z=it.z; f.update(D,p);
          const v=Math.hypot(it.x-x,it.z-z)/D, da=Math.atan2(Math.sin(it.ry-a0),Math.cos(it.ry-a0))/D; a0=it.ry;
          o.step=Math.max(o.step,Math.hypot(it.x-x,it.y-y,it.z-z)); if(v0!==null) o.dv=Math.max(o.dv,v-v0); v0=v;
          o.turn=Math.max(o.turn,Math.abs(da)); if(Math.abs(da)>2&&Math.abs(w0)>2&&da*w0<0) o.flips++; w0=da;
          if(it.flee&&!was) o.fled++; was=!!it.flee; if(w.height(it.x,it.z)>it.y&&!o.dry++) o.at={i:it.i,frame:i,hx:w.height(it.hx,it.hz),h:w.height(it.x,it.z),y:it.y,hy:it.hy}; }
        if(got) o.caught++; }
      delete p.mouth; p.speed=0; p.pos.set(...old); for(const it of f.items){it.x=it.hx;it.y=it.hy;it.z=it.hz;it.fear=0;it.flee=null;it.stamina=1;it.wary=0;}
      return o; }`, k);
    ok(m.n > 0 && m.fled > 0 && m.step < 0.12 && m.dv < 0.9 && m.turn < 8.5 && m.flips === 0 && m.dry === 0 && m.caught > 0, `${id}: ${k} – ucieka płynnie i daje się dogonić`, m);
  }
}

// --------------------------------------------------------------- wspólne dla gatunków
async function species(id) {
  const g = await open();
  const { page } = g;
  // logika nie zależy od obrazu – najniższa jakość i mniejsze okno przyspieszają test
  await page.setViewport({ width: 960, height: 540 });
  await page.evaluate(() => { __zolw.app.mode = __zolw.app.level = 3; __zolw.app.applyQuality(); });
  const pts = id === 'ameryka' ? 15 : 10;
  await g.start(id);
  let s = await g.state();
  ok(s.score === 0 && s.food === 0 && s.phase === 'day' && s.t < 3 && s.day === 1, `${id}: wyprawa zaczyna się rano z zerowym wynikiem`);
  ok((await g.text('punkty')) === '0' && (await g.text('pokarm')) === '0/15', `${id}: HUD startowy`);
  const nearFood = await g.ev('(s)=>s.food.items.filter(f=>Math.hypot(f.x-s.player.pos.x,f.z-s.player.pos.z)<8).length');
  ok(nearFood >= 2, `${id}: pokarm w pobliżu startu`, nearFood);

  // ruch z klawiatury
  const p0 = await g.state();
  await page.keyboard.down('KeyW');
  await g.frames(2);
  await g.adv(1.5);
  await page.keyboard.up('KeyW');
  await g.frames(2);
  const p1 = await g.state();
  ok(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.8, `${id}: W przesuwa żółwia`, Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2));
  const h0 = await g.ev('(s)=>s.player.heading');
  await page.keyboard.down('ArrowLeft');
  await g.frames(2);
  await g.adv(0.5);
  await page.keyboard.up('ArrowLeft');
  await g.frames(2);
  ok((await g.ev('(s)=>s.player.heading')) > h0 + 0.15, `${id}: strzałka skręca`);

  // jedzenie
  const kinds = await g.ev('(s)=>[...new Set(s.food.items.map(f=>f.def.id))]');
  let sum = 0;
  let missing = [];
  for (const k of kinds) {
    const got = await g.toFood(`it.def.id===${JSON.stringify(k)}`);
    await g.frames(2);
    const pr = await g.text('podpowiedz');
    const before = await g.state();
    const want = pts + (SHY5.includes(k) ? 5 : 0);
    await page.keyboard.down('KeyE');
    await g.frames(4);
    await page.keyboard.up('KeyE');
    const a = await g.state();
    if (!(got === k && pr?.includes('Zjedz') && a.score - before.score === want && a.food - before.food === 1)) missing.push([k, got, pr, a.score - before.score]);
    else sum++;
    await g.adv(1.1);
  }
  ok(missing.length === 0, `${id}: każdy rodzaj pokarmu daje +${pts} (płochliwy +${pts + 5}) i jedną porcję`, missing.length ? missing : `${sum} rodzajów`);
  // odrastanie po 30 s
  await g.toFood();
  await g.frames(2);
  await g.press('KeyE');
  const gone = await g.ev('(s)=>{s.__it=s.food.items.reduce((m,f)=>!f.alive&&f.timer>m.timer?f:m,{timer:0});return s.__it.alive===false}');
  await g.adv(29.5);
  const still = await g.ev('(s)=>s.__it.alive');
  await g.adv(0.7);
  ok(gone && still === false && (await g.ev('(s)=>s.__it.alive')) === true, `${id}: porcja znika i odrasta po 30 s`);

  // obrona blokuje ruch i jedzenie
  await g.ev('(s)=>{s.clock.t=10;s.pred.gap=1e9;s.pred.active=null;s.alarm=null}');
  await g.toFood();
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await g.frames(3);
  const d0 = await g.state();
  await g.adv(1);
  await g.press('KeyE');
  await g.press('Space');
  const d1 = await g.state();
  await page.keyboard.up('KeyW');
  await g.frames(8);
  ok(d1.def && d1.score === d0.score && Math.hypot(d1.x - d0.x, d1.z - d0.z) < 0.12, `${id}: Shift zatrzymuje ruch, blokuje jedzenie i atak`);
  ok(/Obrona aktywna/.test(await g.text('obrona-t')), `${id}: HUD pokazuje obronę`);
  await page.keyboard.up('ShiftLeft');
  await g.frames(2);
  await g.adv(0.5);
  ok(!(await g.state()).def, `${id}: po puszczeniu Shift normalny stan`);

  // drapieżniki: każdy – bez obrony, z obroną i ucieczka
  const n = await g.ev('(s)=>s.pred.list.length');
  const meet = (i) =>
    g.ev(`(s,a,i)=>{ const q=s.pred.list[i],p=s.player,w=s.world; s.clock.t=20; s.alarm=null; s.pred.active=null; s.pred.gap=0;
      s.pred.list.forEach((o,k)=>{o.state=k===i?'patrol':'retreat';o.cool=k===i?0:1e9;});
      let done=false;
      for(const [px,pz] of (q.def.path||[[2,0],[3,-6],[1,6]])){ for(let r=2.6;r<5&&!done;r+=.6) for(let b=0;b<6.28&&!done;b+=.5){ const x=px+Math.sin(b)*r,z=pz+Math.cos(b)*r,c={x,z}; const f=w.height(x,z);
        if(s.id==='galapagos'&&(f<.3||w.slope(x,z)>.6)) continue; if(q.def.kind==='lis'&&f<-.3) continue; if(q.def.kind==='bocian'&&(f<-1||f>.2)) continue; if(q.def.kind==='aligator'&&f>-.3) continue;
        const y=s.S.canSwim?Math.max(f,-.4):f; if(w.resolve(c,s.S.radius,y,.6)) continue;
        p.shelter=null;p.busy=0;p.pos.set(x,y,z);p.speed=0;p.vy=0; if(!q.def.fly){q.x=px;q.z=pz;} else {q.x=x+4;q.z=z;} done=true; } if(done) break; }
      s.score=50; s.log.length=0; return done; }`, i);
  for (let i = 0; i < n; i++) {
    const kind = await g.ev('(s,a,i)=>s.pred.list[i].def.kind', i);
    const placed = await meet(i);
    await g.adv(0.3);
    let q = await g.state();
    ok(placed && q.alarm === kind, `${id}: ${kind} – ostrzeżenie po wykryciu`);
    await g.frames(8);
    ok(!!(await g.text('alarm-t')), `${id}: ${kind} – alarm widoczny w HUD`);
    await g.adv(2.5);
    q = await g.state();
    ok(q.alarm === kind && q.score === 50, `${id}: ${kind} – przez 3 s brak ataku`);
    await g.adv(0.5);
    q = await g.state();
    ok(q.score === 40 && q.log.includes(`trafienie:${kind}`), `${id}: ${kind} – trafienie bez obrony: −10`, q.score);
    await g.adv(30);
    q = await g.state();
    ok(q.score === 40 && !q.alarm && q.log.filter((l) => l.startsWith('alarm')).length === 1, `${id}: ${kind} – co najmniej 30 s spokoju`);
    // z obroną
    await meet(i);
    await g.adv(0.3);
    await page.keyboard.down('ShiftLeft');
    await g.frames(2);
    await g.adv(3);
    q = await g.state();
    ok(q.score === 50 && q.log.includes(`obrona:${kind}`), `${id}: ${kind} – Shift chroni wynik`, q.log.join(','));
    await page.keyboard.up('ShiftLeft');
    await g.frames(2);
    // ucieczka z zasięgu
    await meet(i);
    await g.adv(0.3);
    await g.ev('(s)=>{const q=s.pred.active;s.player.pos.x+=q.x>0?-30:30;}');
    await g.adv(3);
    q = await g.state();
    ok(q.score === 50 && q.log.some((l) => l.startsWith('ucieczka')), `${id}: ${kind} – wyjście z zasięgu chroni wynik`);
  }
  await meet(0);
  await g.ev('(s)=>{s.score=4}');
  await g.adv(3.4);
  ok((await g.state()).score === 0, `${id}: wynik nie spada poniżej zera`);
  await g.ev('(s)=>{s.pred.list.forEach(o=>{o.state="retreat";o.cool=1e9});s.pred.active=null;s.alarm=null;}');

  // cel dnia
  await g.ev('(s)=>{s.food0=14;s.goalDone=false;s.clock.t=20}');
  await g.toFood();
  await g.frames(2);
  await g.press('KeyE');
  await g.adv(1.1);
  await g.frames(8);
  ok((await g.text('cel'))?.includes('Cel dnia osiągnięty') && (await g.text('pokarm')) === '15/15', `${id}: cel dnia przy 15 porcjach`);
  const b15 = (await g.state()).score;
  await g.toFood('!it.def.shy');
  await g.frames(2);
  await g.press('KeyE');
  ok((await g.state()).score === b15 + pts, `${id}: dalsze jedzenie nadal punktuje`);
  await g.adv(1.1);

  // zmierzch przez F3 + F7
  await g.press('F7');
  ok((await g.state()).phase === 'day', `${id}: F7 bez trybu debug nie działa`);
  await g.press('F3');
  await g.press('F7');
  await g.adv(0.1);
  await g.frames(8);
  ok((await g.state()).phase === 'dusk', `${id}: F7 w trybie debug rozpoczyna zmierzch`);
  ok(/F6/.test(await g.text('debug')) && /Wywołania/.test(await g.text('debug')), `${id}: panel debug`);
  ok(/45|44/.test(await g.text('czas')) && !!(await g.text('odleglosc')), `${id}: odliczanie i kierunek`, `${await g.text('czas')} s, ${await g.text('odleglosc')}`);
  await g.press('F3');

  // noc poza schronieniem: 10 s nocy = 4 × −2; Shift nie pomaga
  await g.put(...(await g.ev('(s)=>[s.map.start.x,s.map.start.z,s.map.start.heading]')));
  await g.ev('(s)=>{s.score=50;s.clock.t=179.9;s.food0=7}');
  await page.keyboard.down('ShiftLeft');
  await g.adv(1);
  await g.frames(8);
  ok(/Wychłodzenie/.test(await g.text('wskazowka')), `${id}: ostrzeżenie o wychłodzeniu`);
  await g.adv(8.95);
  const mid = (await g.state()).score;
  await page.keyboard.up('ShiftLeft');
  await g.adv(0.3);
  s = await g.state();
  ok(s.score === 42 && s.phase === 'day' && s.day === 2, `${id}: noc poza schronieniem −8 pkt (2 co 2,5 s)`, [mid, s.score]);
  ok(s.food === 0, `${id}: świt zeruje porcje, zachowuje punkty`);

  // schronienie z pokarmem tuż obok wejścia
  const nS = await g.ev('(s)=>s.world.shelters.length');
  const bad = [];
  for (let i = 0; i < nS; i++) {
    await g.ev(`(s,a,i)=>{const q=s.world.shelters[i],p=s.player;s.clock.t=140;s.clock.day=2;p.shelter=null;p.busy=0;
      const x=q.out.x+Math.sin(q.dir)*.35,z=q.out.z+Math.cos(q.dir)*.35;p.pos.set(x,s.world.height(x,z)+.02,z);p.heading=q.dir+Math.PI;p.speed=0;p.vy=0;p.pitch=0;s.cam.snapTo(p.heading);
      const it=s.food.items[0];s.__keep=[it.x,it.y,it.z];const m=p.mouth(s.mouthV);it.alive=true;it.k=1;it.x=m.x;it.y=m.y;it.z=m.z;s.score=50;s.food0=3;s.nightAcc=0;}`, i);
    await g.adv(0.05);
    await g.frames(4);
    const pr = await g.text('podpowiedz');
    const has = await g.ev('(s)=>!!s.target');
    await g.press('KeyE');
    const a = await g.state();
    // cała noc w środku
    await g.ev('(s)=>{s.clock.t=179.5}');
    await g.adv(5);
    await g.frames(8);
    const txt = await g.text('odleglosc');
    const c = await g.state();
    await g.adv(5.8);
    const e = await g.state();
    const free = await g.ev('(s,a,i)=>{const p=s.player,q=s.world.shelters[i];const c={x:p.pos.x,z:p.pos.z};return {hit:s.world.resolve(c,s.S.radius*.9,p.pos.y,.5),front:Math.hypot(p.pos.x-q.out.x,p.pos.z-q.out.z)}}', i);
    await page.keyboard.down('KeyW');
    await g.frames(2);
    await g.adv(1.6);
    await page.keyboard.up('KeyW');
    await g.frames(2);
    const f = await g.state();
    const walked = Math.hypot(f.x - e.x, f.z - e.z);
    if (!(pr?.includes('Wejdź do schronienia') && has && a.sh && a.food === 3 && a.score === 50 && c.sh && c.score === 50 && /Bezpieczne schronienie/.test(txt) && !e.sh && e.phase === 'day' && e.score === 50 && e.food === 0 && free.front < 1 && walked > 0.7)) bad.push({ i, pr, has, sh: a.sh, food: a.food, sc: c.score, txt, out: !e.sh, free, walked });
    await g.ev('(s)=>{const it=s.food.items[0];[it.x,it.y,it.z]=s.__keep;}');
  }
  ok(bad.length === 0, `${id}: ${nS} schronień – E ma pierwszeństwo przed jedzeniem, noc bez strat, o świcie wyjście przed wejście`, bad.length ? bad : '');

  // wyjście w środku nocy przywraca stratę
  await g.ev(`(s)=>{const q=s.world.shelters[0],p=s.player;p.pos.set(q.x,q.y,q.z);p.shelter=null;p.busy=0;s.score=50;s.clock.t=181;s.nightAcc=0}`);
  await g.adv(2);
  const appr = await g.state();
  await g.adv(0.7);
  ok(!appr.sh && (await g.state()).score === 48, `${id}: samo podejście nie chroni`);
  await g.press('KeyE');
  await g.adv(3);
  const inS = await g.state();
  await g.press('KeyE');
  await g.adv(2.7);
  const outS = await g.state();
  ok(inS.sh && inS.score === 48 && !outS.sh && outS.score === 46, `${id}: E w nocy – wejście i wyjście`, [inS.score, outS.score]);

  // fauna neutralna nie jest celem
  await g.ev('(s)=>{s.clock.t=30}');
  const fa = await g.ev(`(s)=>{const p=s.player;let n=0,bad=0;for(const o of s.fauna.list){const L=o.root?[o.root.position]:(o.f||o.items||[]);for(const q of L){ if(q.x===undefined) continue;n++;p.pos.set(q.x-s.S.mouth.z*Math.sin(p.heading),(q.y??0)-.3,q.z-s.S.mouth.z*Math.cos(p.heading));const t=s.food.find(p,p.mouth(s.mouthV));if(t&&!s.food.items.includes(t))bad++;}}
    const score=s.score;return {n,bad,types:[...new Set(s.fauna.list.map(o=>o.type))].length,score};}`);
  ok(fa.n > 0 && fa.bad === 0, `${id}: ${fa.n} zwierząt neutralnych nie jest celem jedzenia ani ataku`);
  await g.put(...(await g.ev('(s)=>[s.map.start.x,s.map.start.z,s.map.start.heading]')));

  if (id === 'polska') await emys(g);
  if (id === 'ameryka') await snapper(g);
  if (id === 'galapagos') await tortoise(g);

  // powrót do menu
  await g.press('Escape');
  await page.waitForFunction('__zolw.app.menu && !__zolw.app.session');
  const m = await page.evaluate(() => ({ amb: __zolw.app.audio.stats.ambients, hud: document.querySelectorAll('.hud').length }));
  ok(m.amb === 0 && m.hud === 0, `${id}: Esc wraca do menu, ambient zatrzymany`);
  await g.start(id);
  s = await g.state();
  ok(s.score === 0 && s.food === 0 && s.day === 1 && s.phase === 'day', `${id}: nowa wyprawa od zera`);
  ok(page.errors.length === 0, `${id}: brak błędów w konsoli`, page.errors.slice(0, 3));
  ok(page.external.length === 0, `${id}: brak zapytań do sieci zewnętrznej`, page.external.slice(0, 3));
  await page.close();
}

async function tortoise(g) {
  // zięby: długi lot łukiem nad przeszkodami, a nie skoki
  const fly = await g.page.evaluate(() => { const s = __zolw.app.session; const D = 1 / 60; const w = s.world;
    const o = { birds: 0, flights: 0, minL: 99, minH: 99, step: 0, turn: 0, low: 0, hit: 0, back: 0 };
    for (const b of s.fauna.list.filter((q) => q.type === 'zieba')) { o.birds++; b.fly = null; let c = null; const p = b.root.position;
      for (let i = 0; i < 60 * 90; i++) { const x = p.x, y = p.y, z = p.z, a = b.a; b.t += D; s.fauna._zieba(b, D, s.player);
        if (b.fly && !c) c = { h: 0, L: b.fly.L };
        if (c) { c.h = Math.max(c.h, p.y - w.height(p.x, p.z)); o.step = Math.max(o.step, Math.hypot(p.x - x, p.y - y, p.z - z)); o.turn = Math.max(o.turn, Math.abs(b.a - a) / D);
          if (p.y < w.height(p.x, p.z) - 0.15) o.low++;
          if (b.fly && b.fly.u > 0.2 && b.fly.u < 0.8) { if (w.near(p.x, p.z).some((q) => p.y < q.top && Math.hypot(q.x - p.x, q.z - p.z) < q.r)) o.hit++; if ((p.x - x) * Math.sin(b.a) + (p.z - z) * Math.cos(b.a) < 0) o.back++; } }
        if (!b.fly && c) { o.flights++; o.minL = Math.min(o.minL, c.L); o.minH = Math.min(o.minH, c.h); c = null; } } }
    return o; });
  ok(fly.birds === 4 && fly.flights >= 12 && fly.minL >= 6 && fly.minH > 1.3 && fly.step < 0.2 && fly.turn < 9.5 && fly.low === 0 && fly.hit === 0 && fly.back === 0, 'galapagos: zięby latają płynnym łukiem i omijają przeszkody', fly);
  await g.toFood();
  await g.frames(3);
  const a = (await g.state()).score;
  await g.page.mouse.click(683, 300);
  await g.frames(3);
  ok((await g.state()).score === a + 10, 'galapagos: lewy przycisk myszy je');
  await g.adv(1.2);
  // ocean jest granicą
  const r = await g.ev(`(s)=>{const p=s.player;p.pos.set(-6,0,-8);p.pos.y=s.world.height(-6,-8);p.heading=-Math.PI/2;s.input.down.add('KeyW');for(let i=0;i<900;i++)s.step(1/30);s.input.down.clear();return [p.pos.x,p.pos.y,s.world.height(p.pos.x,p.pos.z)]}`);
  ok(r[2] > -0.35, 'galapagos: żółw słoniowy nie wchodzi w głęboki ocean', r.map((v) => +v.toFixed(2)));
}

async function emys(g) {
  const { page } = g;
  await shy(g, 'polska', ['ukleja', 'kijanka']);
  await smoothFish(g, 'polska', ['ukleja', 'kijanka']);
  await g.ev('(s)=>{s.clock.t=20;s.pred.gap=1e9}');
  await g.frames(2);
  let s = await g.state();
  ok(s.onLog || (await g.ev('(s)=>{s.step(.02);return s.player.onLog}')), 'polska: start na pniu');
  await g.adv(4.6);
  await g.frames(8);
  ok((await g.text('stan-t')) === 'Wygrzewa się' && (await g.ev('(s)=>s.player.model.a.bask>.1')), 'polska: wygrzewanie w HUD i animacji');
  await page.keyboard.down('KeyW');
  await g.frames(2);
  let jump = 0;
  let last = await g.state();
  for (let i = 0; i < 90 && !last.swim; i++) {
    await g.adv(0.1);
    const n = await g.state();
    jump = Math.max(jump, Math.abs(n.y - last.y));
    last = n;
  }
  await page.keyboard.up('KeyW');
  ok(last.swim && jump < 0.45, 'polska: zejście z pnia do wody i pływanie', { swim: last.swim, jump: +jump.toFixed(2) });
  // nurkowanie na środku stawu
  await g.ev('(s)=>{const p=s.player;p.pos.set(3,-.4,9);p.speed=0;p.vy=0}');
  await page.keyboard.down('KeyC');
  await g.frames(2);
  await g.adv(1);
  await page.keyboard.up('KeyC');
  const c = await g.state();
  await g.frames(2);
  for (let i = 0; i < 20; i++) { await g.adv(0.1); await g.frames(3); }
  const u = await g.ev('(s)=>({u:s.under,cy:s.cam.cam.position.y,sub:s.player.submerged})');
  ok(c.y < -1 && u.sub && u.u > 0.95 && u.cy < 0, 'polska: C zanurza, kamera schodzi pod wodę', { y: +c.y.toFixed(2), kamera: +u.cy.toFixed(2) });
  await g.adv(6);
  ok((await g.state()).y > -3.9, 'polska: bez licznika tlenu i bez kary');
  await page.keyboard.down('Space');
  await g.frames(2);
  await g.adv(4);
  await page.keyboard.up('Space');
  const sp = await g.state();
  ok(Math.abs(sp.y + 0.4) < 0.12, 'polska: Spacja wynurza do powierzchni', +sp.y.toFixed(2));
  await page.keyboard.down('ShiftLeft');
  await g.frames(2);
  await g.adv(1);
  const q1 = await g.state();
  await g.adv(3);
  await g.frames(8);
  const hid = await g.text('stan-t');
  await page.keyboard.up('ShiftLeft');
  ok(sp.y - q1.y > (-0.4 - c.y) * 1.3 && hid === 'Ukryty w mule', 'polska: Shift nurkuje szybciej niż C i ukrywa w mule', { shift: +(sp.y - q1.y).toFixed(2), c: +(-0.4 - c.y).toFixed(2), hid });
  // wyjście na brzeg
  const r = await g.ev(`(s)=>{const p=s.player,w=s.world;const R=[];for(let k=0;k<8;k++){const a=k*.785;p.pos.set(0,-.4,9);p.heading=a;p.speed=0;p.vy=0;s.input.down.add('KeyW');let mj=0,ly=p.pos.y,pen=0;for(let i=0;i<620;i++){s.step(1/30);mj=Math.max(mj,Math.abs(p.pos.y-ly));ly=p.pos.y;pen=Math.max(pen,w.height(p.pos.x,p.pos.z)-p.pos.y);if(!p.swim&&!p.onLog&&w.height(p.pos.x,p.pos.z)>.25)break;}s.input.down.clear();R.push([!p.swim&&w.height(p.pos.x,p.pos.z)>.1,mj,pen]);}return R}`);
  ok(r.filter((v) => v[0]).length >= 5 && r.every((v) => v[1] < 0.3 && v[2] < 0.3), 'polska: wyjście z wody na brzeg w wielu kierunkach', { wyszło: r.filter((v) => v[0]).length, skok: +Math.max(...r.map((v) => v[1])).toFixed(2), przenikanie: +Math.max(...r.map((v) => v[2])).toFixed(2) });
  // wejście na pień z wody
  const lg = await g.ev(`(s)=>{const p=s.player;const l=s.world.logs[0];let best=0;for(const t of [.62,.7,.8,.9,1.06]){for(const sd of [-1,1]){const n=Math.hypot(l.dx,l.dz);const ox=-l.dz/n*sd*2.4,oz=l.dx/n*sd*2.4;const cx=l.a[0]+l.dx*Math.min(t,1),cz=l.a[2]+l.dz*Math.min(t,1);let x=cx+ox,z=cz+oz;if(t>1){x=l.b[0]+l.dx/n*2.4;z=l.b[2]+l.dz/n*2.4;}if(s.world.height(x,z)>-.5)continue;p.pos.set(x,-.4,z);p.heading=Math.atan2(cx-x,cz-z);p.speed=0;p.vy=0;s.input.down.add('KeyW');for(let i=0;i<120;i++){s.step(1/30);if(p.onLog&&p.pos.y>-.05){best++;break;}}s.input.down.clear();}}return best}`);
  ok(lg > 0, 'polska: wejście z wody na pień', `${lg} podejść`);
}

async function snapper(g) {
  const { page } = g;
  await shy(g, 'ameryka', ['okon', 'sum', 'rak', 'zaba']);
  await smoothFish(g, 'ameryka', ['okon', 'sum']);
  await g.ev('(s)=>{s.clock.t=20;s.pred.gap=1e9}');
  await g.toFood('it.def.prey && it.def.shy');
  await g.frames(4);
  ok(!!(await g.text('celownik') !== null) && /SPACJA/.test((await g.text('podpowiedz')) ?? ''), 'ameryka: celownik i podpowiedź kłapnięcia');
  const a = await g.state();
  await g.press('Space');
  const b = await g.state();
  ok(b.score === a.score + 20 && b.food === a.food + 1, 'ameryka: Spacja chwyta płochliwą zdobycz (+20)');
  await g.adv(1);
  await g.toFood('it.def.plant');
  await g.frames(3);
  const c = await g.state();
  await g.press('Space');
  ok((await g.state()).score === c.score, 'ameryka: kłapnięcie nie zjada roślin');
  await g.adv(1);
  // zryw w wodzie i podążanie za dnem
  const l = await g.ev('(s)=>{const p=s.player;p.pos.set(8,0,0);p.pos.y=s.world.height(8,0);p.heading=3.1;p.speed=0;const z=p.pos.z,x=p.pos.x;p.snap();for(let i=0;i<20;i++)s.step(1/30);return Math.hypot(p.pos.x-x,p.pos.z-z)}');
  ok(l > 0.25, 'ameryka: krótki zryw przy kłapnięciu w wodzie', +l.toFixed(2));
  const r = await g.ev(`(s)=>{const p=s.player,w=s.world;let off=0,mj=0,min=9,max=-9;for(const h of [1.57,-1.57]){p.pos.set(6,0,-4);p.pos.y=w.height(6,-4);p.heading=h;p.speed=0;p.vy=0;let ly=p.pos.y;s.input.down.add('KeyW');s.input.down.add('KeyC');for(let i=0;i<700;i++){s.step(1/30);if(!p.onLog&&i>20)off=Math.max(off,Math.abs(p.pos.y-w.height(p.pos.x,p.pos.z)));mj=Math.max(mj,Math.abs(p.pos.y-ly));ly=p.pos.y;min=Math.min(min,p.pos.y);max=Math.max(max,p.pos.y);}s.input.down.clear();}return {off,mj,min,max}}`);
  ok(r.off < 0.35 && r.min < -2.5 && r.max > -0.4, 'ameryka: żółw podąża za dnem i wychodzi na płyciznę, C nie działa', Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(2)])));
  await g.ev('(s)=>{const p=s.player;p.pos.set(7,s.world.height(7,0),0);p.heading=0;p.speed=0;p.vy=0;s.cam.snapTo(0)}');
  await g.adv(0.3);
  await g.frames(4);
  const u = await g.ev('(s)=>({u:s.under,sub:s.player.submerged,y:s.player.pos.y})');
  ok(u.sub && u.u > 0.95, 'ameryka: kamera pod wodą w korycie rzeki', u);
  // odstraszanie
  const near = (k) => g.ev(`(s,a,k)=>{const q=s.pred.list.find(o=>o.def.kind===k),p=s.player;s.pred.list.forEach(o=>{o.state='retreat';o.cool=1e9});p.pos.set(7,s.world.height(7,0),0);q.x=8.5;q.z=1.5;q.state='patrol';q.cool=0;s.pred.gap=0;s.pred.active=null;s.alarm=null;p.snapCd=0;p.busy=0;}`, k);
  await near('wydra');
  await g.adv(0.2);
  const al = (await g.state()).alarm;
  await g.press('Space');
  const w = await g.ev('(s)=>({st:s.pred.list.find(o=>o.def.kind==="wydra").state,al:s.alarm&&s.alarm.kind})');
  ok(al === 'wydra' && w.st === 'retreat' && !w.al, 'ameryka: kłapnięcie odstrasza wydrę');
  await g.adv(1);
  await near('aligator');
  await g.adv(0.2);
  await g.press('Space');
  const gt = await g.ev('(s)=>({st:s.pred.list.find(o=>o.def.kind==="aligator").state,al:s.alarm&&s.alarm.kind})');
  ok(gt.st === 'alert' && gt.al === 'aligator', 'ameryka: kłapnięcie nie odstrasza aligatora');
  await g.ev('(s)=>{s.pred.list.forEach(o=>{o.state="retreat";o.cool=1e9});s.pred.active=null;s.alarm=null}');
}

// --------------------------------------------------------------- pauza, zegary, zasoby, układ HUD
async function system() {
  const g = await open();
  const { page } = g;
  await page.setViewport({ width: 1366, height: 768 });
  const mr = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.menu h1, .karta, .wybierz, .menu footer')].map((e) => e.getBoundingClientRect());
    return { fits: b.every((r) => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight), scroll: [...document.querySelectorAll('.karta')].every((e) => e.scrollHeight <= e.clientHeight + 1), n: b.length };
  });
  ok(mr.fits && mr.scroll, 'menu mieści się w 1366×768', mr);
  // wybór kliknięciem
  await page.click('.wybierz[data-i="0"]');
  await page.waitForFunction('__zolw.app.session && !__zolw.app.busy');
  ok((await g.ev('(s)=>s.id')) === 'galapagos', 'wybór kliknięciem „Wybierz”');
  ok(await page.evaluate(() => { __zolw.app.audio.unlock(); return !!__zolw.app.audio.ctx; }), 'Web Audio odblokowane po interakcji');
  await new Promise((r) => setTimeout(r, 400));
  ok((await page.evaluate(() => __zolw.app.audio.ctx.state)) === 'running', 'dźwięk działa w trakcie gry');

  // sygnał audio: ambient każdego biomu i efekty (pomiar RMS w grafie Web Audio)
  const rms = await page.evaluate(async () => {
    const au = __zolw.app.audio;
    const an = au.ctx.createAnalyser();
    an.fftSize = 16384; // ok. 0,35 s historii, więc krótki dźwięk nie umknie między odczytami
    au.master.connect(an);
    const B = new Float32Array(16384);
    const lvl = async (ms) => {
      let m = 0;
      for (let t = 0; t < ms; t += 25) {
        await new Promise((r) => setTimeout(r, 25));
        an.getFloatTimeDomainData(B);
        for (let i = 0; i < B.length; i += 2048) {
          let e = 0;
          for (let j = i; j < i + 2048; j++) e += B[j] * B[j];
          m = Math.max(m, Math.sqrt(e / 2048));
        }
      }
      return +m.toFixed(4);
    };
    const R = {};
    for (const b of ['ocean', 'forest', 'swamp']) {
      au.start(b);
      await lvl(1200);
      R[b] = await lvl(500);
    }
    au.stop();
    await lvl(900);
    R.cisza = await lvl(200);
    for (const f of ['crunch', 'snap', 'pop', 'splash']) {
      au[f]();
      R[f] = await lvl(450);
      await lvl(800);
    }
    au.master.disconnect(an);
    au.start('ocean');
    return R;
  });
  ok(rms.ocean > 0.003 && rms.forest > 0.001 && rms.swamp > 0.001 && rms.cisza < 0.0005 && ['crunch', 'snap', 'pop', 'splash'].every((k) => rms[k] > 0.03), 'audio: ambienty trzech biomów, cisza po zatrzymaniu, efekty', rms);

  // pauza
  await g.press('KeyP');
  const a = await g.ev('(s,app)=>({p:s.paused,t:s.clock.t,w:s.clock.weatherT,st:app.audio.ctx.state,time:s.time})');
  await new Promise((r) => setTimeout(r, 700));
  const b = await g.ev('(s,app)=>({p:s.paused,t:s.clock.t,w:s.clock.weatherT,st:app.audio.ctx.state,time:s.time})');
  ok(a.p && a.t === b.t && a.w === b.w && a.time === b.time && b.st === 'suspended', 'P zatrzymuje symulację, zegary i audio', b.st);
  await g.press('KeyP');
  await new Promise((r) => setTimeout(r, 300));
  ok(await g.ev('(s,app)=>!s.paused&&s.clock.t>0&&app.audio.ctx.state==="running"'), 'P wznawia grę');
  // utrata fokusu
  await page.keyboard.down('KeyW');
  await g.frames(3);
  const moving = await g.ev('(s)=>s.input.is("KeyW")');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await g.frames(2);
  const bl = await g.ev('(s)=>({p:s.paused,k:s.input.down.size})');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await new Promise((r) => setTimeout(r, 200));
  const af = await g.ev('(s)=>s.paused');
  await page.keyboard.up('KeyW');
  ok(moving && bl.p && bl.k === 0 && af, 'utrata fokusu: pauza, reset klawiszy, brak samoczynnego wznowienia');
  await page.click('.pauza [data-a=wznow]');
  await g.frames(3);
  ok(!(await g.ev('(s)=>s.paused')), 'wznowienie przyciskiem');
  await page.click('.hud [data-a=pauza]');
  await g.frames(2);
  ok(await g.ev('(s)=>s.paused'), 'przycisk pauzy');
  await page.click('.pauza [data-a=wznow]');

  // zegary i niezależność od FPS
  await page.evaluate(() => { __zolw.app.manual = true; });
  const ck = await g.ev(`(s)=>{const C=s.clock.constructor;const run=(d)=>{const c=new C();const R={day:0,dusk:0,night:0};let t=0;while(c.day<3){for(const e of c.advance(d))if(e.phase)R[e.phase]+=e.dt;t+=d;}return [R.day/2,R.dusk/2,R.night/2]};return [run(1/30),run(1/144),run(.21)]}`);
  ok(ck.every((r) => Math.abs(r[0] - 135) < 0.3 && Math.abs(r[1] - 45) < 0.3 && Math.abs(r[2] - 10) < 0.3), 'doba 135/45/10 s przy różnych krokach', ck.map((r) => r.map((v) => +v.toFixed(1))));
  const we = await g.ev(`(s)=>{const C=s.clock.constructor;const c=new C();const T=[];let t=0;for(let i=0;i<9200;i++){t+=1/30;if(c.tickWeather(1/30))T.push(Math.round(t));}return T}`);
  ok(we.join() === '60,120,180,240,300', 'pogoda zmienia się co 60 s', we.join());
  const mv = await g.ev(`(s)=>{const run=(d)=>{const p=s.player;p.pos.set(s.map.start.x,0,s.map.start.z);p.pos.y=s.world.height(p.pos.x,p.pos.z);p.heading=s.map.start.heading;p.speed=0;p.turn=0;s.input.down.add('KeyW');for(let t=0;t<4-1e-6;t+=d)s.step(d);s.input.down.clear();return Math.hypot(p.pos.x-s.map.start.x,p.pos.z-s.map.start.z)};return [run(1/30),run(1/60),run(1/144)]}`);
  ok(Math.max(...mv) - Math.min(...mv) < 0.12, 'droga w 4 s niezależna od FPS', mv.map((v) => +v.toFixed(3)));

  // układ HUD o zmierzchu, z alarmem i podpowiedzią
  for (const id of ['galapagos', 'polska', 'ameryka']) {
    if (id !== 'galapagos') {
      await g.press('Escape');
      await page.waitForFunction('__zolw.app.menu');
      await g.start(id);
    }
    await g.ev('(s)=>{s.clock.t=150;s.step(.03)}');
    await g.frames(10);
    const chk = () =>
      page.evaluate(() => {
        const E = [...document.querySelectorAll('.tablica,.prawa,.schronienie-hud,.alarm,.stan,.obrona,.skroty')].filter((e) => e.offsetParent && !e.hidden);
        const R = E.map((e) => [e.className, e.getBoundingClientRect()]);
        const over = [];
        for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const [n, x] = R[i]; const [m, y] = R[j]; if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) over.push(`${n}/${m}`); }
        const out = R.filter(([, r]) => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight).map((r) => r[0]);
        // środek kadru z żółwiem wolny od paneli
        const mid = R.filter(([, r]) => r.left < innerWidth * 0.62 && r.right > innerWidth * 0.38 && r.bottom > innerHeight * 0.3 && r.top < innerHeight * 0.88).map((r) => r[0]);
        return { over, out, mid, n: R.length };
      });
    const h1 = await chk();
    await g.ev('(s)=>{s.alarm=s.pred.list[0].def;s.pred.active=s.pred.list[0];s.pred.list[0].timer=2}');
    await g.frames(10);
    const h2 = await chk();
    ok([h1, h2].every((h) => !h.over.length && !h.out.length && !h.mid.length), `HUD 1366×768 (${id}): bez nakładania i zasłaniania żółwia`, [h1, h2]);
  }

  // wielokrotna zmiana map
  const cdp = await page.createCDPSession();
  await cdp.send('Performance.enable');
  const metrics = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const i = await page.evaluate(() => ({ ...__zolw.app.renderer.info.memory, prog: __zolw.app.renderer.info.programs.length, amb: __zolw.app.audio.stats.ambients }));
    return { ...i, lis: m.JSEventListeners, heap: Math.round(m.JSHeapUsedSize / 1e6) };
  };
  const snaps = [];
  for (let k = 0; k < 7; k++) {
    await g.press('Escape');
    await page.waitForFunction('__zolw.app.menu && !__zolw.app.session');
    await g.frames(4);
    if (k % 3 === 0) snaps.push(await metrics());
    await g.start(['galapagos', 'polska', 'ameryka'][k % 3]);
    const am = await page.evaluate(() => __zolw.app.audio.stats.ambients);
    if (am !== 1) ok(false, `jeden ambient po zmianie mapy (${am})`);
  }
  const [x, , z] = snaps;
  ok(z.geometries <= x.geometries + 2 && z.textures <= x.textures + 2 && z.lis <= x.lis + 3 && z.amb === 0, '7 zmian map: zasoby GPU, nasłuchy i dźwięki nie narastają', snaps);
  const lp = await page.evaluate(() => new Promise((r) => { const n = __zolw.app.loops; let f = 0; const q = () => (++f < 30 ? requestAnimationFrame(q) : r([__zolw.app.loops - n, f])); requestAnimationFrame(q); }));
  ok(Math.abs(lp[0] - lp[1]) <= 1, 'jedna pętla animacji', lp);
  ok(page.errors.length === 0, 'system: brak błędów w konsoli', page.errors.slice(0, 3));

  // reset karty graficznej: pauza z komunikatem, a potem powrót obrazu
  const gl = await page.evaluate(async () => {
    const ap = __zolw.app;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    ap.manual = false;
    const x = ap.renderer.getContext().getExtension('WEBGL_lose_context');
    x.loseContext();
    await wait(300);
    const t0 = ap.session.clock.t;
    ap.pause(false);
    await wait(400);
    const a = { p: ap.session.paused, k: !!ap.lostEl, stoi: ap.session.clock.t === t0 };
    x.restoreContext();
    await wait(800);
    const b = { p: ap.session.paused, k: !!ap.lostEl };
    ap.pause(false);
    await wait(1500);
    return { a, b, calls: ap.renderer.info.render.calls, rusza: ap.session.clock.t > t0 };
  });
  ok(gl.a.p && gl.a.k && gl.a.stoi && gl.b.p && !gl.b.k && gl.calls > 20 && gl.rusza, 'utrata kontekstu WebGL: pauza z komunikatem, po powrocie gra rysuje dalej', gl);
  await g.press('Escape');
  await page.waitForFunction('__zolw.app.menu && !__zolw.app.session');
  await g.start('polska');
  // Three.js zwalnia przy tym także obiekty utraconego kontekstu; przeglądarka to pomija, ale ostrzega
  // i po serii ostrzeżeń milknie, dlatego samo rysowanie sprawdza gl.getError()
  const po = await page.evaluate(async () => {
    const r = __zolw.app.renderer;
    const c = r.getContext();
    while (c.getError());
    const bledy = [];
    for (let i = 0; i < 20; i++) {
      await new Promise((q) => requestAnimationFrame(q));
      const e = c.getError();
      if (e) bledy.push(e);
    }
    return { calls: r.info.render.calls, bledy };
  });
  const inne = page.errors.filter((e) => !/object does not belong to this context|too many errors/.test(String(e)));
  ok(po.calls > 20 && po.bledy.length === 0 && inne.length === 0, 'po resecie karty działa menu i zmiana mapy', { ...po, inne: inne.slice(0, 3) });

  await page.close();
}

try {
  for (const p of parts) await (p === 'system' ? system() : species(p));
} catch (e) {
  ok(false, `przerwane: ${String(e.message ?? e).slice(0, 400)}`);
}
await browser.close();
server.close();
console.log(`\n${parts.join(', ')}: ${pass} zaliczonych, ${fails.length} niezaliczonych`);
process.exit(fails.length ? 1 : 0);
