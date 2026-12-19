// Only the fixed synthetic readiness screenshots are eligible for this comparison.
const { createRequire } = require('node:module');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = createRequire(join(process.env.CMP_BROWSER_FRONTEND,'e2e/package.json'))('@playwright/test');

async function run() {
  const base = process.env.RUNNER_TEMP;
  const rows = [
    ['admin-vi-application-1440','01   Application · 1440','Record count vs site detail count'],
    ['admin-vi-application-390','02   Application · 390','Same discrepancy on mobile'],
    ['portal-390','03   Portal · 390','Status, next action and site groups'],
    ['admin-vi-1440','04   Expert comparison · 1440','Explicit scope blocker'],
    ['admin-vi-390','05   Expert comparison · 390','Same scope blocker on mobile'],
  ];
  const hasBase = rows.every(([name])=>existsSync(join(base,'reference',name+'.png')));
  const image = (dir,name)=>'<img src="data:image/png;base64,'+readFileSync(join(base,dir,name+'.png')).toString('base64')+'">';
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport:{width:1600,height:900}});
    await page.setContent(`<meta charset="utf-8"><style>
      body{font:22px system-ui;background:#eef3f8;color:#17344f;margin:32px}
      header,section{display:grid;grid-template-columns:repeat(${hasBase?2:1},minmax(0,1fr));gap:16px}
      header{background:#16364f;color:white;padding:16px}
      img{max-height:480px;max-width:100%;margin:auto;box-shadow:0 2px 6px #1232}
      h3{margin:24px 0 12px} span{font-weight:400;color:#046c65;margin-left:24px}
      </style><header>${hasBase?'<b>Before · SQL / Chromium</b>':''}<b>After · SQL / Chromium · synthetic UAT</b></header>
      ${rows.map(([name,title,note])=>'<h3>'+title+'<span>'+note+'</span></h3><section>'+
        (hasBase?image('reference',name):'')+image('comparison',name)+'</section>').join('')}`);
    await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
    await page.screenshot({path:join(base,'comparison',hasBase?'before-after.png':'R2.png'),fullPage:true});
    console.log('::notice::Synthetic screenshot sheet with R1 comparison='+hasBase);
  } finally {await browser.close();}
}
run().catch(()=>{console.error('Cannot compose synthetic contact sheet');process.exitCode=1;});
