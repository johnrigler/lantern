import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
for(const page of ['lantern.html','world.html'])test(page+' uses the same Chisel identity helper, without a separate key input',async()=>{
 const html=await readFile(new URL('../'+page,import.meta.url),'utf8');
 assert.match(html,/src="\.\.\/chisel\/js\/chisel\.identity-session\.js\?rev=/);
 assert.match(html,/data-chisel-client-identity/);
 assert.match(html,/data-identity-display/);
});
test('game saves request the selected identity, and reject another returned signer',async()=>{
 const html=await readFile(new URL('../lantern.html',import.meta.url),'utf8');
 assert.match(html,/expectedIdentity: sharedIdentity\?\.identity\|\|""/);
 assert.match(html,/signer\.searchParams\.set\("expectedIdentity",sharedIdentity\.identity\)/);
 assert.match(html,/pending\.expectedIdentity && pending\.expectedIdentity !== incomingIdentity/);
 assert.match(html,/CHISEL\.verifyArtifact\(envelope\)/);
 assert.match(html,/if\(!pending\.expectedIdentity\)try \{ localStorage\.setItem\(IDENTITY_STORAGE_KEY/);
});
