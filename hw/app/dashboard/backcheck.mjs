#!/usr/bin/env node
import { parseArgs, promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const run = promisify(execFile);
const {values:a} = parseArgs({options:{
  ...Object.fromEntries(['state','nonce','tag','out','billing-url','empty','mask'].map(k=>[k,{type:'string'}])),
  help:{type:'boolean'}
}});
const usage = 'node backcheck.mjs --state PATH --nonce NONCE --tag LABEL --out FILE.mp4 [--billing-url URL] [--empty CSS] [--mask CSS]';
const state=a.state ?? process.env.VAST_STORAGE_STATE;
const nonce=a.nonce ?? process.env.NONCE;
const tag=a.tag ?? process.env.STUDENT_TAG;
const out=a.out ?? process.env.BACKCHECK_OUT;
const billing=new URL(a['billing-url'] ?? 'https://cloud.vast.ai/billing/');

// Install before app scripts. Keep the charge column visible while hiding account totals.
function protect({nonce,extra}) {
  const css = `input,textarea,iframe,[data-private],[data-hide-vast],
    [class*="balance" i],[id*="balance" i],[class*="email" i],[class*="apikey" i],
    [class*="api-key" i],[aria-label*="balance" i],[data-testid*="balance" i]
    ${extra ? ','+extra : ''}{filter:blur(18px)!important;opacity:0!important;transition:none!important}`;
  const observer = new MutationObserver(() => {
    if (!document.body) return;
    if (!document.getElementById('cc-clock')) {
      const style=document.createElement('style'); style.textContent=css; document.head.append(style);
      const clock=document.createElement('div'); clock.id='cc-clock';
      clock.style.cssText='position:fixed;bottom:4px;right:4px;background:#071527;color:white;padding:8px;font:17px monospace;z-index:2147483647;pointer-events:none';
      document.body.append(clock);
      const tick=()=>clock.textContent=new Date().toISOString().slice(0,19)+' UTC · '+nonce;
      tick(); setInterval(tick,500);
    }
    for (const el of document.body.querySelectorAll('*:not(script,style,#cc-clock)')) {
      const str=Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ');
      if (/balance|credits? remaining|available funds|api[ _-]?key/i.test(str)) {
        el.nextElementSibling?.setAttribute('data-hide-vast','');
        if (el.parentElement?.childElementCount<=4 && el.parentElement!==document.body)
          el.parentElement.setAttribute('data-hide-vast','');
      }
      if (/@|balance|credits? remaining|available funds|api[ _-]?key|[a-z0-9_-]{32,}/i.test(str) ||
          (el.closest('header,nav,[role=banner]') && /\$|USD|credits?/i.test(str)))
        el.setAttribute('data-hide-vast','');
    }
  });
  observer.observe(document,{childList:true,subtree:true,characterData:true});
}

async function main(){
  if(a.help) return console.log(usage);
  if(!state || !nonce || !tag || !out || billing.origin!=='https://cloud.vast.ai') throw Error(usage);
  const app=fileURLToPath(new URL('../',import.meta.url));
  const root=await run('git',['-C',app,'rev-parse','--show-toplevel']).then(r=>r.stdout.trim(),()=>app);
  const storageState=await realpath(state);
  if(storageState.startsWith(await realpath(root)+sep)) throw Error('Store state outside repository');
  const {chromium}=await import('playwright');
  const dir=await mkdtemp(join(tmpdir(),'backcheck-'));
  let browser;
  try {
    browser=await chromium.launch();
    const page=await browser.newPage({storageState,viewport:{width:1280,height:720},bypassCSP:true});
    page.setDefaultTimeout(12000);
    await page.addInitScript(protect,{nonce,extra:a.mask});
    await page.goto(billing.href,{waitUntil:'domcontentloaded'});
    if(a.mask) await page.evaluate(s=>document.querySelectorAll(s).length,a.mask);
    const charge=page.getByText(tag,{exact:false}).first();
    await charge.waitFor(); await charge.scrollIntoViewIfNeeded();
    const visible=locator=>locator.evaluate(el=>el.checkVisibility({checkOpacity:true}) &&
      el.getBoundingClientRect().top>=0 && el.getBoundingClientRect().bottom<=innerHeight);
    if(!await visible(charge) || new URL(page.url()).origin!==billing.origin) throw Error('Billing label hidden or missing');
    const start=performance.now();
    let count=0;
    // Sample only protected frames. Match elapsed time even on slow machines.
    async function record(ms){
      const end=performance.now()+ms;
      do {
        if(performance.now()-start>55000) throw Error('Recording exceeded time budget');
        await page.locator('#cc-clock').waitFor();
        const jpeg=await page.screenshot({type:'jpeg',quality:88,timeout:4000});
        do {
          await writeFile(join(dir,(count++)+'.jpg'),jpeg,{mode:0o600});
        } while(count*250<performance.now()-start);
        await sleep(Math.max(0,start+count*250-performance.now()));
      } while(performance.now()<end);
    }
    await record(10000);
    const empty=a.empty ? page.locator(a.empty).first() :
      page.getByText(/no (?:active |running |current |rented )?instances|(?:do not|don't|don’t) have any instances|0 instances\b/i).first();
    const transition=page.goto('https://cloud.vast.ai/instances/',{waitUntil:'domcontentloaded'})
      .then(()=>empty.waitFor()).then(()=>null,err=>err);
    // Continue sampling as soon as the new document commits.
    await page.waitForURL('**/instances/**',{waitUntil:'commit'});
    while(!await empty.isVisible() && performance.now()-start<35000) await record(250);
    const error=await transition;
    if(error) throw error;
    await empty.scrollIntoViewIfNeeded();
    if(!await visible(empty) || await page.getByText(tag).count()) throw Error('Check Instances empty state');
    await record(8000);
    if(!await visible(empty) || count>240) throw Error('Invalid ending or duration');
    await run('ffmpeg',['-nostdin','-v','error','-n','-framerate','4','-i',join(dir,'%d.jpg'),
      '-c:v','libx264','-pix_fmt','yuv420p','-crf','19','-maxrate','1100k','-bufsize','1100k',
      '-movflags','+faststart',out]);
    const size=(await stat(out)).size;
    if(size>10000000) throw Error('MP4 exceeds 10 MB');
    console.log(out,count/4,'seconds',size,'bytes');
  } finally {
    await browser?.close();
    await rm(dir,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e.message.split('Call log:')[0]);process.exitCode=1});
