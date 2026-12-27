import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
test("Lantern labels the same three games in both menus and keeps native session selection",async()=>{
  const [homepage,client]=await Promise.all([read("index.html"),read("lantern.html")]);
  for(const [id,mark] of [["zork1","I"],["zork2","II"],["zork3","III"]]){
    assert.ok(homepage.includes("game="+id+"&amp;start=1"));
    const src = 'assets/'+id+'.webp';
    assert.ok(client.includes('data-game="'+id+'" type="button"><span class="game-thumb" aria-hidden="true">'+mark+'<img src="'+src+'" alt=""></span>'));
    const image = await readFile(new URL("../"+src,import.meta.url));
    assert.equal(image.toString("ascii",8,12),"WEBP");
  }
  assert.match(client, /id="changeArtwork" type="button"/);
  assert.match(client, /id="artworkDialog"/);
  for(const [,source] of client.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(source);
});
test("phone play area fits the visual viewport, wraps output and keeps controls visible",async()=>{
  const [world,css,client,js]=await Promise.all([read("world.html"),read("world/world.css"),read("lantern.html"),read("world/world.js")]);
  assert.match(world,/world\/world\.css\?v=20261221-phone1/);
  assert.match(css,/height:var\(--world-viewport-height,100dvh\)/);
  assert.match(css,/\.game-panel \.panel-heading,body\[data-view="play"\] \.activity-panel \{ display:none; \}/);
  assert.match(css,/#gameFrame \{ flex:1 1 0; height:0; min-height:0; \}/);
  assert.match(js,/visualViewport\?\.height/);
  assert.match(client,/white-space: pre-wrap;\s*overflow-wrap: anywhere/);
  assert.match(client,/#screen \{ margin:0 0 4px; padding:8px 5px; font-size:clamp\(13px,3\.75vw,16px\)/);
  assert.match(client,/#command, #send, header button \{ min-height:48px; \}/);
});
