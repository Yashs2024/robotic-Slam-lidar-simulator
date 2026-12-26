import { preview } from 'vite';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { trial } from '../src/dispatch.js';

const policies = ['nearest','battery','priority','auction'];
const results = policies.map(key => trial(key));
assert.deepEqual(results, [...policies].reverse().map(key=>trial(key)).reverse());
for (const r of results) assert.equal(r.throughput, 60*r.tasks/r.seconds);
console.table(results);
const server = process.env.DEMO_URL ? null : await preview({preview:{host:'127.0.0.1',port:4182}});
const base = process.env.DEMO_URL || server.resolvedUrls.local[0];
let browser;
const failures = [];
try {
    browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
    for (const engine of ['nexus','slam','hive']) {
        const page = await browser.newPage({viewport:engine==='slam'?{width:390,height:844}:{width:1440,height:900}});
        page.setDefaultTimeout(15000);
        page.on('pageerror',error=>failures.push(engine+' '+error.message));
        page.on('console',msg=>{if(msg.type()==='error') console.warn(engine,msg.text().slice(0,150))});
        try {
            await page.addInitScript(()=>sessionStorage.setItem('vectrasim_session',JSON.stringify({
                id:'guest-check',isGuest:true,email:'guest@vectrasim.local',name:'Guest'
            })));
            await page.goto(new URL('/'+engine+'.html',base).href,{waitUntil:'domcontentloaded'});
            if(engine==='slam'){
                await page.waitForFunction(()=>Boolean(window._slamStudio),{timeout:20000});
                await page.click('#btn-toggle-left');
                await page.selectOption('#preset-select','maze');
                await page.click('#replay');
                await page.waitForFunction(()=>document.querySelector('#replay-result')?.textContent.includes('0.0113 m'));
                const replayText = await page.locator('#replay-result').textContent();
                console.log('slam replay:', replayText?.replace(/\s+/g,' ').trim());
                await page.selectOption('#preset-select','open');
                await page.click('#btn-toggle-left');
                const box = await page.locator('#canvas-area').boundingBox();
                assert.ok(box && box.width>=385 && box.height>300);
                const cov = await page.locator('#st-cov').textContent();
                assert.ok(cov && cov.includes('%'));
            } else if(engine==='nexus'){
                await page.waitForFunction(()=>Boolean(window._nexusDemo));
                await page.click('[data-open-tab="tab-btn-kine"]');
                await page.click('#btn-solve-ik');
                await page.waitForFunction(()=>document.querySelector('#ik-result').textContent.length>0);
                const result = await page.locator('#ik-result').textContent();
                console.log(result);
                assert.ok(Number(result.match(/Error ([\d.]+)/)?.[1])<0.4);
            } else {
                await page.evaluate(()=>window.runSwarmBenchmark());
                await page.click('.close-btn');
                await page.waitForFunction(()=>Number(document.querySelector('#stat-done').textContent)>0,null,{timeout:90000});
            }
            console.log(engine,'completed');
        } catch(error) {
            failures.push(engine+' '+error.message.slice(0,400));
        } finally { await page.close(); }
    }
    assert.deepEqual(failures,[]);
} finally {
    await browser?.close();
    server?.httpServer.close();
}
