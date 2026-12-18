// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import App from '../src/App.tsx'

// Old bookmarks, cached preferences and links from v1 must all open the crawler.
// Render each tab with a deliberately stale preference, without contacting a host.
for (const tab of ['catalog','ai','registry','proposal','sources','repair','policy','publish']) {
  test('Ask-Jeeves 01 · '+tab+' stays in the crawler with a legacy v1 URL', t => {
    const prev=globalThis.window
    t.after(()=>{if(prev===undefined) delete globalThis.window
      else globalThis.window=prev})
    globalThis.window={
      location:{hostname:'aux.ask-jeeves.pro',search:'?mode=suite&tab='+tab,hash:'#workspace'},
      localStorage:{getItem: k=>k==='aux81_edition_mode'?'suite':null}
    }
    const html=renderToStaticMarkup(createElement(App))
    assert.match(html,/Proyecto 01 de Ask-Jeeves/)
    assert.match(html,/<h1[^>]*>Ask-Jeeves Crawler v2\.0\.0<\/h1>/)
    assert.match(html,/href="\/consola\/"/)
    assert.doesNotMatch(html,/Full AUX Suite|mode-switch-suite|topbar-full-suite|1wise\/aux\.1-s\.es/)
    if (tab==='publish') {
      assert.ok(html.includes('https://github.com/1wise/aux.ask-jeeves.pro/tree/v1-ei'))
      assert.ok(html.includes('https://github.com/1wise/aux.ask-jeeves.pro/archive/refs/heads/main.zip'))
    }
  })
}
